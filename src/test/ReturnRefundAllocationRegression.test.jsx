import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createHarness() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-return-allocation-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-RA-${Date.now()}-${Math.random()}`, name: 'Khách phân bổ trả hàng' });
  const product = store.createProduct({
    code: `SP-RA-${Date.now()}-${Math.random()}`,
    name: 'Sản phẩm trả hàng',
    productType: 'goods',
    unit: 'Cái',
    basePrice: 1000000,
    price: 1000000,
    stockOnHand: 100
  });
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product, total, receivedAmount = 0) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name,
      productType: 'goods', unit: product.unit, quantity: 1, price: total, total, lineKind: 'sales'
    }],
    receivedAmount,
    paidAmount: receivedAmount,
    paymentMethod: receivedAmount ? 'cash' : 'debt',
    useCredit: false,
    creditUsed: 0
  });
  return store.completeDocument(draft.id);
}

function createReturnDraft(store, customer, product, total = 1000000, allocation = {}) {
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  return store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name,
      productType: 'goods', unit: product.unit, quantity: 1, price: total, total, lineKind: 'return'
    }],
    receivedAmount: 0,
    paidAmount: 0,
    ...allocation
  });
}

function summary(store, customerId) {
  return store.getCustomerDebtSummary(customerId);
}

function returnCashbook(store, documentId) {
  return store.getCashbookEntries().filter((entry) => entry.sourceId === documentId);
}

describe('BUG-003 pure return allocation with real PosDocumentsStore + temp SQLite', () => {
  it('1. customer with no debt defaults a new return to full refund', () => {
    const { store, customer, product } = createHarness();
    const completed = store.completeDocument(createReturnDraft(store, customer, product).id);
    expect(completed).toMatchObject({ allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 1000000 });
    expect(summary(store, customer.id).receivableDebt).toBe(0);
  });

  it('2. refund option leaves 600k debt and refunds the full 1M', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 1000000
    }).id);
    expect(completed).toMatchObject({ debtOffsetAmount: 0, refundAmount: 1000000 });
    expect(summary(store, customer.id).receivableDebt).toBe(600000);
    expect(returnCashbook(store, completed.id)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'payment', amount: 1000000, sourceType: 'return-refund' })]));
  });

  it('3. debt_offset applies all 600k live debt and refunds 400k', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'debt_offset', debtOffsetAmount: 600000, refundAmount: 400000
    }).id);
    expect(completed).toMatchObject({ debtOffsetAmount: 600000, refundAmount: 400000 });
    expect(summary(store, customer.id).receivableDebt).toBe(0);
  });

  it('4. split applies 300k to debt and derives a 700k refund', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000
    }).id);
    expect(completed).toMatchObject({ debtOffsetAmount: 300000, refundAmount: 700000 });
    expect(summary(store, customer.id).receivableDebt).toBe(300000);
  });

  it('5. rejects requested offset above canonical live debt', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 700000, refundAmount: 300000
    });
    expect(() => store.completeDocument(draft.id)).toThrow('RETURN_ALLOCATION_EXCEEDS_DEBT');
    expect(store.getById(draft.id).status).toBe('draft');
  });

  it('6. rejects requested offset above returnBalance', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 2000000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 1100000, refundAmount: 0
    });
    expect(() => store.completeDocument(draft.id)).toThrow('RETURN_ALLOCATION_EXCEEDS_VALUE');
  });

  it('7. rejects an offset/refund invariant conflict', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 600000
    });
    expect(() => store.completeDocument(draft.id)).toThrow('RETURN_ALLOCATION_CONFLICT');
  });

  it('8. persists and reloads a split draft before completion', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000
    });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(reloaded.getById(draft.id)).toMatchObject({ allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000 });
    expect(reloaded.completeDocument(draft.id)).toMatchObject({ debtOffsetAmount: 300000, refundAmount: 700000 });
  });

  it('9. cancel restores exactly the offset and refunded cash, without touching credit', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'debt_offset', debtOffsetAmount: 600000, refundAmount: 400000
    }).id);
    const creditBefore = summary(store, customer.id).availableCredit;
    store.cancelPosDocument(completed.id);
    expect(summary(store, customer.id)).toMatchObject({ receivableDebt: 600000, availableCredit: creditBefore });
    expect(returnCashbook(store, completed.id)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'receipt', amount: 400000, sourceType: 'pos-cancel-reversal' })]));
  });

  it('10. cancelling twice creates no duplicate reversal', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000
    }).id);
    store.cancelPosDocument(completed.id);
    const ledgerCount = store.getCustomerDebtLedger(customer.id).length;
    const cashCount = returnCashbook(store, completed.id).length;
    expect(() => store.cancelPosDocument(completed.id)).toThrow();
    expect(store.getCustomerDebtLedger(customer.id)).toHaveLength(ledgerCount);
    expect(returnCashbook(store, completed.id)).toHaveLength(cashCount);
  });

  it('11. revision reverses old 600/400 allocation and applies new 200/800 allocation', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const original = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'debt_offset', debtOffsetAmount: 600000, refundAmount: 400000
    }).id);
    const revised = store.reviseDocument(original.id, {
      allocationMode: 'split', debtOffsetAmount: 200000, refundAmount: 800000
    });
    expect(revised).toMatchObject({ debtOffsetAmount: 200000, refundAmount: 800000 });
    expect(summary(store, customer.id).receivableDebt).toBe(400000);
    expect(returnCashbook(store, revised.id)).toEqual([expect.objectContaining({ type: 'payment', amount: 800000 })]);
  });

  it('12. revision recalculates allocation against a changed 700k return value', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const original = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000
    }).id);
    const revised = store.reviseDocument(original.id, {
      items: original.items.map((item) => ({ ...item, price: 700000, total: 700000 })),
      allocationMode: 'split', debtOffsetAmount: 200000, refundAmount: 500000
    });
    expect(revised).toMatchObject({ returnBalance: 700000, debtOffsetAmount: 200000, refundAmount: 500000 });
    expect(summary(store, customer.id).receivableDebt).toBe(400000);
  });

  it('13. rejects stale allocation when live debt decreases before completion', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'debt_offset', debtOffsetAmount: 600000, refundAmount: 400000
    });
    store.createCustomerPayment({ customerId: customer.id, amount: 300000, paymentMethod: 'cash' });
    expect(() => store.completeDocument(draft.id)).toThrow('RETURN_ALLOCATION_EXCEEDS_DEBT');
    expect(store.getById(draft.id)).toMatchObject({ status: 'draft', debtOffsetAmount: 600000, refundAmount: 400000 });
  });

  it('14. keeps an explicit allocation when live debt increases and it remains valid', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000
    });
    completeSale(store, customer, product, 200000);
    const completed = store.completeDocument(draft.id);
    expect(completed).toMatchObject({ debtOffsetAmount: 300000, refundAmount: 700000 });
    expect(summary(store, customer.id).receivableDebt).toBe(500000);
  });

  it('15. guest can only receive a full refund', () => {
    const { store, product } = createHarness();
    const guest = store.getCustomerById('guest-new');
    const completed = store.completeDocument(createReturnDraft(store, guest, product).id);
    expect(completed).toMatchObject({ debtOffsetAmount: 0, refundAmount: 1000000 });
    const invalid = createReturnDraft(store, guest, product, 1000000, { allocationMode: 'split', debtOffsetAmount: 1, refundAmount: 999999 });
    expect(() => store.completeDocument(invalid.id)).toThrow('INVALID_RETURN_ALLOCATION');
  });

  it('16. customer credit is unaffected by a pure return', () => {
    const { store, customer, product } = createHarness();
    store.createCustomerPayment({ customerId: customer.id, amount: 250000, paymentMethod: 'cash' });
    const completed = store.completeDocument(createReturnDraft(store, customer, product).id);
    expect(completed.refundAmount).toBe(1000000);
    expect(summary(store, customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 250000 });
  });

  it('17. multi-revision keeps the full cash audit chain with only the latest net allocation effective', () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const a = store.completeDocument(createReturnDraft(store, customer, product, 1000000, {
      allocationMode: 'debt_offset', debtOffsetAmount: 600000, refundAmount: 400000
    }).id);
    const b = store.reviseDocument(a.id, { allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000 });
    const c = store.reviseDocument(b.id, { allocationMode: 'split', debtOffsetAmount: 100000, refundAmount: 900000 });
    expect(summary(store, customer.id).receivableDebt).toBe(500000);
    const cashbook = store.getCashbookEntries();
    expect(cashbook.filter((entry) => entry.sourceType === 'return-refund' && [a.id, b.id, c.id].includes(entry.sourceId))).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: a.id, amount: 400000 }),
      expect.objectContaining({ sourceId: b.id, amount: 700000 }),
      expect.objectContaining({ sourceId: c.id, amount: 900000 })
    ]));
    expect(cashbook.filter((entry) => entry.sourceType === 'pos-revision-reversal')).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: a.id, referenceId: b.id, type: 'receipt', amount: 400000 }),
      expect.objectContaining({ sourceId: b.id, referenceId: c.id, type: 'receipt', amount: 700000 })
    ]));
    expect(cashbook.reduce((sum, entry) => sum + (entry.type === 'receipt' ? entry.amount : -entry.amount), 0)).toBe(-900000);
  });

  it('18. normalizes decimal currency with the architecture integer-money rule', () => {
    const { store, customer, product } = createHarness();
    const completed = store.completeDocument(createReturnDraft(store, customer, product, 1000000.4, {
      allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 1000000.4
    }).id);
    expect(completed).toMatchObject({ returnBalance: 1000000, refundAmount: 1000000 });
  });

  it('19. retains the latest-effective-return-source guard and baseLineId', () => {
    const { store, customer, product } = createHarness();
    const original = completeSale(store, customer, product, 1000000, 1000000);
    const revised = store.reviseDocument(original.id, { items: original.items, receivedAmount: 1000000, paidAmount: 1000000 });
    expect(() => store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: original.id })).toThrow('RETURN_SOURCE_INVALID');
    const draft = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: revised.id });
    expect(draft.referenceDocumentId).toBe(revised.id);
    expect(draft.items.every((item) => item.baseLineId)).toBe(true);
  });

  it('20. preserves documented debt-first compatibility for a legacy draft with absent allocation fields', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const draft = createReturnDraft(store, customer, product);
    const raw = store.documents.get(draft.id);
    delete raw.allocationMode;
    delete raw.debtOffsetAmount;
    delete raw.refundAmount;
    store.documents.set(draft.id, raw);
    store.persist();
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    const completed = reloaded.completeDocument(draft.id);
    expect(completed).toMatchObject({ debtOffsetAmount: 600000, refundAmount: 400000 });
  });

  it('21. carries allocation through POST/PATCH/complete API and returns a typed live-debt conflict', async () => {
    const { store, customer, product } = createHarness();
    completeSale(store, customer, product, 600000);
    const handler = createPosApiHandler(store, {});
    const server = createServer(async (request, response) => {
      if (!(await handler(request, response))) {
        response.statusCode = 404;
        response.end();
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const createResponse = await fetch(`${baseUrl}/api/pos/documents`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'return', customerId: customer.id, allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000 })
      });
      expect(createResponse.status).toBe(201);
      const created = await createResponse.json();
      expect(created).toMatchObject({ allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000 });
      const patchResponse = await fetch(`${baseUrl}/api/pos/documents/${created.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedVersion: created.version, items: [{ id: `${created.id}-line`, productId: product.id, code: product.code, name: product.name, productType: 'goods', unit: product.unit, quantity: 1, price: 1000000, lineKind: 'return' }] })
      });
      expect(patchResponse.status).toBe(200);
      store.createCustomerPayment({ customerId: customer.id, amount: 400000, paymentMethod: 'cash' });
      const patched = await patchResponse.json();
      const completeResponse = await fetch(`${baseUrl}/api/pos/documents/${created.id}/complete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: patched.version })
      });
      expect(completeResponse.status).toBe(409);
      expect(await completeResponse.json()).toMatchObject({ error: 'RETURN_ALLOCATION_EXCEEDS_DEBT' });
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});

const uiCustomer = { id: 'customer-ui', code: 'KH_UI', name: 'Khách UI', phone: '', debt: 600000, credit: 0 };
const uiTotals = { lineCount: 1, totalQuantity: 1, grossTotal: 1000000, discountTotal: 0, feeTotal: 0, netTotal: 1000000, paidAmount: 0, remainingAmount: 1000000, returnValue: 1000000, exchangeValue: 0, returnBalance: 1000000 };

function renderSidebar(overrides = {}) {
  return render(<PaymentSidebar mode="return" customer={uiCustomer} totals={uiTotals} {...overrides} />);
}

describe('BUG-003 return allocation UI contract and callbacks', () => {
  it('hides debt choices without debt but always shows total allocation', () => {
    renderSidebar({ customer: { ...uiCustomer, debt: 0 }, allocationMode: 'refund' });
    expect(screen.queryByTestId('return-allocation-options')).not.toBeInTheDocument();
    expect(screen.getByTestId('return-balance-amount')).toHaveTextContent('1.000.000');
    expect(screen.getByTestId('return-refund-amount')).toHaveTextContent('1.000.000');
  });

  it('shows three choices and defaults to refund for a customer with debt', () => {
    renderSidebar({ allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 1000000 });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Hoàn tiền toàn bộ' })).toBeChecked();
  });

  it('selects debt offset via callback without showing an amount input', () => {
    const onMode = vi.fn();
    renderSidebar({ allocationMode: 'refund', onReturnAllocationModeChange: onMode });
    fireEvent.click(screen.getByRole('radio', { name: 'Cấn công nợ' }));
    expect(onMode).toHaveBeenCalledWith('debt_offset');
    expect(screen.queryByLabelText('Số tiền cấn nợ')).not.toBeInTheDocument();
  });

  it('shows one split input, derives refund, and clamps callback payload', () => {
    const onOffset = vi.fn();
    renderSidebar({ allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000, onReturnDebtOffsetAmountChange: onOffset });
    expect(screen.getAllByLabelText('Số tiền cấn nợ')).toHaveLength(1);
    expect(screen.getByTestId('return-refund-amount')).toHaveTextContent('700.000');
    fireEvent.change(screen.getByLabelText('Số tiền cấn nợ'), { target: { value: '900000' } });
    expect(onOffset).toHaveBeenCalledWith(600000);
  });

  it('reload-style rerender keeps selected mode and canonical amounts', () => {
    const view = renderSidebar({ allocationMode: 'split', debtOffsetAmount: 300000, refundAmount: 700000 });
    view.rerender(<PaymentSidebar mode="return" customer={uiCustomer} totals={uiTotals} allocationMode="split" debtOffsetAmount={300000} refundAmount={700000} />);
    expect(screen.getByRole('radio', { name: 'Chia hoàn tiền và cấn nợ' })).toBeChecked();
    expect(screen.getByTestId('return-debt-offset-amount-display')).toHaveTextContent('300.000');
    expect(screen.getByTestId('return-refund-amount')).toHaveTextContent('700.000');
  });
});
