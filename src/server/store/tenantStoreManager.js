import '../loadEnv.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PosDocumentsStore } from './posDocuments.js';
import { openDatabase } from './runtimePersistence.js';
import { hashSecret, isHashedSecret, syncTokenVersionsFromStore } from '../services/authService.js';

export function buildTenantConfigsFromEnv(env = process.env) {
  const configs = {
    CS01: {
      code: 'CS01',
      name: env.TENANT_CS01_NAME || 'Chi nhánh Trung tâm',
      dbPath: env.TENANT_CS01_DB || '.runtime-data/tenants/CS01.sqlite'
    },
    CS02: {
      code: 'CS02',
      name: env.TENANT_CS02_NAME || 'Chi nhánh Thủ Đức',
      dbPath: env.TENANT_CS02_DB || '.runtime-data/tenants/CS02.sqlite'
    }
  };

  // Dynamically discover additional stores (CS03, CS04, ...) via TENANT_CODES or TENANT_<CODE>_DB
  const discoveredCodes = new Set();
  if (typeof env.TENANT_CODES === 'string' && env.TENANT_CODES.trim()) {
    for (const raw of env.TENANT_CODES.split(',')) {
      const code = raw.trim().toUpperCase();
      if (/^CS\d{2,3}$/.test(code)) {
        discoveredCodes.add(code);
      }
    }
  }
  for (const key of Object.keys(env || {})) {
    const match = key.match(/^TENANT_(CS\d{2,3})_DB$/i);
    if (match) {
      discoveredCodes.add(match[1].toUpperCase());
    }
  }

  for (const code of Array.from(discoveredCodes).sort()) {
    if (!configs[code]) {
      configs[code] = {
        code,
        name: env[`TENANT_${code}_NAME`] || `Chi nhánh ${code}`,
        dbPath: env[`TENANT_${code}_DB`] || `.runtime-data/tenants/${code}.sqlite`
      };
    }
  }

  configs.ADMIN = {
    code: 'ADMIN',
    name: 'ADMIN',
    dbPath: env.TENANT_ADMIN_DB || '.runtime-data/tenants/ADMIN.sqlite'
  };

  return configs;
}

export const TENANT_CONFIGS = buildTenantConfigsFromEnv(process.env);

export function refreshTenantConfigsFromEnv(env = process.env) {
  const fresh = buildTenantConfigsFromEnv(env);
  for (const key of Object.keys(TENANT_CONFIGS)) {
    if (!(key in fresh)) {
      delete TENANT_CONFIGS[key];
    }
  }
  Object.assign(TENANT_CONFIGS, fresh);
  return TENANT_CONFIGS;
}

export function listFacilityCodes() {
  return Object.keys(TENANT_CONFIGS).filter((code) => code !== 'ADMIN');
}

export function listTenantConfigs() {
  return Object.values(TENANT_CONFIGS).map((t) => ({ code: t.code, name: t.name }));
}

export function getTenantName(code) {
  const normalized = normalizeTenantCode(code);
  return TENANT_CONFIGS[normalized]?.name || normalized;
}

export function getTenantDbPath(code) {
  const normalized = normalizeTenantCode(code);
  const configured = TENANT_CONFIGS[normalized]?.dbPath || `.runtime-data/tenants/${normalized}.sqlite`;
  return resolve(process.cwd(), configured);
}

export const tenantAsyncLocalStorage = new AsyncLocalStorage();

const tenantStores = new Map();
const loadingPromises = new Map();

export async function flushAllPendingTenantSyncs() {
  for (const store of tenantStores.values()) {
    if (typeof store.persist === 'function') {
      try {
        store.persist();
      } catch {
        // Ignore best-effort flush errors during shutdown
      }
    }
  }
}

export async function waitForPendingWrites(_timeoutMs = 10000) {
  await flushAllPendingTenantSyncs();
  return true;
}

export function normalizeTenantCode(code) {
  if (!code || typeof code !== 'string') return 'CS01';
  const upper = code.trim().toUpperCase();
  return TENANT_CONFIGS[upper] ? upper : 'CS01';
}

export function checkTenantStorageHealth(tenantCode) {
  const code = normalizeTenantCode(tenantCode);
  const dbPath = getTenantDbPath(code);
  const start = Date.now();
  let connected = false;
  let savedAt = null;
  try {
    if (existsSync(dbPath)) {
      const db = openDatabase(dbPath, { readOnly: true });
      try {
        const row = db.prepare('SELECT saved_at FROM app_state WHERE id = 1').get();
        savedAt = row?.saved_at || null;
        connected = true;
      } finally {
        db.close();
      }
    } else {
      connected = true;
    }
  } catch (err) {
    console.error(`[SQLite status check ${code}]:`, err?.message || err);
    connected = false;
  }
  return {
    connected,
    savedAt,
    latencyMs: Date.now() - start,
    storagePath: TENANT_CONFIGS[code]?.dbPath || `.runtime-data/tenants/${code}.sqlite`
  };
}

