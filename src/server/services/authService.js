import '../loadEnv.js';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';

const isProductionEnv = process.env.NODE_ENV === 'production';
if (isProductionEnv && (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32)) {
  throw new Error('SECURITY_FATAL: JWT_SECRET environment variable must be set (>= 32 chars) in production.');
}
const JWT_SECRET = process.env.JWT_SECRET || 'ezisale_dev_only_jwt_secret_not_for_production_2026';
const TOKEN_EXPIRY = '24h';

const HASH_PREFIX = 'scrypt:';

export function isHashedSecret(secret) {
  return typeof secret === 'string' && secret.startsWith(HASH_PREFIX);
}

export function hashSecret(secret) {
  const plain = String(secret ?? '');
  if (!plain) return '';
  if (plain.startsWith(HASH_PREFIX)) return plain;
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, 64).toString('hex');
  return `${HASH_PREFIX}${salt}:${derived}`;
}

export function verifySecret(inputSecret, storedSecret) {
  const input = String(inputSecret ?? '');
  const stored = String(storedSecret ?? '');
  if (!input || !stored) return false;

  if (stored.startsWith(HASH_PREFIX)) {
    const rest = stored.slice(HASH_PREFIX.length);
    const sepIndex = rest.indexOf(':');
    if (sepIndex <= 0) return false;
    const salt = rest.slice(0, sepIndex);
    const expectedHex = rest.slice(sepIndex + 1);
    try {
      const derived = scryptSync(input, salt, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  // Constant-time comparison for legacy plaintext secrets during migration
  const inputBuf = Buffer.from(input, 'utf8');
  const storedBuf = Buffer.from(stored, 'utf8');
  if (inputBuf.length !== storedBuf.length) return false;
  return timingSafeEqual(inputBuf, storedBuf);
}

/**
 * Strip sensitive credentials (password, pin) before sending staff records to clients or exports.
 */
export function sanitizeStaffRecord(staff) {
  if (!staff || typeof staff !== 'object') return staff;
  const { password, pin, secondaryPin, ...safe } = staff;
  return safe;
}

/**
 * Predefined store accounts strictly segregated between CS01 and CS02.
 * Only 2 roles: 'admin' (Quản trị viên) and 'cashier' (Thu ngân).
 * Usernames and passwords are completely different across facilities.
 */
export const STORE_ACCOUNTS = {
  CS01: [
    {
      id: 'cs01-admin',
      code: 'admin_cs01',
      username: 'admin_cs01',
      name: 'Quản trị viên (Chi nhánh Trung tâm)',
      role: 'admin',
      password: process.env.CS01_ADMIN_PASSWORD || (isProductionEnv ? '' : 'demo_cs01_pass'),
      pin: process.env.CS01_ADMIN_PIN || (isProductionEnv ? '' : '6868'),
      storeCode: 'CS01',
      department: 'Quản lý',
      status: 'active'
    },
    {
      id: 'cs01-cashier',
      code: 'cashier_cs01',
      username: 'cashier_cs01',
      name: 'Thu ngân (Chi nhánh Trung tâm)',
      role: 'cashier',
      password: process.env.CS01_CASHIER_PASSWORD || (isProductionEnv ? '' : 'demo_cs01_pass'),
      pin: process.env.CS01_CASHIER_PIN || (isProductionEnv ? '' : '1111'),
      storeCode: 'CS01',
      department: 'Bán hàng',
      status: 'active'
    }
  ],
  CS02: [
    {
      id: 'cs02-admin',
      code: 'admin_cs02',
      username: 'admin_cs02',
      name: 'Quản trị viên (Chi nhánh Thủ Đức)',
      role: 'admin',
      password: process.env.CS02_ADMIN_PASSWORD || (isProductionEnv ? '' : 'demo_cs02_pass'),
      pin: process.env.CS02_ADMIN_PIN || (isProductionEnv ? '' : '8686'),
      storeCode: 'CS02',
      department: 'Quản lý',
      status: 'active'
    },
    {
      id: 'cs02-cashier',
      code: 'cashier_cs02',
      username: 'cashier_cs02',
      name: 'Thu ngân (Chi nhánh Thủ Đức)',
      role: 'cashier',
      password: process.env.CS02_CASHIER_PASSWORD || (isProductionEnv ? '' : 'demo_cs02_pass'),
      pin: process.env.CS02_CASHIER_PIN || (isProductionEnv ? '' : '2222'),
      storeCode: 'CS02',
      department: 'Bán hàng',
      status: 'active'
    }
  ]
};

/**
 * System-level accounts (Owner / Ban Quản Trị Hệ Thống).
 * Independent of individual branch facilities.
 * Possesses exclusive system broadcast and administrative authority.
 */
export const SYSTEM_ACCOUNTS = [
  {
    id: 'system-owner',
    code: 'owner',
    username: 'owner',
    aliases: ['admin', 'hethong', 'quantri'],
    name: 'Ban Quản Trị Hệ Thống',
    role: 'owner',
    password: process.env.OWNER_PASSWORD || (isProductionEnv ? '' : 'demo_owner_pass'),
    pin: process.env.OWNER_PIN || (isProductionEnv ? '' : '9999'),
    storeCode: 'ADMIN',
    department: 'Ban Quản Trị',
    status: 'active'
  }
];

/**
 * Standard Retail Separation of Duties (SoD) Permissions Matrix.
 * Facilities (CS01, CS02) only have admin and cashier roles and CANNOT broadcast.
 * Only 'owner' (Ban Quản Trị Hệ Thống) has 'notification:broadcast' and 'notification:delete'.
 */
export const ROLE_PERMISSIONS = {
  owner: [
    'notification:broadcast',
    'notification:delete',
    'pos:sales',
    'pos:returns',
    'pos:cancel_draft',
    'pos:cancel_completed',
    'cashbook:read',
    'cashbook:write',
    'reports:read',
    'products:manage',
    'customers:manage',
    'purchases:manage',
    'staff:manage'
  ],
  admin: [
    'pos:sales',
    'pos:returns',
    'pos:cancel_draft',
    'pos:cancel_completed',
    'cashbook:read',
    'cashbook:write',
    'reports:read',
    'products:manage',
    'customers:manage',
    'purchases:manage',
    'staff:manage'
  ],
  cashier: [
    'pos:sales',
    'pos:returns',
    'pos:cancel_draft',
    'customers:read',
    'products:read'
  ]
};

// Track failed PIN attempts (lock PIN after 5 failures / 15m TTL) & password/owner attempts (lock after 10 failures / 15m)
const failedPinAttempts = new Map();
const failedLoginAttempts = new Map();
const failedIpLoginAttempts = new Map();
const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const IP_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const MAX_IP_FAILED_LOGIN_ATTEMPTS = 30;

export function extractClientIp(request) {
  const fwd = request?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  if (Array.isArray(fwd) && fwd.length > 0 && String(fwd[0]).trim()) {
    return String(fwd[0]).split(',')[0].trim();
  }
  return request?.socket?.remoteAddress || request?.connection?.remoteAddress || 'unknown';
}

export function isIpLoginRateLimited(ip) {
  if (!ip || ip === 'unknown') return false;
  const entry = failedIpLoginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.firstFailedAt > IP_RATE_LIMIT_WINDOW_MS) {
    failedIpLoginAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_IP_FAILED_LOGIN_ATTEMPTS;
}

export function recordIpLoginFailure(ip) {
  if (!ip || ip === 'unknown') return;
  const now = Date.now();
  // Prune expired entries occasionally to bound memory
  if (failedIpLoginAttempts.size > 500) {
    for (const [k, v] of failedIpLoginAttempts.entries()) {
      if (now - v.firstFailedAt > IP_RATE_LIMIT_WINDOW_MS) {
        failedIpLoginAttempts.delete(k);
      }
    }
  }
  const existing = failedIpLoginAttempts.get(ip);
  if (!existing || now - existing.firstFailedAt > IP_RATE_LIMIT_WINDOW_MS) {
    failedIpLoginAttempts.set(ip, { count: 1, firstFailedAt: now });
  } else {
    existing.count += 1;
  }
}

export function resetIpLoginFailures(ip) {
  if (ip) failedIpLoginAttempts.delete(ip);
}

export function resetAllIpRateLimitsForTest() {
  failedIpLoginAttempts.clear();
}

// JWT token version cache backed by persistent store.staff[].tokenVersion when store is supplied
const tokenVersions = new Map();

function getAccountKey(storeCode, username) {
  return `${String(storeCode || 'CS01').trim().toUpperCase()}:${String(username || '').trim().toLowerCase()}`;
}

function findStaffTokenRecord(targetStore, username) {
  if (!targetStore || !Array.isArray(targetStore.staff)) return null;
  const norm = String(username || '').trim().toLowerCase();
  if (!norm) return null;
  return (
    targetStore.staff.find(
      (s) =>
        s &&
        (String(s.username || '').trim().toLowerCase() === norm ||
          String(s.code || '').trim().toLowerCase() === norm)
    ) || null
  );
}

export function getTokenVersion(storeCode, username, targetStore = null) {
  const normalizedStore = String(storeCode || 'CS01').trim().toUpperCase();
  const key = getAccountKey(normalizedStore, username);
  let tv = tokenVersions.get(key) || 1;
  if (normalizedStore === 'ADMIN' && targetStore && typeof targetStore.ownerTokenVersion === 'number') {
    tv = Math.max(tv, targetStore.ownerTokenVersion);
  } else {
    const staffRec = findStaffTokenRecord(targetStore, username);
    if (staffRec && typeof staffRec.tokenVersion === 'number' && Number.isFinite(staffRec.tokenVersion)) {
      tv = Math.max(tv, staffRec.tokenVersion);
    }
  }
  if (tv > (tokenVersions.get(key) || 1)) {
    tokenVersions.set(key, tv);
  }
  return tv;
}

export function bumpTokenVersion(storeCode, username, targetStore = null) {
  const normalizedStore = String(storeCode || 'CS01').trim().toUpperCase();
  const key = getAccountKey(normalizedStore, username);
  const next = getTokenVersion(normalizedStore, username, targetStore) + 1;
  tokenVersions.set(key, next);
  if (targetStore) {
    if (normalizedStore === 'ADMIN') {
      targetStore.ownerTokenVersion = next;
    } else {
      const staffRec = findStaffTokenRecord(targetStore, username);
      if (staffRec) {
        staffRec.tokenVersion = next;
      }
    }
    if (typeof targetStore.persist === 'function') {
      try {
        targetStore.persist();
      } catch (err) {
        console.error('Failed to persist tokenVersion bump:', err);
      }
    }
  }
  return next;
}

export function resetTokenVersionsForTest() {
  tokenVersions.clear();
}

export function syncTokenVersionsFromStore(targetStore, storeCode) {
  if (!targetStore || !storeCode) return;
  const normalizedStore = String(storeCode).trim().toUpperCase();
  if (normalizedStore === 'ADMIN') {
    if (typeof targetStore.ownerTokenVersion === 'number' && Number.isFinite(targetStore.ownerTokenVersion)) {
      const ownerKey = getAccountKey('ADMIN', 'owner');
      const curr = tokenVersions.get(ownerKey) || 1;
      if (targetStore.ownerTokenVersion > curr) {
        tokenVersions.set(ownerKey, targetStore.ownerTokenVersion);
      }
    }
    return;
  }
  if (!Array.isArray(targetStore.staff)) return;
  for (const s of targetStore.staff) {
    if (!s || typeof s.tokenVersion !== 'number' || !Number.isFinite(s.tokenVersion)) continue;
    const uname = s.username || s.code;
    if (!uname) continue;
    const key = getAccountKey(normalizedStore, uname);
    const curr = tokenVersions.get(key) || 1;
    if (s.tokenVersion > curr) {
      tokenVersions.set(key, s.tokenVersion);
    }
  }
}

function getLoginFailureRecord(storeCode, username) {
  const key = getAccountKey(storeCode, username);
  const rec = failedLoginAttempts.get(key);
  if (!rec) return { count: 0, firstAt: 0 };
  if (Date.now() - rec.firstAt > LOGIN_LOCKOUT_WINDOW_MS) {
    failedLoginAttempts.delete(key);
    return { count: 0, firstAt: 0 };
  }
  return rec;
}

function recordFailedLoginAttempt(storeCode, username) {
  const key = getAccountKey(storeCode, username);
  const current = getLoginFailureRecord(storeCode, username);
  const next = {
    count: current.count + 1,
    firstAt: current.firstAt || Date.now()
  };
  failedLoginAttempts.set(key, next);
  return next.count;
}

function resetFailedLoginAttempts(storeCode, username) {
  failedLoginAttempts.delete(getAccountKey(storeCode, username));
}

export function isEasilyGuessedPin(pin) {
  if (!pin || typeof pin !== 'string') return false;
  const p = pin.trim();
  if (p.length < 4 || p.length > 6) return false;
  // All identical digits (e.g. 0000, 1111, 2222)
  if (/^(\d)\1+$/.test(p)) return true;
  // Sequential ascending or descending (e.g. 1234, 4321, 123456)
  const sequentialAsc = '0123456789';
  const sequentialDesc = '9876543210';
  if (sequentialAsc.includes(p) || sequentialDesc.includes(p)) return true;
  const blacklisted = ['1234', '4321', '0000', '12345', '123456', '654321'];
  return blacklisted.includes(p);
}

function getPinFailureRecord(storeCode, username) {
  const key = getAccountKey(storeCode, username);
  const rec = failedPinAttempts.get(key);
  if (!rec) return { count: 0, firstAt: 0 };
  if (typeof rec === 'number') return { count: rec, firstAt: Date.now() };
  if (Date.now() - rec.firstAt > LOGIN_LOCKOUT_WINDOW_MS) {
    failedPinAttempts.delete(key);
    return { count: 0, firstAt: 0 };
  }
  return rec;
}

export function recordFailedPinAttempt(storeCode, username) {
  const key = getAccountKey(storeCode, username);
  const current = getPinFailureRecord(storeCode, username);
  const next = {
    count: current.count + 1,
    firstAt: current.firstAt || Date.now()
  };
  failedPinAttempts.set(key, next);
  return next.count;
}

export function resetFailedPinAttempts(storeCode, username) {
  failedPinAttempts.delete(getAccountKey(storeCode, username));
}

export function clearAllFailedPinAttempts() {
  failedPinAttempts.clear();
  failedLoginAttempts.clear();
}

export function getFailedPinAttempts(storeCode, username) {
  return getPinFailureRecord(storeCode, username).count;
}

const OBSOLETE_STORE_ALIASES = new Set([
  'cs01_admin',
  'cs02_admin'
]);

function isUsernameOwnedByOtherStore(normalizedUser, normalizedStore) {
  for (const [code, accounts] of Object.entries(STORE_ACCOUNTS)) {
    if (code === normalizedStore) continue;
    if (accounts.some((acc) => acc.username.toLowerCase() === normalizedUser)) {
      return true;
    }
  }
  // Also protect dynamic branch default usernames (admin_csXX / cashier_csXX / thungan_csXX) from leaking cross-store
  const branchMatch = normalizedUser.match(/^(?:admin|cashier|thungan)_(cs\d{2,3})$/i);
  if (branchMatch && branchMatch[1].toUpperCase() !== normalizedStore) {
    return true;
  }
  return false;
}

function getDynamicEnvAccount(normalizedStore, normalizedUser) {
  if (normalizedStore === 'ADMIN') return null;
  const envAdminUser = String(process.env[`TENANT_${normalizedStore}_ADMIN_USER`] || `admin_${normalizedStore.toLowerCase()}`).trim().toLowerCase();
  const envAdminPass = String(process.env[`TENANT_${normalizedStore}_ADMIN_PASSWORD`] || process.env[`${normalizedStore}_ADMIN_PASSWORD`] || '').trim();
  const envCashierUser = String(process.env[`TENANT_${normalizedStore}_CASHIER_USER`] || `cashier_${normalizedStore.toLowerCase()}`).trim().toLowerCase();
  const envCashierPass = String(process.env[`TENANT_${normalizedStore}_CASHIER_PASSWORD`] || process.env[`${normalizedStore}_CASHIER_PASSWORD`] || '').trim();
  const storeLabel = process.env[`TENANT_${normalizedStore}_NAME`] || normalizedStore;

  if (normalizedUser === envAdminUser) {
    return {
      id: `staff-${normalizedStore.toLowerCase()}-admin`,
      code: envAdminUser,
      username: envAdminUser,
      name: `Quản trị viên (${storeLabel})`,
      role: 'admin',
      password: envAdminPass,
      pin: String(process.env[`TENANT_${normalizedStore}_ADMIN_PIN`] || process.env[`${normalizedStore}_ADMIN_PIN`] || '').trim(),
      storeCode: normalizedStore
    };
  }
  if (normalizedUser === envCashierUser) {
    return {
      id: `staff-${normalizedStore.toLowerCase()}-cashier`,
      code: envCashierUser,
      username: envCashierUser,
      name: `Thu ngân (${storeLabel})`,
      role: 'cashier',
      password: envCashierPass,
      pin: String(process.env[`TENANT_${normalizedStore}_CASHIER_PIN`] || process.env[`${normalizedStore}_CASHIER_PIN`] || '').trim(),
      storeCode: normalizedStore
    };
  }
  return null;
}

/**
 * Verify username and password/PIN against store credentials.
 * Strictly 1 canonical username, 1 password, 1 PIN per account.
 * No aliases, no duplicate logins, no fallback secrets.
 */
export function verifyStoreCredentials(storeCode, inputUsername, inputSecret, targetStore = null) {
  if (!inputUsername) return null;
  const normalizedUser = inputUsername.trim().toLowerCase();
  const trimmedSecret = String(inputSecret || '').trim();
  if (!trimmedSecret) return null;

  // 0. Match system-level accounts (Owner / Ban Quản Trị Hệ Thống)
  const systemAcc = SYSTEM_ACCOUNTS.find(
    (acc) =>
      acc.username.toLowerCase() === normalizedUser ||
      (Array.isArray(acc.aliases) && acc.aliases.includes(normalizedUser))
  );
  if (systemAcc) {
    if (getLoginFailureRecord('ADMIN', systemAcc.username).count >= MAX_LOGIN_ATTEMPTS) {
      return {
        locked: true,
        message: 'Tài khoản quản trị hệ thống tạm khóa do nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
      };
    }

    const isSecretValid =
      (systemAcc.password && verifySecret(trimmedSecret, systemAcc.password)) ||
      (systemAcc.pin && verifySecret(trimmedSecret, systemAcc.pin));

    if (isSecretValid) {
      resetFailedLoginAttempts('ADMIN', systemAcc.username);
      return {
        id: systemAcc.id,
        code: systemAcc.code,
        username: systemAcc.username,
        name: systemAcc.name,
        role: systemAcc.role,
        storeCode: 'ADMIN'
      };
    }
    recordFailedLoginAttempt('ADMIN', systemAcc.username);
    return null;
  }

  if (!storeCode) return null;
  const normalizedStore = String(storeCode).trim().toUpperCase();

  if (getLoginFailureRecord(normalizedStore, normalizedUser).count >= MAX_LOGIN_ATTEMPTS) {
    return {
      locked: true,
      message: 'Tài khoản tạm khóa do nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
    };
  }

  // 1. Match predefined store account OR env-provisioned / dynamic store staff (supports CS03, CS04, ...)
  const storeAccounts = STORE_ACCOUNTS[normalizedStore] || [];
  let foundAccount = storeAccounts.find(
    (acc) => acc.username.toLowerCase() === normalizedUser
  );

  // Guard against obsolete aliases or accounts exclusively owned by another facility
  if (!foundAccount && (OBSOLETE_STORE_ALIASES.has(normalizedUser) || isUsernameOwnedByOtherStore(normalizedUser, normalizedStore))) {
    return null;
  }

  // Support env-configured credentials for dynamic branches (CS03, CS04, ...)
  if (!foundAccount) {
    const dynAcc = getDynamicEnvAccount(normalizedStore, normalizedUser);
    if (dynAcc && (dynAcc.password || dynAcc.pin || (targetStore && Array.isArray(targetStore.staff) && targetStore.staff.some((s) => String(s.code || '').trim().toLowerCase() === normalizedUser)))) {
      foundAccount = dynAcc;
    }
  }

  // Fallback to active staff records stored in targetStore.staff (for CS03+ or custom staff accounts)
  if (!foundAccount && targetStore && Array.isArray(targetStore.staff)) {
    const staffRecord = targetStore.staff.find(
      (s) =>
        s &&
        s.status !== 'inactive' &&
        (!s.storeCode || String(s.storeCode).trim().toUpperCase() === normalizedStore) &&
        (String(s.code || '').trim().toLowerCase() === normalizedUser ||
          String(s.username || '').trim().toLowerCase() === normalizedUser)
    );
    if (staffRecord && (staffRecord.password || staffRecord.pin)) {
      foundAccount = {
        id: staffRecord.id || `${normalizedStore.toLowerCase()}-${normalizedUser}`,
        code: staffRecord.code || normalizedUser,
        username: staffRecord.username || staffRecord.code || normalizedUser,
        name: staffRecord.name || normalizedUser,
        role: staffRecord.role === 'admin' ? 'admin' : 'cashier',
        password: staffRecord.password || '',
        pin: staffRecord.pin || '',
        storeCode: normalizedStore
      };
    }
  }

  if (!foundAccount) {
    return null;
  }

  const lockoutUserKey = foundAccount.username.trim().toLowerCase();
  if (
    lockoutUserKey !== normalizedUser &&
    getLoginFailureRecord(normalizedStore, lockoutUserKey).count >= MAX_LOGIN_ATTEMPTS
  ) {
    return {
      locked: true,
      message: 'Tài khoản tạm khóa do nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
    };
  }

  let activePassword = foundAccount.password;
  let activePin = foundAccount.pin;

  // 2. Check if targetStore.staff has an updated password/pin for this canonical user
  if (targetStore && Array.isArray(targetStore.staff)) {
    const staffMatch = targetStore.staff.find(
      (s) =>
        s &&
        (String(s.username || '').trim().toLowerCase() === lockoutUserKey ||
          String(s.code || '').trim().toLowerCase() === lockoutUserKey)
    );
    if (staffMatch) {
      if (staffMatch.password) activePassword = staffMatch.password;
      if (staffMatch.pin) activePin = staffMatch.pin;
    }
  }

  // Check password first so password login always unlocks even after 5 failed PIN attempts
  if (activePassword && verifySecret(trimmedSecret, activePassword)) {
    resetFailedPinAttempts(normalizedStore, lockoutUserKey);
    resetFailedPinAttempts(normalizedStore, normalizedUser);
    resetFailedLoginAttempts(normalizedStore, lockoutUserKey);
    resetFailedLoginAttempts(normalizedStore, normalizedUser);
    return {
      id: foundAccount.id,
      code: foundAccount.code,
      username: foundAccount.username,
      name: foundAccount.name,
      role: foundAccount.role,
      storeCode: normalizedStore
    };
  }

  // Enforce PIN lockout BEFORE verifying activePin for PIN-like inputs so correct vs wrong PIN produces no 403/401 oracle
  const pinLocked = getFailedPinAttempts(normalizedStore, lockoutUserKey) >= 5;
  if (pinLocked && /^\d{4,6}$/.test(trimmedSecret)) {
    return {
      locked: true,
      message: 'Bạn đã nhập sai mã PIN quá 5 lần. Vui lòng đăng nhập bằng mật khẩu.'
    };
  }

  if (activePin && verifySecret(trimmedSecret, activePin)) {
    if (pinLocked) {
      return {
        locked: true,
        message: 'Bạn đã nhập sai mã PIN quá 5 lần. Vui lòng đăng nhập bằng mật khẩu.'
      };
    }
    resetFailedPinAttempts(normalizedStore, lockoutUserKey);
    resetFailedPinAttempts(normalizedStore, normalizedUser);
    resetFailedLoginAttempts(normalizedStore, lockoutUserKey);
    resetFailedLoginAttempts(normalizedStore, normalizedUser);
    return {
      id: foundAccount.id,
      code: foundAccount.code,
      username: foundAccount.username,
      name: foundAccount.name,
      role: foundAccount.role,
      storeCode: normalizedStore
    };
  }

  // If secret looks like a PIN attempt, record PIN failure; always record login failure for brute-force protection
  if (/^\d{4,6}$/.test(trimmedSecret)) {
    recordFailedPinAttempt(normalizedStore, lockoutUserKey);
  }
  recordFailedLoginAttempt(normalizedStore, lockoutUserKey);
  if (lockoutUserKey !== normalizedUser) {
    recordFailedLoginAttempt(normalizedStore, normalizedUser);
  }

  return null;
}

/**
 * Generate cryptographically signed JWT token containing user and facility claims.
 */
export function generateAuthToken(user, storeCode, targetStore = null) {
  const effectiveStore = (user?.role === 'owner' || user?.code === 'owner' || user?.username === 'owner')
    ? 'ADMIN'
    : (storeCode || user?.storeCode || 'CS01');
  const normalizedStore = String(effectiveStore).trim().toUpperCase();
  const payload = {
    sub: user.id,
    code: user.code,
    username: user.username,
    name: user.name,
    role: user.role,
    storeCode: normalizedStore,
    tv: getTokenVersion(normalizedStore, user.username || user.code, targetStore)
  };

  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
}

/**
 * Verify and decode JWT token, enforcing tokenVersion revocation (both cache & persistent store).
 */
export function verifyAuthToken(token, targetStore = null) {
  if (!token || typeof token !== 'string') return null;

  try {
    const cleaned = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    const decoded = jwt.verify(cleaned, JWT_SECRET, { algorithms: ['HS256'] });
    const currentTv = getTokenVersion(decoded?.storeCode, decoded?.username || decoded?.code, targetStore);
    const tokenTv = typeof decoded?.tv === 'number' ? decoded.tv : 1;
    if (tokenTv < currentTv) {
      return null;
    }
    return decoded;
  } catch (err) {
    return null;
  }
}

/**
 * Check if a role possesses a specific permission.
 */
export function hasPermission(role, permission) {
  const list = ROLE_PERMISSIONS[role] || [];
  return list.includes(permission);
}

/**
 * Update admin credentials for a specific store.
 */
export function updateStoreAdminPassword(storeCode, username, oldPassword, newPassword, newPin = null, targetStore = null) {
  if (!storeCode || !username) {
    return { ok: false, error: 'MISSING_FIELDS', message: 'Thông tin tài khoản không hợp lệ.' };
  }

  const trimmedOld = String(oldPassword || '').trim();
  const trimmedNew = String(newPassword || '').trim();
  const trimmedPin = newPin ? String(newPin).trim() : null;

  if (!trimmedOld) {
    return { ok: false, error: 'MISSING_OLD_PASSWORD', message: 'Vui lòng nhập mật khẩu hiện tại.' };
  }
  if (!trimmedNew && !trimmedPin) {
    return { ok: false, error: 'MISSING_NEW_PASSWORD', message: 'Vui lòng nhập mật khẩu mới hoặc mã PIN.' };
  }
  if (trimmedNew && trimmedNew.length < 6) {
    return { ok: false, error: 'WEAK_PASSWORD', message: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
  }
  if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
    return { ok: false, error: 'INVALID_PIN', message: 'Mã PIN phải từ 4 đến 6 chữ số.' };
  }
  if (trimmedPin && isEasilyGuessedPin(trimmedPin)) {
    return { ok: false, error: 'EASILY_GUESSED_PIN', message: 'Mã PIN quá đơn giản (không dùng dãy số liên tiếp hoặc lặp số).' };
  }

  const normalizedStore = String(storeCode).trim().toUpperCase();
  const normalizedUser = username.trim().toLowerCase();

  // 1. Look in predefined store accounts, dynamic env account, OR targetStore.staff (CS01, CS02, CS03+)
  const storeAccounts = STORE_ACCOUNTS[normalizedStore] || [];
  let found = storeAccounts.find(
    (acc) => acc.role === 'admin' && acc.username.toLowerCase() === normalizedUser
  );

  if (!found) {
    const dynAcc = getDynamicEnvAccount(normalizedStore, normalizedUser);
    if (dynAcc && dynAcc.role === 'admin') {
      found = dynAcc;
    }
  }

  let staffMember = targetStore && Array.isArray(targetStore.staff)
    ? targetStore.staff.find(
        (s) =>
          s &&
          s.role === 'admin' &&
          (String(s.username || '').trim().toLowerCase() === (found?.username?.toLowerCase() || normalizedUser) ||
            String(s.code || '').trim().toLowerCase() === (found?.username?.toLowerCase() || normalizedUser))
      )
    : null;

  if (!found && staffMember) {
    found = {
      id: staffMember.id || `staff-${normalizedStore.toLowerCase()}-admin`,
      code: staffMember.code || normalizedUser,
      username: staffMember.username || staffMember.code || normalizedUser,
      name: staffMember.name || normalizedUser,
      role: 'admin',
      password: staffMember.password || '',
      pin: staffMember.pin || '',
      storeCode: normalizedStore
    };
  }

  if (found) {
    const currentPassword = staffMember?.password || found.password;
    const currentPin = staffMember?.pin || found.pin;

    const isOldValid =
      verifySecret(trimmedOld, currentPassword) ||
      verifySecret(trimmedOld, currentPin);
    if (!isOldValid) {
      return { ok: false, error: 'INVALID_CURRENT_PASSWORD', message: 'Mật khẩu hiện tại không chính xác.' };
    }

    const hashedNewPassword = trimmedNew ? hashSecret(trimmedNew) : null;
    const hashedNewPin = trimmedPin ? hashSecret(trimmedPin) : null;

    if (hashedNewPassword) {
      found.password = hashedNewPassword;
    }
    if (hashedNewPin) {
      found.pin = hashedNewPin;
    }

    if (staffMember) {
      if (hashedNewPassword) staffMember.password = hashedNewPassword;
      if (hashedNewPin) staffMember.pin = hashedNewPin;
    } else if (targetStore && Array.isArray(targetStore.staff)) {
      staffMember = {
        id: found.id,
        code: found.code,
        username: found.username,
        name: found.name,
        role: 'admin',
        department: 'Quản lý',
        status: 'active',
        password: hashedNewPassword || currentPassword,
        pin: hashedNewPin || currentPin,
        storeCode: normalizedStore,
        createdAt: new Date().toISOString()
      };
      targetStore.staff.unshift(staffMember);
    }

    bumpTokenVersion(normalizedStore, found.username || normalizedUser, targetStore);

    if (targetStore && typeof targetStore.persist === 'function') {
      try {
        targetStore.persist();
      } catch (err) {
        console.error('Failed to persist admin password update to store:', err);
      }
    }

    const actionText = trimmedNew && trimmedPin ? 'mật khẩu và mã PIN' : trimmedNew ? 'mật khẩu' : 'mã PIN';
    return { ok: true, message: `Cập nhật ${actionText} Quản trị viên thành công.` };
  }

  return { ok: false, error: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản quản trị viên tương ứng.' };
}

/**
 * Update cashier credentials for a specific store (Admin operation).
 */
export function updateStoreCashierPassword(storeCode, newPassword, newPin = null, targetStore = null) {
  if (!storeCode) {
    return { ok: false, error: 'MISSING_FIELDS', message: 'Thông tin cơ sở không hợp lệ.' };
  }

  const trimmedNew = String(newPassword || '').trim();
  const trimmedPin = newPin ? String(newPin).trim() : null;

  if (!trimmedNew && !trimmedPin) {
    return { ok: false, error: 'MISSING_NEW_PASSWORD', message: 'Vui lòng nhập mật khẩu mới hoặc mã PIN cho Thu ngân.' };
  }
  if (trimmedNew && trimmedNew.length < 6) {
    return { ok: false, error: 'WEAK_PASSWORD', message: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
  }
  if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
    return { ok: false, error: 'INVALID_PIN', message: 'Mã PIN phải từ 4 đến 6 chữ số.' };
  }
  if (trimmedPin && isEasilyGuessedPin(trimmedPin)) {
    return { ok: false, error: 'EASILY_GUESSED_PIN', message: 'Mã PIN quá đơn giản (không dùng dãy số liên tiếp hoặc lặp số).' };
  }

  const normalizedStore = String(storeCode).trim().toUpperCase();
  const storeAccounts = STORE_ACCOUNTS[normalizedStore] || [];
  let cashierAcc = storeAccounts.find((acc) => acc.role === 'cashier');

  if (!cashierAcc) {
    const envCashierUser = String(process.env[`TENANT_${normalizedStore}_CASHIER_USER`] || `thungan_${normalizedStore.toLowerCase()}`).trim().toLowerCase();
    cashierAcc = getDynamicEnvAccount(normalizedStore, envCashierUser);
  }

  const hashedNewPassword = trimmedNew ? hashSecret(trimmedNew) : null;
  const hashedNewPin = trimmedPin ? hashSecret(trimmedPin) : null;

  if (cashierAcc) {
    if (hashedNewPassword) {
      cashierAcc.password = hashedNewPassword;
    }
    if (hashedNewPin) {
      cashierAcc.pin = hashedNewPin;
    }
  }

  let effectiveCashierUsername = cashierAcc?.username || `thungan_${normalizedStore.toLowerCase()}`;

  // Update in targetStore.staff if present (or seed for dynamic CS03+ stores)
  if (targetStore && Array.isArray(targetStore.staff)) {
    const cashierStaff = targetStore.staff.find(
      (s) =>
        s &&
        (s.role === 'cashier' ||
          String(s.code || '').trim().toLowerCase() === effectiveCashierUsername.toLowerCase())
    );
    if (cashierStaff) {
      if (hashedNewPassword) cashierStaff.password = hashedNewPassword;
      if (hashedNewPin) cashierStaff.pin = hashedNewPin;
      effectiveCashierUsername = cashierStaff.username || cashierStaff.code || effectiveCashierUsername;
    } else if (cashierAcc) {
      targetStore.staff.push({
        id: cashierAcc.id || `staff-${normalizedStore.toLowerCase()}-cashier`,
        code: effectiveCashierUsername,
        username: effectiveCashierUsername,
        name: cashierAcc.name || `Thu ngân (${normalizedStore})`,
        role: 'cashier',
        department: 'Bán hàng',
        status: 'active',
        password: hashedNewPassword || cashierAcc.password || '',
        pin: hashedNewPin || cashierAcc.pin || '',
        storeCode: normalizedStore,
        createdAt: new Date().toISOString()
      });
    }
  }

  bumpTokenVersion(normalizedStore, effectiveCashierUsername, targetStore);

  if (targetStore && typeof targetStore.persist === 'function') {
    try {
      targetStore.persist();
    } catch (err) {
      console.error('Failed to persist cashier password update to store:', err);
    }
  }

  const actionText = trimmedNew && trimmedPin ? 'mật khẩu và mã PIN' : trimmedNew ? 'mật khẩu' : 'mã PIN';
  return { ok: true, message: `Cập nhật ${actionText} cho Thu ngân thành công.` };
}
