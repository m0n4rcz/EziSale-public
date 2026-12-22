/**
 * posCache.ts - IndexedDB Stale-While-Revalidate caching layer for EziSALE.
 * Provides instant startup/refresh hydration and strict tenant isolation (CS01 vs CS02).
 */

import type {
  Customer,
  Product,
  ReturnInvoice,
  SalesInvoiceState,
  StaffMember,
  Supplier,
  Warehouse,
  InventoryCheckState,
  BusinessOrderState,
  PurchaseDocumentState,
  PurchaseReturnState
} from '../../types/sales';
import type { DashboardSummary } from '../../pages/DashboardPage';
import type { ReportSummary } from '../../pages/ReportsPage';
import type { CashbookEntry } from '../../pages/CashbookPage';

const DB_NAME = 'ezisale_pos_cache_v2';
const DB_VERSION = 2;
const STORE_NAME = 'datasets';
const ETAG_STORE_NAME = 'http_etag_cache';

export type CachedDatasetMap = {
  products: Product[];
  customers: Customer[];
  salesInvoices: Record<string, SalesInvoiceState>;
  returnOrders: Record<string, SalesInvoiceState>;
  returnInvoices: ReturnInvoice[];
  suppliers: Supplier[];
  staff: StaffMember[];
  warehouses: Warehouse[];
  inventoryChecks: InventoryCheckState[];
  businessOrders: BusinessOrderState[];
  purchaseDocuments: PurchaseDocumentState[];
  purchaseReturns: PurchaseReturnState[];
  dashboardSummary: DashboardSummary | null;
  reportSummary: ReportSummary | null;
  cashbookEntries: CashbookEntry[];
};

export type CachedRecord<T = unknown> = {
  id: string; // `${storeCode}:${key}`
  storeCode: string;
  key: string;
  data: T;
  savedAt: number;
};

export type HttpEtagRecord<T = unknown> = {
  id: string; // `${storeCode}:${scopeKey}`
  storeCode: string;
  etag: string;
  data: T;
  savedAt: number;
};

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memoryCache = new Map<string, unknown>();
const etagMemoryCache = new Map<string, { etag: string; data: unknown }>();

function isIndexedDBAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) {
    return Promise.resolve(null);
  }

  try {
    if (typeof window !== 'undefined' && window.indexedDB && !window.sessionStorage.getItem('__v1_cache_purged__')) {
      window.indexedDB.deleteDatabase('ezisale_pos_cache_v1');
      window.sessionStorage.setItem('__v1_cache_purged__', 'true');
    }
  } catch {}

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(ETAG_STORE_NAME)) {
          db.createObjectStore(ETAG_STORE_NAME, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = (e) => {
        console.warn('[posCache] Failed to open IndexedDB, falling back to in-memory cache:', e);
        resolve(null);
      };
    } catch (err) {
      console.warn('[posCache] Exception opening IndexedDB:', err);
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getCacheItem<K extends keyof CachedDatasetMap>(
  storeCode: string,
  key: K
): Promise<CachedDatasetMap[K] | null> {
  const compositeKey = `${storeCode}:${String(key)}`;
  if (!isIndexedDBAvailable()) {
    return (memoryCache.get(compositeKey) as CachedDatasetMap[K]) ?? null;
  }

  try {
    const db = await openDatabase();
    if (!db) {
      return (memoryCache.get(compositeKey) as CachedDatasetMap[K]) ?? null;
    }

    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(compositeKey);

      req.onsuccess = () => {
        const record = req.result as CachedRecord<CachedDatasetMap[K]> | undefined;
        if (record && record.storeCode === storeCode && record.data !== undefined) {
          resolve(record.data);
        } else {
          resolve(null);
        }
      };

      req.onerror = () => {
        resolve((memoryCache.get(compositeKey) as CachedDatasetMap[K]) ?? null);
      };
    });
  } catch (err) {
    console.warn(`[posCache] Error reading ${compositeKey}:`, err);
    return (memoryCache.get(compositeKey) as CachedDatasetMap[K]) ?? null;
  }
}

