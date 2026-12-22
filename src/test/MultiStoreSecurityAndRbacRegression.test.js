import { describe, it, expect, beforeEach } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { STORE_ACCOUNTS, clearAllFailedPinAttempts } from '../server/services/authService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

function createMockRequest({
  method = 'GET',
  url = '/api/pos-documents',
  headers = {},
  body = null
}) {
  const payloadBuffer = body != null ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) : null;
  const req = {
    method,
    url,
    headers: {
      'host': '127.0.0.1:3001',
      ...headers
    },
    async *[Symbol.asyncIterator]() {
      if (payloadBuffer) {
        yield payloadBuffer;
      }
    },
    on(event, handler) {
      if (event === 'data' && payloadBuffer) {
        handler(payloadBuffer);
      }
      if (event === 'end') {
        handler();
      }
      return req;
    }
  };
  return req;
}

function createMockResponse() {
  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) {
      res.headers[key.toLowerCase()] = value;
    },
    writeHead(status, headers = {}) {
      res.statusCode = status;
      Object.assign(res.headers, headers);
    },
    end(chunk) {
      if (chunk) res.body += chunk.toString();
    }
  };
  return res;
}

async function dispatch(handler, options) {
  const req = createMockRequest(options);
  const res = createMockResponse();
  await handler(req, res);
  return {
    status: res.statusCode,
    headers: res.headers,
    json() {
      try {
        return JSON.parse(res.body);
      } catch (e) {
        return null;
      }
    },
    text: res.body
  };
}

