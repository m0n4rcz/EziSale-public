import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { buildTestFoundationSnapshot } from './fixtures/foundationFixture.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { buildPosPrintPayload, getPosPrintTemplateName } from '../server/services/printPayloadService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { calculateDocumentTotals } from '../lib/pos.js';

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

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'pos-runtime.json');
  writeFileSync(runtimeFilePath, JSON.stringify(buildTestFoundationSnapshot()), 'utf8');
  return new PosDocumentsStore({
    runtimeFilePath
  });
}

async function postJson(baseUrl, path, body) {
  let requestBody = body ?? {};
  const documentMutation = path.match(/^\/api\/pos\/documents\/([^/]+)\/(?:complete|revise|cancel)$/);
  if (documentMutation && requestBody.expectedVersion === undefined) {
    const current = await fetch(`${baseUrl}/api/pos/documents/${documentMutation[1]}`).then((response) => response.json());
    requestBody = { ...requestBody, expectedVersion: current.version };
  }
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });
}

async function patchJson(baseUrl, path, body) {
  let requestBody = body ?? {};
  const documentMutation = path.match(/^\/api\/pos\/documents\/([^/]+)$/);
  if (documentMutation && requestBody.expectedVersion === undefined) {
    const current = await fetch(`${baseUrl}/api/pos/documents/${documentMutation[1]}`).then((response) => response.json());
    requestBody = { ...requestBody, expectedVersion: current.version };
  }
  return fetch(`${baseUrl}${path}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });
}

test('serves backend health endpoint', async () => {
  const baseUrl = await startTestServer();
  const response = await fetch(`${baseUrl}/api/health`);
  const payload = await response.json();

  expect(response.ok).toBe(true);
  expect(payload.ok).toBe(true);
  expect(payload.service).toBe('pos-core-api');
});

test('lists seeded pos documents from backend foundation', async () => {
  const baseUrl = await startTestServer();
  const response = await fetch(`${baseUrl}/api/pos/documents`);
  const payload = await response.json();

  expect(response.ok).toBe(true);
  expect(payload.items.length).toBeGreaterThanOrEqual(3);
  expect(payload.items.some((item) => item.kind === 'sales')).toBe(true);
  expect(payload.items.some((item) => item.kind === 'return')).toBe(true);
  expect(payload.items.some((item) => item.id === 'invoice-2')).toBe(true);
  expect(payload.items.some((item) => item.id === 'hd-9446' && item.status === 'completed')).toBe(true);
});

test('hydrates completed invoice history details through the POS document API', async () => {
  const baseUrl = await startTestServer();
  const response = await fetch(`${baseUrl}/api/pos/documents/hd-9446`);
  const payload = await response.json();

  expect(response.ok).toBe(true);
  expect(payload.id).toBe('hd-9446');
  expect(payload.status).toBe('completed');
  expect(payload.isHistorical).toBe(true);
  expect(payload.items.length).toBeGreaterThan(0);
});

test('returns products, customers and returnable invoices from the dataset', async () => {
  const baseUrl = await startTestServer();
  const [productsResponse, customersResponse, invoicesResponse, suppliersResponse] = await Promise.all([
    fetch(`${baseUrl}/api/pos/products`),
    fetch(`${baseUrl}/api/pos/customers`),
    fetch(`${baseUrl}/api/pos/returnable-invoices`),
    fetch(`${baseUrl}/api/suppliers`)
  ]);

  const productsPayload = await productsResponse.json();
  const customersPayload = await customersResponse.json();
  const invoicesPayload = await invoicesResponse.json();
  const suppliersPayload = await suppliersResponse.json();

  expect(productsResponse.ok).toBe(true);
  expect(customersResponse.ok).toBe(true);
  expect(invoicesResponse.ok).toBe(true);
  expect(suppliersResponse.ok).toBe(true);
  expect(productsPayload.items.length).toBeGreaterThanOrEqual(12);
  expect(customersPayload.items.length).toBeGreaterThanOrEqual(6);
  expect(invoicesPayload.items.length).toBeGreaterThanOrEqual(5);
  expect(suppliersPayload.items.length).toBeGreaterThanOrEqual(3);
  expect(invoicesPayload.items[0]).toHaveProperty('id');
  expect(invoicesPayload.items[0]).toHaveProperty('customerName');
});

test('creates a sales draft document via backend api', async () => {
  const baseUrl = await startTestServer();
  const response = await postJson(baseUrl, '/api/pos/documents', {
    kind: 'sales',
    customerId: 'guest-new'
  });
  const payload = await response.json();

  expect(response.status).toBe(201);
  expect(payload.kind).toBe('sales');
  expect(payload.status).toBe('draft');
  expect(payload.customer.code).toBe('KH_MOI');
});

test('creates a return draft document from a source invoice via backend api', async () => {
  const baseUrl = await startTestServer();
  const response = await postJson(baseUrl, '/api/pos/documents', {
    kind: 'return',
    customerId: 'kh-001135',
    referenceDocumentId: 'hd-9446'
  });
  const payload = await response.json();

  expect(response.status).toBe(201);
  expect(payload.kind).toBe('return');
  expect(payload.referenceDocumentId).toBe('hd-9446');
  expect(payload.items.every((item) => item.quantity === 0)).toBe(true);
});

test('new return drafts subtract quantities already returned for the source invoice', () => {
  const store = createTempStore();

  store.updateDocument('return-1', {
    items: [
      {
        ...store.getById('return-1').items[0],
        quantity: 1
      },
      {
        ...store.getById('return-1').items[1],
        quantity: 4
      }
    ]
  });
  store.completeDocument('return-1');

  const nextReturn = store.createDocument({
    kind: 'return',
    referenceDocumentId: 'hd-9446'
  });

  expect(nextReturn.items[0].originQuantity).toBe(2);
  expect(nextReturn.items[0].quantityHint).toBe('/ 2');
  expect(nextReturn.items[1].originQuantity).toBe(26);
  expect(nextReturn.items[1].quantityHint).toBe('/ 26');
});

test('rejects sales returns that exceed source quantities across duplicate lines and completed returns', () => {
  const store = createTempStore();
  const returnDocument = store.getById('return-1');

  expect(() =>
    store.updateDocument('return-1', {
      items: [
        {
          ...returnDocument.items[0],
          quantity: 2
        },
        {
          ...returnDocument.items[0],
          id: 'return-1-line-1-copy',
          quantity: 2
        }
      ]
    })
  ).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');

  store.updateDocument('return-1', {
    items: [
      {
        ...returnDocument.items[0],
        quantity: 2
      },
      returnDocument.items[1]
    ]
  });
  store.completeDocument('return-1');

  const staleDraft = store.createDocument({
    kind: 'return',
    referenceDocumentId: 'hd-9446'
  });
  store.updateDocument(staleDraft.id, {
    items: [
      {
        ...staleDraft.items[0],
        originQuantity: 3,
        quantity: 2
      }
    ]
  });

  expect(() => store.completeDocument(staleDraft.id)).toThrow('DOCUMENT_VALIDATION_FAILED');
});

test('repairs mojibake dataset text before building print payloads', () => {
  const store = createTempStore();
  const document = store.getPrintablePosDocumentById('hd-9446');
  const payload = buildPosPrintPayload(document);

  expect(document.customer.name).toContain('Bình');
  expect(payload.lines[0].productName).toContain('dán gạch');
  expect(payload.lines[0].productName).not.toContain('Ã');
});

test('patches a draft document fields via backend api', async () => {
  const baseUrl = await startTestServer();
  const response = await patchJson(baseUrl, '/api/pos/documents/invoice-1', {
    discount: 10000,
    paymentMethod: 'bank',
    paidAmount: 20000
  });
  const payload = await response.json();

  expect(response.ok).toBe(true);
  expect(payload.discount).toBe(10000);
  expect(payload.paymentMethod).toBe('bank');
  expect(payload.paidAmount).toBe(20000);
});

test('completes a draft document via backend api', async () => {
  const baseUrl = await startTestServer();
  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeProd001 = beforeInventory.items.find((item) => item.productId === 'prod-001');

  const response = await postJson(baseUrl, '/api/pos/documents/invoice-1/complete', {});
  const payload = await response.json();
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movementsPayload = await movementsResponse.json();
  const afterInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterInventory = await afterInventoryResponse.json();
  const afterProd001 = afterInventory.items.find((item) => item.productId === 'prod-001');

  expect(response.ok).toBe(true);
  expect(payload.status).toBe('completed');
  expect(payload.completedAt).toBeTruthy();
  expect(afterProd001.stockOnHand).toBe(beforeProd001.stockOnHand - 1);
  expect(movementsPayload.items[0].documentId).toBe('invoice-1');
  expect(movementsPayload.items[0].kind).toBe('sales-issue');
});

test('rejects repeat completion and cannot resurrect a cancelled POS document', async () => {
  const store = createTempStore();
  const baseUrl = await startTestServer({ store });

  const firstResponse = await postJson(baseUrl, '/api/pos/documents/invoice-1/complete', {});
  const completed = await firstResponse.json();
  expect(firstResponse.ok).toBe(true);

  const repeatResponse = await postJson(baseUrl, '/api/pos/documents/invoice-1/complete', {
    expectedVersion: completed.version
  });
  const repeatPayload = await repeatResponse.json();
  expect(repeatResponse.status).toBe(409);
  expect(repeatPayload.error).toBe('DOCUMENT_ALREADY_COMPLETED');

  const cancelResponse = await postJson(baseUrl, '/api/pos/documents/invoice-1/cancel', {
    note: 'P0 stale-complete regression'
  });
  const cancelled = await cancelResponse.json();
  expect(cancelResponse.ok).toBe(true);
  expect(cancelled.status).toBe('cancelled');

  const staleCompleteResponse = await postJson(baseUrl, '/api/pos/documents/invoice-1/complete', {
    expectedVersion: completed.version
  });
  const staleCompletePayload = await staleCompleteResponse.json();
  expect(staleCompleteResponse.status).toBe(409);
  expect(staleCompletePayload.error).toBe('DOCUMENT_VERSION_CONFLICT');

  const reloaded = new PosDocumentsStore({ runtimeFilePath: store.runtimeFilePath });
  expect(reloaded.getById('invoice-1').status).toBe('cancelled');
});

test('allows overpayment, records change, and keeps only retained cash in cashbook', () => {
  const store = createTempStore();

  store.updateDocument('invoice-1', {
    paidAmount: 999999999,
    changeAmount: 999884999
  });

  const completed = store.completeDocument('invoice-1');
  const cashbookEntry = store.getCashbookEntries().find((entry) => entry.sourceId === 'invoice-1' && entry.sourceType === 'sales');

  expect(completed.receivedAmount).toBe(999999999);
  expect(completed.paidAmount).toBe(115000);
  expect(completed.changeAmount).toBe(999884999);
  expect(cashbookEntry.amount).toBe(115000);
});

test('applies order deposit before calculating invoice payment and change', () => {
  const store = createTempStore();
  const source = store.getById('invoice-1');
  const order = store.createBusinessOrder({
    customerId: source.customer.id,
    items: source.items,
    paidAmount: 50000,
    paymentMethod: 'cash'
  });
  const draftInvoice = store.convertBusinessOrderToInvoice(order.id);

  store.updateDocument(draftInvoice.id, {
    receivedAmount: 115000,
    paidAmount: 115000,
    changeAmount: 50000
  });
  const completed = store.completeDocument(draftInvoice.id);
  const ledger = store.getCustomerDebtLedger(completed.customer.id).filter((entry) => entry.documentId === completed.id);
  const cashbookEntries = store.getCashbookEntries();
  const salesReceipt = cashbookEntries.find((entry) => entry.sourceId === completed.id && entry.sourceType === 'sales');
  const orderDeposit = cashbookEntries.find((entry) => entry.sourceId === order.id && entry.sourceType === 'business-order-deposit');

  expect(completed.orderDepositAmount).toBe(50000);
  expect(completed.paidAmount).toBe(65000);
  expect(completed.changeAmount).toBe(50000);
  expect(ledger.some((entry) => entry.entryType === 'sales_debt')).toBe(false);
  expect(salesReceipt.amount).toBe(65000);
  expect(orderDeposit.amount).toBe(50000);
});

test('keeps business order deposit history as adjustment entries instead of overwriting receipts', () => {
  const store = createTempStore();
  const source = store.getById('invoice-1');
  const order = store.createBusinessOrder({
    customerId: source.customer.id,
    items: source.items,
    paidAmount: 50000,
    paymentMethod: 'cash'
  });

  store.updateBusinessOrder(order.id, { paidAmount: 80000 });
  store.updateBusinessOrder(order.id, { paidAmount: 30000 });
  const invoice = store.convertBusinessOrderToInvoice(order.id);
  const cashbookEntries = store.getCashbookEntries().filter((entry) => entry.sourceId === order.id);
  const depositReceipts = cashbookEntries.filter((entry) => entry.sourceType === 'business-order-deposit');
  const depositAdjustments = cashbookEntries.filter((entry) => entry.sourceType === 'business-order-deposit-adjustment');

  expect(depositReceipts.map((entry) => entry.amount).sort((left, right) => left - right)).toEqual([30000, 50000]);
  expect(depositAdjustments).toHaveLength(1);
  expect(depositAdjustments[0].type).toBe('payment');
  expect(depositAdjustments[0].amount).toBe(50000);
  expect([30000, 80000]).toContain(invoice.orderDepositAmount);
  expect(store.getReportSummary().endOfDay.orderDepositTotal).toBe(30000);
});

test('rejects unsafe direct patches to business order state and customer after deposit', () => {
  const store = createTempStore();
  const source = store.getById('invoice-1');
  const otherCustomer = store.createCustomer({ code: 'KH_ORDER_LOCK', name: 'Khach doi order' });
  const order = store.createBusinessOrder({
    customerId: source.customer.id,
    items: source.items,
    paidAmount: 50000,
    paymentMethod: 'cash'
  });

  expect(() => store.updateBusinessOrder(order.id, { status: 'completed' })).toThrow('ORDER_FIELD_IMMUTABLE');
  expect(() => store.updateBusinessOrder(order.id, { invoiceId: 'sales-999' })).toThrow('ORDER_FIELD_IMMUTABLE');
  expect(() => store.updateBusinessOrder(order.id, { customerId: otherCustomer.id })).toThrow('ORDER_CUSTOMER_LOCKED');
  expect(store.getBusinessOrderById(order.id).status).toBe('draft');
  expect(store.getBusinessOrderById(order.id).customer.id).toBe(source.customer.id);
});

test('revises a completed invoice through an adjustment document instead of overwriting history', () => {
  const store = createTempStore();
  const beforeInventory = store.getInventorySnapshot('prod-001', 'KHO_CHUNG');

  store.updateDocument('invoice-1', {
    paidAmount: 115000,
    receivedAmount: 115000
  });
  const completed = store.completeDocument('invoice-1');
  const revised = store.reviseDocument(completed.id, {
    ...completed,
    items: completed.items.map((item) => (item.productId === 'prod-001' ? { ...item, quantity: 2 } : item)),
    receivedAmount: 230000,
    paidAmount: 230000,
    adjustmentReason: 'Khach mua them so luong'
  });
  const adjustedOriginal = store.getById(completed.id);
  const afterInventory = store.getInventorySnapshot('prod-001', 'KHO_CHUNG');
  const salesOrders = store.listSalesOrders();
  const cashbookEntries = store.getCashbookEntries();
  const returnableInvoices = store.getReturnableInvoices();

  expect(revised.revisionOfId).toBe(completed.id);
  expect(adjustedOriginal.adjustedById).toBe(revised.id);
  expect(afterInventory.stockOnHand).toBe(beforeInventory.stockOnHand - 2);
  expect(salesOrders.some((item) => item.id === completed.id)).toBe(false);
  expect(salesOrders.some((item) => item.id === revised.id)).toBe(true);
  expect(returnableInvoices.some((item) => item.id === completed.id)).toBe(false);
  expect(returnableInvoices.some((item) => item.id === revised.id)).toBe(true);
  expect(cashbookEntries.find((entry) => entry.sourceId === completed.id && entry.sourceType === 'sales').amount).toBe(115000);
  expect(cashbookEntries.find((entry) => entry.sourceId === completed.id && entry.sourceType === 'pos-revision-reversal')).toMatchObject({
    type: 'payment',
    amount: 115000,
    referenceId: revised.id
  });
  expect(cashbookEntries.find((entry) => entry.sourceId === revised.id && entry.sourceType === 'sales').amount).toBe(230000);
});

test('rejects cancellation of an adjusted original POS document', () => {
  const store = createTempStore();
  const beforeInventory = store.getInventorySnapshot('prod-001', 'KHO_CHUNG').stockOnHand;

  store.updateDocument('invoice-1', {
    paidAmount: 115000,
    receivedAmount: 115000
  });
  const completed = store.completeDocument('invoice-1');
  const revised = store.reviseDocument(completed.id, {
    ...completed,
    items: completed.items.map((item) => (item.productId === 'prod-001' ? { ...item, quantity: 2 } : item)),
    receivedAmount: 230000,
    paidAmount: 230000
  });
  const inventoryAfterRevision = store.getInventorySnapshot('prod-001', 'KHO_CHUNG').stockOnHand;
  const cashbookCountAfterRevision = store.getCashbookEntries().length;
  const debtLedgerCountAfterRevision = store.getCustomerDebtLedger(completed.customer.id).length;

  expect(() => store.cancelPosDocument(completed.id)).toThrow('DOCUMENT_ALREADY_ADJUSTED');
  expect(store.getById(completed.id).adjustedById).toBe(revised.id);
  expect(store.getInventorySnapshot('prod-001', 'KHO_CHUNG').stockOnHand).toBe(inventoryAfterRevision);
  expect(store.getInventorySnapshot('prod-001', 'KHO_CHUNG').stockOnHand).toBe(beforeInventory - 2);
  expect(store.getCashbookEntries().length).toBe(cashbookCountAfterRevision);
  expect(store.getCustomerDebtLedger(completed.customer.id).length).toBe(debtLedgerCountAfterRevision);
});

test('rejects returns from draft cancelled or adjusted source sales documents', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach nguon tra hang khong hop le'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const salesDraft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(salesDraft.id, {
    items: [
      {
        id: 'invalid-return-source-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000,
        total: 100000
      }
    ],
    receivedAmount: 100000,
    paidAmount: 100000
  });

  expect(() =>
    store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: salesDraft.id
    })
  ).toThrow('RETURN_SOURCE_INVALID');

  const completedSale = store.completeDocument(salesDraft.id);
  const validReturn = store.createDocument({
    kind: 'return',
    customerId: customer.id,
    referenceDocumentId: completedSale.id
  });
  expect(validReturn.items.length).toBe(1);
  store.updateDocument(validReturn.id, {
    items: validReturn.items.map((item) => ({ ...item, quantity: 1 })),
    receivedAmount: 0,
    paidAmount: 0
  });

  const revisedSale = store.reviseDocument(completedSale.id, {
    ...completedSale,
    items: completedSale.items.map((item) => ({ ...item, quantity: 2 })),
    receivedAmount: 200000,
    paidAmount: 200000
  });
  expect(() =>
    store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id
    })
  ).toThrow('RETURN_SOURCE_INVALID');
  // FIX 1: validReturn referencing adjusted completedSale safely resolves to latest revision (revisedSale) at runtime
  const completedReturn = store.completeDocument(validReturn.id);
  expect(completedReturn.status).toBe('completed');
  expect(completedReturn.referenceDocumentId).toBe(revisedSale.id);
  expect(
    store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: revisedSale.id
    }).items.length
  ).toBe(1);

  store.cancelPosDocument(revisedSale.id);
  expect(() =>
    store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: revisedSale.id
    })
  ).toThrow('RETURN_SOURCE_INVALID');
});

test('rejects return lines that are not part of the referenced sales invoice', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach tra sai dong hoa don'
  });
  const sourceProduct = store.getProducts().find((item) => item.id === 'prod-001');
  const unrelatedProduct = store.getProducts().find((item) => item.id !== sourceProduct.id);
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: [
      {
        id: 'source-sale-line',
        index: 1,
        productId: sourceProduct.id,
        code: sourceProduct.code,
        name: sourceProduct.name,
        productType: sourceProduct.productType,
        unit: sourceProduct.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 100000,
    receivedAmount: 100000
  });
  const completedSale = store.completeDocument(draft.id);
  const returnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id,
    referenceDocumentId: completedSale.id
  });

  store.updateDocument(returnDraft.id, {
    items: [
      {
        id: 'unrelated-return-line',
        index: 1,
        lineKind: 'return',
        productId: unrelatedProduct.id,
        code: unrelatedProduct.code,
        name: unrelatedProduct.name,
        productType: unrelatedProduct.productType,
        unit: unrelatedProduct.unit,
        quantity: 1,
        price: 50000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });

  expect(() => store.completeDocument(returnDraft.id)).toThrow('DOCUMENT_VALIDATION_FAILED');
});

test('calculates draft return settlement with customer debt offset like backend', () => {
  const totals = calculateDocumentTotals({
    kind: 'return',
    customer: {
      id: 'kh-ui-return',
      code: 'KH_UI_RETURN',
      name: 'Khach UI tra hang',
      phone: '',
      email: '',
      address: '',
      debt: 80000,
      totalPurchased: 0,
      lastPurchaseAt: ''
    },
    items: [
      {
        id: 'return-ui-line',
        index: 1,
        productId: 'prod-001',
        code: 'SP000001',
        name: 'Hang tra UI',
        unit: 'cai',
        quantity: 1,
        price: 100000,
        total: 100000,
        lineKind: 'return'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    receivedAmount: 0,
    orderDepositAmount: 0
  });

  expect(totals.returnBalance).toBe(100000);
  expect(totals.debtOffsetAmount).toBe(80000);
  expect(totals.refundAmount).toBe(20000);
});

test('rejects POS completion atomically when an inventory movement references a missing product', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach loi san pham'
  });
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: [
      {
        id: 'missing-product-line',
        index: 1,
        productId: 'missing-product',
        code: 'MISSING',
        name: 'Hang da mat khoi danh muc',
        productType: 'goods',
        unit: 'cai',
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 100000,
    receivedAmount: 100000
  });

  expect(() => store.completeDocument(draft.id)).toThrow('PRODUCT_NOT_FOUND');
  expect(store.getById(draft.id).status).toBe('draft');
  expect(store.getCustomerDebtLedger(customer.id).some((entry) => entry.documentId === draft.id)).toBe(false);
  expect(store.getInventoryMovements().some((movement) => movement.documentId === draft.id)).toBe(false);
});

test('rolls back POS completion when an inventory movement fails after earlier mutations', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach rollback POS'
  });
  const productA = store.getProducts().find((item) => item.id === 'prod-001');
  const productB = store.getProducts().find((item) => item.id === 'prod-002');
  const beforeA = store.getInventorySnapshot(productA.id, 'KHO_CHUNG');
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: [
      {
        id: 'rollback-line-a',
        index: 1,
        productId: productA.id,
        code: productA.code,
        name: productA.name,
        productType: productA.productType,
        unit: productA.unit,
        quantity: 1,
        price: 100000
      },
      {
        id: 'rollback-line-b',
        index: 2,
        productId: productB.id,
        code: productB.code,
        name: productB.name,
        productType: productB.productType,
        unit: productB.unit,
        quantity: 1,
        price: 50000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });

  const originalApply = store.applyMovementToSnapshot.bind(store);
  let applyCount = 0;
  store.applyMovementToSnapshot = (movement) => {
    applyCount += 1;
    if (applyCount === 2) {
      throw new Error('INSUFFICIENT_STOCK');
    }
    return originalApply(movement);
  };

  expect(() => store.completeDocument(draft.id)).toThrow('INSUFFICIENT_STOCK');
  expect(store.getById(draft.id).status).toBe('draft');
  expect(store.getInventorySnapshot(productA.id, 'KHO_CHUNG').stockOnHand).toBe(beforeA.stockOnHand);
  expect(store.getCustomerDebtLedger(customer.id).some((entry) => entry.documentId === draft.id)).toBe(false);
  expect(store.getInventoryMovements().some((movement) => movement.documentId === draft.id)).toBe(false);
});

test('rolls back POS revision when an inventory movement fails after earlier mutations', () => {
  const store = createTempStore();
  const productA = store.getProducts().find((item) => item.id === 'prod-001');
  const productB = store.getProducts().find((item) => item.id === 'prod-002');
  const beforeA = store.getInventorySnapshot(productA.id, 'KHO_CHUNG');

  store.updateDocument('invoice-1', {
    items: [
      {
        id: 'revision-rollback-original-a',
        index: 1,
        productId: productA.id,
        code: productA.code,
        name: productA.name,
        productType: productA.productType,
        unit: productA.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 100000,
    receivedAmount: 100000
  });
  const completed = store.completeDocument('invoice-1');
  const beforeRevisionA = store.getInventorySnapshot(productA.id, 'KHO_CHUNG');
  const movementsBeforeRevision = store.getInventoryMovements().length;
  const debtLedgerBeforeRevision = store.getCustomerDebtLedger(completed.customer.id).length;
  const originalApply = store.applyMovementToSnapshot.bind(store);
  let applyCount = 0;
  store.applyMovementToSnapshot = (movement) => {
    applyCount += 1;
    if (applyCount === 2) {
      throw new Error('INSUFFICIENT_STOCK');
    }
    return originalApply(movement);
  };

  expect(() =>
    store.reviseDocument(completed.id, {
      ...completed,
      items: [
        ...completed.items,
        {
          id: 'revision-rollback-new-b',
          index: 2,
          productId: productB.id,
          code: productB.code,
          name: productB.name,
          productType: productB.productType,
          unit: productB.unit,
          quantity: 1,
          price: 50000
        }
      ],
      receivedAmount: 150000,
      paidAmount: 150000
    })
  ).toThrow('INSUFFICIENT_STOCK');

  expect(store.getById(completed.id).adjustedById).toBeUndefined();
  expect(store.getInventorySnapshot(productA.id, 'KHO_CHUNG').stockOnHand).toBe(beforeRevisionA.stockOnHand);
  expect(store.getInventoryMovements().length).toBe(movementsBeforeRevision);
  expect(store.getCustomerDebtLedger(completed.customer.id).length).toBe(debtLedgerBeforeRevision);
  expect(beforeRevisionA.stockOnHand).toBe(beforeA.stockOnHand - 1);
});

test('cancelling a debt invoice refunds customer payments received after completion', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach huy hoa don da thu no'
  });
  const source = store.getById('invoice-1');
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: source.items,
    paidAmount: 0,
    receivedAmount: 0
  });
  const completed = store.completeDocument(draft.id);
  store.createCustomerPayment({
    customerId: completed.customer.id,
    amount: 50000,
    paymentMethod: 'cash',
    note: 'Thu mot phan cong no'
  });

  store.cancelPosDocument(completed.id, {
    note: 'Huy hoa don da thu no'
  });

  const ledger = store.getCustomerDebtLedger(completed.customer.id);
  const cashbookEntries = store.getCashbookEntries();
  const refundEntry = cashbookEntries.find((entry) => entry.sourceId === completed.id && entry.sourceType === 'pos-cancel-reversal');

  expect(ledger.some((entry) => entry.id === `${completed.id}-cancel-debt-reversal` && entry.amount === 65000)).toBe(true);
  expect(refundEntry).toMatchObject({
    type: 'payment',
    amount: 50000
  });
});

test('cancelling an invoice only refunds debt payments allocated to that invoice', () => {
  const store = createTempStore();
  const first = store.getById('invoice-1');
  store.updateDocument('invoice-1', {
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedFirst = store.completeDocument('invoice-1');
  const secondDraft = store.createDocument({
    kind: 'sales',
    customerId: first.customer.id
  });
  store.updateDocument(secondDraft.id, {
    items: first.items,
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedSecond = store.completeDocument(secondDraft.id);

  store.createCustomerPayment({
    customerId: completedFirst.customer.id,
    amount: 115000,
    paymentMethod: 'cash',
    note: 'Thu no hoa don dau tien'
  });
  store.cancelPosDocument(completedSecond.id, {
    note: 'Huy hoa don thu hai'
  });

  const refundEntry = store.getCashbookEntries().find((entry) => entry.sourceId === completedSecond.id && entry.sourceType === 'pos-cancel-reversal');
  const secondLedger = store.getCustomerDebtLedger(completedSecond.customer.id).filter((entry) => entry.documentId === completedSecond.id);

  expect(refundEntry).toBeUndefined();
  expect(secondLedger.some((entry) => entry.id === `${completedSecond.id}-cancel-debt-reversal` && entry.amount === 115000)).toBe(true);
});

test('revising a debt sale below already collected debt creates a refund cashbook entry', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach sua hoa don da thu no du'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: [
      {
        id: 'debt-revision-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });
  const completed = store.completeDocument(draft.id);
  store.createCustomerPayment({
    customerId: customer.id,
    amount: 50000,
    paymentMethod: 'cash',
    note: 'Thu mot phan cong no'
  });

  const revised = store.reviseDocument(completed.id, {
    ...completed,
    items: completed.items.map((item) => ({ ...item, price: 30000, total: 30000 })),
    paidAmount: 0,
    receivedAmount: 0,
    adjustmentReason: 'Giam gia tri hoa don sau khi da thu no'
  });
  const refundEntry = store.getCashbookEntries().find((entry) => entry.sourceId === revised.id && entry.sourceType === 'pos-revision-refund');

  expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  expect(refundEntry).toMatchObject({
    type: 'payment',
    amount: 20000
  });
});

test('allows completing a sales document that makes inventory negative and records the movement', async () => {
  const baseUrl = await startTestServer();

  const createResponse = await postJson(baseUrl, '/api/pos/documents', {
    kind: 'sales',
    customerId: 'guest-new'
  });
  const created = await createResponse.json();

  const patchResponse = await patchJson(baseUrl, `/api/pos/documents/${created.id}`, {
    items: [
      {
        id: 'line-stock-1',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        quantity: 25,
        price: 95000,
        total: 2375000,
        note: '',
        productId: 'prod-008'
      }
    ],
    receivedAmount: 2375000,
    paidAmount: 2375000
  });

  expect(patchResponse.ok).toBe(true);

  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeProd008 = beforeInventory.items.find((item) => item.productId === 'prod-008');

  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${created.id}/complete`, {});
  const payload = await completeResponse.json();
  const afterInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterInventory = await afterInventoryResponse.json();
  const afterProd008 = afterInventory.items.find((item) => item.productId === 'prod-008');
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movementsPayload = await movementsResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(payload.status).toBe('completed');
  expect(afterProd008.stockOnHand).toBe(beforeProd008.stockOnHand - 25);
  expect(afterProd008.stockOnHand).toBeLessThan(0);
  expect(movementsPayload.items.some((item) => item.documentId === created.id && item.kind === 'sales-issue')).toBe(true);
});