export async function getStoreForTenant(tenantCode) {
  const code = normalizeTenantCode(tenantCode);

  if (code === 'ADMIN') {
    if (tenantStores.has('ADMIN')) {
      return tenantStores.get('ADMIN');
    }
    const adminDbPath = getTenantDbPath('ADMIN');
    mkdirSync(resolve(process.cwd(), '.runtime-data', 'tenants'), { recursive: true });
    const isNewAdminDb = !existsSync(adminDbPath);
    const adminStore = new PosDocumentsStore({
      seedDocuments: [],
      runtimeFilePath: adminDbPath,
      disableDefaultSeeds: true
    });
    if (isNewAdminDb) {
      adminStore.customers = [];
      adminStore.products = [];
      adminStore.suppliers = [];
      adminStore.returnableInvoices = [];
      adminStore.completedSalesInvoices = [];
      adminStore.purchaseReturnOrders = [];
      adminStore.documents = new Map();
      adminStore.purchaseDocuments = new Map();
      adminStore.customerDebtEntries = [];
      adminStore.supplierDebtEntries = [];
      adminStore.inventorySnapshots = new Map();
      adminStore.inventoryMovements = [];
      adminStore.staff = [];
      adminStore.ownerTokenVersion = 1;
      adminStore.persist();
    }
    adminStore.tenantCode = 'ADMIN';
    adminStore.tenantName = 'ADMIN';
    syncTokenVersionsFromStore(adminStore, 'ADMIN');
    tenantStores.set('ADMIN', adminStore);
    return adminStore;
  }

  if (tenantStores.has(code)) {
    return tenantStores.get(code);
  }

  if (loadingPromises.has(code)) {
    return loadingPromises.get(code);
  }

  const loadPromise = (async () => {
    try {
      const localTenantPath = getTenantDbPath(code);
      mkdirSync(resolve(process.cwd(), '.runtime-data', 'tenants'), { recursive: true });

      const store = new PosDocumentsStore({
        runtimeFilePath: localTenantPath
      });

      store.tenantCode = code;
      store.tenantName = TENANT_CONFIGS[code]?.name || code;

      const changed = ensureTenantStaff(store, code);
      syncTokenVersionsFromStore(store, code);
      if (changed) {
        store.persist();
      }

      tenantStores.set(code, store);
      return store;
    } finally {
      loadingPromises.delete(code);
    }
  })();

  loadingPromises.set(code, loadPromise);
  return loadPromise;
}

export async function reloadTenantFromStorage(tenantCode) {
  const code = normalizeTenantCode(tenantCode);
  tenantStores.delete(code);
  return getStoreForTenant(code);
}

export function getCurrentTenantStore(fallbackStore) {
  const contextStore = tenantAsyncLocalStorage.getStore();
  if (contextStore) {
    return contextStore;
  }
  return fallbackStore || tenantStores.get('CS01');
}

/**
 * MultiTenant proxy for PosDocumentsStore.
 * Resolves properties and methods dynamically based on the active AsyncLocalStorage context.
 */
export function createMultiTenantStoreProxy(defaultStore) {
  return new Proxy({}, {
    get(_target, prop) {
      const active = getCurrentTenantStore(defaultStore);
      const val = active[prop];
      return typeof val === 'function' ? val.bind(active) : val;
    },
    set(_target, prop, value) {
      const active = getCurrentTenantStore(defaultStore);
      active[prop] = value;
      return true;
    }
  });
}

/**
 * Ensures a tenant store has designated admin and cashier staff records.
 */
