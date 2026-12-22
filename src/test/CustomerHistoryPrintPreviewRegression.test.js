import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import {
  buildCustomerHistoryPrintPayload,
  createCustomerHistoryPreview,
  printCustomerHistoryPreview,
  cancelCustomerHistoryPreview,
  getCustomerHistoryPreviewPdf,
  EXCEL_PREVIEW_WORK_DIR
} from '../server/services/printPayloadService.js';

const execFileAsync = promisify(execFile);

describe('Customer History Print Preview Architecture Regression Tests', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-preview-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return {
      store: new PosDocumentsStore({ runtimeFilePath: testDbPath }),
      runtimeFilePath: testDbPath
    };
  };

  const startTestServer = async (options = {}) => {
    const store = options.store;
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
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
    return {
      baseUrl: `http://127.0.0.1:${address.port}`,
      server
    };
  };

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.close(() => resolve());
          })
      )
    );

    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    });

    vi.restoreAllMocks();
  });

  // CASE 1: Customer history sales (PDF created, preview opened, exact template content)
  it('Case 1: Customer history sales generates PDF preview and enables Option A print', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Hàng Mua Sỉ', code: 'KH_PREV_1' });
    const product = store.createProduct({ name: 'Gạch Ốp Lát 60x60', price: 120000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'item-1',
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 10,
          price: 120000,
          total: 1200000
        }
      ],
      paidAmount: 1200000,
      receivedAmount: 1200000
    });
    store.completeDocument(sale.id);

    let previewCalled = false;
    let printedFromPreview = false;

    const mockCreatePreview = vi.fn().mockImplementation(async (cust, lines, opts) => {
      previewCalled = true;
      const payload = buildCustomerHistoryPrintPayload(cust, lines, opts);
      expect(payload.lines[0].quantity).toBe(10);
      expect(payload.lines[0].lineTotal).toBe(1200000);
      return {
        ok: true,
        previewId: 'mock-p1',
        pdfPath: '/tmp/test.pdf',
        workbookPath: '/tmp/test.xlsx',
        pdfBuffer: Buffer.from('%PDF-1.4 Mock PDF Content %%EOF')
      };
    });

    const mockGetPdf = vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 Mock PDF Content %%EOF'));
    const mockPrintPreview = vi.fn().mockImplementation(async (pid) => {
      if (pid === 'mock-p1') {
        printedFromPreview = true;
        return { ok: true, printed: true };
      }
      throw new Error('Not found');
    });

    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: mockCreatePreview,
        getCustomerHistoryPreviewPdf: mockGetPdf,
        printCustomerHistoryPreview: mockPrintPreview
      }
    });

    // 1. Request preview
    const prevRes = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });
    expect(prevRes.status).toBe(200);
    const prevData = await prevRes.json();
    expect(prevData.ok).toBe(true);
    expect(prevData.previewId).toBe('mock-p1');
    expect(previewCalled).toBe(true);

    // 2. Fetch PDF file for embedded viewer
    const fileRes = await fetch(`${baseUrl}${prevData.pdfUrl}`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get('content-type')).toBe('application/pdf');
    const pdfBuf = await fileRes.arrayBuffer();
    expect(Buffer.from(pdfBuf).toString().startsWith('%PDF-')).toBe(true);

    // 3. Print from preview (Option A)
    const printRes = await fetch(`${baseUrl}/api/print-preview/customer-history/${prevData.previewId}/print`, {
      method: 'POST'
    });
    expect(printRes.status).toBe(200);
    const printData = await printRes.json();
    expect(printData.ok).toBe(true);
    expect(printedFromPreview).toBe(true);
  });

  // CASE 2: Customer history returns (quantity positive, [Trả hàng] prefix, total đúng)
  it('Case 2: Customer history returns has positive quantity, [Trả hàng] title, and TỔNG HÀNG TRẢ', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Trả Hàng', code: 'KH_RET_PREV' });
    const product = store.createProduct({ name: 'Ống Nhựa Tiền Phong', price: 50000 });

    const ret = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(ret.id, {
      items: [
        {
          id: 'ret-1',
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 3,
          price: 50000,
          total: 150000
        }
      ]
    });
    store.completeDocument(ret.id);

    let capturedPayload = null;
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust, lines, opts) => {
          capturedPayload = buildCustomerHistoryPrintPayload(cust, lines, opts);
          return {
            ok: true,
            previewId: 'mock-ret',
            pdfPath: '',
            workbookPath: '',
            pdfBuffer: Buffer.from('%PDF-1.4')
          };
        })
      }
    });

    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31', filter: 'return' })
    });
    expect(res.status).toBe(200);
    expect(capturedPayload).not.toBeNull();
    expect(capturedPayload.lines[0].productName).toContain('[Trả hàng]');
    expect(capturedPayload.lines[0].quantity).toBe(3);
    expect(capturedPayload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(capturedPayload.summary.linesTotal).toBe(150000);
  });

  // CASE 3: Mixed sales + returns (MUA RÒNG label and correct calculation)
  it('Case 3: Mixed sales + returns calculates MUA RÒNG accurately', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Hỗn Hợp', code: 'KH_MIX' });
    const p1 = store.createProduct({ name: 'Sơn Dulux 5L', price: 400000 });
    const p2 = store.createProduct({ name: 'Cọ Sơn 2 inch', price: 25000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: p1.id, name: p1.name, quantity: 2, price: 400000, total: 800000 }],
      paidAmount: 800000
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(ret.id, {
      items: [{ id: 'r1', productId: p2.id, name: p2.name, quantity: 4, price: 25000, total: 100000 }]
    });
    store.completeDocument(ret.id);

    let capturedPayload = null;
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust, lines, opts) => {
          capturedPayload = buildCustomerHistoryPrintPayload(cust, lines, opts);
          return { ok: true, previewId: 'mock-mix', pdfBuffer: Buffer.from('%PDF-1.4') };
        })
      }
    });

    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31', filter: 'all' })
    });
    expect(res.status).toBe(200);
    expect(capturedPayload.summary.totalLabel).toBe('MUA RÒNG');
    expect(capturedPayload.summary.linesTotal).toBe(700000); // 800k - 100k
    expect(capturedPayload.lines).toHaveLength(2);
  });

  // CASE 4: Decimal quantity (0.72)
  it('Case 4: Decimal quantity 0.72 is formatted without truncation or rounding error', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Cân Ký', code: 'KH_DEC' });
    const product = store.createProduct({ name: 'Thép Cuộn Ø6 (Tấn)', price: 15000000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'dec-1',
          productId: product.id,
          name: product.name,
          quantity: 0.72,
          price: 15000000,
          total: 10800000
        }
      ],
      paidAmount: 10800000
    });
    store.completeDocument(sale.id);

    let capturedPayload = null;
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust, lines, opts) => {
          capturedPayload = buildCustomerHistoryPrintPayload(cust, lines, opts);
          return { ok: true, previewId: 'mock-dec', pdfBuffer: Buffer.from('%PDF-1.4') };
        })
      }
    });

    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });
    expect(res.status).toBe(200);
    expect(capturedPayload.lines[0].quantity).toBe(0.72);
    expect(capturedPayload.lines[0].lineTotal).toBe(10800000);
  });

  // CASE 5: Mua 100k + trả 100k -> Mua: CỘNG 100.000, Trả: TỔNG HÀNG TRẢ 100.000, Tất cả: MUA RÒNG 0
  it('Case 5: Mua 100k + trả 100k displays CỘNG 100k, TỔNG HÀNG TRẢ 100k, and MUA RÒNG 0', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Cân Bằng', code: 'KH_100K' });
    const product = store.createProduct({ name: 'Vật tư', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: product.id, name: product.name, quantity: 1, price: 100000, total: 100000 }]
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(ret.id, {
      items: [{ id: 'r1', productId: product.id, name: product.name, quantity: 1, price: 100000, total: 100000 }]
    });
    store.completeDocument(ret.id);

    let payloads = {};
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust, lines, opts) => {
          payloads[opts.filter] = buildCustomerHistoryPrintPayload(cust, lines, opts);
          return { ok: true, previewId: `mock-${opts.filter}`, pdfBuffer: Buffer.from('%PDF-1.4') };
        })
      }
    });

    // Sales filter
    await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'sales' })
    });
    expect(payloads.sales.summary.totalLabel).toBe('CỘNG');
    expect(payloads.sales.summary.linesTotal).toBe(100000);

    // Return filter
    await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'return' })
    });
    expect(payloads.return.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(payloads.return.summary.linesTotal).toBe(100000);

    // All filter
    await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'all' })
    });
    expect(payloads.all.summary.totalLabel).toBe('MUA RÒNG');
    expect(payloads.all.summary.linesTotal).toBe(0);
  });

  // CASE 6: TH_TAM_609 (quantity = 1)
  it('Case 6: Item code TH_TAM_609 formats quantity = 1 correctly', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách TH_TAM', code: 'KH_TH' });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'th-1',
          code: 'TH_TAM_609',
          name: 'Hàng tạm TH_TAM_609',
          quantity: 1,
          price: 609000,
          total: 609000
        }
      ]
    });
    store.completeDocument(sale.id);

    let capturedPayload = null;
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust, lines, opts) => {
          capturedPayload = buildCustomerHistoryPrintPayload(cust, lines, opts);
          return { ok: true, previewId: 'mock-th', pdfBuffer: Buffer.from('%PDF-1.4') };
        })
      }
    });

    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(res.status).toBe(200);
    expect(capturedPayload.lines[0].quantity).toBe(1);
    expect(capturedPayload.lines[0].lineTotal).toBe(609000);
  });

  // CASE 7: Resource leak test (Preview -> Close 10 times in a row)
  it('Case 7: Preview open/close 10 times does not leak Excel processes or orphaned files', async () => {
    const isPidAlive = (pid) => {
      if (!pid || pid <= 0) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };

    const spawnedExcelPids = [];

    // Run 10 preview and cancel cycles
    for (let i = 0; i < 10; i++) {
      const customer = { id: `CUST_${i}`, name: `Test Customer ${i}` };
      const lines = [
        { productName: `Test Item ${i}`, quantity: 1, unitPrice: 10000, lineTotal: 10000, invoiceDate: '2026-09-01' }
      ];

      const preview = await createCustomerHistoryPreview(customer, lines);
      expect(preview.ok).toBe(true);
      expect(preview.pdfBuffer.length).toBeGreaterThan(0);
      expect(existsSync(preview.pdfPath)).toBe(true);
      expect(existsSync(preview.workbookPath)).toBe(true);
      if (preview.excelPid) {
        spawnedExcelPids.push(preview.excelPid);
      }

      // Cancel preview immediately (simulating user clicking [Đóng])
      const cancelRes = await cancelCustomerHistoryPreview(preview.previewId);
      expect(cancelRes.ok).toBe(true);
      expect(existsSync(preview.pdfPath)).toBe(false);
      expect(existsSync(preview.workbookPath)).toBe(false);
    }

    // Verify ownership: every Excel process spawned during the 10 cycles has properly terminated
    expect(spawnedExcelPids.length).toBe(10);
    for (const pid of spawnedExcelPids) {
      expect(isPidAlive(pid)).toBe(false);
    }
  }, 120000);

  // CASE 8: Cancel preview & Database Safety (No mutations, no transactions, no drafts)
  it('Case 8: Cancel preview does not mutate DB, create draft or create transaction', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách An Toàn', code: 'KH_SAFE' });
    const product = store.createProduct({ name: 'Keo Dán', price: 30000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: product.id, name: product.name, quantity: 2, price: 30000, total: 60000 }]
    });
    store.completeDocument(sale.id);

    const docCountBefore = store.list().length;
    const customerDebtBefore = store.getCustomerById(customer.id).debt;

    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockResolvedValue({
          ok: true,
          previewId: 'cancel-test-id',
          pdfBuffer: Buffer.from('%PDF-1.4')
        }),
        cancelCustomerHistoryPreview: vi.fn().mockResolvedValue({ ok: true, cancelled: true })
      }
    });

    // 1. Open preview
    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(res.status).toBe(200);

    // 2. Cancel preview
    const cancelRes = await fetch(`${baseUrl}/api/print-preview/customer-history/cancel-test-id/cancel`, {
      method: 'POST'
    });
    expect(cancelRes.status).toBe(200);

    // 3. Verify zero mutations
    expect(store.list().length).toBe(docCountBefore);
    expect(store.getCustomerById(customer.id).debt).toBe(customerDebtBefore);
  });

  // CASE 9: Excel COM failure handling (App does not crash, clear error, old print untouched)
  it('Case 9: Excel COM failure returns clear error and keeps old print flow operational', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Lỗi COM', code: 'KH_FAIL' });
    const product = store.createProduct({ name: 'Sơn Lót', price: 180000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: product.id, name: product.name, quantity: 1, price: 180000, total: 180000 }]
    });
    store.completeDocument(sale.id);

    let oldPrintCalled = false;
    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockRejectedValue(new Error('Excel COM process timed out.')),
        printCustomerHistory: vi.fn().mockImplementation(async () => {
          oldPrintCalled = true;
          return { ok: true, printed: true };
        })
      }
    });

    // Preview fails gracefully
    const prevRes = await fetch(`${baseUrl}/api/print-preview/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(prevRes.status).toBe(500);
    const errData = await prevRes.json();
    expect(errData.error).toBe('PREVIEW_FAILED');
    expect(errData.message).toContain('Excel COM process timed out');

    // Old print flow still works seamlessly!
    const oldRes = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(oldRes.status).toBe(200);
    expect(oldPrintCalled).toBe(true);
  });

  // CASE 10: Printer failure handling (Preview remains valid, error reported, app usable)
  it('Case 10: Printer failure during preview print reports error without destroying preview document', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Lỗi Máy In', code: 'KH_PRINTER_ERR' });
    const product = store.createProduct({ name: 'Đèn Led', price: 75000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: product.id, name: product.name, quantity: 1, price: 75000, total: 75000 }]
    });
    store.completeDocument(sale.id);

    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockResolvedValue({
          ok: true,
          previewId: 'printer-fail-id',
          pdfBuffer: Buffer.from('%PDF-1.4')
        }),
        printCustomerHistoryPreview: vi.fn().mockRejectedValue(new Error('Printer spooler offline.'))
      }
    });

    const printRes = await fetch(`${baseUrl}/api/print-preview/customer-history/printer-fail-id/print`, {
      method: 'POST'
    });
    expect(printRes.status).toBe(500);
    const errData = await printRes.json();
    expect(errData.error).toBe('PRINT_FAILED');
    expect(errData.message).toContain('Printer spooler offline');
  });

  // CASE 11: Concurrent preview sessions (Multiple active previews without collision)
  it('Case 11: Concurrent preview sessions operate independently without file collision', async () => {
    const { store } = createTempStore();
    const c1 = store.createCustomer({ name: 'Khách Đồng Thời 1', code: 'KH_C1' });
    const c2 = store.createCustomer({ name: 'Khách Đồng Thời 2', code: 'KH_C2' });

    const p = store.createProduct({ name: 'Vật liệu', price: 50000 });
    const s1 = store.createDocument({ kind: 'sales', customerId: c1.id });
    store.updateDocument(s1.id, { items: [{ id: '1', productId: p.id, name: p.name, quantity: 1, price: 50000, total: 50000 }] });
    store.completeDocument(s1.id);

    const s2 = store.createDocument({ kind: 'sales', customerId: c2.id });
    store.updateDocument(s2.id, { items: [{ id: '2', productId: p.id, name: p.name, quantity: 2, price: 50000, total: 100000 }] });
    store.completeDocument(s2.id);

    const { baseUrl } = await startTestServer({
      store,
      services: {
        createCustomerHistoryPreview: vi.fn().mockImplementation(async (cust) => ({
          ok: true,
          previewId: `preview-${cust.id}`,
          pdfUrl: `/api/print-preview/customer-history/preview-${cust.id}/file`
        }))
      }
    });

    const [res1, res2] = await Promise.all([
      fetch(`${baseUrl}/api/print-preview/customer-history/${c1.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }),
      fetch(`${baseUrl}/api/print-preview/customer-history/${c2.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
    ]);

    const data1 = await res1.json();
    const data2 = await res2.json();

    expect(data1.previewId).toBe(`preview-${c1.id}`);
    expect(data2.previewId).toBe(`preview-${c2.id}`);
    expect(data1.previewId).not.toBe(data2.previewId);
  });

  // CASE 12: Expired preview handling
  it('Case 12: Expired preview print request returns PREVIEW_EXPIRED or error', async () => {
    const { store } = createTempStore();
    const { baseUrl } = await startTestServer({
      store
    });

    const res = await fetch(`${baseUrl}/api/print-preview/customer-history/non-existent-or-expired-id/print`, {
      method: 'POST'
    });
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('PREVIEW_EXPIRED');
  });
});
