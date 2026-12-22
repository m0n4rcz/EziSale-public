import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-draft-idempotency-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  return { runtimeFilePath, store };
}

function reopen(runtimeFilePath) {
  return new PosDocumentsStore({ runtimeFilePath });
}

function prepareCompletedSale(store, clientToken = 'completed-sale-token') {
  const product = store.createProduct({
    code: `IDEMP-P-${clientToken}`,
    name: 'Idempotency product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 10
  });
  const customer = store.createCustomer({
    code: `IDEMP-C-${clientToken}`,
    name: 'Idempotency customer'
  });
  const created = store.createDocument({ kind: 'sales', customerId: customer.id, clientToken });
  const updated = store.updateDocument(created.id, {
    items: [{
      id: `line-${clientToken}`,
      productId: product.id,
      code: product.code,
      name: product.name,
      productType: 'goods',
      unit: product.unit,
      quantity: 1,
      price: 100000,
      basePrice: 100000,
      lineKind: 'sales'
    }],
    receivedAmount: 100000,
    paidAmount: 100000,
    paymentMethod: 'cash'
  });
  return { product, customer, completed: store.completeDocument(updated.id) };
}

describe('BUG-008 DraftIdempotencyPersistenceRegression', () => {
  it('1. duplicate request in the same process returns one document', () => {
    const { store } = createFixture();
    const first = store.createDocument({ kind: 'sales', clientToken: 'same-process' });
    const replay = store.createDocument({ kind: 'sales', clientToken: 'same-process' });

    expect(replay.id).toBe(first.id);
    expect([...store.documents.values()].filter((document) => document.creationClientToken === 'same-process')).toHaveLength(1);
  });

  it('2. duplicate request after reload returns the persisted document without its memory cache', () => {
    const { store } = createFixture();
    const first = store.createDocument({ kind: 'sales', clientToken: 'reload-token' });
    store.recentDraftCreations.clear();
    store.reloadFromDisk();

    expect(store.createDocument({ kind: 'sales', clientToken: 'reload-token' }).id).toBe(first.id);
  });

  it('3. duplicate request after server restart returns the same document', () => {
    const { runtimeFilePath, store } = createFixture();
    const first = store.createDocument({ kind: 'sales', clientToken: 'restart-token' });
    const restarted = reopen(runtimeFilePath);

    expect(restarted.createDocument({ kind: 'sales', clientToken: 'restart-token' }).id).toBe(first.id);
    expect([...restarted.documents.values()].filter((document) => document.creationClientToken === 'restart-token')).toHaveLength(1);
  });

  it('4. a lost response followed by retry after restart does not double-create', () => {
    const { runtimeFilePath, store } = createFixture();
    const committed = store.createDocument({ kind: 'sales', clientToken: 'timeout-token' });
    const retryingProcess = reopen(runtimeFilePath);
    const retryResult = retryingProcess.createDocument({ kind: 'sales', clientToken: 'timeout-token' });

    expect(retryResult).toMatchObject({ id: committed.id, code: committed.code });
    expect([...retryingProcess.documents.values()].filter((document) => document.creationClientToken === 'timeout-token')).toHaveLength(1);
  });

  it('5. same key and same payload returns the same logical result', () => {
    const { runtimeFilePath, store } = createFixture();
    const request = { kind: 'return', clientToken: 'same-payload-token' };
    const first = store.createDocument(request);
    const replay = reopen(runtimeFilePath).createDocument(request);

    expect(replay).toMatchObject({ id: first.id, code: first.code, kind: first.kind, status: first.status });
  });

  it('6. same key and a different identity payload is rejected after restart', () => {
    const { runtimeFilePath, store } = createFixture();
    store.createDocument({ kind: 'sales', clientToken: 'payload-conflict-token' });
    const restarted = reopen(runtimeFilePath);

    expect(() => restarted.createDocument({ kind: 'return', clientToken: 'payload-conflict-token' }))
      .toThrow(/IDEMPOTENCY_CONFLICT/);
  });

  it('7. a rejected request does not consume the key and a valid retry can succeed', () => {
    const { runtimeFilePath, store } = createFixture();
    expect(() => store.createDocument({
      kind: 'return',
      referenceDocumentId: 'missing-source',
      clientToken: 'failed-request-token'
    })).toThrow(/RETURN_SOURCE_INVALID/);

    const restarted = reopen(runtimeFilePath);
    const retry = restarted.createDocument({ kind: 'sales', clientToken: 'failed-request-token' });
    expect(retry).toMatchObject({ kind: 'sales', status: 'draft' });
  });

  it('8. a successful create replay still resolves to the original after it completed', () => {
    const { runtimeFilePath, store } = createFixture();
    const { completed } = prepareCompletedSale(store, 'successful-retry-token');
    const replay = reopen(runtimeFilePath).createDocument({
      kind: 'sales',
      customerId: completed.customer.id,
      clientToken: 'successful-retry-token'
    });

    expect(replay).toMatchObject({ id: completed.id, status: 'completed' });
  });

  it('9. persisted payment idempotency does not duplicate a receipt after restart', () => {
    const { runtimeFilePath, store } = createFixture();
    const customer = store.createCustomer({ code: 'IDEMP-PAY-C', name: 'Payment customer' });
    const first = store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'payment-restart-token'
    });
    const restarted = reopen(runtimeFilePath);
    const replay = restarted.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'payment-restart-token'
    });

    expect(replay.isIdempotentReplay).toBe(true);
    expect(replay.entry.documentId).toBe(first.entry.documentId);
    expect(restarted.customerDebtEntries.filter((entry) => entry.idempotencyKey === 'payment-restart-token')).toHaveLength(1);
  });

  it('10. payment replay after restart does not duplicate its derived cashbook row', () => {
    const { runtimeFilePath, store } = createFixture();
    const customer = store.createCustomer({ code: 'IDEMP-CASH-C', name: 'Cashbook customer' });
    const first = store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'cashbook-restart-token'
    });
    const restarted = reopen(runtimeFilePath);
    const before = restarted.getCashbookEntries().filter((entry) => entry.sourceId === first.entry.documentId);
    restarted.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'cashbook-restart-token'
    });
    const after = restarted.getCashbookEntries().filter((entry) => entry.sourceId === first.entry.documentId);

    expect(after).toEqual(before);
    expect(after).toHaveLength(1);
  });

  it('11. payment replay does not duplicate debt or credit effects', () => {
    const { runtimeFilePath, store } = createFixture();
    const customer = store.createCustomer({ code: 'IDEMP-CREDIT-C', name: 'Credit customer' });
    store.createCustomerPayment({
      customerId: customer.id,
      amount: 75000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'credit-restart-token'
    });
    const restarted = reopen(runtimeFilePath);
    const before = restarted.getCustomerDebtSummary(customer.id);
    restarted.createCustomerPayment({
      customerId: customer.id,
      amount: 75000,
      paymentMethod: 'Tien mat',
      idempotencyKey: 'credit-restart-token'
    });

    expect(restarted.getCustomerDebtSummary(customer.id)).toEqual(before);
    expect(before).toMatchObject({ receivableDebt: 0, availableCredit: 75000, netBalance: -75000 });
  });

  it('12. replay of a completed draft creation does not duplicate inventory movement', () => {
    const { runtimeFilePath, store } = createFixture();
    const { product, customer, completed } = prepareCompletedSale(store, 'inventory-replay-token');
    const restarted = reopen(runtimeFilePath);
    const beforeStock = restarted.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand;
    const beforeMovements = restarted.getInventoryMovements().filter((movement) => movement.documentId === completed.id);
    const replay = restarted.createDocument({
      kind: 'sales',
      customerId: customer.id,
      clientToken: 'inventory-replay-token'
    });

    expect(replay.id).toBe(completed.id);
    expect(restarted.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(beforeStock);
    expect(restarted.getInventoryMovements().filter((movement) => movement.documentId === completed.id)).toEqual(beforeMovements);
  });

  it('13. return draft creation is idempotent after restart', () => {
    const { runtimeFilePath, store } = createFixture();
    const { customer, completed } = prepareCompletedSale(store, 'return-source-token');
    const firstReturn = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completed.id,
      clientToken: 'return-restart-token'
    });
    const restarted = reopen(runtimeFilePath);
    const replay = restarted.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completed.id,
      clientToken: 'return-restart-token'
    });

    expect(replay.id).toBe(firstReturn.id);
    expect([...restarted.documents.values()].filter((document) => document.creationClientToken === 'return-restart-token')).toHaveLength(1);
  });

  it('14. request identity metadata is durable in the document snapshot', () => {
    const { runtimeFilePath, store } = createFixture();
    const first = store.createDocument({ kind: 'sales', clientToken: 'metadata-token' });
    const persisted = reopen(runtimeFilePath).getById(first.id);

    expect(persisted).toMatchObject({
      creationClientToken: 'metadata-token',
      creationRequestFingerprint: 'sales||'
    });
    expect(Number.isNaN(Date.parse(persisted.creationRequestCreatedAt))).toBe(false);
  });

  it('15. different keys remain isolated and create distinct documents', () => {
    const { runtimeFilePath, store } = createFixture();
    const first = store.createDocument({ kind: 'sales', clientToken: 'isolated-token-a' });
    const restarted = reopen(runtimeFilePath);
    const second = restarted.createDocument({ kind: 'sales', clientToken: 'isolated-token-b' });
    const replayFirst = restarted.createDocument({ kind: 'sales', clientToken: 'isolated-token-a' });

    expect(second.id).not.toBe(first.id);
    expect(replayFirst.id).toBe(first.id);
    expect([...restarted.documents.values()].filter((document) =>
      document.creationClientToken === 'isolated-token-a' || document.creationClientToken === 'isolated-token-b'
    )).toHaveLength(2);
  });
});