export async function setCacheItem<K extends keyof CachedDatasetMap>(
  storeCode: string,
  key: K,
  data: CachedDatasetMap[K]
): Promise<void> {
  const compositeKey = `${storeCode}:${String(key)}`;
  memoryCache.set(compositeKey, data);

  if (!isIndexedDBAvailable()) return;

  try {
    const db = await openDatabase();
    if (!db) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedRecord<CachedDatasetMap[K]> = {
        id: compositeKey,
        storeCode,
        key: String(key),
        data,
        savedAt: Date.now()
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn(`[posCache] Error writing ${compositeKey}:`, err);
  }
}

export async function getFullStoreCache(storeCode: string): Promise<Partial<CachedDatasetMap> | null> {
  if (!storeCode) return null;

  try {
    const [
      products,
      customers,
      salesInvoices,
      returnOrders,
      returnInvoices,
      suppliers,
      staff,
      warehouses,
      inventoryChecks,
      businessOrders,
      purchaseDocuments,
      purchaseReturns,
      dashboardSummary,
      reportSummary,
      cashbookEntries
    ] = await Promise.all([
      getCacheItem(storeCode, 'products'),
      getCacheItem(storeCode, 'customers'),
      getCacheItem(storeCode, 'salesInvoices'),
      getCacheItem(storeCode, 'returnOrders'),
      getCacheItem(storeCode, 'returnInvoices'),
      getCacheItem(storeCode, 'suppliers'),
      getCacheItem(storeCode, 'staff'),
      getCacheItem(storeCode, 'warehouses'),
      getCacheItem(storeCode, 'inventoryChecks'),
      getCacheItem(storeCode, 'businessOrders'),
      getCacheItem(storeCode, 'purchaseDocuments'),
      getCacheItem(storeCode, 'purchaseReturns'),
      getCacheItem(storeCode, 'dashboardSummary'),
      getCacheItem(storeCode, 'reportSummary'),
      getCacheItem(storeCode, 'cashbookEntries')
    ]);

    const hasAnyCoreData = Boolean(
      (products && products.length > 0) ||
      (customers && customers.length > 0) ||
      (salesInvoices && Object.keys(salesInvoices).length > 0)
    );

    if (!hasAnyCoreData) {
      return null;
    }

    return {
      products: products ?? undefined,
      customers: customers ?? undefined,
      salesInvoices: salesInvoices ?? undefined,
      returnOrders: returnOrders ?? undefined,
      returnInvoices: returnInvoices ?? undefined,
      suppliers: suppliers ?? undefined,
      staff: staff ?? undefined,
      warehouses: warehouses ?? undefined,
      inventoryChecks: inventoryChecks ?? undefined,
      businessOrders: businessOrders ?? undefined,
      purchaseDocuments: purchaseDocuments ?? undefined,
      purchaseReturns: purchaseReturns ?? undefined,
      dashboardSummary: dashboardSummary ?? undefined,
      reportSummary: reportSummary ?? undefined,
      cashbookEntries: cashbookEntries ?? undefined
    };
  } catch (err) {
    console.warn(`[posCache] Error loading full cache for ${storeCode}:`, err);
    return null;
  }
}

export async function saveFullStoreCache(
  storeCode: string,
  state: Partial<CachedDatasetMap>
): Promise<void> {
  if (!storeCode || !state) return;

  for (const [key, val] of Object.entries(state)) {
    if (val !== undefined) {
      memoryCache.set(`${storeCode}:${key}`, val);
    }
  }

  if (!isIndexedDBAvailable()) return;

  try {
    const db = await openDatabase();
    if (!db) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();

      for (const [key, val] of Object.entries(state)) {
        if (val !== undefined) {
          const record: CachedRecord<unknown> = {
            id: `${storeCode}:${key}`,
            storeCode,
            key,
            data: val,
            savedAt: now
          };
          store.put(record);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn(`[posCache] Error in atomic saveFullStoreCache for ${storeCode}:`, err);
  }
}

export async function getHttpEtagEntry<T = unknown>(
  storeCode: string,
  scopeKey: string
): Promise<{ etag: string; data: T } | null> {
  if (!storeCode || !scopeKey) return null;
  const compositeKey = `${storeCode}:${scopeKey}`;
  const inMemory = etagMemoryCache.get(compositeKey);
  if (inMemory) {
    return inMemory as { etag: string; data: T };
  }

  if (!isIndexedDBAvailable()) {
    return null;
  }

  try {
    const db = await openDatabase();
    if (!db || !db.objectStoreNames.contains(ETAG_STORE_NAME)) {
      return null;
    }

    return await new Promise((resolve) => {
      const tx = db.transaction(ETAG_STORE_NAME, 'readonly');
      const store = tx.objectStore(ETAG_STORE_NAME);
      const req = store.get(compositeKey);

      req.onsuccess = () => {
        const record = req.result as HttpEtagRecord<T> | undefined;
        if (record && record.storeCode === storeCode && record.etag && record.data !== undefined) {
          const entry = { etag: record.etag, data: record.data };
          etagMemoryCache.set(compositeKey, entry);
          resolve(entry);
        } else {
          resolve(null);
        }
      };

      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setHttpEtagEntry<T = unknown>(
  storeCode: string,
  scopeKey: string,
  etag: string,
  data: T
): Promise<void> {
  if (!storeCode || !scopeKey || !etag) return;
  const compositeKey = `${storeCode}:${scopeKey}`;
  etagMemoryCache.set(compositeKey, { etag, data });

  if (!isIndexedDBAvailable()) return;

  try {
    const db = await openDatabase();
    if (!db || !db.objectStoreNames.contains(ETAG_STORE_NAME)) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ETAG_STORE_NAME, 'readwrite');
      const store = tx.objectStore(ETAG_STORE_NAME);
      const record: HttpEtagRecord<T> = {
        id: compositeKey,
        storeCode,
        etag,
        data,
        savedAt: Date.now()
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Non-fatal IndexedDB persistence error
  }
}

export async function clearStoreCache(storeCode: string): Promise<void> {
  if (!storeCode) return;

  for (const key of memoryCache.keys()) {
    if (key.startsWith(`${storeCode}:`)) {
      memoryCache.delete(key);
    }
  }
  for (const key of etagMemoryCache.keys()) {
    if (key.startsWith(`${storeCode}:`)) {
      etagMemoryCache.delete(key);
    }
  }

  if (!isIndexedDBAvailable()) return;

  try {
    const db = await openDatabase();
    if (!db) return;

    const storeNames = db.objectStoreNames.contains(ETAG_STORE_NAME)
      ? [STORE_NAME, ETAG_STORE_NAME]
      : [STORE_NAME];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite');

      for (const name of storeNames) {
        const store = tx.objectStore(name);
        const req = store.openCursor();
        req.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
          if (cursor) {
            if (cursor.value?.storeCode === storeCode) {
              cursor.delete();
            }
            cursor.continue();
          }
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn(`[posCache] Error clearing cache for ${storeCode}:`, err);
  }
}
