import { describe, it, expect, beforeEach } from 'vitest';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
// @ts-expect-error JS backend module
import { createPosApiHandler, isDateDependentEndpoint } from '../server/routes/posApi.js';
// @ts-expect-error JS backend module
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-expect-error JS backend module
import { generateAuthToken } from '../server/services/authService.js';
import { getHttpEtagEntry, setHttpEtagEntry, clearStoreCache } from '../lib/cache/posCache';
import './testEnvGuard.js';

function createMockRequest({ method = 'GET', url = '/api/pos/bootstrap?tier=1', headers = {}, body = null }: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  const payloadBuffer = body != null ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) : null;
  const req: any = {
    method,
    url,
    headers: {
      host: '127.0.0.1:3001',
      ...headers
    },
    async *[Symbol.asyncIterator]() {
      if (payloadBuffer) yield payloadBuffer;
    },
    on(event: string, handler: (...args: any[]) => void) {
      if (event === 'data' && payloadBuffer) handler(payloadBuffer);
      if (event === 'end') handler();
      return req;
    }
  };
  return req;
}

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(key: string, value: string) {
      res.headers[key.toLowerCase()] = value;
    },
    writeHead(status: number, headers: Record<string, string> = {}) {
      res.statusCode = status;
      Object.assign(res.headers, headers);
    },
    end(chunk?: Buffer | string) {
      if (chunk) res.body += chunk.toString();
    }
  };
  return res;
}

async function dispatch(handler: any, options: Parameters<typeof createMockRequest>[0]) {
  const req = createMockRequest(options);
  const res = createMockResponse();
  await handler(req, res);
  return {
    status: res.statusCode as number,
    headers: res.headers as Record<string, string>,
    json() {
      try {
        return JSON.parse(res.body);
      } catch {
        return null;
      }
    },
    text: res.body as string
  };
}

