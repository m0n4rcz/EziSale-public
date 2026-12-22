import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createHarness() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-bug004-'));
  tempDirs.push(dir);
  const store = new PosDocumentsStore({ runtimeFilePath: join(dir, 'runtime.sqlite'), seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-B004-${Date.now()}-${Math.random()}`, name: 'Khach BUG-004' });
  const product = store.createProduct({
    code: `SP-B004-${Date.now()}-${Math.random()}`,
    name: 'San pham BUG-004',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  return { runtimeFilePath: join(dir, 'runtime.sqlite'), store, customer, product };
}

function completeSale(store, customer, product, total, cash = 0, credit = {}) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [{ id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: total, total }],
    receivedAmount: cash,
    paidAmount: cash,
    changeAmount: 0,
    useCredit: credit.useCredit ?? false,
    creditUsed: credit.creditUsed ?? 0,
    paymentMethod: 'cash'
  });
  return store.completeDocument(draft.id);
}

function reviseSale(store, document, total, cash = 0, credit = {}) {
  return store.reviseDocument(document.id, {
    items: document.items.map((item) => ({ ...item, price: total, total })),
    receivedAmount: cash,
    paidAmount: cash,
    changeAmount: 0,
    useCredit: credit.useCredit ?? false,
    creditUsed: credit.creditUsed ?? 0,
    adjustmentReason: `Dieu chinh ${document.code}`
  });
}

function completeReturn(store, customer, product, total, debtOffsetAmount, refundAmount) {
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [{ id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: total, total, lineKind: 'return' }],
    allocationMode: debtOffsetAmount > 0 && refundAmount > 0 ? 'split' : debtOffsetAmount > 0 ? 'debt_offset' : 'refund',
    debtOffsetAmount,
    refundAmount,
    receivedAmount: 0,
    paidAmount: 0,
    paymentMethod: 'cash'
  });
  return store.completeDocument(draft.id);
}

function netCash(entries) {
  return entries.reduce((sum, entry) => sum + (entry.type === 'receipt' ? entry.amount : -entry.amount), 0);
}

describe('BUG-004 revision cashbook immutable audit trail', () => {
  it('preserves the original sale receipt and appends reversal plus revised receipt', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 100000, 100000);
    const revised = reviseSale(store, original, 150000, 150000);
    const entries = store.getCashbookEntries();

    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: original.id, sourceType: 'sales', type: 'receipt', amount: 100000 }),
      expect.objectContaining({ sourceId: original.id, sourceType: 'pos-revision-reversal', type: 'payment', amount: 100000, referenceId: revised.id }),
      expect.objectContaining({ sourceId: revised.id, sourceType: 'sales', type: 'receipt', amount: 150000 })
    ]));
    expect(netCash(entries)).toBe(150000);

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getCashbookEntries()).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: original.id, sourceType: 'sales', amount: 100000 }),
      expect.objectContaining({ sourceId: original.id, sourceType: 'pos-revision-reversal', referenceId: revised.id, amount: 100000 }),
      expect.objectContaining({ sourceId: revised.id, sourceType: 'sales', amount: 150000 })
    ]));
  });

  it('records a same-value cash revision without replacing the original event', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 100000, 100000);
    const revised = reviseSale(store, original, 100000, 100000);
    const linked = store.getCashbookEntries().filter((entry) => entry.sourceId === original.id || entry.sourceId === revised.id);

    expect(linked).toHaveLength(3);
    expect(netCash(linked)).toBe(100000);
  });

  it('revises a debt-only sale without inventing cash and keeps debt exact', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 100000, 0);
    const revised = reviseSale(store, original, 60000, 0);

    expect(store.getCashbookEntries().filter((entry) => entry.sourceId === original.id || entry.sourceId === revised.id)).toEqual([]);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 60000, availableCredit: 0, netBalance: 60000 });
  });

  it('revises credit settlement without duplicate cash, debt, or credit', () => {
    const { store, customer, product } = createHarness();
    store.createCustomerPayment({ customerId: customer.id, amount: 100000, paymentMethod: 'cash' });
    const original = completeSale(store, customer, product, 60000, 0, { useCredit: true, creditUsed: 60000 });
    const revised = reviseSale(store, original, 40000, 0, { useCredit: true, creditUsed: 40000 });
    const summary = store.getCustomerDebtSummary(customer.id);

    expect(summary).toMatchObject({ receivableDebt: 0, availableCredit: 60000, netBalance: -60000 });
    expect(store.getCashbookEntries().filter((entry) => entry.sourceId === original.id || entry.sourceId === revised.id)).toEqual([]);
  });

  it('preserves return refund history and reverses debt offset exactly once', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 100000, 0);
    const original = completeReturn(store, customer, product, 100000, 60000, 40000);
    const revised = store.reviseDocument(original.id, {
      allocationMode: 'split', debtOffsetAmount: 20000, refundAmount: 80000,
      adjustmentReason: 'Dieu chinh phan bo return'
    });
    const entries = store.getCashbookEntries();

    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: original.id, sourceType: 'return-refund', type: 'payment', amount: 40000 }),
      expect.objectContaining({ sourceId: original.id, sourceType: 'pos-revision-reversal', type: 'receipt', amount: 40000, referenceId: revised.id }),
      expect.objectContaining({ sourceId: revised.id, sourceType: 'return-refund', type: 'payment', amount: 80000 })
    ]));
    expect(netCash(entries)).toBe(-80000);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 80000, availableCredit: 0, netBalance: 80000 });
  });

  it('preserves the complete A to B to C cash chronology with no net duplication', () => {
    const { store, customer, product } = createHarness();
    const a = completeSale(store, customer, product, 100000, 100000);
    const b = reviseSale(store, a, 150000, 150000);
    const c = reviseSale(store, b, 80000, 80000);
    const linked = store.getCashbookEntries().filter((entry) => [a.id, b.id, c.id].includes(entry.sourceId));

    expect(linked.filter((entry) => entry.sourceType === 'sales')).toHaveLength(3);
    expect(linked.filter((entry) => entry.sourceType === 'pos-revision-reversal')).toHaveLength(2);
    expect(netCash(linked)).toBe(80000);
  });

  it('revision then cancellation reverses only the effective revision and retains history', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 100000, 100000);
    const revised = reviseSale(store, original, 150000, 150000);
    store.cancelPosDocument(revised.id);
    const linked = store.getCashbookEntries().filter((entry) => [original.id, revised.id].includes(entry.sourceId));

    expect(linked.filter((entry) => entry.sourceType === 'sales')).toHaveLength(2);
    expect(linked.filter((entry) => entry.sourceType === 'pos-revision-reversal')).toHaveLength(1);
    expect(linked.filter((entry) => entry.sourceType === 'pos-cancel-reversal')).toHaveLength(1);
    expect(netCash(linked)).toBe(0);
  });

  it('blocks revision after cancellation and leaves the cash audit trail unchanged', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 100000, 100000);
    store.cancelPosDocument(original.id);
    const before = store.getCashbookEntries();

    expect(() => reviseSale(store, store.getById(original.id), 50000, 50000)).toThrow('DOCUMENT_STATUS_INVALID');
    expect(store.getCashbookEntries()).toEqual(before);
    expect(netCash(before)).toBe(0);
  });
});
