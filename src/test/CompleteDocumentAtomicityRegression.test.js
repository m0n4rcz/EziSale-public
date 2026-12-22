import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-complete-atomicity-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  return { dir, runtimeFilePath, store };
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function captureCompletionState(store) {
  return structuredClone({
    documents: Array.from(store.documents.entries()),
    inventorySnapshots: Array.from(store.inventorySnapshots.entries()),
    inventoryMovements: store.inventoryMovements,
    customerDebtEntries: store.customerDebtEntries,
    customers: store.customers,
    products: store.products,
    warehouses: store.warehouses,
    cashbookEntries: store.cashbookEntries,
    cashbookSequence: store.cashbookSequence,
    cashbookView: store.getCashbookEntries()
  });
}

function captureCompletionReferences(store) {
  return {
    documents: store.documents,
    inventorySnapshots: store.inventorySnapshots,
    inventoryMovements: store.inventoryMovements,
    customerDebtEntries: store.customerDebtEntries,
    customers: store.customers,
    products: store.products,
    warehouses: store.warehouses,
    cashbookEntries: store.cashbookEntries
  };
}

function createUnpaidSale(store, suffix = 'SALE') {
  const product = store.createProduct({
    code: `ATOMIC-${suffix}`,
    name: `Atomic product ${suffix}`,
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 10
  });
  const customer = store.createCustomer({ code: `KH-${suffix}`, name: `Atomic customer ${suffix}` });
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  const updated = store.updateDocument(draft.id, {
    items: [
      {
        id: `${suffix}-line`,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000,
        basePrice: 100000,
        lineKind: 'sales'
      }
    ],
    receivedAmount: 0,
    paidAmount: 0,
    paymentMethod: 'debt'
  });
  return { product, customer, draft: updated };
}