test('rejects completing an invalid return draft via backend api', async () => {
  const baseUrl = await startTestServer();
  const createResponse = await postJson(baseUrl, '/api/pos/documents', {
    kind: 'return',
    customerId: 'kh-001135'
  });
  const created = await createResponse.json();

  const response = await postJson(baseUrl, `/api/pos/documents/${created.id}/complete`, {});
  const payload = await response.json();

  expect(response.status).toBe(400);
  expect(payload.error).toBe('DOCUMENT_VALIDATION_FAILED');
  expect(payload.details).toContain('DOCUMENT_ITEMS_REQUIRED');
});

test('allows assigning a customer to an empty quick return draft', async () => {
  const baseUrl = await startTestServer();
  const createResponse = await postJson(baseUrl, '/api/pos/documents', {
    kind: 'return'
  });
  const created = await createResponse.json();

  const patchResponse = await patchJson(baseUrl, `/api/pos/documents/${created.id}`, {
    customerId: 'kh-001135'
  });
  const patched = await patchResponse.json();

  expect(patchResponse.status).toBe(200);
  expect(patched.customer.id).toBe('kh-001135');
  expect(patched.items).toHaveLength(0);
});

test('selects exact Excel templates for POS direct printing payloads', () => {
  const store = createTempStore();
  const salesDocument = store.getPrintablePosDocumentById('hd-9446');
  const returnDocument = store.getPrintablePosDocumentById('return-1');

  store.updateDocument('return-1', {
    items: [
      {
        ...returnDocument.items[0],
        quantity: 1
      }
    ]
  });

  expect(getPosPrintTemplateName(salesDocument)).toBe('phieugiaohang.xlsx');
  expect(getPosPrintTemplateName(store.getPrintablePosDocumentById('return-1'))).toBe('Phieu_Tra_Hang.xlsx');
  expect(buildPosPrintPayload(salesDocument).templateName).toBe('phieugiaohang.xlsx');
});

