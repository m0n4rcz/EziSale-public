import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { buildCustomerHistoryPrintPayload } from '../server/services/printPayloadService.js';

describe('Customer History Old Print Flow Audit & Regression Tests', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-old-print-audit-'));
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

  // 1. Date Filtering
  it('1. Date filtering: strictly includes only transactions between fromDate 00:00:00.000 and toDate 23:59:59.999', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Date Test', code: 'KH_DATE' });
    const product = store.createProduct({ name: 'Sản phẩm Date', price: 100000 });

    // Doc 1: Before range (2026-05-01)
    const d1 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d1.id, {
      items: [{ id: 'i1', productId: product.id, name: product.name, quantity: 1, price: 100000, total: 100000 }],
      invoiceDate: '2026-05-01T10:00:00.000Z'
    });
    store.completeDocument(d1.id);

    // Doc 2: Inside range (2026-06-15)
    const d2 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d2.id, {
      items: [{ id: 'i2', productId: product.id, name: 'Sản phẩm In Range', quantity: 2, price: 100000, total: 200000 }],
      invoiceDate: '2026-06-15T10:00:00.000Z'
    });
    store.completeDocument(d2.id);

    // Doc 3: After range (2026-07-01)
    const d3 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d3.id, {
      items: [{ id: 'i3', productId: product.id, name: product.name, quantity: 1, price: 100000, total: 100000 }],
      invoiceDate: '2026-07-01T10:00:00.000Z'
    });
    store.completeDocument(d3.id);

    let capturedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      capturedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2026-06-01', toDate: '2026-06-30' })
    });

    expect(response.status).toBe(200);
    expect(capturedLines).toHaveLength(1);
    expect(capturedLines[0].productName).toBe('Sản phẩm In Range');
    expect(capturedLines[0].quantity).toBe(2);
  });

  // 2. Sales / Return Filtering
  it('2. Sales/Return filtering: honors filter = "sales", "return", or default "all"', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Filter Test', code: 'KH_FILTER' });
    const product = store.createProduct({ name: 'Gạch Men', price: 80000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 's1', productId: product.id, name: product.name, quantity: 5, price: 80000, total: 400000 }],
      invoiceDate: '2026-06-10T10:00:00.000Z'
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: sale.id });
    store.updateDocument(ret.id, {
      items: [{
        id: 'r1',
        baseLineId: 's1',
        productId: product.id,
        name: product.name,
        quantity: 2,
        originQuantity: 5,
        price: 80000,
        total: 160000
      }],
      invoiceDate: '2026-06-12T10:00:00.000Z',
      returnValue: 160000,
      refundAmount: 160000
    });
    store.completeDocument(ret.id);

    let capturedLines = null;
    let capturedOptions = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines, options) => {
      capturedLines = lines;
      capturedOptions = options;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    // Test filter: 'sales'
    await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'sales' })
    });
    expect(capturedLines).toHaveLength(1);
    expect(capturedLines[0].isReturn).toBe(false);
    expect(capturedOptions.filter).toBe('sales');

    // Test filter: 'return'
    await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter: 'return' })
    });
    expect(capturedLines).toHaveLength(1);
    expect(capturedLines[0].isReturn).toBe(true);
    expect(capturedOptions.filter).toBe('return');

    // Test default: 'all'
    await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(capturedLines).toHaveLength(2);
    expect(capturedOptions.filter).toBe('all');
  });

  // 3. Ordering
  it('3. Ordering: chronological ascending by invoiceDate', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Order Test', code: 'KH_ORDER' });
    const product = store.createProduct({ name: 'Sắt cây', price: 200000 });

    const dLate = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(dLate.id, {
      items: [{ id: 'late', productId: product.id, name: 'Late Item', quantity: 1, price: 200000, total: 200000 }],
      invoiceDate: '2026-06-20T10:00:00.000Z'
    });
    store.completeDocument(dLate.id);

    const dEarly = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(dEarly.id, {
      items: [{ id: 'early', productId: product.id, name: 'Early Item', quantity: 1, price: 200000, total: 200000 }],
      invoiceDate: '2026-06-05T10:00:00.000Z'
    });
    store.completeDocument(dEarly.id);

    let capturedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      capturedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(capturedLines).toHaveLength(2);
    expect(capturedLines[0].productName).toBe('Early Item');
    expect(capturedLines[1].productName).toBe('Late Item');
  });

  // 4-8, 12. Decimal quantity, unitPrice, discount, lineTotal, return prefix
  it('4-8, 12. Decimal quantity 0.72, unitPrice, discount, lineTotal and [Trả hàng] prefix', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Decimal & Return', code: 'KH_DEC' });
    const product = store.createProduct({ name: 'Đồng đỏ thanh', price: 250000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{
        id: 's_dec',
        productId: product.id,
        name: 'Đồng đỏ thanh',
        quantity: 0.72,
        price: 250000,
        discountAmount: 10000,
        total: 170000
      }],
      invoiceDate: '2026-06-01T10:00:00.000Z'
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: sale.id });
    store.updateDocument(ret.id, {
      items: [{
        id: 'r_dec',
        baseLineId: 's_dec',
        productId: product.id,
        name: 'Đồng đỏ thanh',
        quantity: 0.22,
        originQuantity: 0.72,
        price: 250000,
        total: 55000
      }],
      invoiceDate: '2026-06-02T10:00:00.000Z',
      returnValue: 55000,
      refundAmount: 55000
    });
    store.completeDocument(ret.id);

    let capturedLines = null;
    let capturedOptions = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines, options) => {
      capturedLines = lines;
      capturedOptions = options;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(capturedLines).toHaveLength(2);

    // Line 1: Sales
    const saleLine = capturedLines[0];
    expect(saleLine.productName).toBe('Đồng đỏ thanh');
    expect(saleLine.quantity).toBe(0.72);
    expect(saleLine.unitPrice).toBe(250000);
    expect(saleLine.discountAmount).toBe(10000);
    expect(saleLine.lineTotal).toBe(180000);
    expect(saleLine.isReturn).toBe(false);

    // Line 2: Return
    const retLine = capturedLines[1];
    expect(retLine.productName).toBe('[Trả hàng] Đồng đỏ thanh');
    expect(retLine.quantity).toBe(0.22);
    expect(retLine.unitPrice).toBe(250000);
    expect(retLine.lineTotal).toBe(55000);
    expect(retLine.isReturn).toBe(true);

    // Verify buildCustomerHistoryPrintPayload output with these lines
    const payload = buildCustomerHistoryPrintPayload(customer, capturedLines, capturedOptions);
    expect(payload.lines[0].quantity).toBe(0.72);
    expect(payload.lines[0].lineTotal).toBe(180000);
    expect(payload.lines[1].quantity).toBe(0.22);
    expect(payload.lines[1].lineTotal).toBe(-55000);
    expect(payload.summary.totalLabel).toBe('MUA RÒNG');
    expect(payload.summary.linesTotal).toBe(125000);
  });

  // 9, 10: totalLabel and summary
  it('9-10. totalLabel: "CỘNG" for sales only, "TỔNG HÀNG TRẢ" for return only, "MUA RÒNG" for both', () => {
    const customer = { id: 'c1', name: 'Test Total' };

    // Sales only
    const salesLines = [{ productName: 'Hàng 1', quantity: 2, unitPrice: 50000, lineTotal: 100000, isReturn: false }];
    const p1 = buildCustomerHistoryPrintPayload(customer, salesLines, { filter: 'sales' });
    expect(p1.summary.totalLabel).toBe('CỘNG');
    expect(p1.summary.linesTotal).toBe(100000);

    // Return only
    const retLines = [{ productName: '[Trả hàng] Hàng 1', quantity: 1, unitPrice: 50000, lineTotal: 50000, isReturn: true }];
    const p2 = buildCustomerHistoryPrintPayload(customer, retLines, { filter: 'return' });
    expect(p2.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(p2.summary.linesTotal).toBe(50000);

    // Both
    const bothLines = [...salesLines, ...retLines];
    const p3 = buildCustomerHistoryPrintPayload(customer, bothLines, { filter: 'all' });
    expect(p3.summary.totalLabel).toBe('MUA RÒNG');
    expect(p3.summary.linesTotal).toBe(50000);
  });

  // 11. Empty history
  it('11. Empty history: returns 400 NO_TRANSACTIONS with exact message', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Rỗng', code: 'KH_EMPTY' });

    const { baseUrl } = await startTestServer({ store });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe('NO_TRANSACTIONS');
    expect(body.message).toBe('Không có giao dịch mua hàng hoặc trả hàng nào trong khoảng thời gian này.');
  });

  it('11b. Customer not found: returns 404 CUSTOMER_NOT_FOUND', async () => {
    const { store } = createTempStore();
    const { baseUrl } = await startTestServer({ store });

    const response = await fetch(`${baseUrl}/api/print/customer-history/non-existent-id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toBe('CUSTOMER_NOT_FOUND');
    expect(body.message).toBe('Customer was not found.');
  });

  // 13. Independence
  it('13. Independence: old print endpoint never calls createCustomerHistoryPreview or leaves preview files', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Indep Test', code: 'KH_INDEP' });
    const product = store.createProduct({ name: 'Xi măng', price: 90000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: 'i1', productId: product.id, name: product.name, quantity: 1, price: 90000, total: 90000 }],
      invoiceDate: '2026-06-01T10:00:00.000Z'
    });
    store.completeDocument(sale.id);

    const createPreviewSpy = vi.fn();
    const printCustomerHistoryMock = vi.fn().mockResolvedValue({ ok: true, printed: true });

    const { baseUrl } = await startTestServer({
      store,
      services: {
        printCustomerHistory: printCustomerHistoryMock,
        createCustomerHistoryPreview: createPreviewSpy
      }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(200);
    expect(printCustomerHistoryMock).toHaveBeenCalledTimes(1);
    expect(createPreviewSpy).not.toHaveBeenCalled();
  });
});
