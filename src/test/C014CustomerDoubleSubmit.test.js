import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const servers = [];
const tempDirs = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        })
    )
  );

  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });
});

function createTempStore(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-c014-test-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({
    runtimeFilePath: join(dir, 'pos-runtime.json'),
    ...options
  });
}

async function startTestServer(options = {}) {
  const handler = createPosApiHandler(options.store ?? createTempStore(), options.services ?? {});
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) {
      return;
    }
    response.statusCode = 404;
    response.end();
  });

  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve test server address');
  }

  return `http://127.0.0.1:${address.port}`;
}

async function postJson(baseUrl, path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

describe('C014 — Customer Double-Submit & Duplicate Code Prevention', () => {
  describe('PosDocumentsStore.createCustomer', () => {
    it('(1) successfully creates a new customer with a custom code', () => {
      const store = createTempStore();
      const customer = store.createCustomer({
        code: 'KH_UNIQUE_01',
        name: 'Nguyễn Văn A',
        phone: '0901234567'
      });

      expect(customer).toBeTruthy();
      expect(customer.code).toBe('KH_UNIQUE_01');
      expect(customer.name).toBe('Nguyễn Văn A');
      expect(store.customers.some((c) => c.code === 'KH_UNIQUE_01')).toBe(true);
    });

    it('(2) throws CUSTOMER_CODE_EXISTS with code details when code already exists', () => {
      const store = createTempStore();
      store.createCustomer({
        code: 'KH_DUP_01',
        name: 'Khách thứ nhất'
      });

      expect(() => {
        store.createCustomer({
          code: 'KH_DUP_01',
          name: 'Khách thứ hai'
        });
      }).toThrowError('CUSTOMER_CODE_EXISTS');

      try {
        store.createCustomer({ code: 'KH_DUP_01', name: 'Khách thứ ba' });
      } catch (err) {
        expect(err.details).toEqual({ code: 'KH_DUP_01' });
      }
    });

    it('(3) throws CUSTOMER_CODE_EXISTS when code matches case-insensitively', () => {
      const store = createTempStore();
      store.createCustomer({
        code: 'KH_UPPER',
        name: 'Khách hoa'
      });

      expect(() => {
        store.createCustomer({
          code: 'kh_upper',
          name: 'Khách thường'
        });
      }).toThrowError('CUSTOMER_CODE_EXISTS');

      expect(() => {
        store.createCustomer({
          code: 'Kh_Upper',
          name: 'Khách hỗn hợp'
        });
      }).toThrowError('CUSTOMER_CODE_EXISTS');
    });

    it('(4) throws CUSTOMER_CODE_EXISTS when code contains whitespace around existing code', () => {
      const store = createTempStore();
      store.createCustomer({
        code: 'KH_SPACE',
        name: 'Khách chuẩn'
      });

      expect(() => {
        store.createCustomer({
          code: '  KH_SPACE  ',
          name: 'Khách có khoảng trắng'
        });
      }).toThrowError('CUSTOMER_CODE_EXISTS');
    });

    it('(5) duplicate rejection does NOT increment customerSequence', () => {
      const store = createTempStore();
      store.createCustomer({ code: 'KH_A', name: 'Khách A' });
      const initialSequence = store.customerSequence;

      expect(() => {
        store.createCustomer({ code: 'KH_A', name: 'Khách A trùng' });
      }).toThrow();

      expect(store.customerSequence).toBe(initialSequence);
    });

    it('(6) duplicate rejection does NOT mutate customer array or leave orphan records', () => {
      const store = createTempStore();
      store.createCustomer({ code: 'KH_B', name: 'Khách B' });
      const initialCount = store.customers.length;

      try {
        store.createCustomer({ code: 'KH_B', name: 'Khách B trùng' });
      } catch {
        // expected
      }

      expect(store.customers.length).toBe(initialCount);
      expect(store.customers.filter((c) => c.code === 'KH_B').length).toBe(1);
    });

    it('(7) successfully auto-generates KHxxxxxx when code is omitted or empty', () => {
      const store = createTempStore();
      const customer = store.createCustomer({
        name: 'Khách không có mã'
      });

      expect(customer.code).toMatch(/^KH\d{6}$/);
      expect(customer.id).toMatch(/^kh-\d{6}$/);
      expect(store.customers.some((c) => c.id === customer.id)).toBe(true);
    });

    it('(8) auto-generated code skips existing numeric codes to prevent collisions', () => {
      const store = createTempStore();
      const nextSeq = store.customerSequence + 1;
      const collidingCode = `KH${String(nextSeq).padStart(6, '0')}`;

      // Manually add a customer with that exact auto-generated code
      store.customers.push({
        id: `kh-${String(nextSeq).padStart(6, '0')}`,
        code: collidingCode,
        name: 'Pre-existing customer with collision code'
      });

      // Now create a customer with no code: it should detect collision and increment past it
      const autoCustomer = store.createCustomer({
        name: 'Khách tự sinh tránh trùng'
      });

      expect(autoCustomer.code).not.toBe(collidingCode);
      expect(store.customers.filter((c) => c.code === collidingCode).length).toBe(1);
    });

    it('(9) consecutive creations without code produce distinct customers and sequential IDs', () => {
      const store = createTempStore();
      const c1 = store.createCustomer({ name: 'Khách 1' });
      const c2 = store.createCustomer({ name: 'Khách 2' });
      const c3 = store.createCustomer({ name: 'Khách 3' });

      expect(c1.code).not.toBe(c2.code);
      expect(c2.code).not.toBe(c3.code);
      expect(c1.id).not.toBe(c2.id);
      expect(c2.id).not.toBe(c3.id);
    });
  });

  describe('HTTP API POST /api/pos/customers', () => {
    it('(10) returns HTTP 201 with customer JSON on valid unique code', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      const response = await postJson(baseUrl, '/api/pos/customers', {
        name: 'Trần Thị B',
        code: 'KH_API_01',
        phone: '0988776655'
      });

      expect(response.status).toBe(201);
      const payload = await response.json();
      expect(payload.code).toBe('KH_API_01');
      expect(payload.name).toBe('Trần Thị B');
    });

    it('(11) returns HTTP 409 Conflict with CUSTOMER_CODE_EXISTS payload on duplicate code', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      const firstResponse = await postJson(baseUrl, '/api/pos/customers', {
        name: 'Lê Văn C',
        code: 'KH_DUP_API'
      });
      expect(firstResponse.status).toBe(201);

      const secondResponse = await postJson(baseUrl, '/api/pos/customers', {
        name: 'Lê Văn C Bản Sao',
        code: 'KH_DUP_API'
      });
      expect(secondResponse.status).toBe(409);

      const errorPayload = await secondResponse.json();
      expect(errorPayload.ok).toBe(false);
      expect(errorPayload.error).toBe('CUSTOMER_CODE_EXISTS');
      expect(errorPayload.message).toBe('Mã khách hàng đã tồn tại trong hệ thống.');
      expect(errorPayload.details).toEqual({ code: 'KH_DUP_API' });
    });

    it('(12) returns HTTP 409 Conflict when duplicate code is sent with different case', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      await postJson(baseUrl, '/api/pos/customers', {
        name: 'Khách Hoa',
        code: 'KH_CASE_TEST'
      });

      const duplicateResponse = await postJson(baseUrl, '/api/pos/customers', {
        name: 'Khách Thường',
        code: 'kh_case_test'
      });

      expect(duplicateResponse.status).toBe(409);
      const errorPayload = await duplicateResponse.json();
      expect(errorPayload.error).toBe('CUSTOMER_CODE_EXISTS');
    });

    it('(13) returns HTTP 201 for auto-generated customer code when no code is sent', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      const response = await postJson(baseUrl, '/api/pos/customers', {
        name: 'Khách Không Mã API'
      });

      expect(response.status).toBe(201);
      const payload = await response.json();
      expect(payload.code).toMatch(/^KH\d{6}$/);
    });

    it('(14) store data integrity: state after 409 error remains completely intact and valid', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      // Create valid
      await postJson(baseUrl, '/api/pos/customers', { name: 'Khách 1', code: 'KH_INT_01' });

      // Trigger 409
      const dupRes = await postJson(baseUrl, '/api/pos/customers', { name: 'Khách 1 trùng', code: 'KH_INT_01' });
      expect(dupRes.status).toBe(409);

      // Subsequent valid creation succeeds normally
      const nextRes = await postJson(baseUrl, '/api/pos/customers', { name: 'Khách 2', code: 'KH_INT_02' });
      expect(nextRes.status).toBe(201);

      // Customer count is as expected
      const customers = store.getCustomers();
      expect(customers.filter((c) => c.code === 'KH_INT_01').length).toBe(1);
      expect(customers.filter((c) => c.code === 'KH_INT_02').length).toBe(1);
    });
  });

  describe('Concurrency & Rapid Double-Submit Safety', () => {
    it('(15) two rapid concurrent POST requests with the same code yield exactly 1 success (201) and 1 conflict (409)', async () => {
      const store = createTempStore();
      const baseUrl = await startTestServer({ store });

      const [res1, res2] = await Promise.all([
        postJson(baseUrl, '/api/pos/customers', { name: 'Double Submit 1', code: 'KH_RACE_01' }),
        postJson(baseUrl, '/api/pos/customers', { name: 'Double Submit 2', code: 'KH_RACE_01' })
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([201, 409]);

      // Exactly 1 customer with this code in store
      const customersWithCode = store.getCustomers().filter((c) => c.code === 'KH_RACE_01');
      expect(customersWithCode.length).toBe(1);
    });

    it('(16) simulated synchronous double-submit ref guard prevents second invocation while in flight', async () => {
      let callCount = 0;
      let resolveFirstSubmit;
      const firstSubmitPromise = new Promise((resolve) => {
        resolveFirstSubmit = resolve;
      });

      // Simulation of isLocalSubmittingRef / isSubmittingCustomerRef logic
      const isSubmittingRef = { current: false };

      const handleSubmit = async () => {
        if (isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        callCount++;
        try {
          await firstSubmitPromise;
        } finally {
          isSubmittingRef.current = false;
        }
      };

      // First click
      const p1 = handleSubmit();
      expect(isSubmittingRef.current).toBe(true);

      // Rapid second click in same tick
      const p2 = handleSubmit();

      // Rapid third click
      const p3 = handleSubmit();

      // Resolve in-flight promise
      resolveFirstSubmit();
      await Promise.all([p1, p2, p3]);

      // Guard ensured underlying submit only ran once!
      expect(callCount).toBe(1);
      expect(isSubmittingRef.current).toBe(false);

      // Subsequent legitimate click can run again after completion
      await handleSubmit();
      expect(callCount).toBe(2);
    });
  });
});
