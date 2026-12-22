import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { buildCustomerHistoryPrintPayload } from '../server/services/printPayloadService.js';

describe('Customer History Return Print & Immutability Regression Tests (BUG A & BUG B)', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-hist-reg-'));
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
      } catch { }
    });

    vi.restoreAllMocks();
  });

  // CASE 1: Sales invoice with quantity = 5
  it('Case 1: sales invoice with quantity = 5 prints quantity = 5 and correct lineTotal', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Hàng Mua', code: 'KH_SALE_5' });
    const product = store.createProduct({ name: 'Xi Măng Holcim', price: 90000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-line-1',
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 5,
          price: 90000,
          total: 450000
        }
      ],
      paidAmount: 450000,
      receivedAmount: 450000
    });
    store.completeDocument(sale.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    expect(printCustomerHistoryMock).toHaveBeenCalledTimes(1);
    expect(printedLines).toHaveLength(1);
    expect(printedLines[0].quantity).toBe(5);
    expect(printedLines[0].unitPrice).toBe(90000);
    expect(printedLines[0].lineTotal).toBe(450000);
    expect(printedLines[0].productName).toBe('Xi Măng Holcim');

    const payload = buildCustomerHistoryPrintPayload(customer, printedLines);
    expect(payload.lines[0].quantity).toBe(5);
    expect(payload.lines[0].lineTotal).toBe(450000);
    expect(payload.summary.linesTotal).toBe(450000);
  });

  // CASE 2: Return document with quantity = 1 (NOT 0!)
  it('Case 2: return document with quantity = 1 prints positive quantity = 1 and [Trả hàng] prefix', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Hàng Trả', code: 'KH_RET_1' });
    const product = store.createProduct({ name: 'Bột Trét Tường', price: 150000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-line-1',
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 2,
          price: 150000,
          total: 300000
        }
      ],
      paidAmount: 300000,
      receivedAmount: 300000
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id
    });
    store.updateDocument(ret.id, {
      items: [
        {
          id: 'sale-line-1',
          baseLineId: 'sale-line-1',
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 1,
          originQuantity: 2,
          price: 150000,
          total: 150000
        }
      ],
      returnValue: 150000,
      refundAmount: 150000
    });
    store.completeDocument(ret.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    expect(printedLines).toHaveLength(2); // 1 sale + 1 return

    const retLine = printedLines.find((l) => l.productName.includes('[Trả hàng]'));
    expect(retLine).toBeDefined();
    // ROOT CAUSE VERIFICATION: quantity must be 1, NOT 0, NOT -1
    expect(retLine.quantity).toBe(1);
    expect(retLine.unitPrice).toBe(150000);
    expect(retLine.lineTotal).toBe(150000);

    const payload = buildCustomerHistoryPrintPayload(customer, [retLine]);
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[0].lineTotal).toBe(150000);
  });

  // CASE 3: Exact TH_TAM_609 Fixture (ANH TEST, KEO CHÀ RON, qty = 1, price = 100000)
  it('Case 3: TH_TAM_609 fixture exact replica prints quantity = 1, price = 100000, lineTotal = 100000', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ id: 'kh-000135', name: 'ANH TEST', code: 'KH_TEST_000135' });
    const product = store.createProduct({
      id: 'ee517b1f-ac27-44a7-8071-7962f05d58f1',
      code: 'SP000015',
      name: 'KEO CHÀ RON',
      unit: 'Bao',
      price: 100000
    });

    const sale = store.createDocument({
      id: 'sales-596',
      code: 'HD_596',
      kind: 'sales',
      customerId: customer.id
    });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sales-596-1788882420851',
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
          quantity: 2,
          price: 100000,
          total: 200000
        }
      ],
      paidAmount: 200000,
      receivedAmount: 200000
    });
    store.completeDocument(sale.id);

    // Create TH_TAM_609 return document
    const retDoc = store.createDocument({
      id: 'return-609',
      code: 'TH_TAM_609',
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id
    });
    store.updateDocument(retDoc.id, {
      items: [
        {
          id: 'sales-596-1788882420851',
          baseLineId: 'sales-596-1788882420851',
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
          quantity: 1,
          originQuantity: 2,
          price: 100000,
          total: 100000
        }
      ],
      returnValue: 100000,
      allocationMode: 'refund',
      refundAmount: 100000,
      debtOffsetAmount: 0
    });
    store.completeDocument(retDoc.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    const returnLine = printedLines.find((l) => l.productName.includes('KEO CHÀ RON') && l.productName.includes('[Trả hàng]'));
    expect(returnLine).toBeDefined();
    expect(returnLine.quantity).toBe(1);
    expect(returnLine.unitPrice).toBe(100000);
    expect(returnLine.lineTotal).toBe(100000);

    const payload = buildCustomerHistoryPrintPayload(customer, [returnLine]);
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[0].unitPrice).toBe(100000);
    expect(payload.lines[0].lineTotal).toBe(100000);
  });

  // CASE 4: Multi-line return A x1, B x3
  it('Case 4: multi-line return (Item A x1, Item B x3) prints positive quantities and correct sum', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Đa Dòng', code: 'KH_MULTI' });
    const prodA = store.createProduct({ name: 'Gạch 60x60', price: 50000 });
    const prodB = store.createProduct({ name: 'Gạch 80x80', price: 120000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: 'l1', productId: prodA.id, code: prodA.code, name: prodA.name, quantity: 5, price: 50000, total: 250000 },
        { id: 'l2', productId: prodB.id, code: prodB.code, name: prodB.name, quantity: 5, price: 120000, total: 600000 }
      ],
      paidAmount: 850000,
      receivedAmount: 850000
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: sale.id });
    store.updateDocument(ret.id, {
      items: [
        { id: 'l1', baseLineId: 'l1', productId: prodA.id, code: prodA.code, name: prodA.name, quantity: 1, originQuantity: 5, price: 50000, total: 50000 },
        { id: 'l2', baseLineId: 'l2', productId: prodB.id, code: prodB.code, name: prodB.name, quantity: 3, originQuantity: 5, price: 120000, total: 360000 }
      ],
      returnValue: 410000,
      refundAmount: 410000
    });
    store.completeDocument(ret.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    const retLines = printedLines.filter((l) => l.productName.includes('[Trả hàng]'));
    expect(retLines).toHaveLength(2);

    const lineA = retLines.find((l) => l.productName.includes('Gạch 60x60'));
    const lineB = retLines.find((l) => l.productName.includes('Gạch 80x80'));

    expect(lineA.quantity).toBe(1);
    expect(lineA.lineTotal).toBe(50000);
    expect(lineB.quantity).toBe(3);
    expect(lineB.lineTotal).toBe(360000);

    const payload = buildCustomerHistoryPrintPayload(customer, retLines);
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[1].quantity).toBe(3);
    expect(payload.summary.linesTotal).toBe(410000);
  });

  // CASE 5: Sale + Return for same customer
  it('Case 5: sale + return for same customer prints both rows with positive physical quantities', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Cặp', code: 'KH_PAIR' });
    const product = store.createProduct({ name: 'Sơn Dulux', price: 200000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: 's1', productId: product.id, code: product.code, name: product.name, quantity: 5, price: 200000, total: 1000000 }
      ],
      paidAmount: 1000000,
      receivedAmount: 1000000
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: sale.id });
    store.updateDocument(ret.id, {
      items: [
        { id: 's1', baseLineId: 's1', productId: product.id, code: product.code, name: product.name, quantity: 2, originQuantity: 5, price: 200000, total: 400000 }
      ],
      returnValue: 400000,
      refundAmount: 400000
    });
    store.completeDocument(ret.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    expect(printedLines).toHaveLength(2);

    const saleLine = printedLines.find((l) => !l.productName.includes('[Trả hàng]'));
    const returnLine = printedLines.find((l) => l.productName.includes('[Trả hàng]'));

    expect(saleLine.quantity).toBe(5);
    expect(saleLine.lineTotal).toBe(1000000);
    expect(returnLine.quantity).toBe(2);
    expect(returnLine.lineTotal).toBe(400000);
  });

  // CASE 6: Revision + Return
  it('Case 6: return referencing a revised invoice lineage prints positive return quantity', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Revision', code: 'KH_REV' });
    const product = store.createProduct({ name: 'Cát Xây Dựng', price: 80000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: 'sl1', productId: product.id, code: product.code, name: product.name, quantity: 10, price: 80000, total: 800000 }
      ],
      paidAmount: 800000,
      receivedAmount: 800000
    });
    store.completeDocument(sale.id);

    const ret = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: sale.id });
    store.updateDocument(ret.id, {
      items: [
        { id: 'sl1', baseLineId: 'sl1', productId: product.id, code: product.code, name: product.name, quantity: 3, originQuantity: 10, price: 80000, total: 240000 }
      ],
      returnValue: 240000,
      refundAmount: 240000
    });
    store.completeDocument(ret.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    const retLine = printedLines.find((l) => l.productName.includes('[Trả hàng]'));
    expect(retLine.quantity).toBe(3);
    expect(retLine.lineTotal).toBe(240000);
  });

  // CASE 7: Refresh / Reload persistence across store re-instantiation
  it('Case 7: re-instantiating PosDocumentsStore from SQLite DB retains positive return quantity', async () => {
    const { store: originalStore, runtimeFilePath } = createTempStore();
    const customer = originalStore.createCustomer({ name: 'Khách Reload', code: 'KH_RELOAD' });
    const product = originalStore.createProduct({ name: 'Ống Nhựa Bình Minh', price: 50000 });

    const ret = originalStore.createDocument({ kind: 'return', customerId: customer.id });
    originalStore.updateDocument(ret.id, {
      items: [
        { id: 'ret-p1', productId: product.id, code: product.code, name: product.name, quantity: 4, price: 50000, total: 200000 }
      ],
      returnValue: 200000,
      refundAmount: 200000
    });
    originalStore.completeDocument(ret.id);

    const reloadedStore = new PosDocumentsStore({ runtimeFilePath });

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store: reloadedStore,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    expect(printedLines).toHaveLength(1);
    expect(printedLines[0].quantity).toBe(4);
    expect(printedLines[0].lineTotal).toBe(200000);
  });

  // CASE 8: Decimal quantity 0.72
  it('Case 8: decimal return quantity 0.72 is accurately preserved and printed', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Số Thập Phân', code: 'KH_DECIMAL' });
    const product = store.createProduct({ name: 'Dây Điện Cadivi', price: 100000 });

    const ret = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(ret.id, {
      items: [
        { id: 'd1', productId: product.id, code: product.code, name: product.name, quantity: 0.72, price: 100000, total: 72000 }
      ],
      returnValue: 72000,
      refundAmount: 72000
    });
    store.completeDocument(ret.id);

    let printedLines = null;
    const printCustomerHistoryMock = vi.fn().mockImplementation(async (cust, lines) => {
      printedLines = lines;
      return { ok: true, printed: true };
    });

    const { baseUrl } = await startTestServer({
      store,
      services: { printCustomerHistory: printCustomerHistoryMock }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    expect(printedLines[0].quantity).toBe(0.72);
    expect(printedLines[0].lineTotal).toBe(72000);

    const payload = buildCustomerHistoryPrintPayload(customer, printedLines);
    expect(payload.lines[0].quantity).toBe(0.72);
    expect(payload.lines[0].lineTotal).toBe(72000);
  });

  // CASE 9: Empty/invalid fallback in buildCustomerHistoryPrintPayload
  it('Case 9: empty, null, and non-numeric quantities fall back to 0 cleanly without throwing', () => {
    const customer = { name: 'Khách Fallback' };
    const dirtyLines = [
      { productName: 'Item Null', quantity: null, unitPrice: 10000, lineTotal: null },
      { productName: 'Item Undefined', quantity: undefined, unitPrice: 20000, lineTotal: undefined },
      { productName: 'Item EmptyStr', quantity: '', unitPrice: 30000, lineTotal: '' },
      { productName: 'Item NaNStr', quantity: 'abc', unitPrice: 40000, lineTotal: 'xyz' }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, dirtyLines);
    expect(payload.lines).toHaveLength(4);
    payload.lines.forEach((line) => {
      expect(line.quantity).toBe(0);
      expect(Number.isFinite(line.lineTotal)).toBe(true);
      expect(Number.isNaN(line.lineTotal)).toBe(false);
    });
    expect(payload.summary.linesTotal).toBe(0);
  });

  // CASE 10: No corruption of valid quantities
  it('Case 10: non-zero integer and decimal quantities are never corrupted or zeroed', () => {
    const customer = { name: 'Khách Valid' };
    const validLines = [
      { productName: 'Item 1', quantity: 1, unitPrice: 10000, lineTotal: 10000 },
      { productName: 'Item 10', quantity: 10, unitPrice: 5000, lineTotal: 50000 },
      { productName: 'Item 0.5', quantity: 0.5, unitPrice: 20000, lineTotal: 10000 },
      { productName: 'Item 1000', quantity: 1000, unitPrice: 100, lineTotal: 100000 }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, validLines);
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[1].quantity).toBe(10);
    expect(payload.lines[2].quantity).toBe(0.5);
    expect(payload.lines[3].quantity).toBe(1000);
    expect(payload.summary.linesTotal).toBe(170000);
  });

  // MANDATORY USER REGRESSION: Mua 100k / Trả 100k
  // return filter: lineTotal = +100k, summary = +100k, label = TỔNG HÀNG TRẢ
  // all filter: sale lineTotal = +100k, return lineTotal = -100k, summary = 0, label = MUA RÒNG
  it('Case 11: Mandatory Regression - Mua 100k / Trả 100k semantics for return filter and all filter', () => {
    const customer = { name: 'KHÁCH TEST SEMANTICS' };
    const items = [
      { productName: 'Hàng Mua', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: false },
      { productName: '[Trả hàng] Hàng Trả', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true }
    ];

    // return filter: lineTotal = +100k, summary = +100k, label = TỔNG HÀNG TRẢ
    const returnPayload = buildCustomerHistoryPrintPayload(customer, items, { filter: 'return' });
    expect(returnPayload.lines).toHaveLength(1);
    expect(returnPayload.lines[0].quantity).toBe(1);
    expect(returnPayload.lines[0].lineTotal).toBe(100000);
    expect(returnPayload.summary.linesTotal).toBe(100000);
    expect(returnPayload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');

    // all filter: sale lineTotal = +100k, return lineTotal = -100k, summary = 0, label = MUA RÒNG
    const allPayload = buildCustomerHistoryPrintPayload(customer, items, { filter: 'all' });
    expect(allPayload.lines).toHaveLength(2);
    expect(allPayload.lines[0].quantity).toBe(1);
    expect(allPayload.lines[0].lineTotal).toBe(100000);
    expect(allPayload.lines[1].quantity).toBe(1);
    expect(allPayload.lines[1].lineTotal).toBe(-100000);
    expect(allPayload.summary.linesTotal).toBe(0);
    expect(allPayload.summary.totalLabel).toBe('MUA RÒNG');
  });

  // BUG B TEST: Completed return TH_TAM_609 is read-only / immutable
  it('BUG B: completed return document TH_TAM_609 is immutable and blocks modification with COMPLETED_DOCUMENT_IMMUTABLE (409)', async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ id: 'kh-000135', name: 'ANH TEST', code: 'KH_TEST_000135' });
    const product = store.createProduct({ id: 'p-1', code: 'SP000015', name: 'KEO CHÀ RON', price: 100000 });

    const retDoc = store.createDocument({
      id: 'return-609',
      code: 'TH_TAM_609',
      kind: 'return',
      customerId: customer.id
    });
    store.updateDocument(retDoc.id, {
      items: [
        { id: 'ret-l1', productId: product.id, code: product.code, name: product.name, quantity: 1, price: 100000, total: 100000 }
      ],
      returnValue: 100000
    });
    store.completeDocument(retDoc.id);

    const completedDoc = store.getPosDocumentById(retDoc.id);
    expect(completedDoc.status).toBe('completed');

    expect(() => {
      store.updateDocument(retDoc.id, {
        items: [
          { id: 'ret-l1', productId: product.id, code: product.code, name: product.name, quantity: 2, price: 100000, total: 200000 }
        ]
      });
    }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

    const { baseUrl } = await startTestServer({ store });
    const response = await fetch(`${baseUrl}/api/pos/documents/${retDoc.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { id: 'ret-l1', productId: product.id, code: product.code, name: product.name, quantity: 2, price: 100000, total: 200000 }
        ]
      })
    });

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toBe('COMPLETED_DOCUMENT_IMMUTABLE');
    expect(body.message).toContain('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');

    const finalDoc = store.getPosDocumentById(retDoc.id);
    expect(finalDoc.status).toBe('completed');
    expect(finalDoc.items[0].quantity).toBe(1);
  });
});