describe('BUG-001 completeDocument atomic persistence', () => {
  it('rolls back a failed sales completion, cannot leak it through a later write, and retries exactly once', () => {
    const { dir, runtimeFilePath, store } = createTempStore();
    const { product, customer, draft } = createUnpaidSale(store);
    const beforeState = captureCompletionState(store);
    const beforeReferences = captureCompletionReferences(store);
    const beforeDbHash = hashFile(runtimeFilePath);

    store.runtimeFilePath = dir;
    expect(() => store.completeDocument(draft.id)).toThrow();
    store.runtimeFilePath = runtimeFilePath;

    expect(captureCompletionState(store)).toEqual(beforeState);
    Object.entries(beforeReferences).forEach(([key, reference]) => {
      expect(store[key]).toBe(reference);
    });
    expect(hashFile(runtimeFilePath)).toBe(beforeDbHash);

    const unrelatedCustomer = store.createCustomer({ code: 'KH-AFTER-FAILED-SALE', name: 'Unrelated write' });
    const reloadedAfterWrite = new PosDocumentsStore({ runtimeFilePath });
    expect(reloadedAfterWrite.getById(draft.id).status).toBe('draft');
    expect(reloadedAfterWrite.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(10);
    expect(reloadedAfterWrite.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
    expect(reloadedAfterWrite.getCustomerDebtLedger(customer.id)).toEqual([]);
    expect(reloadedAfterWrite.findCustomerById(unrelatedCustomer.id)).toBeTruthy();

    const completed = reloadedAfterWrite.completeDocument(draft.id);
    expect(completed.status).toBe('completed');
    expect(reloadedAfterWrite.getInventorySnapshot(product.id, 'KHO_CHUNG').stockOnHand).toBe(9);
    expect(reloadedAfterWrite.getCustomerDebtSummary(customer.id).receivableDebt).toBe(100000);
    expect(reloadedAfterWrite.getCashbookEntries().filter((entry) => entry.sourceId === draft.id)).toEqual([]);

    const reloadedAfterRetry = new PosDocumentsStore({ runtimeFilePath });
    expect(reloadedAfterRetry.getById(draft.id).status).toBe('completed');
    expect(reloadedAfterRetry.getInventoryMovements().filter((movement) => movement.documentId === draft.id)).toHaveLength(1);
    expect(reloadedAfterRetry.getCustomerDebtLedger(customer.id).filter((entry) => entry.documentId === draft.id)).toHaveLength(1);
    expect(reloadedAfterRetry.getCustomerDebtSummary(customer.id).receivableDebt).toBe(100000);
  });

  it('rolls back return inventory, debt offset, refund, exchange, and derived cashbook after persist failure', () => {
    const { dir, runtimeFilePath, store } = createTempStore();
    const { product: returnedProduct, customer, draft } = createUnpaidSale(store, 'RETURN');
    const exchangeProduct = store.createProduct({
      code: 'ATOMIC-EXCHANGE',
      name: 'Atomic exchange product',
      productType: 'goods',
      unit: 'Cai',
      basePrice: 50000,
      price: 50000,
      stockOnHand: 10
    });
    const completedSale = store.completeDocument(draft.id);
    store.createCustomerPayment({ customerId: customer.id, amount: 70000, paymentMethod: 'Tien mat' });
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(30000);

    const returnDraft = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id
    });
    const updatedReturn = store.updateDocument(returnDraft.id, {
      items: [
        {
          ...completedSale.items[0],
          id: 'atomic-return-line',
          baseLineId: completedSale.items[0].id,
          originQuantity: 1,
          quantity: 1,
          lineKind: 'return'
        },
        {
          id: 'atomic-exchange-line',
          productId: exchangeProduct.id,
          code: exchangeProduct.code,
          name: exchangeProduct.name,
          productType: exchangeProduct.productType,
          unit: exchangeProduct.unit,
          quantity: 1,
          price: 50000,
          basePrice: 50000,
          lineKind: 'exchange'
        }
      ],
      allocationMode: 'split',
      debtOffsetAmount: 30000,
      refundAmount: 20000,
      receivedAmount: 0,
      paidAmount: 0
    });
    const beforeState = captureCompletionState(store);
    const beforeDbHash = hashFile(runtimeFilePath);

    store.runtimeFilePath = dir;
    expect(() => store.completeDocument(updatedReturn.id)).toThrow();
    store.runtimeFilePath = runtimeFilePath;

    expect(captureCompletionState(store)).toEqual(beforeState);
    expect(hashFile(runtimeFilePath)).toBe(beforeDbHash);

    const unrelatedCustomer = store.createCustomer({ code: 'KH-AFTER-FAILED-RETURN', name: 'Unrelated return write' });
    const reloadedAfterWrite = new PosDocumentsStore({ runtimeFilePath });
    expect(reloadedAfterWrite.getById(updatedReturn.id).status).toBe('draft');
    expect(reloadedAfterWrite.getInventorySnapshot(returnedProduct.id, 'KHO_CHUNG').stockOnHand).toBe(9);
    expect(reloadedAfterWrite.getInventorySnapshot(exchangeProduct.id, 'KHO_CHUNG').stockOnHand).toBe(10);
    expect(reloadedAfterWrite.getCustomerDebtSummary(customer.id).receivableDebt).toBe(30000);
    expect(reloadedAfterWrite.findCustomerById(unrelatedCustomer.id)).toBeTruthy();

    const completedReturn = reloadedAfterWrite.completeDocument(updatedReturn.id);
    expect(completedReturn.status).toBe('completed');
    expect(completedReturn.debtOffsetAmount).toBe(30000);
    expect(completedReturn.refundAmount).toBe(20000);
    expect(reloadedAfterWrite.getInventorySnapshot(returnedProduct.id, 'KHO_CHUNG').stockOnHand).toBe(10);
    expect(reloadedAfterWrite.getInventorySnapshot(exchangeProduct.id, 'KHO_CHUNG').stockOnHand).toBe(9);
    expect(reloadedAfterWrite.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
    expect(
      reloadedAfterWrite.getCashbookEntries().filter(
        (entry) => entry.sourceId === updatedReturn.id && entry.sourceType === 'return-refund'
      )
    ).toHaveLength(1);

    const reloadedAfterRetry = new PosDocumentsStore({ runtimeFilePath });
    expect(reloadedAfterRetry.getInventoryMovements().filter((movement) => movement.documentId === updatedReturn.id)).toHaveLength(2);
    const returnLedgerEntries = reloadedAfterRetry
      .getCustomerDebtLedger(customer.id)
      .filter((entry) => entry.documentId === updatedReturn.id);
    expect(returnLedgerEntries).toHaveLength(1);
    expect(returnLedgerEntries[0]).toMatchObject({ entryType: 'return_reduction', amount: 30000 });
    expect(reloadedAfterRetry.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  });

  it.each([
    {
      name: 'before inventory mutation',
      inject(store) {
        const original = store.applyMovementToSnapshot;
        store.applyMovementToSnapshot = () => {
          throw new Error('FAIL_BEFORE_INVENTORY');
        };
        return () => {
          store.applyMovementToSnapshot = original;
        };
      }
    },
    {
      name: 'after inventory mutation',
      inject(store) {
        const original = store.applyMovementToSnapshot;
        store.applyMovementToSnapshot = function applyThenFail(movement) {
          original.call(this, movement);
          throw new Error('FAIL_AFTER_INVENTORY');
        };
        return () => {
          store.applyMovementToSnapshot = original;
        };
      }
    },
    {
      name: 'after ledger and customer projection mutation',
      inject(store) {
        const original = store.syncCustomerDebtProjection;
        store.syncCustomerDebtProjection = function syncThenFail(...args) {
          original.apply(this, args);
          throw new Error('FAIL_AFTER_LEDGER');
        };
        return () => {
          store.syncCustomerDebtProjection = original;
        };
      }
    }
  ])('restores the exact state when completion fails $name', ({ inject }) => {
    const { store } = createTempStore();
    const { draft } = createUnpaidSale(store, `STAGE-${tempDirs.length}`);
    const beforeState = captureCompletionState(store);
    const restore = inject(store);

    expect(() => store.completeDocument(draft.id)).toThrow();
    restore();

    expect(captureCompletionState(store)).toEqual(beforeState);
  });
});