export function ensureTenantStaff(store, tenantCode) {
  const code = normalizeTenantCode(tenantCode);
  if (!store || !Array.isArray(store.staff)) return false;

  const isProd = process.env.NODE_ENV === 'production';
  const tenantDisplayName = getTenantName(code);
  const hashIfPresent = (secret) => (secret ? hashSecret(secret) : '');

  const buildStoreAccounts = () => {
    if (code === 'CS01') {
      return {
        defaultAdmin: {
          id: 'staff-cs01-admin',
          code: 'admin_cs01',
          name: `Quản trị viên (${tenantDisplayName})`,
          role: 'admin',
          department: 'Quản lý',
          storeCode: 'CS01',
          phone: process.env.CS01_ADMIN_PHONE || '0901000101',
          status: 'active',
          password: hashIfPresent(process.env.CS01_ADMIN_PASSWORD || (isProd ? '' : 'demo_cs01_pass')),
          pin: hashIfPresent(process.env.CS01_ADMIN_PIN || (isProd ? '' : '6868')),
          createdAt: '2026-04-24T08:00:00.000Z'
        },
        defaultCashier: {
          id: 'staff-cs01-cashier',
          code: 'cashier_cs01',
          name: `Thu ngân (${tenantDisplayName})`,
          role: 'cashier',
          department: 'Bán hàng',
          storeCode: 'CS01',
          phone: process.env.CS01_CASHIER_PHONE || '0901000102',
          status: 'active',
          password: hashIfPresent(process.env.CS01_CASHIER_PASSWORD || (isProd ? '' : 'demo_cs01_pass')),
          pin: hashIfPresent(process.env.CS01_CASHIER_PIN || (isProd ? '' : '1111')),
          createdAt: '2026-04-24T08:05:00.000Z'
        }
      };
    }

    if (code === 'CS02') {
      return {
        defaultAdmin: {
          id: 'staff-cs02-admin',
          code: 'admin_cs02',
          name: `Quản trị viên (${tenantDisplayName})`,
          role: 'admin',
          department: 'Quản lý',
          storeCode: 'CS02',
          phone: process.env.CS02_ADMIN_PHONE || '0902000201',
          status: 'active',
          password: hashIfPresent(process.env.CS02_ADMIN_PASSWORD || (isProd ? '' : 'demo_cs02_pass')),
          pin: hashIfPresent(process.env.CS02_ADMIN_PIN || (isProd ? '' : '8686')),
          createdAt: '2026-04-24T08:00:00.000Z'
        },
        defaultCashier: {
          id: 'staff-cs02-cashier',
          code: 'cashier_cs02',
          name: `Thu ngân (${tenantDisplayName})`,
          role: 'cashier',
          department: 'Bán hàng',
          storeCode: 'CS02',
          phone: process.env.CS02_CASHIER_PHONE || '0902000202',
          status: 'active',
          password: hashIfPresent(process.env.CS02_CASHIER_PASSWORD || (isProd ? '' : 'demo_cs02_pass')),
          pin: hashIfPresent(process.env.CS02_CASHIER_PIN || (isProd ? '' : '2222')),
          createdAt: '2026-04-24T08:05:00.000Z'
        }
      };
    }

    const lower = code.toLowerCase();
    const adminUser = String(process.env[`TENANT_${code}_ADMIN_USER`] || `admin_${lower}`).trim().toLowerCase();
    const cashierUser = String(process.env[`TENANT_${code}_CASHIER_USER`] || `cashier_${lower}`).trim().toLowerCase();
    const adminRawPass = String(process.env[`TENANT_${code}_ADMIN_PASSWORD`] || process.env[`${code}_ADMIN_PASSWORD`] || '').trim();
    const adminRawPin = String(process.env[`TENANT_${code}_ADMIN_PIN`] || process.env[`${code}_ADMIN_PIN`] || '').trim();
    const cashierRawPass = String(process.env[`TENANT_${code}_CASHIER_PASSWORD`] || process.env[`${code}_CASHIER_PASSWORD`] || '').trim();
    const cashierRawPin = String(process.env[`TENANT_${code}_CASHIER_PIN`] || process.env[`${code}_CASHIER_PIN`] || '').trim();

    return {
      defaultAdmin: {
        id: `staff-${lower}-admin`,
        code: adminUser,
        name: `Quản trị viên (${tenantDisplayName})`,
        role: 'admin',
        department: 'Quản lý',
        storeCode: code,
        phone: process.env[`TENANT_${code}_ADMIN_PHONE`] || '',
        status: 'active',
        password: hashIfPresent(adminRawPass),
        pin: hashIfPresent(adminRawPin),
        createdAt: '2026-04-24T08:00:00.000Z'
      },
      defaultCashier: {
        id: `staff-${lower}-cashier`,
        code: cashierUser,
        name: `Thu ngân (${tenantDisplayName})`,
        role: 'cashier',
        department: 'Bán hàng',
        storeCode: code,
        phone: process.env[`TENANT_${code}_CASHIER_PHONE`] || '',
        status: 'active',
        password: hashIfPresent(cashierRawPass),
        pin: hashIfPresent(cashierRawPin),
        createdAt: '2026-04-24T08:05:00.000Z'
      }
    };
  };

  const { defaultAdmin, defaultCashier } = buildStoreAccounts();
  let changed = false;

  const initialCount = store.staff.length;
  store.staff = store.staff.filter((s) => {
    const sCode = String(s?.code || '').trim().toLowerCase();
    const belongsToCs01 =
      sCode === 'admin_cs01' ||
      sCode === 'cashier_cs01' ||
      s?.id === 'staff-001' ||
      s?.id === 'staff-002' ||
      s?.id === 'staff-cs01-admin' ||
      s?.id === 'staff-cs01-cashier';
    const belongsToCs02 =
      sCode === 'admin_cs02' ||
      sCode === 'cashier_cs02' ||
      s?.id === 'staff-cs02-admin' ||
      s?.id === 'staff-cs02-cashier';
    if (code !== 'CS01' && belongsToCs01) return false;
    if (code !== 'CS02' && belongsToCs02) return false;
    return true;
  });
  if (store.staff.length !== initialCount) {
    changed = true;
  }

  const isAdmin = (s) =>
    s.role === 'admin' ||
    s.id === 'staff-default' ||
    s.code === defaultAdmin.code ||
    s.id === defaultAdmin.id;

  const isCashier = (s) =>
    s.role === 'cashier' ||
    s.code === defaultCashier.code ||
    s.id === defaultCashier.id;

  const adminIndex = store.staff.findIndex(isAdmin);
  if (adminIndex >= 0) {
    const curr = store.staff[adminIndex];
    const isSameFacilityRecord =
      String(curr.code || '').toLowerCase() === defaultAdmin.code.toLowerCase() ||
      curr.id === defaultAdmin.id ||
      (code === 'CS01' && curr.id === 'staff-001');
    const currPass = curr.password ? (isHashedSecret(curr.password) ? curr.password : hashSecret(curr.password)) : '';
    const currPin = curr.pin ? (isHashedSecret(curr.pin) ? curr.pin : hashSecret(curr.pin)) : '';
    const nextPassword = isSameFacilityRecord && currPass ? currPass : defaultAdmin.password;
    const nextPin = isSameFacilityRecord && currPin ? currPin : defaultAdmin.pin;
    if (
      curr.code !== defaultAdmin.code ||
      curr.name !== defaultAdmin.name ||
      curr.storeCode !== code ||
      curr.password !== nextPassword ||
      curr.pin !== nextPin
    ) {
      store.staff[adminIndex] = {
        ...curr,
        ...defaultAdmin,
        tokenVersion: curr.tokenVersion || 1,
        password: nextPassword,
        pin: nextPin,
        phone: curr.phone || defaultAdmin.phone,
        status: curr.status || 'active'
      };
      changed = true;
    }
  } else {
    store.staff.unshift({ ...defaultAdmin, tokenVersion: 1 });
    changed = true;
  }

  const cashierIndex = store.staff.findIndex(isCashier);
  if (cashierIndex >= 0) {
    const curr = store.staff[cashierIndex];
    const isSameFacilityRecord =
      String(curr.code || '').toLowerCase() === defaultCashier.code.toLowerCase() ||
      curr.id === defaultCashier.id ||
      (code === 'CS01' && curr.id === 'staff-002');
    const currPass = curr.password ? (isHashedSecret(curr.password) ? curr.password : hashSecret(curr.password)) : '';
    const currPin = curr.pin ? (isHashedSecret(curr.pin) ? curr.pin : hashSecret(curr.pin)) : '';
    const nextPassword = isSameFacilityRecord && currPass ? currPass : defaultCashier.password;
    const nextPin = isSameFacilityRecord && currPin ? currPin : defaultCashier.pin;
    if (
      curr.code !== defaultCashier.code ||
      curr.name !== defaultCashier.name ||
      curr.storeCode !== code ||
      curr.password !== nextPassword ||
      curr.pin !== nextPin
    ) {
      store.staff[cashierIndex] = {
        ...curr,
        ...defaultCashier,
        tokenVersion: curr.tokenVersion || 1,
        password: nextPassword,
        pin: nextPin,
        phone: curr.phone || defaultCashier.phone,
        status: curr.status || 'active'
      };
      changed = true;
    }
  } else {
    store.staff.push({ ...defaultCashier, tokenVersion: 1 });
    changed = true;
  }

  store.staff.sort((a, b) => {
    const aIsAdmin = a.role === 'admin' || a.code === defaultAdmin.code;
    const bIsAdmin = b.role === 'admin' || b.code === defaultAdmin.code;
    if (aIsAdmin && !bIsAdmin) return -1;
    if (!aIsAdmin && bIsAdmin) return 1;

    const aIsCashier = a.role === 'cashier' || a.code === defaultCashier.code;
    const bIsCashier = b.role === 'cashier' || b.code === defaultCashier.code;
    if (aIsCashier && !bIsCashier) return -1;
    if (!aIsCashier && bIsCashier) return 1;

    return 0;
  });

  return changed;
}