test('splits return print payload into return and exchange tables', () => {
  const payload = buildPosPrintPayload({
    id: 'return-print-note',
    code: 'TH000001',
    kind: 'return',
    status: 'completed',
    customer: { id: 'kh-test', code: 'KHTEST', name: 'Khach test', debt: 0 },
    items: [
      {
        id: 'return-line',
        index: 1,
        code: 'RET-1',
        name: 'Hang khach tra',
        unit: 'cai',
        quantity: 1,
        price: 100000,
        total: 100000,
        lineKind: 'return',
        note: 'ghi chu cu'
      },
      {
        id: 'exchange-line',
        index: 2,
        code: 'EXC-1',
        name: 'Hang doi cho khach',
        unit: 'cai',
        quantity: 1,
        price: 50000,
        total: 50000,
        lineKind: 'exchange'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    createdAt: '2026-05-05T00:00:00.000Z'
  });

  expect(payload.sections).toHaveLength(2);
  expect(payload.sections[0].title).toBe('HÀNG TRẢ');
  expect(payload.sections[0].totalLabel).toBe('CỘNG HÀNG TRẢ');
  expect(payload.sections[0].lines).toHaveLength(1);
  expect(payload.sections[0].visible).toBe(true);
  expect(payload.sections[0].linesTotal).toBe(100000);
  expect(payload.sections[1].title).toBe('HÀNG ĐỔI');
  expect(payload.sections[1].totalLabel).toBe('CỘNG HÀNG ĐỔI');
  expect(payload.sections[1].lines).toHaveLength(1);
  expect(payload.sections[1].visible).toBe(true);
  expect(payload.sections[1].linesTotal).toBe(50000);
  expect(payload.summary.linesTotal).toBe(50000);
  expect(payload.tableColumns).toEqual([
    'STT',
    'Tên Hàng',
    'Ghi chú',
    'ĐVT',
    'SL',
    'Đơn giá',
    'CK',
    'T.Tiền'
  ]);
  expect(payload.lines[0].note).toBe('ghi chu cu');
  expect(payload.lines[1].note).toBe('');
});

test('marks empty exchange section as hidden in quick return print payload', () => {
  const payload = buildPosPrintPayload({
    id: 'return-print-quick',
    code: 'TH000002',
    kind: 'return',
    status: 'completed',
    customer: { id: 'kh-test', code: 'KHTEST', name: 'Khach test', debt: 0 },
    items: [
      {
        id: 'return-line',
        code: 'RET-1',
        name: 'Hang khach tra',
        unit: 'cai',
        quantity: 2,
        price: 1200000,
        total: 2400000,
        lineKind: 'return'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    createdAt: '2026-05-05T00:00:00.000Z'
  });

  expect(payload.sections).toHaveLength(2);
  expect(payload.sections[0].lines).toHaveLength(1);
  expect(payload.sections[0].visible).toBe(true);
  expect(payload.sections[0].linesTotal).toBe(2400000);
  expect(payload.sections[1].title).toBe('HÀNG ĐỔI');
  expect(payload.sections[1].lines).toHaveLength(0);
  expect(payload.sections[1].visible).toBe(false);
  expect(payload.sections[1].linesTotal).toBe(0);
});

test('maps invoice print totals and debt from the current invoice, not as old debt', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    code: 'KH_PRINT_DEBT',
    name: 'Khach in cong no'
  });
  const product = store.createProduct({
    code: 'PRINT-DEBT-ITEM',
    name: 'Hang in cong no',
    unit: 'cai',
    price: 200000000,
    stockOnHand: 2
  });
  const document = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(document.id, {
    items: [
      {
        id: 'print-debt-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: 1,
        price: 200000000
      }
    ],
    paidAmount: 100000000,
    receivedAmount: 100000000
  });
  store.completeDocument(document.id);

  const payload = buildPosPrintPayload(store.getPrintablePosDocumentById(document.id));

  expect(payload.summary.linesTotal).toBe(200000000);
  expect(payload.summary.previousBalance).toBe(0);
  expect(payload.summary.grandTotal).toBe(200000000);
  expect(payload.summary.paidAmount).toBe(100000000);
  expect(payload.summary.remainingBalance).toBe(100000000);
  expect(payload.summary.amountText).toContain('Hai trăm triệu đồng');
});

test('downloads mapped POS Excel files through POST and direct browser GET', async () => {
  const printedDocs = [];
  const baseUrl = await startTestServer({
    services: {
      printPosDocument: async (doc) => { printedDocs.push(doc); return { ok: true }; },
      createPosDocumentWorkbookBuffer: async () => Buffer.from('PK-pos-workbook')
    }
  });

  const response = await postJson(baseUrl, '/api/print/pos-documents/invoice-1', {});
  const postData = await response.json();
  const getResponse = await fetch(`${baseUrl}/api/print/pos-documents/invoice-1`);
  const getData = await getResponse.json();

  expect(response.ok).toBe(true);
  expect(postData.ok).toBe(true);
  expect(getResponse.ok).toBe(true);
  expect(getData.ok).toBe(true);
  expect(printedDocs.length).toBe(2);
});

test('downloads mapped payment receipt Excel files through the receipt print endpoint', async () => {
  const store = createTempStore();
  store.createCustomerPayment({
    customerId: 'kh-002341',
    amount: 500000,
    paymentMethod: 'cash',
    note: 'Thu test'
  });
  const receiptEntry = [...store.customerDebtEntries].reverse().find((entry) => entry.entryType === 'debt_payment');
  const printedReceipts = [];
  const baseUrl = await startTestServer({
    store,
    services: {
      printPaymentReceipt: async (rec) => { printedReceipts.push(rec); return { ok: true }; },
      createPaymentReceiptWorkbookBuffer: async () => Buffer.from('PK-receipt-workbook')
    }
  });

  const response = await postJson(baseUrl, `/api/print/payment-receipts/${receiptEntry.id}`, {});
  const postData = await response.json();

  expect(response.ok).toBe(true);
  expect(postData.ok).toBe(true);
  expect(printedReceipts.length).toBe(1);
});

test('rejects guest payment and supplier payments that exceed current debt while allowing identified customer overpayment', () => {
  const store = createTempStore();
  const customerSummary = store.getCustomerDebtSummary('kh-002341');
  const supplier = store.getSupplierById('sup-003');

  const paymentResult = store.createCustomerPayment({
    customerId: 'kh-002341',
    amount: customerSummary.receivableDebt + 1,
    paymentMethod: 'cash'
  });
  expect(paymentResult.entry).toBeDefined();

  expect(() =>
    store.createCustomerPayment({
      customerId: 'guest-new',
      amount: 1000,
      paymentMethod: 'cash'
    })
  ).toThrow('PAYMENT_AMOUNT_INVALID');

  expect(() =>
    store.createSupplierPayment({
      supplierId: 'sup-003',
      amount: supplier.debt + 1,
      paymentMethod: 'cash'
    })
  ).toThrow('PAYMENT_AMOUNT_INVALID');
});

test('supplier payment API reports invalid payment amount separately from missing supplier', async () => {
  const baseUrl = await startTestServer();
  const invalidAmountResponse = await postJson(baseUrl, '/api/suppliers/sup-003/payments', {
    amount: 999999999,
    paymentMethod: 'cash'
  });
  const invalidAmountPayload = await invalidAmountResponse.json();
  const missingSupplierResponse = await postJson(baseUrl, '/api/suppliers/sup-missing/payments', {
    amount: 1000,
    paymentMethod: 'cash'
  });
  const missingSupplierPayload = await missingSupplierResponse.json();

  expect(invalidAmountResponse.status).toBe(400);
  expect(invalidAmountPayload.error).toBe('PAYMENT_AMOUNT_INVALID');
  expect(missingSupplierResponse.status).toBe(404);
  expect(missingSupplierPayload.error).toBe('SUPPLIER_NOT_FOUND');
});

test('returns customer ledger with summary and history', async () => {
  const baseUrl = await startTestServer();
  const response = await fetch(`${baseUrl}/api/customers/kh-001135/ledger`);
  const payload = await response.json();

  expect(response.ok).toBe(true);
  expect(payload.customer.code).toBe('KH001135');
  expect(payload.summary.outstandingDebt).toBeGreaterThan(0);
  expect(payload.history.length).toBeGreaterThan(0);
  expect(payload.history.some((item) => item.entryKind === 'sales')).toBe(true);
  expect(payload.debtSummary.receivableDebt).toBeGreaterThan(0);
  expect(payload.debtLedger.length).toBeGreaterThan(0);
});

test('returns customer debt summary and debt ledger through dedicated apis', async () => {
  const baseUrl = await startTestServer();
  const [summaryResponse, ledgerResponse] = await Promise.all([
    fetch(`${baseUrl}/api/customers/kh-002341/debt-summary`),
    fetch(`${baseUrl}/api/customers/kh-002341/debt-ledger`)
  ]);

  const summaryPayload = await summaryResponse.json();
  const ledgerPayload = await ledgerResponse.json();

  expect(summaryResponse.ok).toBe(true);
  expect(ledgerResponse.ok).toBe(true);
  expect(summaryPayload.customerId).toBe('kh-002341');
  expect(summaryPayload.receivableDebt).toBe(2013600);
  expect(summaryPayload.refundableCredit).toBe(0);
  expect(ledgerPayload.customerId).toBe('kh-002341');
  expect(ledgerPayload.items.some((entry) => entry.entryType === 'sales_debt')).toBe(true);
});

test('lists sales, returns, purchases and purchase return orders', async () => {
  const baseUrl = await startTestServer();
  const [salesResponse, returnsResponse, purchasesResponse, purchaseReturnsResponse] = await Promise.all([
    fetch(`${baseUrl}/api/orders/sales`),
    fetch(`${baseUrl}/api/orders/returns`),
    fetch(`${baseUrl}/api/orders/purchases`),
    fetch(`${baseUrl}/api/orders/purchase-returns`)
  ]);

  const salesPayload = await salesResponse.json();
  const returnsPayload = await returnsResponse.json();
  const purchasesPayload = await purchasesResponse.json();
  const purchaseReturnsPayload = await purchaseReturnsResponse.json();

  expect(salesResponse.ok).toBe(true);
  expect(returnsResponse.ok).toBe(true);
  expect(purchasesResponse.ok).toBe(true);
  expect(purchaseReturnsResponse.ok).toBe(true);
  expect(salesPayload.items.length).toBeGreaterThanOrEqual(6);
  expect(returnsPayload.items.some((item) => item.id === 'return-1')).toBe(true);
  expect(purchasesPayload.items.some((item) => item.id === 'pn-000151')).toBe(true);
  expect(purchaseReturnsPayload.items.some((item) => item.id === 'prn-000011')).toBe(true);
});

test('completes business orders by creating a completed sales invoice and deducting stock', async () => {
  const baseUrl = await startTestServer();
  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeProd001 = beforeInventory.items.find((item) => item.productId === 'prod-001');

  const createResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'kh-002341',
    items: [
      {
        id: 'order-line-1',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 2,
        price: 115000,
        productId: 'prod-001'
      }
    ]
  });
  const created = await createResponse.json();
  const completeResponse = await postJson(baseUrl, `/api/orders/business/${created.id}/complete`, {});
  const completedOrder = await completeResponse.json();
  const afterInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterInventory = await afterInventoryResponse.json();
  const afterProd001 = afterInventory.items.find((item) => item.productId === 'prod-001');
  const convertResponse = await postJson(baseUrl, `/api/orders/business/${created.id}/convert-to-invoice`, {});
  const convertPayload = await convertResponse.json();
  const invoiceResponse = await fetch(`${baseUrl}/api/pos/documents/${completedOrder.invoiceId}`);
  const invoice = await invoiceResponse.json();

  expect(createResponse.status).toBe(201);
  expect(completeResponse.ok).toBe(true);
  expect(completedOrder.status).toBe('completed');
  expect(completedOrder.invoiceId).toBeTruthy();
  expect(afterProd001.stockOnHand).toBe(beforeProd001.stockOnHand - 2);
  expect(convertResponse.status).toBe(409);
  expect(convertPayload.error).toBe('ORDER_STATUS_INVALID');
  expect(invoice.kind).toBe('sales');
  expect(invoice.status).toBe('completed');
  expect(invoice.items[0].quantity).toBe(2);
});

