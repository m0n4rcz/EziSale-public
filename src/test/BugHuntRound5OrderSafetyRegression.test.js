import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildTestFoundationSnapshot } from './fixtures/foundationFixture.js';

const tempDirectories = [];
const servers = [];

function createStore(label) {
  const directory = mkdtempSync(join(tmpdir(), `ezisale-round5-orders-${label}-`));
  tempDirectories.push(directory);
  const store = new PosDocumentsStore({
    runtimeFilePath: join(directory, 'runtime.sqlite'),
    seedDocuments: []
  });
  store.hydrateFromSnapshot(buildTestFoundationSnapshot());
  store.persist();
  return store;
}

function createOrder(store, customerId = 'kh-002341', paidAmount = 0) {
  const product = store.getProducts().find((item) => item.productType === 'goods');
  return store.createBusinessOrder({
    customerId,
    paidAmount,
    items: [{
      id: `line-${Date.now()}-${Math.random()}`,
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      quantity: 1,
      price: 100000,
      total: 100000
    }]
  });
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
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
  while (tempDirectories.length > 0) {
    rmSync(tempDirectories.pop(), { recursive: true, force: true });
  }
});

describe('BUG-31 and BUG-32 order workflow regressions', () => {
  it('converts an order atomically with one persist and rolls all state back on failure', () => {
    const store = createStore('atomic');
    const order = createOrder(store);
    const beforeDocumentIds = Array.from(store.documents.keys());
    const beforeSequence = store.sequence;
    const realPersist = store.persist.bind(store);
    let persistCalls = 0;
    store.persist = () => {
      persistCalls += 1;
      throw new Error('SIMULATED_FINAL_PERSIST_FAILURE');
    };

    expect(() => store.convertBusinessOrderToInvoice(order.id)).toThrow('SIMULATED_FINAL_PERSIST_FAILURE');
    expect(persistCalls).toBe(1);
    expect(store.sequence).toBe(beforeSequence);
    expect(Array.from(store.documents.keys())).toEqual(beforeDocumentIds);
    expect(store.getBusinessOrderById(order.id)).toMatchObject({ status: 'draft' });

    store.persist = realPersist;
    const invoice = store.convertBusinessOrderToInvoice(order.id);
    expect(store.getBusinessOrderById(order.id)).toMatchObject({ status: 'converted', invoiceId: invoice.id });
    expect(Array.from(store.documents.values()).filter((document) => document.orderId === order.id)).toHaveLength(1);
  });

  it('recovers a previously persisted linked invoice instead of creating a duplicate', () => {
    const store = createStore('recover');
    const order = createOrder(store);
    const partial = store.createDocument({ kind: 'sales', customerId: order.customer.id });
    const linked = store.updateDocument(partial.id, {
      items: order.items,
      orderId: order.id,
      orderDepositAmount: 0,
      note: 'Mô phỏng lần chuyển đổi bị gián đoạn'
    });

    expect(store.getBusinessOrderById(order.id).status).toBe('draft');
    const recovered = store.convertBusinessOrderToInvoice(order.id);
    expect(recovered.id).toBe(linked.id);
    expect(store.getBusinessOrderById(order.id)).toMatchObject({ status: 'converted', invoiceId: linked.id });
    expect(Array.from(store.documents.values()).filter((document) => document.orderId === order.id)).toHaveLength(1);
  });

  it('returns the real guest-payment error instead of ORDER_NOT_FOUND', async () => {
    const store = createStore('guest-payment');
    const order = createOrder(store, 'guest-new', 20000);
    const baseUrl = await startServer(store);
    const response = await fetch(`${baseUrl}/api/orders/business/${order.id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload).toMatchObject({
      error: 'GUEST_PAYMENT_REQUIRED',
      details: { remainingAmount: 80000 }
    });
    expect(store.getBusinessOrderById(order.id).status).toBe('draft');
  });

  it('rolls back converted business order to draft when draft invoice is discarded', () => {
    const store = createStore('discard-draft-rollback');
    const order = createOrder(store);
    const invoice = store.convertBusinessOrderToInvoice(order.id);
    expect(store.getBusinessOrderById(order.id)).toMatchObject({ status: 'converted', invoiceId: invoice.id });

    // Discarding the draft invoice must not throw DOCUMENT_HAS_DEPENDENCIES
    const result = store.discardDraftDocument(invoice.id);
    expect(result.success).toBe(true);
    expect(store.getPosDocumentById(invoice.id)).toBeNull();

    // Order status must be rolled back to draft and invoiceId cleared
    const rolledBackOrder = store.getBusinessOrderById(order.id);
    expect(rolledBackOrder.status).toBe('draft');
    expect(rolledBackOrder.invoiceId).toBeUndefined();

    // The order can be converted again without error
    const newInvoice = store.convertBusinessOrderToInvoice(order.id);
    expect(store.getBusinessOrderById(order.id)).toMatchObject({ status: 'converted', invoiceId: newInvoice.id });
  });
});
