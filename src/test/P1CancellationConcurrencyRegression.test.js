import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createHarness() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p1-cancel-cas-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-P1-${Date.now()}-${Math.random()}`, name: 'Khách P1 CAS' });
  const product = store.createProduct({
    code: `SP-P1-${Date.now()}-${Math.random()}`,
    name: 'Sản phẩm P1 CAS',
    productType: 'goods',
    unit: 'Cái',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 10
  });
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product) {
  const created = store.createDocument({ kind: 'sales', customerId: customer.id });
  const saved = store.updateDocument(created.id, {
    items: [{
      id: `${created.id}-line`, productId: product.id, code: product.code, name: product.name,
      productType: 'goods', unit: product.unit, quantity: 1, price: 100000, total: 100000, lineKind: 'sales'
    }],
    receivedAmount: 100000,
    paidAmount: 100000,
    paymentMethod: 'cash'
  }, { expectedVersion: created.version, requireVersion: true });
  return store.completeDocument(saved.id, { expectedVersion: saved.version, requireVersion: true });
}

function financialState(store) {
  return structuredClone({
    documents: Array.from(store.documents.entries()),
    inventory: store.getInventorySnapshots(),
    movements: store.inventoryMovements,
    ledger: store.customerDebtEntries,
    cashbook: store.getCashbookEntries()
  });
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) return;
    response.statusCode = 404;
    response.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

describe('P1CancellationConcurrencyRegression', () => {
  it('rejects a stale completed-document cancellation before financial reversal', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    const clientA = completeSale(store, customer, product);
    const clientB = store.updateDocument(clientA.id, { note: 'metadata from client B' }, {
      expectedVersion: clientA.version,
      requireVersion: true
    });
    const before = financialState(store);

    expect(() => store.cancelPosDocument(clientA.id, {
      expectedVersion: clientA.version,
      requireVersion: true,
      note: 'stale client A'
    })).toThrowError(expect.objectContaining({
      message: 'DOCUMENT_VERSION_CONFLICT',
      details: { expectedVersion: clientA.version, currentVersion: clientB.version }
    }));

    expect(financialState(store)).toEqual(before);
    expect(new PosDocumentsStore({ runtimeFilePath }).getById(clientA.id)).toMatchObject({
      status: 'completed',
      version: clientB.version,
      note: 'metadata from client B'
    });
  });

  it('cancels with the current version, increments it, and persists the result', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    const completed = completeSale(store, customer, product);

    const cancelled = store.cancelPosDocument(completed.id, {
      expectedVersion: completed.version,
      requireVersion: true,
      note: 'current client'
    });

    expect(cancelled).toMatchObject({
      status: 'cancelled',
      version: completed.version + 1,
      cancelNote: 'current client'
    });
    expect(new PosDocumentsStore({ runtimeFilePath }).getById(completed.id)).toMatchObject({
      status: 'cancelled',
      version: completed.version + 1
    });
  });

  it('requires expectedVersion at the cancel API and returns a precise stale conflict', async () => {
    const { store, customer, product } = createHarness();
    const clientA = completeSale(store, customer, product);
    const clientB = store.updateDocument(clientA.id, { note: 'new server state' }, {
      expectedVersion: clientA.version,
      requireVersion: true
    });
    const origin = await startServer(store);

    const missing = await fetch(`${origin}/api/pos/documents/${clientA.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'missing version' })
    });
    expect(missing.status).toBe(409);
    expect(await missing.json()).toMatchObject({
      error: 'DOCUMENT_VERSION_REQUIRED',
      details: { currentVersion: clientB.version }
    });

    const stale = await fetch(`${origin}/api/pos/documents/${clientA.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: clientA.version, note: 'stale version' })
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: 'DOCUMENT_VERSION_CONFLICT',
      details: { expectedVersion: clientA.version, currentVersion: clientB.version }
    });
    expect(store.getById(clientA.id)).toMatchObject({ status: 'completed', version: clientB.version });
  });

  it('increments the version when cancelling a completed return', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    const created = store.createDocument({ kind: 'return', customerId: customer.id });
    const saved = store.updateDocument(created.id, {
      items: [{
        id: `${created.id}-line`, productId: product.id, code: product.code, name: product.name,
        productType: 'goods', unit: product.unit, quantity: 1, price: 100000, total: 100000, lineKind: 'return'
      }],
      allocationMode: 'refund',
      debtOffsetAmount: 0,
      refundAmount: 100000,
      receivedAmount: 0,
      paidAmount: 0,
      paymentMethod: 'cash'
    }, { expectedVersion: created.version, requireVersion: true });
    const completed = store.completeDocument(saved.id, { expectedVersion: saved.version, requireVersion: true });

    const cancelled = store.cancelPosDocument(completed.id, {
      expectedVersion: completed.version,
      requireVersion: true
    });

    expect(cancelled).toMatchObject({ status: 'cancelled', version: completed.version + 1 });
    expect(new PosDocumentsStore({ runtimeFilePath }).getById(completed.id).version).toBe(completed.version + 1);
  });

  it('rejects a stale sale cancellation before reversing its completed return', () => {
    const { store, customer, product } = createHarness();
    const clientA = completeSale(store, customer, product);
    const returnCreated = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: clientA.id
    });
    const returnSaved = store.updateDocument(returnCreated.id, {
      items: returnCreated.items.map((item) => ({ ...item, quantity: 1, total: 100000, lineKind: 'return' })),
      allocationMode: 'refund',
      debtOffsetAmount: 0,
      refundAmount: 100000,
      receivedAmount: 0,
      paidAmount: 0,
      paymentMethod: 'cash'
    }, { expectedVersion: returnCreated.version, requireVersion: true });
    const completedReturn = store.completeDocument(returnSaved.id, {
      expectedVersion: returnSaved.version,
      requireVersion: true
    });
    const clientB = store.updateDocument(clientA.id, { note: 'newer sale metadata' }, {
      expectedVersion: clientA.version,
      requireVersion: true
    });
    const before = financialState(store);

    expect(() => store.cancelPosDocument(clientA.id, {
      expectedVersion: clientA.version,
      requireVersion: true
    })).toThrow('DOCUMENT_VERSION_CONFLICT');

    expect(financialState(store)).toEqual(before);
    expect(store.getById(clientA.id)).toMatchObject({ status: 'completed', version: clientB.version });
    expect(store.getById(completedReturn.id)).toMatchObject({
      status: 'completed',
      version: completedReturn.version
    });
  });
});