test('rolls back draft invoice when business order completion fails', () => {
  const store = createTempStore();
  const beforeDocumentIds = Array.from(store.documents.keys());
  const order = store.createBusinessOrder({
    customerId: 'guest-new',
    items: [
      {
        id: 'bad-order-line',
        productId: 'missing-product-for-order',
        code: 'MISSING-ORDER',
        name: 'Hang khong ton tai',
        unit: 'cai',
        quantity: 1,
        price: 100000
      }
    ]
  });

  expect(() => store.completeBusinessOrder(order.id)).toThrow('PRODUCT_NOT_FOUND');
  expect(store.getBusinessOrderById(order.id).status).toBe('draft');
  expect(Array.from(store.documents.keys()).sort()).toEqual(beforeDocumentIds.sort());
});

test('does not convert a business order more than once', async () => {
  const baseUrl = await startTestServer();
  const createResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'guest-new',
    items: [
      {
        id: 'order-line-convert-once',
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 115000
      }
    ]
  });
  const created = await createResponse.json();

  const firstConvert = await postJson(baseUrl, `/api/orders/business/${created.id}/convert-to-invoice`, {});
  const secondConvert = await postJson(baseUrl, `/api/orders/business/${created.id}/convert-to-invoice`, {});
  const secondPayload = await secondConvert.json();

  expect(firstConvert.status).toBe(201);
  expect(secondConvert.status).toBe(409);
  expect(secondPayload.error).toBe('ORDER_STATUS_INVALID');
});

test('rejects direct edits after a business order is completed or converted', async () => {
  const baseUrl = await startTestServer();
  const createResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'guest-new',
    items: [
      {
        id: 'order-line-locked',
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 115000
      }
    ]
  });
  const created = await createResponse.json();

  await postJson(baseUrl, `/api/orders/business/${created.id}/convert-to-invoice`, {});
  const patchResponse = await patchJson(baseUrl, `/api/orders/business/${created.id}`, {
    paidAmount: 1
  });
  const payload = await patchResponse.json();

  expect(patchResponse.status).toBe(409);
  expect(payload.error).toBe('ORDER_STATUS_INVALID');
});

test('creates staff and inventory check records through backend api', async () => {
  const baseUrl = await startTestServer();
  const staffResponse = await postJson(baseUrl, '/api/staff', {
    name: 'Nhan vien test',
    phone: '0909000111',
    department: 'Kho'
  });
  const staff = await staffResponse.json();
  const checkResponse = await postJson(baseUrl, '/api/inventory/checks', {
    items: [
      {
        id: 'check-line-1',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 50,
        price: 0,
        productId: 'prod-001'
      }
    ]
  });
  const check = await checkResponse.json();
  const completeResponse = await postJson(baseUrl, `/api/inventory/checks/${check.id}/complete`, {});
  const completed = await completeResponse.json();
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movementsPayload = await movementsResponse.json();

  expect(staffResponse.status).toBe(201);
  expect(staff.department).toBe('Kho');
  expect(checkResponse.status).toBe(201);
  expect(check.code).toBe('KHO_CHUNG');
  expect(completeResponse.ok).toBe(true);
  expect(completed.code).toBe('KHO_CHUNG');
  expect(completed.status).toBe('completed');
  expect(movementsPayload.items.some((item) => item.documentId === check.id && item.kind === 'stock-adjustment')).toBe(true);
});

test('tracks inventory checks and snapshots by warehouse code', async () => {
  const baseUrl = await startTestServer();
  await postJson(baseUrl, '/api/inventory/warehouses', {
    code: 'KHO_1',
    name: 'Kho 1'
  });

  const firstResponse = await postJson(baseUrl, '/api/inventory/checks', {
    warehouseCode: 'KHO_1',
    items: [
      {
        id: 'check-kho-1-line',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 5,
        countedQuantity: 5,
        isCounted: true,
        price: 0,
        productId: 'prod-001'
      }
    ]
  });
  const secondResponse = await postJson(baseUrl, '/api/inventory/checks', {
    warehouseCode: 'KHO_2',
    items: [
      {
        id: 'check-kho-2-line',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 12,
        countedQuantity: 12,
        isCounted: true,
        price: 0,
        productId: 'prod-001'
      }
    ]
  });
  const firstCheck = await firstResponse.json();
  const secondCheck = await secondResponse.json();

  await postJson(baseUrl, `/api/inventory/checks/${firstCheck.id}/complete`, {});
  await postJson(baseUrl, `/api/inventory/checks/${secondCheck.id}/complete`, {});

  const snapshotsResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const snapshotsPayload = await snapshotsResponse.json();
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movementsPayload = await movementsResponse.json();
  const warehousesResponse = await fetch(`${baseUrl}/api/inventory/warehouses`);
  const warehousesPayload = await warehousesResponse.json();

  expect(firstResponse.status).toBe(201);
  expect(secondResponse.status).toBe(201);
  expect(firstCheck.warehouseCode).toBe('KHO_1');
  expect(secondCheck.warehouseCode).toBe('KHO_2');
  expect(snapshotsPayload.items.find((item) => item.productId === 'prod-001' && item.warehouseCode === 'KHO_1')?.stockOnHand).toBe(5);
  expect(snapshotsPayload.items.find((item) => item.productId === 'prod-001' && item.warehouseCode === 'KHO_2')?.stockOnHand).toBe(12);
  expect(movementsPayload.items.some((item) => item.documentId === firstCheck.id && item.warehouseCode === 'KHO_1' && item.previousStockOnHand !== undefined && item.countedQuantity === 5)).toBe(true);
  expect(movementsPayload.items.some((item) => item.documentId === secondCheck.id && item.warehouseCode === 'KHO_2' && item.deltaQuantity !== undefined)).toBe(true);
  expect(warehousesPayload.items.some((item) => item.code === 'KHO_CHUNG' && item.isDefault)).toBe(true);
  expect(warehousesPayload.items.some((item) => item.code === 'KHO_1')).toBe(true);
  expect(warehousesPayload.items.some((item) => item.code === 'KHO_2')).toBe(true);
});

test('reuses draft inventory checks per warehouse and validates uncounted lines', async () => {
  const baseUrl = await startTestServer();
  const firstDraftResponse = await postJson(baseUrl, '/api/inventory/checks', {
    warehouseCode: 'KHO_DRAFT'
  });
  const firstDraft = await firstDraftResponse.json();
  const duplicateDraftResponse = await postJson(baseUrl, '/api/inventory/checks', {
    warehouseCode: 'KHO_DRAFT'
  });
  const duplicateDraft = await duplicateDraftResponse.json();
  const otherDraftResponse = await postJson(baseUrl, '/api/inventory/checks', {
    warehouseCode: 'KHO_OTHER'
  });
  const otherDraft = await otherDraftResponse.json();
  const lockedResponse = await patchJson(baseUrl, `/api/inventory/checks/${firstDraft.id}`, {
    items: [
      {
        id: 'check-uncounted-line',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 0,
        isCounted: false,
        price: 0,
        productId: 'prod-001'
      }
    ]
  });
  const warehousePatchResponse = await patchJson(baseUrl, `/api/inventory/checks/${firstDraft.id}`, {
    warehouseCode: 'KHO_CHANGED'
  });
  const completeResponse = await postJson(baseUrl, `/api/inventory/checks/${firstDraft.id}/complete`, {});
  const completePayload = await completeResponse.json();

  expect(firstDraftResponse.status).toBe(201);
  expect(duplicateDraft.id).toBe(firstDraft.id);
  expect(otherDraft.id).not.toBe(firstDraft.id);
  expect(lockedResponse.ok).toBe(true);
  expect(warehousePatchResponse.status).toBe(409);
  expect(completeResponse.status).toBe(400);
  expect(completePayload.error).toBe('DOCUMENT_VALIDATION_FAILED');
  expect(completePayload.details).toContain('INVENTORY_CHECK_LINE_NOT_COUNTED');
});

test('rejects completing an inventory check more than once', async () => {
  const baseUrl = await startTestServer();
  const checkResponse = await postJson(baseUrl, '/api/inventory/checks', {
    items: [
      {
        id: 'check-repeat-line',
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 9,
        price: 0
      }
    ]
  });
  const check = await checkResponse.json();

  const firstComplete = await postJson(baseUrl, `/api/inventory/checks/${check.id}/complete`, {});
  const secondComplete = await postJson(baseUrl, `/api/inventory/checks/${check.id}/complete`, {});
  const secondPayload = await secondComplete.json();

  expect(firstComplete.ok).toBe(true);
  expect(secondComplete.status).toBe(409);
  expect(secondPayload.error).toBe('DOCUMENT_ALREADY_COMPLETED');
});