describe('P1 Unified Bootstrap, Conditional ETag 304 & Isolation Regression Suite', () => {
  let store: any;
  let handler: any;
  let adminToken: string;
  let cashierToken: string;
  let ownerToken: string;

  beforeEach(async () => {
    delete process.env.ENABLE_HTTP_ETAG;
    const tmpDir = resolve('.runtime-data/tmp');
    mkdirSync(tmpDir, { recursive: true });
    const tempPath = resolve(tmpDir, `temp_p1_bootstrap_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
    store = new PosDocumentsStore({ runtimeFilePath: tempPath, seedDocuments: [] });
    store.tenantCode = 'CS01';
    handler = createPosApiHandler(store);

    adminToken = generateAuthToken({ id: 'staff-admin', username: 'admin_cs01', role: 'admin', storeCode: 'CS01' });
    cashierToken = generateAuthToken({ id: 'staff-cashier', username: 'thungan', role: 'cashier', storeCode: 'CS01' });
    ownerToken = generateAuthToken({ id: 'owner-1', username: 'owner', role: 'owner', storeCode: 'ADMIN' });

    await clearStoreCache('CS01');
    await clearStoreCache('CS02');
  });

  it('serves Tier 1 and Tier 2 bootstrap bundles for Admin and returns 304 on conditional GET', async () => {
    const t1Res = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: { authorization: `Bearer ${adminToken}`, 'x-store-code': 'CS01' }
    });
    expect(t1Res.status).toBe(200);
    expect(t1Res.headers['etag']).toBeDefined();
    expect(t1Res.headers['cache-control']).toBe('private, no-cache');
    const t1Json = t1Res.json();
    expect(t1Json.ok).toBe(true);
    expect(t1Json.tier).toBe('1');
    expect(Array.isArray(t1Json.documents)).toBe(true);
    expect(Array.isArray(t1Json.customers)).toBe(true);
    expect(Array.isArray(t1Json.products)).toBe(true);
    expect(Array.isArray(t1Json.staff)).toBe(true);
    expect(typeof t1Json.templates).toBe('object');

    // Conditional reload with matching ETag -> 304 Not Modified, empty body
    const t1Cached = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-store-code': 'CS01',
        'if-none-match': t1Res.headers['etag']
      }
    });
    expect(t1Cached.status).toBe(304);
    expect(t1Cached.text).toBe('');

    const t2Res = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=2',
      headers: { authorization: `Bearer ${adminToken}`, 'x-store-code': 'CS01' }
    });
    expect(t2Res.status).toBe(200);
    expect(t2Res.headers['etag']).toBeDefined();
    const t2Json = t2Res.json();
    expect(t2Json.tier).toBe('2');
    expect(Array.isArray(t2Json.cashbookEntries)).toBe(true);
    expect(Array.isArray(t2Json.suppliers)).toBe(true);
    expect(t2Json.dashboardSummary).toBeDefined();
    expect(t2Json.reportSummary).toBeDefined();

    const t2Cached = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=2',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-store-code': 'CS01',
        'if-none-match': t2Res.headers['etag']
      }
    });
    expect(t2Cached.status).toBe(304);
    expect(t2Cached.text).toBe('');
  });

  it('enforces RBAC stripping and separate ETags for Cashier, and blocks Owner/cross-store access', async () => {
    const adminT1 = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: { authorization: `Bearer ${adminToken}`, 'x-store-code': 'CS01' }
    });
    const cashierT1 = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' }
    });
    expect(cashierT1.status).toBe(200);
    expect(cashierT1.headers['etag']).not.toBe(adminT1.headers['etag']);
    expect(cashierT1.json().staff).toEqual([]);

    const cashierT2 = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=2',
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' }
    });
    expect(cashierT2.status).toBe(200);
    const c2Json = cashierT2.json();
    expect(c2Json.suppliers).toBeUndefined();
    expect(c2Json.cashbookEntries).toBeUndefined();
    expect(c2Json.dashboardSummary).toBeUndefined();
    expect(c2Json.reportSummary).toBeUndefined();
    expect(Array.isArray(c2Json.warehouses)).toBe(true);

    // Owner on ADMIN cannot call facility bootstrap
    const ownerRes = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-store-code': 'ADMIN' }
    });
    expect(ownerRes.status).toBe(403);
  });

  it('invalidates bootstrap ETag immediately upon store mutation and marks tier=2 date-dependent', async () => {
    expect(isDateDependentEndpoint('/api/pos/bootstrap', new URLSearchParams('tier=1'))).toBe(false);
    expect(isDateDependentEndpoint('/api/pos/bootstrap', new URLSearchParams('tier=2'))).toBe(true);

    const first = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: { authorization: `Bearer ${adminToken}`, 'x-store-code': 'CS01' }
    });
    store.createProduct({ code: 'P_NEW_BOOTSTRAP', name: 'SP Bootstrap', basePrice: 10000, unit: 'Cái', stockOnHand: 5 });

    const second = await dispatch(handler, {
      url: '/api/pos/bootstrap?tier=1',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'x-store-code': 'CS01',
        'if-none-match': first.headers['etag']
      }
    });
    expect(second.status).toBe(200);
    expect(second.headers['etag']).not.toBe(first.headers['etag']);
  });

  it('persists HTTP ETag entries per storeCode in posCache and wipes them cleanly on clearStoreCache', async () => {
    await setHttpEtagEntry('CS01', 'CS01:admin:staff-1:/api/pos/bootstrap?tier=1', '"CS01-abc"', { ok: true, tier: '1' });
    await setHttpEtagEntry('CS02', 'CS02:admin:staff-2:/api/pos/bootstrap?tier=1', '"CS02-xyz"', { ok: true, tier: '1' });

    expect((await getHttpEtagEntry('CS01', 'CS01:admin:staff-1:/api/pos/bootstrap?tier=1'))?.etag).toBe('"CS01-abc"');
    await clearStoreCache('CS01');
    expect(await getHttpEtagEntry('CS01', 'CS01:admin:staff-1:/api/pos/bootstrap?tier=1')).toBeNull();
    expect((await getHttpEtagEntry('CS02', 'CS02:admin:staff-2:/api/pos/bootstrap?tier=1'))?.etag).toBe('"CS02-xyz"');
  });
});
