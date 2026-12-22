import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p1-wide-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({ runtimeFilePath: join(dir, 'runtime.sqlite') });
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (!(await handler(request, response))) {
      response.statusCode = 404;
      response.end();
    }
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve)))
  );
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('P1 wide bug-hunt regressions', () => {
  it('supports supplier import preview and commit endpoints', async () => {
    const store = createStore();
    const baseUrl = await startServer(store);
    const rows = [{ code: 'NCC-IMPORT-01', name: 'NCC Import', phone: '0901000000', email: 'ncc@example.com' }];

    const previewResponse = await fetch(`${baseUrl}/api/import/suppliers/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows })
    });
    expect(previewResponse.status).toBe(200);
    const preview = await previewResponse.json();
    expect(preview.ok).toBe(true);
    expect(preview.items[0].code).toBe('NCC-IMPORT-01');

    const commitResponse = await fetch(`${baseUrl}/api/import/suppliers/commit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows })
    });
    expect(commitResponse.status).toBe(201);
    const committed = await commitResponse.json();
    expect(committed.items).toHaveLength(1);
    expect(store.getSuppliers().some((supplier) => supplier.code === 'NCC-IMPORT-01')).toBe(true);
  });

  it('caps an order deposit at the order total and preserves its selected payment method', () => {
    const store = createStore();
    const customer = store.createCustomer({ code: 'KH-P1-ORDER', name: 'Khách cọc' });
    const product = store.createProduct({ code: 'SP-P1-ORDER', name: 'Hàng cọc', unit: 'cái', basePrice: 100000 });

    const order = store.createBusinessOrder({
      customerId: customer.id,
      items: [{ id: 'line-1', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }],
      paidAmount: 500000,
      paymentMethod: 'bank'
    });

    expect(order.paidAmount).toBe(100000);
    expect(store.getBusinessOrderDepositBalance(order.id)).toBe(100000);
    const receipt = store.cashbookEntries.find((entry) => entry.sourceId === order.id && entry.type === 'receipt');
    expect(receipt?.amount).toBe(100000);
    expect(receipt?.paymentMethod).toBe('bank');
  });

  it('records explicit order deposit refund versus retain handling', () => {
    const store = createStore();
    const customer = store.createCustomer({ code: 'KH-P1-CANCEL', name: 'Khách hủy cọc' });
    const product = store.createProduct({ code: 'SP-P1-CANCEL', name: 'Hàng hủy cọc', unit: 'cái', basePrice: 100000 });
    const makeOrder = (method) => store.createBusinessOrder({
      customerId: customer.id,
      items: [{ id: `line-${method}`, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }],
      paidAmount: 50000,
      paymentMethod: method
    });

    const retained = store.cancelBusinessOrder(makeOrder('cash').id, { depositHandling: 'retain' });
    expect(retained.depositHandling).toBe('retain');
    expect(store.cashbookEntries.some((entry) => entry.sourceId === retained.id && entry.sourceType === 'business-order-deposit-refund')).toBe(false);

    const refundedOrder = makeOrder('card');
    const refunded = store.cancelBusinessOrder(refundedOrder.id, { depositHandling: 'refund' });
    expect(refunded.depositHandling).toBe('refund');
    const refund = store.cashbookEntries.find((entry) => entry.sourceId === refunded.id && entry.sourceType === 'business-order-deposit-refund');
    expect(refund?.amount).toBe(50000);
    expect(refund?.paymentMethod).toBe('card');
    expect(store.getBusinessOrderDepositBalance(refunded.id)).toBe(0);
  });

  it('rolls back supplier payment state when persistence fails', () => {
    const store = createStore();
    const supplier = store.createSupplier({ code: 'NCC-P1-PAY', name: 'NCC rollback', debt: 100000 });
    const entriesBefore = [...store.supplierDebtEntries];
    store.persist = () => { throw new Error('SIMULATED_PERSIST_FAILURE'); };

    expect(() => store.createSupplierPayment({ supplierId: supplier.id, amount: 50000, paymentMethod: 'bank' }))
      .toThrow('SIMULATED_PERSIST_FAILURE');
    expect(store.supplierDebtEntries).toEqual(entriesBefore);
    expect(store.getSupplierById(supplier.id).debt).toBe(100000);
  });

  it('rolls back inventory, supplier debt, cashbook and status when completing a purchase return fails to persist', () => {
    const store = createStore();
    const supplier = store.createSupplier({ code: 'NCC-P1-RETURN', name: 'NCC trả hàng' });
    const product = store.createProduct({ code: 'SP-P1-RETURN', name: 'Hàng trả NCC', unit: 'cái', basePrice: 100000, stockOnHand: 0 });
    const purchase = store.createPurchaseDocument({ supplierId: supplier.id });
    store.updatePurchaseDocument(purchase.id, {
      items: [{ id: 'purchase-line', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 2, price: 100000, total: 200000 }],
      paidAmount: 200000,
      paymentMethod: 'bank'
    });
    store.completePurchaseDocument(purchase.id);

    const purchaseReturn = store.createPurchaseReturn({ purchaseDocumentId: purchase.id, paymentMethod: 'bank' });
    store.updatePurchaseReturn(purchaseReturn.id, {
      items: purchaseReturn.items.map((item) => ({ ...item, quantity: 1, total: item.price }))
    });
    const stockBefore = store.getProducts().find((item) => item.id === product.id)?.stockOnHand;
    const debtEntriesBefore = [...store.supplierDebtEntries];
    const cashbookBefore = [...store.cashbookEntries];
    store.persist = () => { throw new Error('SIMULATED_RETURN_PERSIST_FAILURE'); };

    expect(() => store.completePurchaseReturn(purchaseReturn.id)).toThrow('SIMULATED_RETURN_PERSIST_FAILURE');
    expect(store.getProducts().find((item) => item.id === product.id)?.stockOnHand).toBe(stockBefore);
    expect(store.supplierDebtEntries).toEqual(debtEntriesBefore);
    expect(store.cashbookEntries).toEqual(cashbookBefore);
    expect(store.getPurchaseReturnById(purchaseReturn.id)?.status).toBe('draft');
  });
});