test('completes purchase returns and records supplier debt reduction', async () => {
  const baseUrl = await startTestServer();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'purchase-line-return-1',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        quantity: 5,
        price: 82000,
        productId: 'prod-008'
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});

  const returnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const draftReturn = await returnResponse.json();
  const patchResponse = await patchJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}`, {
    items: [
      {
        ...draftReturn.items[0],
        quantity: 2
      }
    ]
  });
  const patchedReturn = await patchResponse.json();
  const completeResponse = await postJson(baseUrl, `/api/orders/purchase-returns/${patchedReturn.id}/complete`, {});
  const completedReturn = await completeResponse.json();
  const supplierLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const supplierLedger = await supplierLedgerResponse.json();

  expect(returnResponse.status).toBe(201);
  expect(patchResponse.ok).toBe(true);
  expect(completeResponse.ok).toBe(true);
  expect(completedReturn.status).toBe('completed');
  expect(supplierLedger.debtLedger.some((entry) => entry.entryType === 'purchase_return_reduction')).toBe(true);
});

test('supplier ledger ignores draft purchase returns in totals and history', async () => {
  const baseUrl = await startTestServer();
  const beforeLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const beforeLedger = await beforeLedgerResponse.json();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'supplier-draft-return-purchase-line',
        index: 1,
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        quantity: 3,
        price: 40000
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});
  const returnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const draftReturn = await returnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}`, {
    items: [
      {
        ...draftReturn.items[0],
        quantity: 2
      }
    ]
  });
  const afterLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const afterLedger = await afterLedgerResponse.json();
  const purchaseReturnsResponse = await fetch(`${baseUrl}/api/orders/purchase-returns`);
  const purchaseReturns = await purchaseReturnsResponse.json();

  expect(afterLedger.summary.totalPurchases).toBe(beforeLedger.summary.totalPurchases + 120000);
  expect(afterLedger.summary.totalReturns).toBe(beforeLedger.summary.totalReturns);
  expect(afterLedger.history.some((entry) => entry.id === draftReturn.id)).toBe(false);
  expect(purchaseReturns.items.some((entry) => entry.id === draftReturn.id && entry.status === 'draft')).toBe(true);
});

test('supplier ledger ignores draft purchases in totals and history', async () => {
  const baseUrl = await startTestServer();
  const beforeLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const beforeLedger = await beforeLedgerResponse.json();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'supplier-draft-purchase-line',
        index: 1,
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        quantity: 4,
        price: 40000
      }
    ]
  });
  const draftPurchase = await purchaseResponse.json();
  const afterLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const afterLedger = await afterLedgerResponse.json();
  const purchasesResponse = await fetch(`${baseUrl}/api/purchases/documents`);
  const purchases = await purchasesResponse.json();

  expect(afterLedger.summary.totalPurchases).toBe(beforeLedger.summary.totalPurchases);
  expect(afterLedger.history.some((entry) => entry.id === draftPurchase.id)).toBe(false);
  expect(purchases.items.some((entry) => entry.id === draftPurchase.id && entry.status === 'draft')).toBe(true);
});

test('rejects purchase returns that complete twice or exceed source quantity', async () => {
  const baseUrl = await startTestServer();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'purchase-line-over-return',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        productId: 'prod-008',
        quantity: 2,
        price: 42000
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});

  const returnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const draftReturn = await returnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}`, {
    items: [
      {
        ...draftReturn.items[0],
        quantity: 2
      }
    ]
  });

  const firstComplete = await postJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}/complete`, {});
  const secondComplete = await postJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}/complete`, {});
  const secondPayload = await secondComplete.json();
  const secondReturnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const secondDraft = await secondReturnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${secondDraft.id}`, {
    items: [
      {
        ...secondDraft.items[0],
        originQuantity: 2,
        quantity: 1
      }
    ]
  });
  const overReturnComplete = await postJson(baseUrl, `/api/orders/purchase-returns/${secondDraft.id}/complete`, {});
  const overReturnPayload = await overReturnComplete.json();

  expect(firstComplete.ok).toBe(true);
  expect(secondComplete.status).toBe(409);
  expect(secondPayload.error).toBe('DOCUMENT_ALREADY_COMPLETED');
  expect(overReturnComplete.status).toBe(400);
  expect(overReturnPayload.details).toContain('PURCHASE_RETURN_QUANTITY_EXCEEDS_ORIGIN');
});

test('rejects purchase returns from draft purchases and unrelated source lines', async () => {
  const baseUrl = await startTestServer();
  const draftPurchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'draft-purchase-return-source-line',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        productId: 'prod-008',
        quantity: 1,
        price: 42000
      }
    ]
  });
  const draftPurchase = await draftPurchaseResponse.json();
  const invalidSourceResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: draftPurchase.id
  });
  const invalidSourcePayload = await invalidSourceResponse.json();

  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'valid-purchase-return-source-line',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        productId: 'prod-008',
        quantity: 1,
        price: 42000
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});
  const returnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const draftReturn = await returnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}`, {
    items: [
      {
        id: 'unrelated-purchase-return-line',
        index: 1,
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        productId: 'prod-001',
        quantity: 1,
        price: 100000
      }
    ]
  });
  const invalidLineResponse = await postJson(baseUrl, `/api/orders/purchase-returns/${draftReturn.id}/complete`, {});
  const invalidLinePayload = await invalidLineResponse.json();

  expect(invalidSourceResponse.status).toBe(400);
  expect(invalidSourcePayload.error).toBe('PURCHASE_RETURN_SOURCE_INVALID');
  expect(invalidLineResponse.status).toBe(400);
  expect(invalidLinePayload.details).toContain('PURCHASE_RETURN_LINE_NOT_IN_SOURCE');
});

test('exports tables and validates product import previews', async () => {
  const baseUrl = await startTestServer();
  const exportResponse = await fetch(`${baseUrl}/api/export/table/products`);
  const exportText = await exportResponse.text();
  const previewResponse = await postJson(baseUrl, '/api/import/products/preview', {
    rows: [
      { code: '8936130110017', name: 'Trung ma', unit: 'kg', basePrice: 1000 },
      { code: 'NEW-IMPORT-1', name: 'Hang import', unit: 'cai', basePrice: 12000, stockOnHand: 3 }
    ]
  });
  const preview = await previewResponse.json();

  expect(exportResponse.ok).toBe(true);
  expect(exportText).toContain('8936130110017');
  expect(previewResponse.ok).toBe(true);
  expect(preview.ok).toBe(false);
  expect(preview.errors.some((error) => error.field === 'code')).toBe(true);
});

test('creates advanced catalog products and imports product metadata', async () => {
  const baseUrl = await startTestServer();
  const createResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'SVC-LAPDAT',
    name: 'Dich vu lap dat',
    productType: 'service',
    barcode: 'SVC0001',
    unit: 'lan',
    basePrice: 250000,
    category: 'Dich vu',
    brand: 'Noi bo',
    location: 'Quay dich vu',
    description: 'Khong quan ly ton kho',
    stockOnHand: 12,
    minStock: 3,
    maxStock: 10,
    units: [{ id: 'unit-1', name: 'lan', conversionRate: 1, price: 250000, isBase: true }],
    priceBooks: [{ id: 'retail', name: 'Gia ban le', price: 250000 }]
  });
  const created = await createResponse.json();

  expect(createResponse.status).toBe(201);
  expect(created.productType).toBe('service');
  expect(created.stockOnHand).toBe(0);
  expect(created.barcode).toBe('SVC0001');
  expect(created.priceBooks[0].price).toBe(250000);

  const previewResponse = await postJson(baseUrl, '/api/import/products/preview', {
    rows: [
      {
        code: 'NEW-ADV-1',
        name: 'Hang da don vi',
        productType: 'goods',
        barcode: 'BAR-ADV-1',
        unit: 'cuon',
        category: 'Giay in',
        brand: 'K80',
        location: 'Ke A1',
        basePrice: 10000,
        stockOnHand: 50,
        minStock: 10,
        maxStock: 100,
        images: 'https://example.test/a.png|https://example.test/b.png'
      },
      { code: 'NEW-ADV-1', name: 'Trung trong file', barcode: 'BAR-ADV-2', basePrice: 1 }
    ]
  });
  const preview = await previewResponse.json();

  expect(previewResponse.ok).toBe(true);
  expect(preview.ok).toBe(false);
  expect(preview.items[0].brand).toBe('K80');
  expect(preview.items[0].images).toHaveLength(2);
  expect(preview.errors.some((error) => error.message.includes('trùng'))).toBe(true);
});

test('completes POS with service, converted units and combo inventory movements', async () => {
  const baseUrl = await startTestServer();
  const serviceResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'SVC-POS-1',
    name: 'Dich vu POS',
    productType: 'service',
    unit: 'lan',
    basePrice: 100000,
    stockOnHand: 99
  });
  const componentResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'COMP-POS-1',
    name: 'Thanh phan combo',
    productType: 'goods',
    unit: 'cai',
    basePrice: 10000,
    stockOnHand: 10
  });
  const unitProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'UNIT-POS-1',
    name: 'Hang da don vi POS',
    productType: 'goods',
    unit: 'cuon',
    basePrice: 10000,
    stockOnHand: 20,
    units: [
      { id: 'unit-1', name: 'cuon', conversionRate: 1, price: 10000, isBase: true },
      { id: 'unit-2', name: 'thung', conversionRate: 5, price: 45000, isBase: false }
    ]
  });
  const service = await serviceResponse.json();
  const component = await componentResponse.json();
  const unitProduct = await unitProductResponse.json();
  const comboResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'COMBO-POS-1',
    name: 'Combo POS',
    productType: 'combo',
    unit: 'bo',
    basePrice: 30000,
    stockOnHand: 0,
    comboItems: [{ productId: component.id, code: component.code, name: component.name, unit: component.unit, quantity: 2 }]
  });
  const combo = await comboResponse.json();
  const documentResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'sales' });
  const document = await documentResponse.json();

  const patchResponse = await patchJson(baseUrl, `/api/pos/documents/${document.id}`, {
    items: [
      {
        id: 'line-service',
        index: 1,
        productId: service.id,
        code: service.code,
        name: service.name,
        productType: 'service',
        unit: 'lan',
        quantity: 1,
        price: 100000
      },
      {
        id: 'line-unit',
        index: 2,
        productId: unitProduct.id,
        code: unitProduct.code,
        name: unitProduct.name,
        productType: 'goods',
        unit: 'thung',
        unitConversionRate: 5,
        quantity: 2,
        price: 45000
      },
      {
        id: 'line-combo',
        index: 3,
        productId: combo.id,
        code: combo.code,
        name: combo.name,
        productType: 'combo',
        unit: 'bo',
        quantity: 2,
        price: 30000,
        comboItems: combo.comboItems
      }
    ],
    paidAmount: 250000
  });
  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/complete`, {});
  const inventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const inventory = await inventoryResponse.json();

  expect(patchResponse.ok).toBe(true);
  expect(completeResponse.ok).toBe(true);
  expect(inventory.items.find((item) => item.productId === service.id).stockOnHand).toBe(0);
  expect(inventory.items.find((item) => item.productId === unitProduct.id).stockOnHand).toBe(10);
  expect(inventory.items.find((item) => item.productId === component.id).stockOnHand).toBe(6);
});

test('supports quick return exchanges with signed refund and inventory directions', async () => {
  const baseUrl = await startTestServer();
  const returnedProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'RETURN-QUICK-1',
    name: 'Hang khach tra nhanh',
    productType: 'goods',
    unit: 'cai',
    basePrice: 100000,
    stockOnHand: 5
  });
  const exchangeProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'EXCHANGE-QUICK-1',
    name: 'Hang doi cho khach',
    productType: 'goods',
    unit: 'cai',
    basePrice: 40000,
    stockOnHand: 8
  });
  const returnedProduct = await returnedProductResponse.json();
  const exchangeProduct = await exchangeProductResponse.json();
  const documentResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'return', customerId: 'kh-001135' });
  const document = await documentResponse.json();

  await patchJson(baseUrl, `/api/pos/documents/${document.id}`, {
    items: [
      {
        id: 'quick-return-line',
        index: 1,
        productId: returnedProduct.id,
        code: returnedProduct.code,
        name: returnedProduct.name,
        unit: returnedProduct.unit,
        quantity: 2,
        price: 100000,
        lineKind: 'return'
      },
      {
        id: 'quick-exchange-line',
        index: 2,
        productId: exchangeProduct.id,
        code: exchangeProduct.code,
        name: exchangeProduct.name,
        unit: exchangeProduct.unit,
        quantity: 1,
        price: 40000,
        lineKind: 'exchange'
      }
    ],
    paidAmount: 0
  });

  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/complete`, {});
  const returnsResponse = await fetch(`${baseUrl}/api/orders/returns`);
  const returnsPayload = await returnsResponse.json();
  const inventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const inventory = await inventoryResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(returnsPayload.items.find((item) => item.id === document.id).total).toBe(160000);
  expect(inventory.items.find((item) => item.productId === returnedProduct.id).stockOnHand).toBe(7);
  expect(inventory.items.find((item) => item.productId === exchangeProduct.id).stockOnHand).toBe(7);
});

test('records extra payment and extra debt when exchange value is higher than returned value', async () => {
  const baseUrl = await startTestServer();
  const returnedProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'RETURN-EXTRA-1',
    name: 'Hang tra gia thap',
    productType: 'goods',
    unit: 'cai',
    basePrice: 40000,
    stockOnHand: 2
  });
  const exchangeProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'EXCHANGE-EXTRA-1',
    name: 'Hang doi gia cao',
    productType: 'goods',
    unit: 'cai',
    basePrice: 100000,
    stockOnHand: 3
  });
  const returnedProduct = await returnedProductResponse.json();
  const exchangeProduct = await exchangeProductResponse.json();
  const documentResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'return', customerId: 'kh-001135' });
  const document = await documentResponse.json();

  await patchJson(baseUrl, `/api/pos/documents/${document.id}`, {
    items: [
      {
        id: 'extra-return-line',
        index: 1,
        productId: returnedProduct.id,
        code: returnedProduct.code,
        name: returnedProduct.name,
        unit: returnedProduct.unit,
        quantity: 1,
        price: 40000,
        lineKind: 'return'
      },
      {
        id: 'extra-exchange-line',
        index: 2,
        productId: exchangeProduct.id,
        code: exchangeProduct.code,
        name: exchangeProduct.name,
        unit: exchangeProduct.unit,
        quantity: 1,
        price: 100000,
        lineKind: 'exchange'
      }
    ],
    paidAmount: 25000
  });

  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/complete`, {});
  const completed = await completeResponse.json();
  const ledgerResponse = await fetch(`${baseUrl}/api/customers/kh-001135/ledger`);
  const ledger = await ledgerResponse.json();
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(completed.returnBalance).toBe(-60000);
  expect(completed.extraPaidAmount).toBe(25000);
  expect(completed.extraDebtAmount).toBe(35000);
  expect(ledger.debtLedger.some((entry) => entry.documentId === document.id && entry.entryType === 'sales_debt' && entry.amount === 35000)).toBe(true);
  expect(cashbook.items.some((entry) => entry.sourceType === 'return-extra-payment' && entry.sourceId === document.id && entry.amount === 25000)).toBe(true);
});

