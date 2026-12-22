import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createHarness(initialCredit = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-revision-credit-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-RC-${Date.now()}-${Math.random()}`, name: 'Revision credit customer' });
  const product = store.createProduct({
    code: `SP-RC-${Date.now()}-${Math.random()}`,
    name: 'Revision credit product',
    productType: 'goods',
    unit: 'Cai',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  if (initialCredit > 0) {
    store.createCustomerPayment({ customerId: customer.id, amount: initialCredit, paymentMethod: 'Tien mat' });
  }
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product, options = {}) {
  const total = options.total ?? 100000;
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  const patch = {
    items: [{
      id: `${draft.id}-line`,
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      quantity: 1,
      price: total,
      total
    }],
    receivedAmount: options.receivedAmount ?? 0,
    paidAmount: options.paidAmount ?? options.receivedAmount ?? 0,
    changeAmount: options.changeAmount ?? 0,
    orderDepositAmount: options.orderDepositAmount ?? 0
  };
  if (options.useCredit !== undefined) patch.useCredit = options.useCredit;
  if (options.creditUsed !== undefined) patch.creditUsed = options.creditUsed;
  store.updateDocument(draft.id, patch);
  return store.completeDocument(draft.id);
}

function reviseSettlement(store, document, patch) {
  return store.reviseDocument(document.id, {
    useCredit: patch.useCredit,
    creditUsed: patch.creditUsed,
    receivedAmount: patch.receivedAmount ?? 0,
    paidAmount: patch.paidAmount ?? patch.receivedAmount ?? 0,
    changeAmount: patch.changeAmount ?? 0,
    ...(patch.orderDepositAmount !== undefined ? { orderDepositAmount: patch.orderDepositAmount } : {})
  });
}

function expectSummary(store, customerId, debt, credit) {
  const summary = store.getCustomerDebtSummary(customerId);
  expect(summary.receivableDebt).toBeCloseTo(debt, 5);
  expect(summary.availableCredit).toBeCloseTo(credit, 5);
}

describe('BUG-002 revision credit settlement', () => {
  it('turns credit off explicitly, restores the old credit, creates debt, and survives reload', () => {
    const { runtimeFilePath, store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    expectSummary(store, customer.id, 0, 0);

    const revised = reviseSettlement(store, original, { useCredit: false, creditUsed: 0 });
    expect(revised).toMatchObject({ useCredit: false, creditUsed: 0, paidAmount: 0, receivedAmount: 0, debtAmount: 100000 });
    expectSummary(store, customer.id, 100000, 100000);

    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getById(revised.id)).toMatchObject({ status: 'completed', useCredit: false, creditUsed: 0, debtAmount: 100000 });
    expectSummary(reloaded, customer.id, 100000, 100000);
    expect(reloaded.getCustomerDebtLedger(customer.id).filter((entry) => entry.id === `${original.id}-revision-1-credit-restore`)).toHaveLength(1);
    expect(reloaded.getCustomerDebtLedger(customer.id).filter((entry) => entry.id === `${revised.id}-sales-debt`)).toHaveLength(1);
  });

  it('turns credit on after an unpaid non-credit version', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: false, creditUsed: 0 });
    expectSummary(store, customer.id, 100000, 100000);

    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 100000 });
    expect(revised).toMatchObject({ useCredit: true, creditUsed: 100000, amountDueAfterCredit: 0, debtAmount: 0 });
    expectSummary(store, customer.id, 0, 0);
  });

  it('reduces requested credit from 100k to 40k and accepts 60k cash', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 40000, receivedAmount: 60000 });

    expect(revised).toMatchObject({ creditUsed: 40000, receivedAmount: 60000, paidAmount: 60000, debtAmount: 0 });
    expectSummary(store, customer.id, 0, 60000);
  });

  it('increases requested credit from 20k to 80k without duplicate consumption', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 20000, receivedAmount: 80000 });
    expectSummary(store, customer.id, 0, 80000);
    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 80000, receivedAmount: 20000 });

    expect(revised).toMatchObject({ creditUsed: 80000, paidAmount: 20000, debtAmount: 0 });
    expectSummary(store, customer.id, 0, 20000);
  });

  it('clamps requested credit to live available credit after reversal', () => {
    const { store, customer, product } = createHarness(50000);
    const original = completeSale(store, customer, product, { useCredit: false, creditUsed: 0 });
    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 100000 });

    expect(revised).toMatchObject({ creditUsed: 50000, amountDueAfterCredit: 50000, debtAmount: 50000 });
    expectSummary(store, customer.id, 50000, 0);
  });

  it('reverses an old overpayment credit deposit before creating the new debt', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, { useCredit: false, receivedAmount: 200000, changeAmount: 0 });
    expect(original.creditDeposit).toBe(100000);
    expectSummary(store, customer.id, 0, 100000);

    const revised = reviseSettlement(store, original, { useCredit: false, creditUsed: 0 });
    expect(revised).toMatchObject({ creditUsed: 0, creditDeposit: 0, debtAmount: 100000 });
    expectSummary(store, customer.id, 100000, 0);
  });

  it('reverses only the old invoice debt reduction before applying its new settlement', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, { total: 50000, useCredit: false });
    const original = completeSale(store, customer, product, { useCredit: false, receivedAmount: 150000, changeAmount: 0 });
    expect(original.debtReduction).toBe(50000);
    expectSummary(store, customer.id, 0, 0);

    reviseSettlement(store, original, { useCredit: false, creditUsed: 0 });
    expectSummary(store, customer.id, 150000, 0);
  });

  it('multi-revision restores and consumes each effective version exactly once', () => {
    const { store, customer, product } = createHarness(100000);
    const a = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const b = reviseSettlement(store, a, { useCredit: true, creditUsed: 50000, receivedAmount: 50000 });
    const c = reviseSettlement(store, b, { useCredit: false, creditUsed: 0 });

    expect(c).toMatchObject({ useCredit: false, creditUsed: 0, debtAmount: 100000 });
    expectSummary(store, customer.id, 100000, 100000);
    const ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.filter((entry) => entry.entryType === 'credit_restore' && entry.documentId === a.id)).toHaveLength(1);
    expect(ledger.filter((entry) => entry.entryType === 'credit_restore' && entry.documentId === b.id)).toHaveLength(1);
  });

  it('keeps legacy omission semantics but respects a settlement-only explicit patch', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 40000, receivedAmount: 60000 });
    const omitted = store.reviseDocument(original.id, { note: 'credit fields omitted' });
    expect(omitted).toMatchObject({ useCredit: true, creditUsed: 40000 });

    const explicit = reviseSettlement(store, omitted, { useCredit: false, creditUsed: 0 });
    expect(explicit).toMatchObject({ useCredit: false, creditUsed: 0, debtAmount: 100000 });
    expectSummary(store, customer.id, 100000, 100000);
  });

  it('routes settlement-only UI changes away from the metadata-only PATCH path', () => {
    const appSource = readFileSync(resolve('src/App.tsx'), 'utf8');
    expect(appSource).toContain('(originalDocument.useCredit !== false) === (activeDocument.useCredit !== false)');
    expect(appSource).toContain('(originalDocument.creditUsed ?? 0) === (activeDocument.creditUsed ?? 0)');
    expect(appSource).toContain('(originalDocument.changeAmount ?? 0) === (activeDocument.changeAmount ?? 0)');
    expect(appSource).toContain('(originalDocument.orderDepositAmount ?? 0) === (activeDocument.orderDepositAmount ?? 0)');
    expect(appSource).toContain('(originalDocument.receivedAmount ?? originalDocument.paidAmount ?? 0) ===');
  });

  it('cancels the revised effective version without double restore or phantom debt', () => {
    const { runtimeFilePath, store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const revised = reviseSettlement(store, original, { useCredit: false, creditUsed: 0 });
    store.cancelPosDocument(revised.id);

    expectSummary(store, customer.id, 0, 100000);
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getById(revised.id).status).toBe('cancelled');
    expectSummary(reloaded, customer.id, 0, 100000);
  });

  it('returns against the effective revised invoice rather than the stale original version', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const revised = reviseSettlement(store, original, { useCredit: false, creditUsed: 0 });
    const returnDraft = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: revised.id });
    expect(returnDraft.referenceDocumentId).toBe(revised.id);
    store.updateDocument(returnDraft.id, {
      items: returnDraft.items.map((item) => ({ ...item, quantity: 1 })),
      receivedAmount: 0,
      paidAmount: 0
    });
    const completedReturn = store.completeDocument(returnDraft.id);

    expect(completedReturn.referenceDocumentId).toBe(revised.id);
    expect(completedReturn.debtOffsetAmount).toBe(0);
    expect(completedReturn.refundAmount).toBe(100000);
    expectSummary(store, customer.id, 100000, 100000);
  });

  it('preserves supported decimal credit through revision and reload', () => {
    const { runtimeFilePath, store, customer, product } = createHarness(100000.5);
    const original = completeSale(store, customer, product, { useCredit: false, creditUsed: 0 });
    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 40000.5, receivedAmount: 59999.5 });

    expect(revised.creditUsed).toBeCloseTo(40000.5, 5);
    expect(revised.amountDueAfterCredit).toBeCloseTo(59999.5, 5);
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getById(revised.id).creditUsed).toBeCloseTo(40000.5, 5);
  });

  it('recalculates changeAmount after applying the explicit credit choice', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const revised = reviseSettlement(store, original, { useCredit: true, creditUsed: 40000, receivedAmount: 100000, changeAmount: 40000 });

    expect(revised).toMatchObject({ creditUsed: 40000, paidAmount: 60000, changeAmount: 40000, creditDeposit: 0, debtAmount: 0 });
    expectSummary(store, customer.id, 0, 60000);
  });

  it('applies order deposit before clamping explicit revision credit', () => {
    const { store, customer, product } = createHarness(100000);
    const original = completeSale(store, customer, product, { useCredit: true, creditUsed: 100000 });
    const revised = reviseSettlement(store, original, {
      useCredit: true,
      creditUsed: 80000,
      orderDepositAmount: 30000
    });

    expect(revised).toMatchObject({ orderDepositAmount: 30000, creditUsed: 70000, amountDueAfterCredit: 0, debtAmount: 0 });
    expectSummary(store, customer.id, 0, 30000);
  });
});
