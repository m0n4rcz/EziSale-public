import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { ensureTenantStaff } from '../server/store/tenantStoreManager.js';
import {
  verifyStoreCredentials,
  generateAuthToken,
  verifyAuthToken,
  updateStoreAdminPassword,
  clearAllFailedPinAttempts,
  resetTokenVersionsForTest,
  hashSecret,
  verifySecret
} from '../server/services/authService.js';
import { getCustomerHistoryStyles } from '../server/services/printEngine/customerHistoryRenderer.js';

describe('Security Hardening Batch 1 Regression Suite', () => {
  let server;
  let baseUrl;
  let store;
  let tempDir;
  let adminToken;
  let cashierToken;

  beforeEach(async () => {
    clearAllFailedPinAttempts();
    resetTokenVersionsForTest();

    tempDir = mkdtempSync(join(tmpdir(), 'ezisale-sec-batch1-'));
    store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: join(tempDir, 'test.sqlite') });
    store.persist = () => {};
    ensureTenantStaff(store, 'CS01');

    // Add a product with cost and a completed document with costPriceAtSale
    const prod = store.createProduct({
      code: 'SP_SEC_01',
      name: '=CMD|calc',
      unit: 'Cái',
      basePrice: 100000,
      averageCost: 65000,
      stockOnHand: 10
    });
    const cust = store.createCustomer({ code: 'KH_SEC_01', name: 'Khách bảo mật' });
    const draft = store.createDocument({ kind: 'sales', customerId: cust.id });
    store.updateDocument(draft.id, {
      items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: prod.unit, quantity: 1, price: 100000, total: 100000 }],
      paidAmount: 100000,
      paymentMethod: 'cash'
    });
    store.completeDocument(draft.id);

    const handler = createPosApiHandler(store, {}, { authEnforced: true });
    server = createServer((req, res) => {
      void handler(req, res);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    adminToken = generateAuthToken(
      { id: 'cs01-admin', code: 'admin_cs01', username: 'admin_cs01', name: 'Quản trị viên (Chi nhánh Trung tâm)', role: 'admin', storeCode: 'CS01' },
      'CS01'
    );
    cashierToken = generateAuthToken(
      { id: 'cs01-cashier', code: 'cashier_cs01', username: 'cashier_cs01', name: 'Thu ngân (Chi nhánh Trung tâm)', role: 'cashier', storeCode: 'CS01' },
      'CS01'
    );
  });

  afterEach(async () => {
    if (server) {
      server.closeAllConnections?.();
      server.close();
      await once(server, 'close');
    }
    clearAllFailedPinAttempts();
    resetTokenVersionsForTest();
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it('1. No hardcoded third-party cloud tokens or production secrets in tenantStoreManager.js', () => {
    const tsm = readFileSync(resolve('src/server/store/tenantStoreManager.js'), 'utf8');
    expect(tsm).not.toContain('libsql://');
    expect(tsm).not.toContain('eyJhbGciOiJFZERTQS');
    expect(tsm).not.toContain('ezisale_multi_tenant_jwt_secret_key');
  });

  it('2. Owner backdoor "admin123456" is removed and brute-force lockout applies to owner logins', () => {
    expect(verifyStoreCredentials('ADMIN', 'owner', 'admin123456')).toBeNull();
    expect(verifyStoreCredentials('ADMIN', 'admin', 'admin123456')).toBeNull();
    expect(verifyStoreCredentials('ADMIN', 'owner', '6868')).toBeNull();

    // 10 failed attempts lock the owner account
    for (let i = 0; i < 10; i += 1) {
      verifyStoreCredentials('ADMIN', 'owner', `wrong-${i}`);
    }
    const lockedRes = verifyStoreCredentials('ADMIN', 'owner', 'demo_cs01_pass');
    expect(lockedRes?.locked).toBe(true);
  });

  it('3. Password hashing + ensureTenantStaff preserves admin-updated password across restarts', () => {
    const hashed = hashSecret('MySecurePass2026!');
    expect(hashed.startsWith('scrypt:')).toBe(true);
    expect(verifySecret('MySecurePass2026!', hashed)).toBe(true);
    expect(verifySecret('wrong', hashed)).toBe(false);

    const adminStaff = store.staff.find((s) => s.role === 'admin');
    adminStaff.password = hashed;
    adminStaff.pin = hashSecret('7391');

    // Calling ensureTenantStaff on restart must NOT overwrite custom password/PIN
    ensureTenantStaff(store, 'CS01');
    const afterRestart = store.staff.find((s) => s.role === 'admin');
    expect(afterRestart.password).toBe(hashed);
    expect(verifySecret('7391', afterRestart.pin)).toBe(true);
  });

  it('4. POST /api/auth/logout-other-devices requires auth and revokes old tokens', async () => {
    const unauth = await fetch(`${baseUrl}/api/auth/logout-other-devices`, { method: 'POST' });
    expect(unauth.status).toBe(401);

    const oldToken = adminToken;
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout-other-devices`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${oldToken}`, 'X-Store-Code': 'CS01' }
    });
    expect(logoutRes.status).toBe(200);
    const body = await logoutRes.json();
    expect(body.token).toBeTruthy();

    // Old token is immediately rejected
    expect(verifyAuthToken(oldToken)).toBeNull();
    // Fresh token works
    expect(verifyAuthToken(body.token)).not.toBeNull();
  });

  it('5. GET /api/staff & /api/export/table/staff strip password/pin and block cashier (403)', async () => {
    // Cashier blocked from staff export & staff list
    const cashierExport = await fetch(`${baseUrl}/api/export/table/staff?token=${encodeURIComponent(cashierToken)}&storeCode=CS01`);
    expect(cashierExport.status).toBe(403);

    // Admin gets sanitized staff list (NO password or pin!)
    const adminStaffRes = await fetch(`${baseUrl}/api/staff`, {
      headers: { Authorization: `Bearer ${adminToken}`, 'X-Store-Code': 'CS01' }
    });
    expect(adminStaffRes.status).toBe(200);
    const adminStaffJson = await adminStaffRes.json();
    for (const member of adminStaffJson.items) {
      expect(member.password).toBeUndefined();
      expect(member.pin).toBeUndefined();
    }

    // Admin staff CSV export also excludes password & pin
    const adminExport = await fetch(`${baseUrl}/api/export/table/staff?token=${encodeURIComponent(adminToken)}&storeCode=CS01`);
    expect(adminExport.status).toBe(200);
    const csvText = await adminExport.text();
    expect(csvText).not.toContain('demo_cs01_pass');
    expect(csvText).not.toContain('6868');
  });

  it('6. RBAC blocks cashier from purchases, purchase-returns, products mutation, imports, exports, revise, payment delete, and strips cost fields', async () => {
    const h = { Authorization: `Bearer ${cashierToken}`, 'X-Store-Code': 'CS01', 'Content-Type': 'application/json' };
    const blockedRequests = [
      ['GET', '/api/purchases/documents'],
      ['GET', '/api/orders/purchases'],
      ['GET', '/api/orders/purchase-returns'],
      ['GET', '/api/suppliers'],
      ['GET', '/api/pos/debt-reports/statement?customerId=cust-1'],
      ['GET', '/api/inventory/movements'],
      ['GET', '/api/export/table/cashbook'],
      ['POST', '/api/pos/products'],
      ['POST', '/api/import/products/commit'],
      ['POST', '/api/pos/documents/sales-001/revise'],
      ['PUT', '/api/customers/cust-1/payments/pay-1'],
      ['DELETE', '/api/customers/cust-1/payments/pay-1'],
      ['POST', '/api/pos/customers/cust-1/deactivate']
    ];

    for (const [method, path] of blockedRequests) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: h,
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({})
      });
      expect(res.status, `${method} ${path} should be 403 for cashier`).toBe(403);
    }

    // Products & documents strip sensitive cost fields for cashier
    const prodRes = await fetch(`${baseUrl}/api/pos/products`, { headers: h });
    expect(prodRes.status).toBe(200);
    const prodJson = await prodRes.json();
    expect(prodJson.items[0].averageCost).toBeUndefined();

    const docRes = await fetch(`${baseUrl}/api/pos/documents?details=true`, { headers: h });
    expect(docRes.status).toBe(200);
    const docJson = await docRes.json();
    expect(docJson.items[0].items[0].costPriceAtSale).toBeUndefined();
  });

  it('7. Preview path traversal is rejected with 400 INVALID_PREVIEW_ID', async () => {
    const h = { Authorization: `Bearer ${adminToken}`, 'X-Store-Code': 'CS01' };
    const traversalGet = await fetch(`${baseUrl}/api/print-preview/..%2F..%2Fsecret/file`, { headers: h });
    expect(traversalGet.status).toBe(400);

    const traversalCancel = await fetch(`${baseUrl}/api/print-preview/..%2F..%2FTemplate%2Fphieugiaohang/cancel`, {
      method: 'POST',
      headers: h
    });
    expect(traversalCancel.status).toBe(400);
  });

  it('8. Oversized JSON body returns 413 PAYLOAD_TOO_LARGE', async () => {
    const hugeBody = JSON.stringify({ note: 'A'.repeat(2.2 * 1024 * 1024) });
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody
    });
    expect(res.status).toBe(413);
  });

  it('9. CSV export neutralizes Excel formula injection (=CMD|calc -> \'=CMD|calc)', async () => {
    const res = await fetch(`${baseUrl}/api/export/table/products?token=${encodeURIComponent(adminToken)}&storeCode=CS01`);
    expect(res.status).toBe(200);
    const csv = await res.text();
    expect(csv).toContain("\"'=CMD|calc\"");
  });

  it('10. getCustomerHistoryStyles strips CSS/script injection from template fields', () => {
    const maliciousCss = getCustomerHistoryStyles({
      fontFamily: 'Arial; }</style><script>alert(1)</script>',
      page: { marginTopMm: '10; background:url(http://evil)' },
      company: { fontSizePt: 12, align: 'center; color:red' }
    });
    expect(maliciousCss).not.toContain('<script>');
    expect(maliciousCss).not.toContain('</style>');
    expect(maliciousCss).not.toContain('http://evil');
  });
});