test('return draft quantities are reduced correctly for invoices sold in non-base units', async () => {
  const baseUrl = await startTestServer();
  const productResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'RETURN-UNIT-1',
    name: 'Hang ban theo thung',
    productType: 'goods',
    unit: 'cai',
    basePrice: 10000,
    averageCost: 4000,
    stockOnHand: 24,
    units: [
      { id: 'unit-base', name: 'cai', conversionRate: 1, price: 10000, isBase: true },
      { id: 'unit-box', name: 'thung', conversionRate: 12, price: 120000 }
    ]
  });
  const product = await productResponse.json();
  const saleResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'sales', customerId: 'kh-001135' });
  const sale = await saleResponse.json();
  await patchJson(baseUrl, `/api/pos/documents/${sale.id}`, {
    items: [
      {
        id: 'return-unit-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: 'thung',
        unitConversionRate: 12,
        quantity: 2,
        price: 120000
      }
    ],
    paidAmount: 240000
  });
  await postJson(baseUrl, `/api/pos/documents/${sale.id}/complete`, {});

  const firstReturnResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'return', referenceDocumentId: sale.id });
  const firstReturn = await firstReturnResponse.json();
  await patchJson(baseUrl, `/api/pos/documents/${firstReturn.id}`, {
    items: [{ ...firstReturn.items[0], quantity: 1 }]
  });
  await postJson(baseUrl, `/api/pos/documents/${firstReturn.id}/complete`, {});

  const secondReturnResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'return', referenceDocumentId: sale.id });
  const secondReturn = await secondReturnResponse.json();
  const invalidPatchResponse = await patchJson(baseUrl, `/api/pos/documents/${secondReturn.id}`, {
    items: [{ ...secondReturn.items[0], quantity: 2 }]
  });

  expect(secondReturn.items[0].originQuantity).toBe(1);
  expect(secondReturn.items[0].quantityHint).toBe('/ 1');
  expect(invalidPatchResponse.status).toBe(400);
});

test('uses discounted line totals for quick return and exchange settlement', () => {
  const store = createTempStore();
  const returnedProduct = store.createProduct({
    code: 'RETURN-DISCOUNT-LINE',
    name: 'Hang tra co giam dong',
    productType: 'goods',
    unit: 'cai',
    basePrice: 100000,
    stockOnHand: 3
  });
  const exchangeProduct = store.createProduct({
    code: 'EXCHANGE-DISCOUNT-LINE',
    name: 'Hang doi co giam dong',
    productType: 'goods',
    unit: 'cai',
    basePrice: 50000,
    stockOnHand: 3
  });
  const document = store.createDocument({ kind: 'return', customerId: 'guest-new' });
  store.updateDocument(document.id, {
    items: [
      {
        id: 'discount-return-line',
        productId: returnedProduct.id,
        code: returnedProduct.code,
        name: returnedProduct.name,
        unit: returnedProduct.unit,
        quantity: 1,
        basePrice: 100000,
        price: 100000,
        discountType: 'amount',
        discountValue: 20000,
        lineKind: 'return'
      },
      {
        id: 'discount-exchange-line',
        productId: exchangeProduct.id,
        code: exchangeProduct.code,
        name: exchangeProduct.name,
        unit: exchangeProduct.unit,
        quantity: 1,
        basePrice: 50000,
        price: 50000,
        discountType: 'amount',
        discountValue: 10000,
        lineKind: 'exchange'
      }
    ]
  });

  const completed = store.completeDocument(document.id);

  expect(completed.returnValue).toBe(80000);
  expect(completed.exchangeValue).toBe(40000);
  expect(completed.refundAmount).toBe(40000);
  expect(store.getCashbookEntries().some((entry) => entry.sourceId === completed.id && entry.sourceType === 'return-refund' && entry.amount === 40000)).toBe(true);
});

