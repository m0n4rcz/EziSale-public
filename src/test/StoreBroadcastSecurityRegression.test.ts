import { describe, it, expect } from 'vitest';
// @ts-expect-error JS module without declaration
import { createPosApiHandler } from '../server/routes/posApi.js';
// @ts-expect-error JS module without declaration
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-expect-error JS module without declaration
import { verifyStoreCredentials, generateAuthToken, SYSTEM_ACCOUNTS } from '../server/services/authService.js';

function createMockRequest({
  method = 'GET',
  url = '/api/notifications',
  headers = {},
  body = null
}: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: any;
}) {
  const payloadBuffer = body != null ? Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) : null;
  const req = {
    method,
    url,
    headers: {
      host: '127.0.0.1:3002',
      'content-type': 'application/json',
      ...headers
    },
    async *[Symbol.asyncIterator]() {
      if (payloadBuffer) {
        yield payloadBuffer;
      }
    },
    on(event: string, handler: (chunk?: any) => void) {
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
  const res: any = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key: string, value: string) {
      res.headers[key.toLowerCase()] = value;
    },
    writeHead(status: number, headers = {}) {
      res.statusCode = status;
      Object.assign(res.headers, headers);
    },
    end(chunk?: any) {
      if (chunk) {
        res.body += chunk.toString();
      }
    }
  };
  return res;
}

describe('Store Broadcast Security & Separation of Duties (2 Stores Forbidden From Broadcasting)', () => {
  const cs01Store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null as any });
  cs01Store.tenantCode = 'CS01';
  cs01Store.tenantName = 'Chi nhánh Trung tâm';
  cs01Store.notifications = [];
  cs01Store.persist = () => {};

  const cs02Store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null as any });
  cs02Store.tenantCode = 'CS02';
  cs02Store.tenantName = 'Chi nhánh Thủ Đức';
  cs02Store.notifications = [];
  cs02Store.persist = () => {};

  const handler = createPosApiHandler(cs01Store);

  // Generate tokens
  const ownerUser = verifyStoreCredentials('CS01', 'owner', '9999');
  const ownerToken = generateAuthToken(ownerUser, 'CS01');

  const cs01AdminUser = verifyStoreCredentials('CS01', 'admin_cs01', '6868');
  const cs01AdminToken = generateAuthToken(cs01AdminUser, 'CS01');

  const cs01CashierUser = verifyStoreCredentials('CS01', 'cashier_cs01', '1111');
  const cs01CashierToken = generateAuthToken(cs01CashierUser, 'CS01');

  const cs02AdminUser = verifyStoreCredentials('CS02', 'admin_cs02', '8686');
  const cs02AdminToken = generateAuthToken(cs02AdminUser, 'CS02');

  const cs02CashierUser = verifyStoreCredentials('CS02', 'cashier_cs02', '2222');
  const cs02CashierToken = generateAuthToken(cs02CashierUser, 'CS02');

  it('verifies owner account credentials and role separation', () => {
    expect(ownerUser).toBeDefined();
    expect(ownerUser.username).toBe('owner');
    expect(ownerUser.role).toBe('owner');
    expect(ownerUser.name).toBe('Ban Quản Trị Hệ Thống');

    // Password login
    const ownerWithPass = verifyStoreCredentials('CS01', 'owner', 'demo_owner_pass');
    expect(ownerWithPass).toBeDefined();
    expect(ownerWithPass.role).toBe('owner');
  });

  it('strictly FORBIDS CS01 admin ("admin_cs01") from broadcasting messages', async () => {
    const req = createMockRequest({
      method: 'POST',
      url: '/api/notifications',
      headers: {
        authorization: `Bearer ${cs01AdminToken}`,
        'x-store-code': 'CS01'
      },
      body: {
        title: 'Tin từ CS01',
        content: 'Nội dung trái phép từ CS01',
        target_store: 'all'
      }
    });
    const res = createMockResponse();
    await handler(req, res);

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error).toBe('FORBIDDEN');
    expect(body.message).toContain('Cơ sở không có quyền phát thông báo');
  });

  it('strictly FORBIDS CS02 admin ("admin_cs02") from broadcasting messages', async () => {
    const req = createMockRequest({
      method: 'POST',
      url: '/api/notifications',
      headers: {
        authorization: `Bearer ${cs02AdminToken}`,
        'x-store-code': 'CS02'
      },
      body: {
        title: 'Tin từ CS02',
        content: 'Nội dung trái phép từ CS02',
        target_store: 'all'
      }
    });
    const res = createMockResponse();
    await handler(req, res);

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error).toBe('FORBIDDEN');
    expect(body.message).toContain('Cơ sở không có quyền phát thông báo');
  });

  it('strictly FORBIDS cashiers at both stores from broadcasting messages', async () => {
    for (const token of [cs01CashierToken, cs02CashierToken]) {
      const req = createMockRequest({
        method: 'POST',
        url: '/api/notifications',
        headers: { authorization: `Bearer ${token}` },
        body: { title: 'Tin thu ngân', content: 'Nội dung' }
      });
      const res = createMockResponse();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    }
  });

  it('allows owner to broadcast message and forces sender name to Ban Quản Trị Hệ Thống', async () => {
    const req = createMockRequest({
      method: 'POST',
      url: '/api/notifications',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-store-code': 'CS01'
      },
      body: {
        title: 'Cập nhật bảng giá toàn hệ thống',
        content: 'Áp dụng chiết khấu 10% từ 14h.',
        priority: 'important',
        target_store: 'all'
      }
    });
    const res = createMockResponse();
    await handler(req, res);

    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body.ok).toBe(true);
    expect(body.notification.title).toBe('Cập nhật bảng giá toàn hệ thống');
    expect(body.notification.sender_name).toBe('Ban Quản Trị Hệ Thống');
    expect(body.notification.sender_role).toBe('owner');
  });

  it('strictly blocks store facilities from deleting/recalling notifications', async () => {
    const req = createMockRequest({
      method: 'DELETE',
      url: '/api/notifications/some-id',
      headers: { authorization: `Bearer ${cs01AdminToken}` }
    });
    const res = createMockResponse();
    await handler(req, res);

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error).toBe('FORBIDDEN');
    expect(body.message).toContain('Cơ sở không có quyền thu hồi thông báo');
  });

  it('allows owner to delete/recall notifications', async () => {
    // Add notif to cs01Store first
    const n = cs01Store.addNotification({ title: 'Test', content: 'Test' });

    const req = createMockRequest({
      method: 'DELETE',
      url: `/api/notifications/${n.id}`,
      headers: { authorization: `Bearer ${ownerToken}` }
    });
    const res = createMockResponse();
    await handler(req, res);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.ok).toBe(true);
  });
});
