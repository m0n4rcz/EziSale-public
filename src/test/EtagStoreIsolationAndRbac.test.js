import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { createPosApiHandler, generateResourceEtag, matchEtag, normalizeQueryString } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { generateAuthToken } from '../server/services/authService.js';
import './testEnvGuard.js';

function createMockRequest({
  method = 'GET',
  url = '/api/pos/products',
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

describe('EtagStoreIsolationAndRbac - Phase 1 HTTP ETag & Caching Specifications', () => {
  let store;
  let handler;
  let adminCs01Token;
  let cashierCs01Token;
  let adminCs02Token;

  beforeEach(() => {
    delete process.env.ENABLE_HTTP_ETAG;
    const tmpDir = resolve('.runtime-data/tmp');
    mkdirSync(tmpDir, { recursive: true });
    const tempPath = resolve(tmpDir, `temp_test_etag_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
    store = new PosDocumentsStore({ runtimeFilePath: tempPath, seedDocuments: [] });
    // Ensure store has at least one product
    if (store.products.length === 0) {
      store.createProduct({
        code: 'TEST_PROD_CACHE',
        name: 'Sản phẩm Test ETag',
        unit: 'Cái',
        basePrice: 50000
      });
    }

    handler = createPosApiHandler(store, {}, { authEnforced: true });

    adminCs01Token = generateAuthToken({
      id: 'staff-cs01-admin',
      username: 'admin_cs01',
      code: 'admin_cs01',
      name: 'Quản trị viên (Chi nhánh Trung tâm)',
      role: 'admin',
      storeCode: 'CS01'
    }, 'CS01');

    cashierCs01Token = generateAuthToken({
      id: 'staff-cs01-cashier',
      username: 'cashier_cs01',
      code: 'cashier_cs01',
      name: 'Thu ngân (Chi nhánh Trung tâm)',
      role: 'cashier',
      storeCode: 'CS01'
    }, 'CS01');

    adminCs02Token = generateAuthToken({
      id: 'staff-cs02-admin',
      username: 'admin_cs02',
      code: 'admin_cs02',
      name: 'Quản trị viên (Chi nhánh Thủ Đức)',
      role: 'admin',
      storeCode: 'CS02'
    }, 'CS02');
  });

  afterEach(() => {
    delete process.env.ENABLE_HTTP_ETAG;
    vi.restoreAllMocks();
  });

  describe('1. Standard ETag Generation and 304 Response', () => {
    it('returns 200 OK with ETag, Cache-Control: private, no-cache, and Vary header on first GET', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(res.status).toBe(200);
      expect(res.headers['etag']).toBeDefined();
      expect(res.headers['etag']).toMatch(/^"CS01-[a-f0-9]{16}"$/);
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers['vary']).toBe('Accept-Encoding, X-Store-Code, Authorization');
      expect(res.json()).toBeDefined();
    });

    it('returns 304 Not Modified with empty body when If-None-Match matches', async () => {
      // 1. Initial GET
      const firstRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const etag = firstRes.headers['etag'];
      expect(etag).toBeDefined();

      // 2. Conditional GET with If-None-Match
      const secondRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': etag
        }
      });

      expect(secondRes.status).toBe(304);
      expect(secondRes.headers['etag']).toBe(etag);
      expect(secondRes.headers['cache-control']).toBe('private, no-cache');
      expect(secondRes.text).toBe('');
    });

    it('bypasses expensive report computation completely on 304 Not Modified', async () => {
      // 1. First fetch to obtain ETag
      const firstRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const etag = firstRes.headers['etag'];
      expect(firstRes.status).toBe(200);
      expect(etag).toBeDefined();

      // 2. Spy on store.getDashboardReport
      const spyReport = vi.spyOn(store, 'getDashboardReport');

      // 3. Conditional GET with If-None-Match
      const secondRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': etag
        }
      });

      expect(secondRes.status).toBe(304);
      expect(secondRes.text).toBe('');
      // Crucial: getDashboardReport must NEVER have been called!
      expect(spyReport).not.toHaveBeenCalled();
    });
  });

  describe('2. Security Guard & Precedence (Auth & RBAC run BEFORE 304)', () => {
    it('returns 401 UNAUTHORIZED even with valid ETag when no Authorization header is provided', async () => {
      // First get valid ETag with credentials
      const firstRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const etag = firstRes.headers['etag'];

      // Send unauthenticated request with valid ETag
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'x-store-code': 'CS01',
          'if-none-match': etag
        }
      });

      expect(res.status).toBe(401);
      expect(res.json().error).toBe('UNAUTHORIZED');
    });

    it('returns 401 INVALID_TOKEN even with valid ETag when invalid token is provided', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': 'Bearer fake-invalid-token',
          'x-store-code': 'CS01',
          'if-none-match': '"CS01-1234567890abcdef"'
        }
      });

      expect(res.status).toBe(401);
      expect(res.json().error).toBe('INVALID_TOKEN');
    });

    it('returns 403 FORBIDDEN_ROLE when Cashier attempts to access Reports even with valid Admin ETag', async () => {
      // Admin gets ETag for dashboard
      const firstRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const adminEtag = firstRes.headers['etag'];

      // Cashier sends request to /api/reports/dashboard with Admin's ETag
      const cashierRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/reports/dashboard',
        headers: {
          'authorization': `Bearer ${cashierCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': adminEtag
        }
      });

      expect(cashierRes.status).toBe(403);
      expect(cashierRes.json().error).toBe('FORBIDDEN_ROLE');
    });

    it('returns 403 FORBIDDEN_CROSS_STORE when CS01 token is used on CS02 even with matching ETag', async () => {
      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS02',
          'if-none-match': '"CS02-1234567890abcdef"'
        }
      });

      expect(res.status).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN_CROSS_STORE');
    });
  });

  describe('3. Store & Role ETag Isolation', () => {
    it('CS02 request sending CS01 ETag does not match and returns 200 OK with CS02 ETag', async () => {
      // 1. Get CS01 ETag
      const res1 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const cs01Etag = res1.headers['etag'];
      expect(cs01Etag).toMatch(/^"CS01-/);

      // 2. Dispatch for CS02 with adminCs02Token and CS01's ETag
      const res2 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs02Token}`,
          'x-store-code': 'CS02',
          'if-none-match': cs01Etag
        }
      });

      expect(res2.status).toBe(200);
      expect(res2.headers['etag']).toMatch(/^"CS02-/);
      expect(res2.headers['etag']).not.toBe(cs01Etag);
    });

    it('Cashier sending Admin ETag on permitted endpoint receives 200 OK with Cashier ETag', async () => {
      // 1. Admin gets ETag for products
      const adminRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const adminEtag = adminRes.headers['etag'];

      // 2. Cashier sends request with Admin's ETag
      const cashierRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${cashierCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': adminEtag
        }
      });

      expect(cashierRes.status).toBe(200);
      expect(cashierRes.headers['etag']).toBeDefined();
      expect(cashierRes.headers['etag']).not.toBe(adminEtag);
    });
  });

  describe('4. Cache Invalidation on Store Mutation', () => {
    it('invalidates previous ETag when store mutates (e.g. new product added)', async () => {
      // 1. Initial GET
      const firstRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const initialEtag = firstRes.headers['etag'];

      // 2. Mutation occurs
      store.createProduct({
        code: `PROD_MUT_${Date.now()}`,
        name: 'Sản phẩm mới thêm',
        unit: 'Hộp',
        basePrice: 99000
      });

      // 3. Conditional GET with old ETag
      const secondRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': initialEtag
        }
      });

      expect(secondRes.status).toBe(200);
      expect(secondRes.headers['etag']).toBeDefined();
      expect(secondRes.headers['etag']).not.toBe(initialEtag);
    });
  });

  describe('5. Query String Normalization & Date-Key Dependency', () => {
    it('normalizes query params so key ordering produces identical ETag', async () => {
      const res1 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/documents?limit=10&page=2',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });

      const res2 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/documents?page=2&limit=10',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(res1.headers['etag']).toBe(res2.headers['etag']);
    });

    it('different query parameter values produce different ETags', async () => {
      const res1 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/documents?page=1',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });

      const res2 = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/documents?page=2',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });

      expect(res1.headers['etag']).not.toBe(res2.headers['etag']);
    });
  });

  describe('6. Feature Flag Rollback (ENABLE_HTTP_ETAG=false)', () => {
    it('omits ETag and returns no-store when ENABLE_HTTP_ETAG=false', async () => {
      process.env.ENABLE_HTTP_ETAG = 'false';

      const res = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': '"CS01-dummy"'
        }
      });

      expect(res.status).toBe(200);
      expect(res.headers['etag']).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');
    });
  });

  describe('7. Strict Method & Category Restriction', () => {
    it('supports HEAD method for 304 conditional check', async () => {
      const getRes = await dispatch(handler, {
        method: 'GET',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      const etag = getRes.headers['etag'];

      const headRes = await dispatch(handler, {
        method: 'HEAD',
        url: '/api/pos/products',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': etag
        }
      });

      expect(headRes.status).toBe(304);
      expect(headRes.headers['etag']).toBe(etag);
      expect(headRes.text).toBe('');
    });

    it('excludes Category (b) endpoints (auth/me, auth/tenants, print-templates) from ETag', async () => {
      const resMe = await dispatch(handler, {
        method: 'GET',
        url: '/api/auth/me',
        headers: { 'authorization': `Bearer ${adminCs01Token}` }
      });
      expect(resMe.status).toBe(200);
      expect(resMe.headers['etag']).toBeUndefined();
      expect(resMe.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');

      const resTenants = await dispatch(handler, {
        method: 'GET',
        url: '/api/auth/tenants'
      });
      expect(resTenants.status).toBe(200);
      expect(resTenants.headers['etag']).toBeUndefined();

      const resTemplates = await dispatch(handler, {
        method: 'GET',
        url: '/api/print-templates',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01'
        }
      });
      expect(resTemplates.status).toBe(200);
      expect(resTemplates.headers['etag']).toBeUndefined();
    });

    it('mutations (POST, PUT, DELETE) never receive 304 or ETag and always return no-store', async () => {
      const postRes = await dispatch(handler, {
        method: 'POST',
        url: '/api/cashbook/entries',
        headers: {
          'authorization': `Bearer ${adminCs01Token}`,
          'x-store-code': 'CS01',
          'if-none-match': '"CS01-dummy"'
        },
        body: {
          type: 'receipt',
          amount: 50000,
          category: 'Thu test',
          paymentMethod: 'Tiền mặt'
        }
      });
      expect(postRes.status).toBe(201);
      expect(postRes.headers['etag']).toBeUndefined();
      expect(postRes.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');
    });
  });

  describe('8. Graceful Shutdown & Local Write Flush', () => {
    it('waitForPendingWrites returns true immediately when flushing local stores', async () => {
      const { waitForPendingWrites } = await import('../server/store/tenantStoreManager.js');
      const result = await waitForPendingWrites(500);
      expect(result).toBe(true);
    });
  });
});