test('finance report treats exchange as return plus sale and uses cost snapshots', async () => {
  const baseUrl = await startTestServer();
  const beforeReportResponse = await fetch(`${baseUrl}/api/reports/summary`);
  const beforeReport = await beforeReportResponse.json();
  const returnedProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'REPORT-RETURN-1',
    name: 'Hang bao cao tra',
    productType: 'goods',
    unit: 'cai',
    basePrice: 100000,
    averageCost: 10,
    stockOnHand: 5
  });
  const exchangeProductResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'REPORT-EXCHANGE-1',
    name: 'Hang bao cao doi',
    productType: 'goods',
    unit: 'cai',
    basePrice: 150000,
    averageCost: 30,
    stockOnHand: 5
  });
  const returnedProduct = await returnedProductResponse.json();
  const exchangeProduct = await exchangeProductResponse.json();
  const documentResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'return', customerId: 'kh-001135' });
  const document = await documentResponse.json();

  await patchJson(baseUrl, `/api/pos/documents/${document.id}`, {
    items: [
      {
        id: 'report-return-line',
        index: 1,
        productId: returnedProduct.id,
        code: returnedProduct.code,
        name: returnedProduct.name,
        unit: returnedProduct.unit,
        quantity: 1,
        price: 100000,
        lineKind: 'return'
      },
      {
        id: 'report-exchange-line',
        index: 2,
        productId: exchangeProduct.id,
        code: exchangeProduct.code,
        name: exchangeProduct.name,
        unit: exchangeProduct.unit,
        quantity: 1,
        price: 150000,
        lineKind: 'exchange'
      }
    ],
    discount: 20000,
    fee: 10000,
    paidAmount: 80000
  });

  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/complete`, {});
  await patchJson(baseUrl, `/api/pos/products/${exchangeProduct.id}`, { averageCost: 999999 });
  const afterReportResponse = await fetch(`${baseUrl}/api/reports/summary`);
  const afterReport = await afterReportResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(afterReport.revenue - beforeReport.revenue).toBe(150000);
  expect(afterReport.returnTotal - beforeReport.returnTotal).toBe(100000);
  expect(afterReport.returnRevenueDeduction - beforeReport.returnRevenueDeduction).toBe(70000);
  expect(afterReport.salesReport.returnDiscount - beforeReport.salesReport.returnDiscount).toBe(20000);
  expect(afterReport.salesReport.returnFeeTotal - beforeReport.salesReport.returnFeeTotal).toBe(10000);
  expect(afterReport.financeReport.revenueDeductions - beforeReport.financeReport.revenueDeductions).toBe(70000);
  expect(afterReport.financeReport.estimatedCostOfGoodsSold - beforeReport.financeReport.estimatedCostOfGoodsSold).toBe(20);
  expect(afterReport.productsReport.topProducts.some((item) => item.code === exchangeProduct.code && item.total === 150000)).toBe(true);
  expect(afterReport.productsReport.returnedProducts.some((item) => item.code === returnedProduct.code && item.total === 100000)).toBe(true);

  const dashboardResponse = await fetch(`${baseUrl}/api/reports/dashboard`);
  const dashboard = await dashboardResponse.json();
  const completedDoc = await completeResponse.clone().json();
  expect(dashboard.recentRevenue.some((entry) => (entry.label === completedDoc.code || entry.label === document.code) && entry.value === 150000)).toBe(true);
});

test('business order deposit is cashbook receipt and converts without stock movement until invoice completion', async () => {
  const baseUrl = await startTestServer();
  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeStock = beforeInventory.items.find((item) => item.productId === 'prod-001').stockOnHand;

  const orderResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'kh-001135',
    paidAmount: 50000,
    deliveryDate: '2026-05-01',
    deliveryAddress: 'Dia chi giao hang',
    items: [
      {
        id: 'order-deposit-line',
        index: 1,
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 2,
        price: 115000,
        total: 230000
      }
    ]
  });
  const order = await orderResponse.json();
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();
  const convertResponse = await postJson(baseUrl, `/api/orders/business/${order.id}/convert-to-invoice`, {});
  const invoice = await convertResponse.json();
  const afterConvertInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterConvertInventory = await afterConvertInventoryResponse.json();
  const completeInvoiceResponse = await postJson(baseUrl, `/api/pos/documents/${invoice.id}/complete`, {});
  const afterCompleteInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterCompleteInventory = await afterCompleteInventoryResponse.json();
  const cancelInvoiceResponse = await postJson(baseUrl, `/api/pos/documents/${invoice.id}/cancel`, {});
  const afterCancelInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterCancelInventory = await afterCancelInventoryResponse.json();
  const afterCancelCashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const afterCancelCashbook = await afterCancelCashbookResponse.json();

  expect(orderResponse.status).toBe(201);
  expect(cashbook.items.some((item) => item.sourceType === 'business-order-deposit' && item.amount === 50000)).toBe(true);
  expect(convertResponse.status).toBe(201);
  expect(invoice.orderDepositAmount).toBe(50000);
  expect(afterConvertInventory.items.find((item) => item.productId === 'prod-001').stockOnHand).toBe(beforeStock);
  expect(completeInvoiceResponse.ok).toBe(true);
  expect(afterCompleteInventory.items.find((item) => item.productId === 'prod-001').stockOnHand).toBe(beforeStock - 2);
  expect(cancelInvoiceResponse.ok).toBe(true);
  expect(afterCancelInventory.items.find((item) => item.productId === 'prod-001').stockOnHand).toBe(beforeStock);
  expect(afterCancelCashbook.items.some((item) => item.sourceType === 'pos-cancel-reversal' && item.sourceId === invoice.id && item.amount === 50000)).toBe(true);
});

test('cancels completed sales invoices with stock, debt and cashbook reversal records', async () => {
  const baseUrl = await startTestServer();
  const productResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'CANCEL-SALE-1',
    name: 'Hang huy hoa don',
    productType: 'goods',
    unit: 'cai',
    basePrice: 10000,
    averageCost: 4000,
    stockOnHand: 10
  });
  const product = await productResponse.json();
  const documentResponse = await postJson(baseUrl, '/api/pos/documents', { kind: 'sales', customerId: 'kh-001135' });
  const document = await documentResponse.json();

  await patchJson(baseUrl, `/api/pos/documents/${document.id}`, {
    items: [
      {
        id: 'cancel-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: 3,
        price: 10000
      }
    ],
    paidAmount: 15000
  });

  const completeResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/complete`, {});
  const cancelResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/cancel`, { note: 'Khach huy hoa don' });
  const secondCancelResponse = await postJson(baseUrl, `/api/pos/documents/${document.id}/cancel`, {});
  const patchCancelledResponse = await patchJson(baseUrl, `/api/pos/documents/${document.id}`, { note: 'Da sua hoa don da huy' });
  const patchedCancelled = await patchCancelledResponse.json();
  const inventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const inventory = await inventoryResponse.json();
  const ledgerResponse = await fetch(`${baseUrl}/api/customers/kh-001135/ledger`);
  const ledger = await ledgerResponse.json();
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(cancelResponse.ok).toBe(true);
  expect(secondCancelResponse.status).toBe(409);
  expect(patchCancelledResponse.status).toBe(200);
  expect(patchedCancelled.note).toBe('Da sua hoa don da huy');
  expect(inventory.items.find((item) => item.productId === product.id).stockOnHand).toBe(10);
  expect(ledger.debtLedger.some((entry) => entry.documentId === document.id && entry.id.endsWith('cancel-debt-reversal') && entry.amount === 15000)).toBe(true);
  expect(cashbook.items.some((entry) => entry.sourceType === 'sales' && entry.sourceId === document.id && entry.amount === 15000)).toBe(true);
  expect(cashbook.items.some((entry) => entry.sourceType === 'pos-cancel-reversal' && entry.sourceId === document.id && entry.type === 'payment' && entry.amount === 15000)).toBe(true);
});

test('cancels business orders with retained or refunded deposits', async () => {
  const baseUrl = await startTestServer();
  const retainedResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'kh-001135',
    paidAmount: 30000,
    items: [{ id: 'retain-line', index: 1, productId: 'prod-001', code: 'SP1', name: 'SP1', unit: 'cai', quantity: 1, price: 100000 }]
  });
  const refundedResponse = await postJson(baseUrl, '/api/orders/business', {
    customerId: 'kh-001135',
    paidAmount: 50000,
    items: [{ id: 'refund-line', index: 1, productId: 'prod-001', code: 'SP1', name: 'SP1', unit: 'cai', quantity: 1, price: 100000 }]
  });
  const retained = await retainedResponse.json();
  const refunded = await refundedResponse.json();

  const retainedCancelResponse = await postJson(baseUrl, `/api/orders/business/${retained.id}/cancel`, { depositHandling: 'retain' });
  const refundedCancelResponse = await postJson(baseUrl, `/api/orders/business/${refunded.id}/cancel`, { depositHandling: 'refund' });
  const refundedConvertResponse = await postJson(baseUrl, `/api/orders/business/${refunded.id}/convert-to-invoice`, {});
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();
  const retainedCancel = await retainedCancelResponse.json();
  const refundedCancel = await refundedCancelResponse.json();

  expect(retainedCancel.status).toBe('cancelled');
  expect(retainedCancel.depositHandling).toBe('retain');
  expect(refundedCancel.status).toBe('cancelled');
  expect(refundedCancel.depositHandling).toBe('refund');
  expect(refundedConvertResponse.status).toBe(409);
  expect(cashbook.items.some((entry) => entry.sourceType === 'business-order-deposit-refund' && entry.sourceId === refunded.id && entry.amount === 50000)).toBe(true);
});

test('creates manual cashbook receipt and payment entries with running balance and persistence', async () => {
  const store = createTempStore();
  const runtimeFilePath = store.runtimeFilePath;
  const baseUrl = await startTestServer({ store });

  const receiptResponse = await postJson(baseUrl, '/api/cashbook/entries', {
    type: 'receipt',
    amount: 300000,
    category: 'Thu khác',
    partnerName: 'Khách lẻ',
    paymentMethod: 'Tiền mặt',
    note: 'Thu mở két'
  });
  const paymentResponse = await postJson(baseUrl, '/api/cashbook/entries', {
    type: 'payment',
    amount: 120000,
    category: 'Văn phòng phẩm',
    partnerName: 'Nhà sách',
    paymentMethod: 'Chuyển khoản',
    note: 'Mua giấy in'
  });
  const invalidResponse = await postJson(baseUrl, '/api/cashbook/entries', {
    type: 'payment',
    amount: 0,
    category: 'Chi khác'
  });
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();
  const reloadedStore = new PosDocumentsStore({ runtimeFilePath });
  const reloadedCashbook = reloadedStore.getCashbookEntries();

  expect(receiptResponse.status).toBe(201);
  expect(paymentResponse.status).toBe(201);
  expect(invalidResponse.status).toBe(400);
  expect(cashbook.items.some((item) => item.sourceType === 'manual-cashbook' && item.type === 'receipt' && item.amount === 300000)).toBe(true);
  expect(cashbook.items.some((item) => item.sourceType === 'manual-cashbook' && item.type === 'payment' && item.amount === 120000)).toBe(true);
  expect(reloadedCashbook.some((item) => item.category === 'Văn phòng phẩm' && item.paymentMethod === 'Chuyển khoản')).toBe(true);
});

test('creates and completes a purchase document and increases inventory', async () => {
  const baseUrl = await startTestServer();
  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeProd008 = beforeInventory.items.find((item) => item.productId === 'prod-008');

  const createResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    items: [
      {
        id: 'purchase-line-1',
        index: 1,
        code: 'KICH-CAO-SU',
        name: 'Kich nang gach cao su',
        unit: 'cai',
        quantity: 4,
        price: 82000,
        productId: 'prod-008',
        note: ''
      }
    ]
  });
  const created = await createResponse.json();

  expect(createResponse.status).toBe(201);
  expect(created.status).toBe('draft');

  const completeResponse = await postJson(baseUrl, `/api/purchases/documents/${created.id}/complete`, {});
  const completed = await completeResponse.json();
  const afterInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterInventory = await afterInventoryResponse.json();
  const afterProd008 = afterInventory.items.find((item) => item.productId === 'prod-008');
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movementsPayload = await movementsResponse.json();

  expect(completeResponse.ok).toBe(true);
  expect(completed.status).toBe('completed');
  expect(afterProd008.stockOnHand).toBe(beforeProd008.stockOnHand + 4);
  expect(movementsPayload.items.some((item) => item.documentId === created.id && item.kind === 'purchase-receipt')).toBe(true);
});

test('purchase partial payment updates supplier debt, average cost, cashbook and inventory reports', async () => {
  const baseUrl = await startTestServer();
  const productResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'AVG-COST-1',
    name: 'Hang tinh gia von',
    productType: 'goods',
    unit: 'cai',
    basePrice: 90000,
    averageCost: 30000,
    stockOnHand: 10,
    minStock: 12
  });
  const product = await productResponse.json();
  const createResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    paidAmount: 200000,
    paymentMethod: 'cash',
    items: [
      {
        id: 'avg-line-1',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: 10,
        price: 50000,
        total: 500000
      }
    ]
  });
  const created = await createResponse.json();
  const completeResponse = await postJson(baseUrl, `/api/purchases/documents/${created.id}/complete`, {});
  const completed = await completeResponse.json();
  const productsResponse = await fetch(`${baseUrl}/api/pos/products`);
  const productsPayload = await productsResponse.json();
  const supplierLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const supplierLedger = await supplierLedgerResponse.json();
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();
  const valuationResponse = await fetch(`${baseUrl}/api/inventory/valuation`);
  const valuation = await valuationResponse.json();
  const cardResponse = await fetch(`${baseUrl}/api/inventory/card/${product.id}`);
  const card = await cardResponse.json();
  const updatedProduct = productsPayload.items.find((item) => item.id === product.id);

  expect(createResponse.status).toBe(201);
  expect(completeResponse.ok).toBe(true);
  expect(completed.status).toBe('completed');
  expect(updatedProduct.stockOnHand).toBe(20);
  expect(updatedProduct.averageCost).toBe(40000);
  expect(supplierLedger.summary.outstandingDebt).toBeGreaterThanOrEqual(300000);
  expect(cashbook.items.some((item) => item.sourceType === 'supplier-payment' && item.sourceId === created.id && item.amount === 200000)).toBe(true);
  expect(valuation.items.find((item) => item.productId === product.id).stockValue).toBe(800000);
  expect(card.movements.some((item) => item.documentId === created.id && item.runningStock === 20)).toBe(true);
});

test('excludes service and combo products from inventory valuation', async () => {
  const baseUrl = await startTestServer();
  const serviceResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'VALUATION-SERVICE',
    name: 'Dich vu khong tinh ton',
    productType: 'service',
    unit: 'lan',
    basePrice: 100000,
    averageCost: 10000,
    stockOnHand: 99
  });
  const comboResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'VALUATION-COMBO',
    name: 'Combo khong tinh ton doc lap',
    productType: 'combo',
    unit: 'bo',
    basePrice: 200000,
    averageCost: 50000,
    stockOnHand: 88
  });
  const service = await serviceResponse.json();
  const combo = await comboResponse.json();
  const valuationResponse = await fetch(`${baseUrl}/api/inventory/valuation`);
  const valuation = await valuationResponse.json();

  expect(serviceResponse.status).toBe(201);
  expect(comboResponse.status).toBe(201);
  expect(valuation.items.some((item) => item.productId === service.id)).toBe(false);
  expect(valuation.items.some((item) => item.productId === combo.id)).toBe(false);
});

test('rejects purchase completion atomically when one inventory movement is invalid', async () => {
  const baseUrl = await startTestServer();
  const beforeInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const beforeInventory = await beforeInventoryResponse.json();
  const beforeProd001 = beforeInventory.items.find((item) => item.productId === 'prod-001' && item.warehouseCode === 'KHO_CHUNG');
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    paidAmount: 50000,
    items: [
      {
        id: 'atomic-valid-line',
        index: 1,
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 50000
      },
      {
        id: 'atomic-missing-line',
        index: 2,
        productId: 'missing-purchase-product',
        code: 'MISSING-PURCHASE',
        name: 'Hang loi',
        unit: 'cai',
        quantity: 1,
        price: 10000
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  const completeResponse = await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});
  const completePayload = await completeResponse.json();
  const afterInventoryResponse = await fetch(`${baseUrl}/api/inventory/snapshots`);
  const afterInventory = await afterInventoryResponse.json();
  const afterProd001 = afterInventory.items.find((item) => item.productId === 'prod-001' && item.warehouseCode === 'KHO_CHUNG');
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movements = await movementsResponse.json();
  const supplierLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const supplierLedger = await supplierLedgerResponse.json();

  expect(completeResponse.status).toBe(400);
  expect(completePayload.error).toBe('PRODUCT_NOT_FOUND');
  expect(afterProd001.stockOnHand).toBe(beforeProd001.stockOnHand);
  expect(movements.items.some((item) => item.documentId === purchase.id)).toBe(false);
  expect(supplierLedger.debtLedger.some((entry) => entry.documentId === purchase.id)).toBe(false);
});

test('purchase and purchase return use base unit quantities and weighted average base cost', async () => {
  const baseUrl = await startTestServer();
  const productResponse = await postJson(baseUrl, '/api/pos/products', {
    code: 'MULTI-UNIT-1',
    name: 'Hang da don vi',
    productType: 'goods',
    unit: 'cai',
    basePrice: 10000,
    averageCost: 1000,
    stockOnHand: 10,
    units: [
      { id: 'unit-base', name: 'cai', conversionRate: 1, price: 10000, isBase: true },
      { id: 'unit-box', name: 'thung', conversionRate: 12, price: 120000 }
    ]
  });
  const product = await productResponse.json();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: 'sup-003',
    paidAmount: 0,
    items: [
      {
        id: 'multi-purchase-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: 'thung',
        unitConversionRate: 12,
        quantity: 2,
        price: 60000,
        total: 120000
      }
    ]
  });
  const purchase = await purchaseResponse.json();

  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});
  const afterPurchaseProductsResponse = await fetch(`${baseUrl}/api/pos/products`);
  const afterPurchaseProducts = await afterPurchaseProductsResponse.json();
  const afterPurchaseProduct = afterPurchaseProducts.items.find((item) => item.id === product.id);
  const purchaseReturnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const purchaseReturn = await purchaseReturnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${purchaseReturn.id}`, {
    items: [
      {
        ...purchaseReturn.items[0],
        unit: 'thung',
        unitConversionRate: 12,
        quantity: 1,
        price: 60000
      }
    ]
  });
  const completeReturnResponse = await postJson(baseUrl, `/api/orders/purchase-returns/${purchaseReturn.id}/complete`, {});
  const afterReturnProductsResponse = await fetch(`${baseUrl}/api/pos/products`);
  const afterReturnProducts = await afterReturnProductsResponse.json();
  const movementsResponse = await fetch(`${baseUrl}/api/inventory/movements`);
  const movements = await movementsResponse.json();
  const supplierLedgerResponse = await fetch(`${baseUrl}/api/suppliers/sup-003/ledger`);
  const supplierLedger = await supplierLedgerResponse.json();
  const afterReturnProduct = afterReturnProducts.items.find((item) => item.id === product.id);

  expect(afterPurchaseProduct.stockOnHand).toBe(34);
  expect(afterPurchaseProduct.averageCost).toBe(3824);
  expect(completeReturnResponse.ok).toBe(true);
  expect(afterReturnProduct.stockOnHand).toBe(22);
  expect(movements.items.some((item) => item.documentId === purchase.id && item.kind === 'purchase-receipt' && item.quantity === 24)).toBe(true);
  expect(movements.items.some((item) => item.documentId === purchaseReturn.id && item.kind === 'purchase-return' && item.quantity === 12)).toBe(true);
  expect(supplierLedger.debtLedger.some((entry) => entry.documentId === purchaseReturn.id && entry.entryType === 'purchase_return_reduction' && entry.amount === 60000)).toBe(true);
});

test('purchase return for a fully paid purchase records supplier refund cash instead of negative debt', async () => {
  const baseUrl = await startTestServer();
  const supplierResponse = await postJson(baseUrl, '/api/suppliers', {
    name: 'NCC khong no'
  });
  const supplier = await supplierResponse.json();
  const purchaseResponse = await postJson(baseUrl, '/api/purchases/documents', {
    supplierId: supplier.id,
    paidAmount: 100000,
    paymentMethod: 'cash',
    items: [
      {
        id: 'paid-return-line',
        index: 1,
        productId: 'prod-001',
        code: '8936130110017',
        name: 'Keo cha ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 100000
      }
    ]
  });
  const purchase = await purchaseResponse.json();
  await postJson(baseUrl, `/api/purchases/documents/${purchase.id}/complete`, {});

  const purchaseReturnResponse = await postJson(baseUrl, '/api/orders/purchase-returns', {
    purchaseDocumentId: purchase.id
  });
  const purchaseReturn = await purchaseReturnResponse.json();
  await patchJson(baseUrl, `/api/orders/purchase-returns/${purchaseReturn.id}`, {
    items: [
      {
        ...purchaseReturn.items[0],
        quantity: 1,
        price: 100000
      }
    ]
  });
  await postJson(baseUrl, `/api/orders/purchase-returns/${purchaseReturn.id}/complete`, {});

  const supplierLedgerResponse = await fetch(`${baseUrl}/api/suppliers/${supplier.id}/ledger`);
  const supplierLedger = await supplierLedgerResponse.json();
  const cashbookResponse = await fetch(`${baseUrl}/api/cashbook/entries`);
  const cashbook = await cashbookResponse.json();

  expect(supplierLedger.summary.outstandingDebt).toBeGreaterThanOrEqual(0);
  expect(supplierLedger.debtLedger.some((entry) => entry.documentId === purchaseReturn.id && entry.entryType === 'purchase_return_reduction')).toBe(false);
  expect(cashbook.items.some((entry) => entry.sourceId === purchaseReturn.id && entry.sourceType === 'purchase-return-refund' && entry.type === 'receipt' && entry.amount === 100000)).toBe(true);
});