describe('MultiStoreSecurityAndRbacRegression (Canonical Credentials & RBAC Hard Stops)', () => {
  let store;
  let handler;

  beforeEach(() => {
    clearAllFailedPinAttempts();
    store = new PosDocumentsStore();
    if (store && Array.isArray(store.staff)) {
      const admin = store.staff.find((s) => s.code === 'admin_cs01');
      if (admin) { admin.password = 'demo_cs01_pass'; admin.pin = '6868'; }
      const cashier = store.staff.find((s) => s.code === 'cashier_cs01');
      if (cashier) { cashier.password = 'demo_cs01_pass'; cashier.pin = '1111'; }
    }
    handler = createPosApiHandler(store, {}, { authEnforced: true });

    // Ensure pristine canonical credentials for every test run
    if (STORE_ACCOUNTS?.CS01) {
      const admin = STORE_ACCOUNTS.CS01.find((a) => a.role === 'admin');
      if (admin) { admin.password = 'demo_cs01_pass'; admin.pin = '6868'; }
      const cashier = STORE_ACCOUNTS.CS01.find((a) => a.role === 'cashier');
      if (cashier) { cashier.password = 'demo_cs01_pass'; cashier.pin = '1111'; }
    }
    if (STORE_ACCOUNTS?.CS02) {
      const admin = STORE_ACCOUNTS.CS02.find((a) => a.role === 'admin');
      if (admin) { admin.password = 'demo_cs02_pass'; admin.pin = '8686'; }
      const cashier = STORE_ACCOUNTS.CS02.find((a) => a.role === 'cashier');
      if (cashier) { cashier.password = 'demo_cs02_pass'; cashier.pin = '2222'; }
    }
  });

  describe('1. Canonical Credentials Verification (Strict 1 Username, 1 Password, 1 PIN)', () => {
    it('CS01: allows canonical admin "admin_cs01" to login with password or pin', async () => {
      const resPass = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      expect(resPass.status).toBe(200);
      const dataPass = resPass.json();
      expect(dataPass.ok).toBe(true);
      expect(dataPass.user.role).toBe('admin');
      expect(dataPass.user.username).toBe('admin_cs01');
      expect(dataPass.user.storeCode).toBe('CS01');
      expect(dataPass.token).toBeDefined();

      const resPin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', pin: '6868' }
      });
      expect(resPin.status).toBe(200);
      expect(resPin.json().user.role).toBe('admin');
    });

    it('CS01: allows canonical cashier "cashier_cs01" to login with password or pin', async () => {
      const resPass = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'cashier_cs01', password: 'demo_cs01_pass' }
      });
      expect(resPass.status).toBe(200);
      const dataPass = resPass.json();
      expect(dataPass.ok).toBe(true);
      expect(dataPass.user.role).toBe('cashier');
      expect(dataPass.user.username).toBe('cashier_cs01');
      expect(dataPass.user.storeCode).toBe('CS01');

      const resPin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'cashier_cs01', pin: '1111' }
      });
      expect(resPin.status).toBe(200);
      expect(resPin.json().user.role).toBe('cashier');
    });

    it('CS02: allows canonical admin "admin_cs02" to login with password or pin', async () => {
      const resPass = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS02', username: 'admin_cs02', password: 'demo_cs02_pass' }
      });
      expect(resPass.status).toBe(200);
      const data = resPass.json();
      expect(data.ok).toBe(true);
      expect(data.user.role).toBe('admin');
      expect(data.user.username).toBe('admin_cs02');
      expect(data.user.storeCode).toBe('CS02');

      const resPin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS02', username: 'admin_cs02', pin: '8686' }
      });
      expect(resPin.status).toBe(200);
      expect(resPin.json().user.role).toBe('admin');
    });

    it('CS02: allows canonical cashier "cashier_cs02" to login with password or pin', async () => {
      const resPass = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS02', username: 'cashier_cs02', password: 'demo_cs02_pass' }
      });
      expect(resPass.status).toBe(200);
      const data = resPass.json();
      expect(data.ok).toBe(true);
      expect(data.user.role).toBe('cashier');
      expect(data.user.username).toBe('cashier_cs02');
      expect(data.user.storeCode).toBe('CS02');

      const resPin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS02', username: 'cashier_cs02', pin: '2222' }
      });
      expect(resPin.status).toBe(200);
      expect(resPin.json().user.role).toBe('cashier');
    });

    it('Strictly rejects old aliases across both stores', async () => {
      const aliasAttempts = [
        { storeCode: 'CS01', username: 'thungan_cs01', pin: '1111' },
        { storeCode: 'CS01', username: 'cs01_admin', password: 'demo_cs01_pass' },
        { storeCode: 'CS02', username: 'thungan_cs02', pin: '2222' },
        { storeCode: 'CS02', username: 'cs02_admin', password: 'demo_cs02_pass' }
      ];

      for (const attempt of aliasAttempts) {
        const res = await dispatch(handler, {
          method: 'POST',
          url: '/api/auth/login',
          body: attempt
        });
        expect(res.status).toBe(401);
        expect(res.json().error).toBe('INVALID_CREDENTIALS');
      }
    });

    it('Strictly rejects fallback PIN (1234) and replaced legacy passwords', async () => {
      const fallbackAttempts = [
        { storeCode: 'CS01', username: 'admin_cs01', pin: '1234' },
        { storeCode: 'CS01', username: 'admin_cs01', password: 'admin123@CS1' },
        { storeCode: 'CS01', username: 'cashier_cs01', password: 'tn123@CS1' },
        { storeCode: 'CS01', username: 'cashier_cs01', pin: '1234' },
        { storeCode: 'CS02', username: 'admin_cs02', pin: '1234' },
        { storeCode: 'CS02', username: 'admin_cs02', password: 'admin123@CS2' },
        { storeCode: 'CS02', username: 'cashier_cs02', password: 'tn123@CS2' },
        { storeCode: 'CS02', username: 'cashier_cs02', pin: '1234' }
      ];

      for (const attempt of fallbackAttempts) {
        const res = await dispatch(handler, {
          method: 'POST',
          url: '/api/auth/login',
          body: attempt
        });
        expect(res.status).toBe(401);
        expect(res.json().error).toBe('INVALID_CREDENTIALS');
      }
    });

    it('Strictly blocks cross-store logins (CS02 credentials on CS01 and vice-versa)', async () => {
      const crossAttempts = [
        { storeCode: 'CS01', username: 'admin_cs02', password: 'demo_cs02_pass' },
        { storeCode: 'CS01', username: 'cashier_cs02', pin: '2222' },
        { storeCode: 'CS02', username: 'admin_cs01', password: 'demo_cs01_pass' },
        { storeCode: 'CS02', username: 'cashier_cs01', pin: '1111' }
      ];

      for (const attempt of crossAttempts) {
        const res = await dispatch(handler, {
          method: 'POST',
          url: '/api/auth/login',
          body: attempt
        });
        expect(res.status).toBe(401);
        expect(res.json().error).toBe('INVALID_CREDENTIALS');
      }
    });
  });

  describe('2. Cross-Store Access Prevention (Tenant Firewall)', () => {
    it('CS01 token accessing CS01 data succeeds', async () => {
      const loginRes = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      const token = loginRes.json().token;

      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/customers',
        headers: {
          'authorization': `Bearer ${token}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(200);
    });

    it('CS01 token attempting to access CS02 via x-store-code header is BLOCKED with 403 Forbidden', async () => {
      const loginRes = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      const token = loginRes.json().token;

      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/customers',
        headers: {
          'authorization': `Bearer ${token}`,
          'x-store-code': 'CS02'
        }
      });

      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_CROSS_STORE');
    });

    it('unauthenticated request to protected route is rejected with 401 Unauthorized', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/customers',
        headers: {
          'x-store-code': 'CS01'
        }
      });

      expect(res.status).toBe(401);
      expect(res.json().error).toBe('UNAUTHORIZED');
    });
  });

  describe('3. Role-Based Access Control Hard Stops (Admin vs Cashier Separation of Duties)', () => {
    let adminToken;
    let cashierToken;

    beforeEach(async () => {
      const loginAdmin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      adminToken = loginAdmin.json().token;

      const loginCashier = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'cashier_cs01', pin: '1111' }
      });
      cashierToken = loginCashier.json().token;
    });

    it('cashier CANNOT access Cashbook (sổ quỹ)', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/cashbook',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('admin CAN access Cashbook (sổ quỹ)', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/cashbook',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(200);
    });

    it('cashier CANNOT access Reports (báo cáo doanh thu & lợi nhuận)', async () => {
      const resDash = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resDash.status).toBe(403);
      expect(resDash.json().error).toBe('FORBIDDEN_ROLE');

      const resSummary = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/summary',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resSummary.status).toBe(403);
      expect(resSummary.json().error).toBe('FORBIDDEN_ROLE');

      const resDebt = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/debt-reports/summary',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resDebt.status).toBe(403);
      expect(resDebt.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('admin CAN access Reports', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(200);
    });

    it('cashier CANNOT manage staff', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/staff',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT access inventory audits or valuation', async () => {
      const resChecks = await dispatch(handler, {
        method: 'GET',
        url: '/api/inventory/checks',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resChecks.status).toBe(403);
      expect(resChecks.json().error).toBe('FORBIDDEN_ROLE');

      const resValuation = await dispatch(handler, {
        method: 'GET',
        url: '/api/inventory/valuation',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resValuation.status).toBe(403);
      expect(resValuation.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT delete customers', async () => {
      const res = await dispatch(handler, {
        method: 'DELETE',
        url: '/api/customers/cust-123',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');

      const resPos = await dispatch(handler, {
        method: 'DELETE',
        url: '/api/pos/customers/cust-123',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resPos.status).toBe(403);
      expect(resPos.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT modify or reset print templates', async () => {
      const resPut = await dispatch(handler, {
        method: 'PUT',
        url: '/api/print-templates/sales',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        },
        body: { template: { header: 'Test' } }
      });
      expect(resPut.status).toBe(403);
      expect(resPut.json().error).toBe('FORBIDDEN_ROLE');

      const resReset = await dispatch(handler, {
        method: 'POST',
        url: '/api/print-templates-reset/sales',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resReset.status).toBe(403);
      expect(resReset.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT cancel a completed POS document', async () => {
      store.documents.set('doc-sales-completed-1', {
        id: 'doc-sales-completed-1',
        code: 'HD-COMPLETED-1',
        kind: 'sales',
        status: 'completed',
        totalAmount: 100000
      });

      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/pos/documents/doc-sales-completed-1/cancel',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        },
        body: { reason: 'Test' }
      });

      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT delete a completed return document', async () => {
      store.documents.set('doc-return-completed-1', {
        id: 'doc-return-completed-1',
        code: 'TH-COMPLETED-1',
        kind: 'return',
        status: 'completed',
        totalAmount: 50000
      });

      const res = await dispatch(handler, {
        method: 'DELETE',
        url: '/api/pos/documents/doc-return-completed-1',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });

      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CANNOT access admin change-password endpoint', async () => {
      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          currentPassword: 'wrong',
          newPassword: 'newPassword123'
        }
      });

      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('cashier CAN access POS sales, product/customer lookup, and draft cancellation', async () => {
      // 1. Customer and product lookup
      const custRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/customers',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(custRes.status).toBe(200);

      const prodRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(prodRes.status).toBe(200);

      // 2. Draft POS document creation & deletion
      store.documents.set('draft-tab-1', {
        id: 'draft-tab-1',
        code: 'HD-DRAFT-1',
        kind: 'sales',
        status: 'draft',
        items: []
      });

      const delDraftRes = await dispatch(handler, {
        method: 'DELETE',
        url: '/api/pos/documents/draft-tab-1',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(delDraftRes.status).toBe(200);
    });

    it('cashier receives masked financial metrics on cloud-status endpoint', async () => {
      const resCashier = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/cloud-status',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resCashier.status).toBe(200);
      const dataCashier = resCashier.json();
      expect(dataCashier.stats.revenue).toBe(0);
      expect(dataCashier.stats.invoiceCount).toBe(0);

      const resAdmin = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/cloud-status',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resAdmin.status).toBe(200);
      const dataAdmin = resAdmin.json();
      expect(typeof dataAdmin.stats.revenue).toBe('number');
    });
  });

  describe('4. Admin Password & PIN Management', () => {
    let adminToken;

    beforeEach(async () => {
      const loginAdmin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      adminToken = loginAdmin.json().token;
    });

    it('rejects password change if unauthenticated and current password is wrong', async () => {
      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { 'x-store-code': 'CS01' },
        body: { currentPassword: 'any', newPassword: 'new123456' }
      });

      expect(res.status).toBe(401);
      expect(res.json().error).toBe('UNAUTHORIZED');
    });

    it('rejects change password if current password is incorrect', async () => {
      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          currentPassword: 'wrongCurrentPassword',
          newPassword: 'newSecretPass@2026'
        }
      });

      expect(res.status).toBe(400);
      expect(res.json().error).toBe('INVALID_CURRENT_PASSWORD');
    });

    it('rejects change password if new password is too short', async () => {
      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          currentPassword: 'demo_cs01_pass',
          newPassword: '123'
        }
      });

      expect(res.status).toBe(400);
      expect(res.json().error).toBe('WEAK_PASSWORD');
    });

    it('successfully updates admin password and enables login with new credentials', async () => {
      const newSecret = 'secureAdminPassword#999';

      // 1. Change password with correct old credentials
      const res = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          currentPassword: 'demo_cs01_pass',
          newPassword: newSecret,
          newPin: '9824'
        }
      });

      expect(res.status).toBe(200);
      expect(res.json().ok).toBe(true);

      // 2. Old password should now fail login
      const failLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: {
          storeCode: 'CS01',
          username: 'admin_cs01',
          password: 'demo_cs01_pass'
        }
      });
      expect(failLogin.status).toBe(401);

      // 3. New password should succeed
      const newLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: {
          storeCode: 'CS01',
          username: 'admin_cs01',
          password: newSecret
        }
      });
      expect(newLogin.status).toBe(200);
      expect(newLogin.json().token).toBeTruthy();

      // Reset back to original password for other tests
      await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${newLogin.json().token}`,
          'x-store-code': 'CS01'
        },
        body: {
          currentPassword: newSecret,
          newPassword: 'demo_cs01_pass',
          newPin: '6868'
        }
      });
    });

    it('Admin can set Cashier password and PIN via targetRole=cashier, and Cashier can login with new credentials', async () => {
      // 1. Admin updates Cashier password and PIN
      const changeRes = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          targetRole: 'cashier',
          newPassword: 'newCashierPassword2026',
          newPin: '7153'
        }
      });
      expect(changeRes.status).toBe(200);
      expect(changeRes.json().ok).toBe(true);

      // 2. Cashier can login with new password
      const cashierLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'cashier_cs01', password: 'newCashierPassword2026' }
      });
      expect(cashierLogin.status).toBe(200);
      expect(cashierLogin.json().user.role).toBe('cashier');

      // 3. Cashier can also login with new PIN
      const cashierPinLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'cashier_cs01', pin: '7153' }
      });
      expect(cashierPinLogin.status).toBe(200);

      // 4. Cashier cannot change password (gets 403 FORBIDDEN_ROLE)
      const cashierToken = cashierLogin.json().token;
      const forbiddenAttempt = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${cashierToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          targetRole: 'cashier',
          newPassword: 'hackerPassword123'
        }
      });
      expect(forbiddenAttempt.status).toBe(403);
      expect(forbiddenAttempt.json().error).toBe('FORBIDDEN_ROLE');

      // 5. Reset Cashier password back to default
      await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/change-password',
        headers: {
          'authorization': `Bearer ${adminToken}`,
          'x-store-code': 'CS01'
        },
        body: {
          targetRole: 'cashier',
          newPassword: 'demo_cs01_pass'
        }
      });
      const cs01Cashier = STORE_ACCOUNTS.CS01.find((a) => a.role === 'cashier');
      if (cs01Cashier) cs01Cashier.pin = '1111';
      const staffCashier = store.staff.find((s) => s.code === 'cashier_cs01');
      if (staffCashier) {
        staffCashier.pin = '1111';
        staffCashier.password = 'demo_cs01_pass';
        store.persist();
      }
    });
  });

  describe('5. Staff List Ordering & Protected Deletion Rules', () => {
    it('guarantees Admin always appears first in listStaff()', () => {
      store.createStaff({ code: 'AAA_NV', name: 'Nhân viên A', role: 'sales', department: 'Bán hàng' });
      store.createStaff({ code: 'BBB_NV', name: 'Nhân viên B', role: 'warehouse', department: 'Kho' });

      const staffList = store.listStaff();
      expect(staffList.length).toBeGreaterThanOrEqual(3);
      expect(staffList[0].role).toBe('admin');
      expect(['admin_cs01', 'admin_cs02']).toContain(staffList[0].code);
    });

    it('rejects deleting Admin account at backend store level and API endpoint', async () => {
      const staffList = store.listStaff();
      const adminStaff = staffList.find((s) => s.role === 'admin');
      expect(adminStaff).toBeDefined();

      // Store level check
      expect(() => {
        store.deleteStaff(adminStaff.id);
      }).toThrowError(/Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống/);

      // API endpoint check
      const adminLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      const token = adminLogin.json().token;

      const deleteRes = await dispatch(handler, {
        method: 'DELETE',
        url: `/api/staff/${adminStaff.id}`,
        headers: {
          'authorization': `Bearer ${token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(deleteRes.status).toBe(400);
      const err = deleteRes.json();
      expect(err.error).toBe('CANNOT_DELETE_SYSTEM_ROLE');
      expect(err.message).toMatch(/Không thể xóa tài khoản Quản trị viên/);
    });

    it('rejects deleting Cashier account at backend store level and API endpoint', async () => {
      let cashierStaff = store.listStaff().find((s) => s.role === 'cashier');
      if (!cashierStaff) {
        cashierStaff = store.createStaff({ code: 'cashier_cs01', name: 'Thu ngân', role: 'cashier', department: 'Bán hàng' });
      }

      // Store level check
      expect(() => {
        store.deleteStaff(cashierStaff.id);
      }).toThrowError(/Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống/);

      // API endpoint check
      const adminLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      const token = adminLogin.json().token;

      const deleteRes = await dispatch(handler, {
        method: 'DELETE',
        url: `/api/staff/${cashierStaff.id}`,
        headers: {
          'authorization': `Bearer ${token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(deleteRes.status).toBe(400);
      expect(deleteRes.json().error).toBe('CANNOT_DELETE_SYSTEM_ROLE');
    });

    it('actually deletes regular staff while fully preserving invoices and cashbook history', async () => {
      const regularStaff = store.createStaff({
        code: 'NV_TEST_DEL',
        name: 'Trần Văn Xóa',
        role: 'sales',
        department: 'Bán hàng'
      });
      expect(store.listStaff().some((s) => s.id === regularStaff.id)).toBe(true);

      store.completedSalesInvoices.push({
        id: 'inv-test-preserve',
        code: 'HD-TEST-PRESERVE',
        staff: regularStaff.name,
        staffId: regularStaff.id,
        items: [{ id: 'p1', name: 'Sản phẩm 1', quantity: 2, price: 100000, total: 200000 }],
        totalAmount: 200000,
        paidAmount: 200000,
        kind: 'sales',
        status: 'completed'
      });

      const cashEntry = store.createCashbookEntry({
        type: 'receipt',
        amount: 200000,
        creator: regularStaff.name,
        description: 'Thu tiền bán hàng hóa đơn HD-TEST-PRESERVE'
      });

      const adminLogin = await dispatch(handler, {
        method: 'POST',
        url: '/api/auth/login',
        body: { storeCode: 'CS01', username: 'admin_cs01', password: 'demo_cs01_pass' }
      });
      const token = adminLogin.json().token;

      const deleteRes = await dispatch(handler, {
        method: 'DELETE',
        url: `/api/staff/${regularStaff.id}`,
        headers: {
          'authorization': `Bearer ${token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.json().ok).toBe(true);

      const afterList = store.listStaff();
      expect(afterList.some((s) => s.id === regularStaff.id)).toBe(false);

      const foundInvoice = store.completedSalesInvoices.find((inv) => inv.code === 'HD-TEST-PRESERVE');
      expect(foundInvoice).toBeDefined();
      expect(foundInvoice.staff).toBe('Trần Văn Xóa');
      expect(foundInvoice.totalAmount).toBe(200000);

      const foundCash = store.cashbookEntries.find((c) => c.id === cashEntry.id);
      expect(foundCash).toBeDefined();
      expect(foundCash.creator).toBe('Trần Văn Xóa');
      expect(foundCash.amount).toBe(200000);
    });
  });
});
