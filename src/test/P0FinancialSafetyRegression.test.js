import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p0-safety-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  return {
    runtimeFilePath,
    store: new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] })
  };
}

function failNextPersist(store) {
  const originalPersist = store.persist;
  store.persist = () => {
    throw new Error('INJECTED_PERSIST_FAILURE');
  };
  return () => {
    store.persist = originalPersist;
  };
}

function createPaidServiceSale(store, suffix) {
  const product = store.createProduct({
    code: `SERVICE-${suffix}`,
    name: `Service ${suffix}`,
    productType: 'service',
    unit: 'Lan',
    price: 100000,
    basePrice: 100000
  });
  const draft = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
  return store.updateDocument(draft.id, {
    items: [{
      id: `line-${suffix}`,
      productId: product.id,
      code: product.code,
      name: product.name,
      productType: 'service',
      unit: 'Lan',
      quantity: 1,
      price: 100000,
      basePrice: 100000,
      lineKind: 'sales'
    }],
    receivedAmount: 100000,
    paidAmount: 100000,
    paymentMethod: 'cash'
  });
}

describe('P0 financial and lifecycle safety', () => {
  it('rejects completing an already completed POS document before any mutation', () => {
    const { runtimeFilePath, store } = createTempStore();
    const draft = createPaidServiceSale(store, 'RECOMPLETE');
    const completed = store.completeDocument(draft.id, { expectedVersion: draft.version, requireVersion: true });
    const before = structuredClone({
      document: store.getById(completed.id),
      ledger: store.customerDebtEntries,
      movements: store.inventoryMovements,
      cashbook: store.getCashbookEntries(),
      report: store.getReportSummary()
    });

    expect(() => store.completeDocument(completed.id, {
      expectedVersion: completed.version,
      requireVersion: true
    })).toThrowError(expect.objectContaining({
      message: 'DOCUMENT_VALIDATION_FAILED',
      details: expect.arrayContaining(['DOCUMENT_ALREADY_COMPLETED'])
    }));

    expect({
      document: store.getById(completed.id),
      ledger: store.customerDebtEntries,
      movements: store.inventoryMovements,
      cashbook: store.getCashbookEntries(),
      report: store.getReportSummary()
    }).toEqual(before);
    expect(new PosDocumentsStore({ runtimeFilePath }).getById(completed.id)).toEqual(before.document);
  });

  it('cannot resurrect a cancelled document with the still-current version', () => {
    const { runtimeFilePath, store } = createTempStore();
    const draft = createPaidServiceSale(store, 'CANCELLED');
    const completed = store.completeDocument(draft.id, { expectedVersion: draft.version, requireVersion: true });
    const cancelled = store.cancelPosDocument(completed.id, { note: 'P0 cancellation' });
    const before = structuredClone({
      document: store.getById(cancelled.id),
      cashbook: store.getCashbookEntries(),
      report: store.getReportSummary()
    });

    expect(() => store.completeDocument(cancelled.id, {
      expectedVersion: cancelled.version,
      requireVersion: true
    })).toThrowError(expect.objectContaining({
      message: 'DOCUMENT_VALIDATION_FAILED',
      details: expect.arrayContaining(['DOCUMENT_ALREADY_COMPLETED'])
    }));

    expect({
      document: store.getById(cancelled.id),
      cashbook: store.getCashbookEntries(),
      report: store.getReportSummary()
    }).toEqual(before);
    expect(new PosDocumentsStore({ runtimeFilePath }).getById(cancelled.id).status).toBe('cancelled');
  });

  it('rolls back createDocument state and sequence when persist fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const beforeSequence = store.sequence;
    const beforeDocumentIds = Array.from(store.documents.keys());
    const restorePersist = failNextPersist(store);

    expect(() => store.createDocument({
      kind: 'sales',
      customerId: 'guest-new',
      clientToken: 'p0-create-token'
    })).toThrow('INJECTED_PERSIST_FAILURE');
    restorePersist();

    expect(store.sequence).toBe(beforeSequence);
    expect(Array.from(store.documents.keys())).toEqual(beforeDocumentIds);
    store.createCustomer({ code: 'P0-CREATE-AFTER', name: 'After failed create' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(Array.from(reloaded.documents.values()).some((doc) => doc.creationClientToken === 'p0-create-token')).toBe(false);

    const retry = reloaded.createDocument({ kind: 'sales', customerId: 'guest-new', clientToken: 'p0-create-token' });
    expect(retry.status).toBe('draft');
    expect(retry.version).toBe(1);
  });

  it('rolls back updateDocument version and payload when persist fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const draft = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
    const restorePersist = failNextPersist(store);

    expect(() => store.updateDocument(draft.id, { note: 'ghost update' }, {
      expectedVersion: draft.version,
      requireVersion: true
    })).toThrow('INJECTED_PERSIST_FAILURE');
    restorePersist();

    expect(store.getById(draft.id).version).toBe(draft.version);
    expect(store.getById(draft.id).note).toBeUndefined();
    store.createCustomer({ code: 'P0-UPDATE-AFTER', name: 'After failed update' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getById(draft.id).version).toBe(draft.version);
    expect(reloaded.getById(draft.id).note).toBeUndefined();

    const retry = reloaded.updateDocument(draft.id, { note: 'valid update' }, {
      expectedVersion: draft.version,
      requireVersion: true
    });
    expect(retry).toMatchObject({ version: draft.version + 1, note: 'valid update' });
  });

  it('does not consume a sequence or create a customer when revision validation fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const customer = store.createCustomer({ code: 'P0-REVISION-VALIDATION', name: 'Revision validation' });
    const draft = createPaidServiceSale(store, 'REVISION-VALIDATION');
    const assigned = store.updateDocument(draft.id, { customerId: customer.id });
    const completed = store.completeDocument(assigned.id);
    const beforeSequence = store.sequence;
    const beforeCustomerIds = store.customers.map((item) => item.id);
    const beforeDocumentIds = Array.from(store.documents.keys());

    expect(() => store.reviseDocument(completed.id, {
      customer: { id: 'ghost-revision-customer', code: 'KH-GHOST', name: 'Ghost revision customer' },
      items: []
    })).toThrow('CUSTOMER_NOT_FOUND');

    expect(store.sequence).toBe(beforeSequence);
    expect(store.customers.map((item) => item.id)).toEqual(beforeCustomerIds);
    expect(Array.from(store.documents.keys())).toEqual(beforeDocumentIds);
    expect(store.getCustomerById('ghost-revision-customer')).toBeNull();

    store.createCustomer({ code: 'P0-REVISION-PERSIST-TRIGGER', name: 'Persist trigger' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.sequence).toBe(beforeSequence);
    expect(reloaded.getCustomerById('ghost-revision-customer')).toBeNull();
  });

  it('does not consume a sequence when revision payload validation fails', () => {
    const { store } = createTempStore();
    const draft = createPaidServiceSale(store, 'REVISION-INVALID-ITEMS');
    const completed = store.completeDocument(draft.id);
    const beforeSequence = store.sequence;
    const beforeDocument = structuredClone(store.getById(completed.id));

    expect(() => store.reviseDocument(completed.id, { items: [] })).toThrowError(expect.objectContaining({
      message: 'DOCUMENT_VALIDATION_FAILED',
      details: expect.arrayContaining(['DOCUMENT_ITEMS_REQUIRED'])
    }));

    expect(store.sequence).toBe(beforeSequence);
    expect(store.getById(completed.id)).toEqual(beforeDocument);
  });

  it('rolls back revision sequence, lineage, ledger, and cashbook when persist fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const draft = createPaidServiceSale(store, 'REVISION-PERSIST');
    const completed = store.completeDocument(draft.id);
    const before = structuredClone({
      sequence: store.sequence,
      document: store.getById(completed.id),
      documentIds: Array.from(store.documents.keys()),
      ledger: store.customerDebtEntries,
      cashbook: store.cashbookEntries
    });
    const restorePersist = failNextPersist(store);

    expect(() => store.reviseDocument(completed.id, { note: 'must rollback revision' }))
      .toThrow('INJECTED_PERSIST_FAILURE');
    restorePersist();

    expect(store.sequence).toBe(before.sequence);
    expect(store.getById(completed.id)).toEqual(before.document);
    expect(Array.from(store.documents.keys())).toEqual(before.documentIds);
    expect(store.customerDebtEntries).toEqual(before.ledger);
    expect(store.cashbookEntries).toEqual(before.cashbook);

    store.createCustomer({ code: 'P0-REVISION-AFTER', name: 'After failed revision' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.sequence).toBe(before.sequence);
    expect(reloaded.getById(completed.id).adjustedById).toBeUndefined();
  });

  it('rolls back customer payment ledger, projection, and sequence when persist fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const customer = store.createCustomer({ code: 'P0-PAYMENT', name: 'Payment rollback' });
    const beforeSequence = store.paymentSequence;
    const restorePersist = failNextPersist(store);

    expect(() => store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tiền mặt',
      idempotencyKey: 'p0-payment-key'
    })).toThrow('INJECTED_PERSIST_FAILURE');
    restorePersist();

    expect(store.paymentSequence).toBe(beforeSequence);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0 });
    expect(store.customerDebtEntries.some((entry) => entry.idempotencyKey?.startsWith('p0-payment-key'))).toBe(false);
    store.createCustomer({ code: 'P0-PAYMENT-AFTER', name: 'After failed payment' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0 });

    const retry = reloaded.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Tiền mặt',
      idempotencyKey: 'p0-payment-key'
    });
    expect(retry.isIdempotentReplay).not.toBe(true);
    expect(reloaded.getCustomerDebtSummary(customer.id).availableCredit).toBe(50000);
  });

  it('rolls back manual cashbook entry and sequence when persist fails', () => {
    const { runtimeFilePath, store } = createTempStore();
    const beforeSequence = store.cashbookSequence;
    const beforeIds = store.cashbookEntries.map((entry) => entry.id);
    const restorePersist = failNextPersist(store);

    expect(() => store.createCashbookEntry({
      type: 'receipt',
      amount: 123456,
      category: 'P0 audit',
      paymentMethod: 'Tiền mặt',
      note: 'must rollback'
    })).toThrow('INJECTED_PERSIST_FAILURE');
    restorePersist();

    expect(store.cashbookSequence).toBe(beforeSequence);
    expect(store.cashbookEntries.map((entry) => entry.id)).toEqual(beforeIds);
    store.createCustomer({ code: 'P0-CASH-AFTER', name: 'After failed cashbook' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.cashbookEntries.map((entry) => entry.id)).toEqual(beforeIds);

    const retry = reloaded.createCashbookEntry({
      type: 'receipt',
      amount: 123456,
      category: 'P0 audit',
      paymentMethod: 'Tiền mặt',
      note: 'valid retry'
    });
    expect(retry.amount).toBe(123456);
    expect(reloaded.cashbookSequence).toBe(beforeSequence + 1);
  });

  it('replays one logical customer receipt exactly once after restart', () => {
    const { runtimeFilePath, store } = createTempStore();
    const customer = store.createCustomer({ code: 'P0-RETRY', name: 'Receipt retry' });
    const request = {
      customerId: customer.id,
      amount: 60000,
      paymentMethod: 'Tiền mặt',
      note: 'timeout retry',
      idempotencyKey: 'p0-receipt-timeout-key'
    };

    const first = store.createCustomerPayment(request);
    expect(first.isIdempotentReplay).not.toBe(true);

    const restarted = new PosDocumentsStore({ runtimeFilePath });
    const replay = restarted.createCustomerPayment(request);
    expect(replay.isIdempotentReplay).toBe(true);
    expect(restarted.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 60000
    });
    expect(
      restarted.customerDebtEntries.filter((entry) => entry.idempotencyKey?.startsWith(request.idempotencyKey))
    ).toHaveLength(1);
    expect(
      restarted.getCashbookEntries().filter((entry) => entry.sourceType === 'customer-payment')
    ).toHaveLength(1);
  });
});