test('report APIs return dashboard, day, sales, inventory and finance sections from backend data', async () => {
  const baseUrl = await startTestServer();
  await postJson(baseUrl, '/api/cashbook/entries', {
    type: 'payment',
    amount: 150000,
    category: 'Mặt bằng',
    partnerName: 'Chủ nhà',
    paymentMethod: 'Tiền mặt'
  });

  const dashboardResponse = await fetch(`${baseUrl}/api/reports/dashboard`);
  const dashboard = await dashboardResponse.json();
  const summaryResponse = await fetch(`${baseUrl}/api/reports/summary`);
  const summary = await summaryResponse.json();

  expect(dashboardResponse.ok).toBe(true);
  expect(summaryResponse.ok).toBe(true);
  expect(Array.isArray(dashboard.recentRevenue)).toBe(true);
  expect(summary.endOfDay).toMatchObject({
    salesCount: summary.invoiceCount,
    returnCount: summary.returnCount
  });
  expect(summary.salesReport.averageInvoiceValue).toBeGreaterThanOrEqual(0);
  expect(summary.productsReport.topProducts).toEqual(summary.topProducts);
  expect(summary.inventoryReport.totalValue).toBeGreaterThanOrEqual(0);
  expect(summary.financeReport.operatingExpenses).toBeGreaterThanOrEqual(150000);
});

test('dashboard recent revenue uses gross revenue consistently with report KPI', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach bao cao gross'
  });
  const product = store.createProduct({
    code: 'DASH-GROSS-1',
    name: 'Hang giam gia dashboard',
    productType: 'goods',
    unit: 'cai',
    basePrice: 100000,
    salePrice: 80000,
    stockOnHand: 10,
    averageCost: 50000
  });
  const draft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(draft.id, {
    items: [
      {
        id: 'dash-gross-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: 'goods',
        unit: 'cai',
        quantity: 1,
        basePrice: 100000,
        price: 80000
      }
    ],
    paidAmount: 80000,
    receivedAmount: 80000
  });
  const completed = store.completeDocument(draft.id);
  const dashboard = store.getDashboardReport();
  const recent = dashboard.recentRevenue.find((entry) => entry.label === completed.code);

  expect(recent).toMatchObject({
    value: 100000
  });
});

test('persists created customers and products to the runtime data file', async () => {
  const store = createTempStore();
  const baseUrl = await startTestServer({ store });

  const createdCustomerResponse = await postJson(baseUrl, '/api/pos/customers', {
    name: 'Khach hang luu file',
    phone: '0909000000'
  });
  const createdProductResponse = await postJson(baseUrl, '/api/pos/products', {
    name: 'San pham luu file',
    unit: 'cai',
    basePrice: 123000
  });

  expect(createdCustomerResponse.status).toBe(201);
  expect(createdProductResponse.status).toBe(201);

  const reloadedStore = new PosDocumentsStore({
    runtimeFilePath: store.runtimeFilePath
  });

  expect(reloadedStore.getCustomers().some((item) => item.name === 'Khach hang luu file')).toBe(true);
  expect(reloadedStore.getProducts().some((item) => item.name === 'San pham luu file')).toBe(true);
});

test('persists POS updates even when an existing runtime line is missing a product name', () => {
  const store = createTempStore();

  store.documents.set('broken-line-draft', {
    id: 'broken-line-draft',
    code: 'HD_BROKEN_LINE',
    kind: 'sales',
    status: 'draft',
    customer: store.getCustomerById('guest-new'),
    items: [
      {
        id: 'item1',
        index: 1,
        code: 'MISSING-NAME',
        unit: 'cai',
        quantity: 1,
        price: 1000,
        total: 1000
      }
    ],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    paidAmount: 0,
    createdAt: new Date().toISOString()
  });

  expect(() =>
    store.updateDocument('invoice-1', {
      paidAmount: 1000
    })
  ).not.toThrow();
});

test('persists POS updates for completed documents', () => {
  const store = createTempStore();

  const completed = store.completeDocument('invoice-1');
  const updated = store.updateDocument(completed.id, {
    note: 'Da chinh sua sau hoan thanh'
  });

  expect(updated.status).toBe('completed');
  expect(updated.note).toBe('Da chinh sua sau hoan thanh');
});

test('seeds customer debt entries and summary from completed sales invoices', () => {
  const store = createTempStore();

  const summary = store.getCustomerDebtSummary('kh-002341');
  const ledger = store.getCustomerDebtLedger('kh-002341');

  expect(summary.receivableDebt).toBe(2013600);
  expect(summary.refundableCredit).toBe(0);
  expect(ledger.some((entry) => entry.entryType === 'sales_debt')).toBe(true);
  expect(ledger.some((entry) => entry.documentId === 'hd-9444')).toBe(true);
});

test('creates customer debt when completing a sales document with remaining amount', () => {
  const store = createTempStore();

  store.updateDocument('invoice-1', {
    paidAmount: 15000
  });

  const completed = store.completeDocument('invoice-1');
  const summary = store.getCustomerDebtSummary(completed.customer.id);
  const ledger = store.getCustomerDebtLedger(completed.customer.id).filter((entry) => entry.documentId === 'invoice-1');

  expect(summary.receivableDebt).toBeGreaterThanOrEqual(100000);
  expect(ledger.some((entry) => entry.entryType === 'sales_payment' && entry.amount === 15000)).toBe(true);
  expect(ledger.some((entry) => entry.entryType === 'sales_debt' && entry.amount === 100000)).toBe(true);
});

test('does not create receivable debt when completing a fully paid sales document', () => {
  const store = createTempStore();

  store.updateDocument('invoice-1', {
    paidAmount: 115000
  });

  const completed = store.completeDocument('invoice-1');
  const ledger = store.getCustomerDebtLedger(completed.customer.id).filter((entry) => entry.documentId === 'invoice-1');

  expect(ledger.some((entry) => entry.entryType === 'sales_debt')).toBe(false);
  expect(ledger.some((entry) => entry.entryType === 'sales_payment' && entry.amount === 115000)).toBe(true);
});

test('reduces receivable debt or records an immediate refund when completing a return document', () => {
  const store = createTempStore();

  store.updateDocument('return-1', {
    items: [
      {
        ...store.getById('return-1').items[0],
        quantity: 1
      },
      store.getById('return-1').items[1]
    ]
  });

  const completedReduction = store.completeDocument('return-1');
  const reductionLedger = store.getCustomerDebtLedger(completedReduction.customer.id).filter((entry) => entry.documentId === 'return-1');

  expect(reductionLedger.some((entry) => entry.entryType === 'return_reduction' && entry.amount === 185000)).toBe(true);
  expect(reductionLedger.some((entry) => entry.entryType === 'customer_refund')).toBe(false);

  const refundDocument = store.createDocument({
    kind: 'return',
    customerId: 'kh-003006',
    referenceDocumentId: 'hd-9445'
  });

  store.updateDocument(refundDocument.id, {
    items: [
      {
        ...refundDocument.items[0],
        quantity: 1
      },
      refundDocument.items[1]
    ]
  });

  const completedRefund = store.completeDocument(refundDocument.id);
  const refundLedger = store.getCustomerDebtLedger(completedRefund.customer.id).filter((entry) => entry.documentId === completedRefund.id);
  const refundCashbookEntry = store.getCashbookEntries().find((entry) => entry.sourceId === completedRefund.id && entry.sourceType === 'return-refund');

  expect(refundLedger.some((entry) => entry.entryType === 'customer_refund')).toBe(false);
  expect(completedRefund.refundAmount).toBe(115000);
  expect(refundCashbookEntry.amount).toBe(115000);
});

test('revising a completed return reverses old customer debt impact before applying the revised settlement', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach sua phieu tra co cong no'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const salesDraft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(salesDraft.id, {
    items: [
      {
        id: 'return-revision-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });
  store.completeDocument(salesDraft.id);

  const returnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id
  });
  store.updateDocument(returnDraft.id, {
    items: [
      {
        id: 'return-revision-return-line',
        index: 1,
        lineKind: 'return',
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 80000
      }
    ],
    allocationMode: 'debt_offset',
    debtOffsetAmount: 80000,
    refundAmount: 0,
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedReturn = store.completeDocument(returnDraft.id);
  const revisedReturn = store.reviseDocument(completedReturn.id, {
    ...completedReturn,
    items: completedReturn.items.map((item) => ({ ...item, price: 20000, total: 20000 })),
    allocationMode: 'debt_offset',
    debtOffsetAmount: 20000,
    refundAmount: 0,
    adjustmentReason: 'Sua gia tri hang tra'
  });
  const ledger = store.getCustomerDebtLedger(customer.id);
  const summary = store.getCustomerDebtSummary(customer.id);

  expect(ledger.some((entry) => entry.id.includes('return-reduction-reversal') && entry.amount === 80000)).toBe(true);
  expect(ledger.some((entry) => entry.documentId === revisedReturn.id && entry.entryType === 'return_reduction' && entry.amount === 20000)).toBe(true);
  expect(summary.receivableDebt).toBe(80000);
});

test('revising a completed return stores settlement after reversing the original return debt', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach sua phieu tra giu nguyen gia tri'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const salesDraft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(salesDraft.id, {
    items: [
      {
        id: 'return-same-settlement-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });
  store.completeDocument(salesDraft.id);

  const returnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id
  });
  store.updateDocument(returnDraft.id, {
    items: [
      {
        id: 'return-same-settlement-return-line',
        index: 1,
        lineKind: 'return',
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 80000
      }
    ],
    allocationMode: 'debt_offset',
    debtOffsetAmount: 80000,
    refundAmount: 0,
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedReturn = store.completeDocument(returnDraft.id);
  const revisedReturn = store.reviseDocument(completedReturn.id, {
    ...completedReturn,
    adjustmentReason: 'Sua ghi chu nhung giu nguyen gia tri'
  });
  const cashbookEntries = store.getCashbookEntries();

  expect(revisedReturn.debtOffsetAmount).toBe(80000);
  expect(revisedReturn.refundAmount).toBe(0);
  expect(cashbookEntries.some((entry) => entry.sourceId === revisedReturn.id && entry.sourceType === 'return-refund')).toBe(false);
  expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(20000);
});

test('adjusted return documents are ignored when calculating remaining returnable quantity', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach tra tiep sau dieu chinh'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const salesDraft = store.createDocument({
    kind: 'sales',
    customerId: customer.id
  });

  store.updateDocument(salesDraft.id, {
    items: [
      {
        id: 'adjusted-return-quantity-sale-line',
        index: 1,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 3,
        price: 100000
      }
    ],
    paidAmount: 300000,
    receivedAmount: 300000
  });
  const completedSale = store.completeDocument(salesDraft.id);
  const returnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id,
    referenceDocumentId: completedSale.id
  });
  store.updateDocument(returnDraft.id, {
    items: [
      {
        ...returnDraft.items[0],
        quantity: 1
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedReturn = store.completeDocument(returnDraft.id);
  store.reviseDocument(completedReturn.id, {
    ...completedReturn,
    items: completedReturn.items.map((item) => ({ ...item, quantity: 2 })),
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 200000,
    adjustmentReason: 'Khach tra them mot cai'
  });
  const nextReturnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id,
    referenceDocumentId: completedSale.id
  });

  expect(nextReturnDraft.items[0].originQuantity).toBe(1);
  expect(nextReturnDraft.items[0].quantityHint).toBe('/ 1');
});

test('cashbook preserves and reverses adjusted original return documents after a return revision', () => {
  const store = createTempStore();
  const customer = store.createCustomer({
    name: 'Khach sua phieu tra hoan tien'
  });
  const product = store.getProducts().find((item) => item.id === 'prod-001');
  const returnDraft = store.createDocument({
    kind: 'return',
    customerId: customer.id
  });

  store.updateDocument(returnDraft.id, {
    items: [
      {
        id: 'return-revision-refund-line',
        index: 1,
        lineKind: 'return',
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000
      }
    ],
    paidAmount: 0,
    receivedAmount: 0
  });
  const completedReturn = store.completeDocument(returnDraft.id);
  const revisedReturn = store.reviseDocument(completedReturn.id, {
    ...completedReturn,
    items: completedReturn.items.map((item) => ({ ...item, price: 50000, total: 50000 })),
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 50000,
    adjustmentReason: 'Sua tien hoan khach'
  });
  const cashbookEntries = store.getCashbookEntries();
  const returnOrders = store.listReturnOrders();

  expect(store.getById(completedReturn.id).adjustedById).toBe(revisedReturn.id);
  expect(returnOrders.some((item) => item.id === completedReturn.id)).toBe(false);
  expect(cashbookEntries.find((entry) => entry.sourceId === completedReturn.id && entry.sourceType === 'return-refund').amount).toBe(100000);
  expect(cashbookEntries.find((entry) => entry.sourceId === completedReturn.id && entry.sourceType === 'pos-revision-reversal')).toMatchObject({
    type: 'receipt',
    amount: 100000,
    referenceId: revisedReturn.id
  });
  expect(cashbookEntries.find((entry) => entry.sourceId === revisedReturn.id && entry.sourceType === 'return-refund').amount).toBe(50000);
});
