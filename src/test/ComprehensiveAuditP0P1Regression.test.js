import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { generateAuthToken } from '../server/services/authService.js';

function createTempStore() {
  const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-audit-test-'));
  const testDbPath = join(tempDir, 'test.sqlite');
  return new PosDocumentsStore({ runtimeFilePath: testDbPath });
}

describe('Comprehensive Audit P0 & P1 Regression Test Suite', () => {
  let store;
  let apiHandler;

  beforeEach(() => {
    store = createTempStore();
    apiHandler = createPosApiHandler(store, {}, { authEnforced: false });
  });

  describe('[SEC-01] Authentication Bypass Guard on /api/auth/change-password', () => {
    it('strictly rejects unauthenticated requests with 401 UNAUTHORIZED', async () => {
      let responseBody = null;

      const req = {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {},
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ targetRole: 'cashier', newPassword: 'hacked123456' }));
        }
      };

      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };

      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(401);
      expect(responseBody.error).toBe('UNAUTHORIZED');
    });

    it('strictly rejects cashier token with 403 FORBIDDEN_ROLE', async () => {
      let responseBody = null;

      const cashierUser = {
        id: 'cs01-cashier',
        code: 'cashier_cs01',
        username: 'cashier_cs01',
        name: 'Thu ngân (Chi nhánh Trung tâm)',
        role: 'cashier',
        storeCode: 'CS01'
      };
      const cashierToken = generateAuthToken(cashierUser, 'CS01');

      const req = {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          authorization: `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ targetRole: 'cashier', newPassword: 'hacked123456' }));
        }
      };

      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };

      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(403);
      expect(responseBody.error).toBe('FORBIDDEN_ROLE');
    });

    it('allows verified admin to change cashier password', async () => {
      let responseBody = null;

      const adminUser = {
        id: 'cs01-admin',
        code: 'admin_cs01',
        username: 'admin_cs01',
        name: 'Quản trị viên (Chi nhánh Trung tâm)',
        role: 'admin',
        storeCode: 'CS01'
      };
      const adminToken = generateAuthToken(adminUser, 'CS01');

      const req = {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          authorization: `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ targetRole: 'cashier', newPassword: 'newCashierPass123' }));
        }
      };

      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };

      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(200);
      expect(responseBody.ok).toBe(true);
    });
  });

  describe('[SEC-04] Administrative Endpoints RBAC Guard (/api/backup, /api/restore, /api/pos/cloud-reload)', () => {
    const cashierUser = {
      id: 'cs01-cashier',
      code: 'cashier_cs01',
      username: 'cashier_cs01',
      name: 'Thu ngân',
      role: 'cashier',
      storeCode: 'CS01'
    };
    const adminUser = {
      id: 'cs01-admin',
      code: 'admin_cs01',
      username: 'admin_cs01',
      name: 'Quản trị viên',
      role: 'admin',
      storeCode: 'CS01'
    };

    it('rejects unauthenticated access to /api/backup with 401 UNAUTHORIZED', async () => {
      let responseBody = null;
      const req = { method: 'GET', url: '/api/backup', headers: {} };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(401);
      expect(responseBody.error).toBe('UNAUTHORIZED');
    });

    it('rejects cashier access to /api/backup with 403 FORBIDDEN_ROLE', async () => {
      let responseBody = null;
      const cashierToken = generateAuthToken(cashierUser, 'CS01');
      const req = {
        method: 'GET',
        url: '/api/backup',
        headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' }
      };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(403);
      expect(responseBody.error).toBe('FORBIDDEN_ROLE');
    });

    it('allows admin access to /api/backup via query token with 200 OK', async () => {
      let responseData = null;
      let headersSent = {};
      const adminToken = generateAuthToken(adminUser, 'CS01');
      const req = {
        method: 'GET',
        url: `/api/backup?token=${encodeURIComponent(adminToken)}`,
        headers: { 'x-store-code': 'CS01' }
      };
      const res = {
        statusCode: 200,
        setHeader: (k, v) => { headersSent[k] = v; },
        writeHead: (code, headers) => {
          res.statusCode = code;
          if (headers) Object.assign(headersSent, headers);
        },
        end: (body) => { responseData = body; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(200);
      expect(headersSent['Content-Type']).toBe('application/x-sqlite3');
      expect(Buffer.isBuffer(responseData)).toBe(true);
    });

    it('rejects unauthenticated access to /api/restore with 401 UNAUTHORIZED', async () => {
      let responseBody = null;
      const req = {
        method: 'POST',
        url: '/api/restore',
        headers: {},
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('test');
        }
      };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(401);
      expect(responseBody.error).toBe('UNAUTHORIZED');
    });

    it('rejects cashier access to /api/restore with 403 FORBIDDEN_ROLE', async () => {
      let responseBody = null;
      const cashierToken = generateAuthToken(cashierUser, 'CS01');
      const req = {
        method: 'POST',
        url: '/api/restore',
        headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from('test');
        }
      };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(403);
      expect(responseBody.error).toBe('FORBIDDEN_ROLE');
    });

    it('rejects unauthenticated access to /api/pos/cloud-reload with 401 UNAUTHORIZED', async () => {
      let responseBody = null;
      const req = { method: 'POST', url: '/api/pos/cloud-reload', headers: {} };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(401);
      expect(responseBody.error).toBe('UNAUTHORIZED');
    });

    it('rejects cashier access to /api/pos/cloud-reload with 403 FORBIDDEN_ROLE', async () => {
      let responseBody = null;
      const cashierToken = generateAuthToken(cashierUser, 'CS01');
      const req = {
        method: 'POST',
        url: '/api/pos/cloud-reload',
        headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' }
      };
      const res = {
        statusCode: 200,
        setHeader: () => {},
        writeHead: (code) => { res.statusCode = code; },
        end: (body) => { responseBody = body ? JSON.parse(body) : null; }
      };
      const handled = await apiHandler(req, res);
      expect(handled).toBe(true);
      expect(res.statusCode).toBe(403);
      expect(responseBody.error).toBe('FORBIDDEN_ROLE');
    });
  });

  describe('[FIN-01] reverseCompletedReturn Debt Projection Synchronization', () => {
    it('synchronizes customer debt projection when reversing a completed return document', () => {
      const customer = store.createCustomer({
        name: 'Nguyễn Văn Test Debt',
        phone: '0901112233',
        debt: 0
      });
      const product = store.createProduct({
        name: 'Sơn chống thấm',
        price: 200000,
        basePrice: 200000,
        stockOnHand: 50
      });

      // 1. Create sale on debt (debt = 200k)
      const salesDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(salesDoc.id, {
        items: [{ productId: product.id, quantity: 1, price: 200000, basePrice: 200000, total: 200000 }],
        paidAmount: 0
      });
      store.completeDocument(salesDoc.id);

      expect(store.findCustomerById(customer.id).debt).toBe(200000);

      // 2. Customer returns item with debt offset (debt becomes 0)
      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id });
      store.updateDocument(returnDoc.id, {
        originDocumentId: salesDoc.id,
        items: [{ productId: product.id, quantity: 1, price: 200000, basePrice: 200000, total: 200000, lineKind: 'return' }],
        allocationMode: 'debt_offset',
        debtOffsetAmount: 200000,
        refundAmount: 0
      });
      store.completeDocument(returnDoc.id);

      expect(store.findCustomerById(customer.id).debt).toBe(0);

      // 3. Reversing the completed return document must restore debt to 200k
      store.reverseCompletedReturn(returnDoc.id);

      const updatedCustomer = store.findCustomerById(customer.id);
      expect(updatedCustomer.debt).toBe(200000);
      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(200000);
    });
  });

  describe('[FIN-02] & [FIN-03] cancelPosDocument on Return Documents with Excess Reversals', () => {
    it('cancels return document and cleanly reverses excess credit deposit and updates cashbook', () => {
      const customer = store.createCustomer({
        name: 'Trần Văn Exchange',
        phone: '0904445566',
        debt: 0
      });
      const product = store.createProduct({
        name: 'Vật liệu đổi',
        price: 300000,
        basePrice: 300000,
        stockOnHand: 20
      });

      // Create return document
      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id });
      store.updateDocument(returnDoc.id, {
        items: [{ productId: product.id, quantity: 1, price: 300000, basePrice: 300000, total: 300000, lineKind: 'return' }],
        refundAmount: 300000,
        extraPaidAmount: 0
      });
      store.completeDocument(returnDoc.id);

      // Cancel return document
      const cancelled = store.cancelPosDocument(returnDoc.id, { note: 'Khách đổi ý không trả hàng' });
      expect(cancelled.status).toBe('cancelled');

      // Cashbook should have reversal entry
      const cashbook = store.getCashbookEntries();
      const reversalReceipt = cashbook.find((c) => c.sourceType === 'pos-cancel-reversal' && c.sourceId === returnDoc.id);
      expect(reversalReceipt).toBeDefined();
      expect(reversalReceipt.type).toBe('receipt');
      expect(reversalReceipt.amount).toBe(300000);
    });
  });

  describe('[FLOW-01] Sequential Multi-Step Workflow: Sale -> Partial Debt -> Exchange -> Full Cancellation', () => {
    it('accurately maintains customer debt, inventory, and cashbook across entire complex lifecycle', () => {
      const customer = store.createCustomer({
        name: 'Hoàng Minh Sequential',
        phone: '0912345678',
        debt: 0
      });

      const productA = store.createProduct({
        name: 'Gạch 60x60 prime',
        price: 150000,
        basePrice: 150000,
        stockOnHand: 100
      });

      const productB = store.createProduct({
        name: 'Xi măng SCG',
        price: 80000,
        basePrice: 80000,
        stockOnHand: 50
      });

      // Step 1: Sale invoice of 2x productA (300k) + 1x productB (80k) = 380k.
      // Customer pays 180k cash, 200k goes into customer debt.
      const saleDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(saleDoc.id, {
        items: [
          { productId: productA.id, quantity: 2, price: 150000, basePrice: 150000, total: 300000 },
          { productId: productB.id, quantity: 1, price: 80000, basePrice: 80000, total: 80000 }
        ],
        paidAmount: 180000,
        paymentMethod: 'Tiền mặt'
      });
      const completedSale = store.completeDocument(saleDoc.id);
      expect(completedSale.status).toBe('completed');

      // Verify intermediate balances
      expect(store.findCustomerById(customer.id).debt).toBe(200000);
      expect(store.getProducts().find((p) => p.id === productA.id).stockOnHand).toBe(98);
      expect(store.getProducts().find((p) => p.id === productB.id).stockOnHand).toBe(49);

      // Step 2: Customer returns 1x productA (worth 150k), with debt offset (reduces debt from 200k to 50k)
      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id });
      store.updateDocument(returnDoc.id, {
        originDocumentId: saleDoc.id,
        items: [
          { productId: productA.id, quantity: 1, price: 150000, basePrice: 150000, total: 150000, lineKind: 'return' }
        ],
        allocationMode: 'debt_offset',
        debtOffsetAmount: 150000,
        refundAmount: 0
      });
      store.completeDocument(returnDoc.id);

      expect(store.findCustomerById(customer.id).debt).toBe(50000);
      expect(store.getProducts().find((p) => p.id === productA.id).stockOnHand).toBe(99);

      // Step 3: Admin cancels the return document -> debt restored to 200k, stock reverts to 98
      store.cancelPosDocument(returnDoc.id, { note: 'Khách rút lại yêu cầu trả' });
      expect(store.findCustomerById(customer.id).debt).toBe(200000);
      expect(store.getProducts().find((p) => p.id === productA.id).stockOnHand).toBe(98);

      // Step 4: Admin cancels the sale document -> debt returns to 0, stocks restored to initial 100 and 50
      store.cancelPosDocument(saleDoc.id, { note: 'Hủy toàn bộ đơn hàng' });
      expect(store.findCustomerById(customer.id).debt).toBe(0);
      expect(store.getProducts().find((p) => p.id === productA.id).stockOnHand).toBe(100);
      expect(store.getProducts().find((p) => p.id === productB.id).stockOnHand).toBe(50);
    });
  });

  describe('[MATH-01] Boundary Cases & Decimal Precision Calculation', () => {
    it('accurately calculates fractional quantities and decimal rounding without precision loss', () => {
      const customer = store.createCustomer({ name: 'Khách mua lẻ Kg', phone: '0988776655', debt: 0 });
      const gravel = store.createProduct({
        name: 'Cát xây dựng (khối)',
        price: 350000,
        basePrice: 350000,
        stockOnHand: 100.5
      });

      // Sell fractional quantity: 2.75 units
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [
          { productId: gravel.id, quantity: 2.75, price: 350000, basePrice: 350000, total: 2.75 * 350000 }
        ],
        paidAmount: 962500
      });
      store.completeDocument(sale.id);

      const remainingGravel = store.getProducts().find((p) => p.id === gravel.id);
      expect(remainingGravel.stockOnHand).toBeCloseTo(97.75, 2);

      // Return fractional quantity: 0.5 units
      const ret = store.createDocument({ kind: 'return', customerId: customer.id });
      store.updateDocument(ret.id, {
        originDocumentId: sale.id,
        items: [
          { productId: gravel.id, quantity: 0.5, price: 350000, basePrice: 350000, total: 175000, lineKind: 'return' }
        ],
        refundAmount: 175000
      });
      store.completeDocument(ret.id);

      const restockedGravel = store.getProducts().find((p) => p.id === gravel.id);
      expect(restockedGravel.stockOnHand).toBeCloseTo(98.25, 2);
    });
  });

  describe('[PERSIST-01] Server Restart & Cold Hydration from SQLite File', () => {
    it('completely preserves state across process shutdown and new store instance hydration', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-cold-restart-'));
      const persistentDbPath = join(tempDir, 'persist.sqlite');

      // Instance 1: Server running, mutating data
      const instance1 = new PosDocumentsStore({ runtimeFilePath: persistentDbPath });
      const customer = instance1.createCustomer({
        name: 'Công ty XD Thăng Long',
        phone: '0977889900',
        debt: 0
      });
      const product = instance1.createProduct({
        name: 'Ống nhựa Tiền Phong D90',
        price: 85000,
        basePrice: 85000,
        stockOnHand: 200
      });

      const sale = instance1.createDocument({ kind: 'sales', customerId: customer.id });
      instance1.updateDocument(sale.id, {
        items: [
          { productId: product.id, quantity: 10, price: 85000, basePrice: 85000, total: 850000 }
        ],
        paidAmount: 500000
      });
      instance1.completeDocument(sale.id);

      // Customer debt is 350k, stock is 190
      expect(instance1.findCustomerById(customer.id).debt).toBe(350000);
      expect(instance1.getProducts().find((p) => p.id === product.id).stockOnHand).toBe(190);

      // Force persist to SQLite
      instance1.persist();

      // Instance 2: Cold process restart (completely new instance reading from persistentDbPath)
      const instance2 = new PosDocumentsStore({ runtimeFilePath: persistentDbPath });

      // Assert data is faithfully recovered
      const recoveredCustomer = instance2.findCustomerById(customer.id);
      expect(recoveredCustomer).toBeDefined();
      expect(recoveredCustomer.debt).toBe(350000);

      const recoveredProduct = instance2.getProducts().find((p) => p.id === product.id);
      expect(recoveredProduct).toBeDefined();
      expect(recoveredProduct.stockOnHand).toBe(190);

      const recoveredSale = instance2.getById(sale.id);
      expect(recoveredSale).toBeDefined();
      expect(recoveredSale.status).toBe('completed');
      expect(recoveredSale.paidAmount).toBe(500000);
      expect(recoveredSale.items[0].total).toBe(850000);
    });
  });
});
