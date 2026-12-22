import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function createHarness(label) {
  const dir = mkdtempSync(join(tmpdir(), `ezisale-${label}-`));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-${label}`, name: `Khách ${label}` });
  const product = store.createProduct({
    code: `SP-${label}`,
    name: `Sản phẩm ${label}`,
    productType: 'goods',
    unit: 'Cái',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 100
  });
  return { runtimeFilePath, store, customer, product };
}

function completeSale(store, customer, product, total, paidAmount = 0) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(draft.id, {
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
    receivedAmount: paidAmount,
    paidAmount,
    changeAmount: 0,
    paymentMethod: 'cash'
  });
  return store.completeDocument(draft.id);
}

function reviseSale(store, sale, total) {
  return store.reviseDocument(sale.id, {
    ...sale,
    items: sale.items.map((item) => ({ ...item, price: total, total })),
    receivedAmount: sale.receivedAmount,
    paidAmount: sale.paidAmount,
    adjustmentReason: `Điều chỉnh ${sale.code}`
  });
}

function customerPayment(store, customer, amount, paymentMethod) {
  return store.createCustomerPayment({
    customerId: customer.id,
    amount,
    paymentMethod,
    note: `Thu ${amount} bằng ${paymentMethod}`
  });
}

function refundEntries(store, sourceType, sourceId) {
  return store.getCashbookEntries().filter(
    (entry) => entry.sourceType === sourceType && (!sourceId || entry.sourceId === sourceId)
  );
}

describe('BUG-14/15 lineage-aware refunds and payment methods', () => {
  it('cancels an unchanged revision by refunding the payment allocated to its ancestor', () => {
    const { store, customer, product } = createHarness('cancel-revision');
    const original = completeSale(store, customer, product, 100000);
    const payment = customerPayment(store, customer, 50000, 'Chuyển khoản');
    const revised = reviseSale(store, original, 100000);

    store.cancelPosDocument(revised.id);

    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
    expect(refundEntries(store, 'pos-cancel-reversal', revised.id)).toEqual([
      expect.objectContaining({
        amount: 50000,
        paymentMethod: 'Chuyển khoản',
        paymentAllocations: [expect.objectContaining({ paymentId: payment.entry.id, amount: 50000 })]
      })
    ]);
    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  it('carries retained payment through A-B-C revisions and refunds exactly the remaining amount on cancel', () => {
    const { runtimeFilePath, store, customer, product } = createHarness('multi-revision');
    const a = completeSale(store, customer, product, 100000);
    customerPayment(store, customer, 50000, 'Tiền mặt');
    const b = reviseSale(store, a, 100000);
    const c = reviseSale(store, b, 30000);

    expect(refundEntries(store, 'pos-revision-refund', c.id)).toEqual([
      expect.objectContaining({ amount: 20000, paymentMethod: 'Tiền mặt' })
    ]);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0 });

    store.cancelPosDocument(c.id);

    expect(refundEntries(store, 'pos-cancel-reversal', c.id)).toEqual([
      expect.objectContaining({ amount: 30000, paymentMethod: 'Tiền mặt' })
    ]);
    const allRefunds = store.getCashbookEntries().filter(
      (entry) => entry.sourceType === 'pos-revision-refund' || entry.sourceType === 'pos-cancel-reversal'
    );
    expect(allRefunds.reduce((sum, entry) => sum + entry.amount, 0)).toBe(50000);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
    expect(reloaded.getCashbookEntries().filter(
      (entry) => entry.sourceType === 'pos-revision-refund' || entry.sourceType === 'pos-cancel-reversal'
    ).reduce((sum, entry) => sum + entry.amount, 0)).toBe(50000);
  });

  it('includes payments received both before and after the first revision', () => {
    const { store, customer, product } = createHarness('before-after');
    const original = completeSale(store, customer, product, 100000);
    const firstPayment = customerPayment(store, customer, 30000, 'Tiền mặt');
    const revised = reviseSale(store, original, 100000);
    const secondPayment = customerPayment(store, customer, 20000, 'Chuyển khoản');

    store.cancelPosDocument(revised.id);

    expect(refundEntries(store, 'pos-cancel-reversal', revised.id)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        amount: 30000,
        paymentMethod: 'Tiền mặt',
        paymentAllocations: [expect.objectContaining({ paymentId: firstPayment.entry.id, amount: 30000 })]
      }),
      expect.objectContaining({
        amount: 20000,
        paymentMethod: 'Chuyển khoản',
        paymentAllocations: [expect.objectContaining({ paymentId: secondPayment.entry.id, amount: 20000 })]
      })
    ]));
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0 });
  });

  it('uses the source receipt method when cancelling a normal debt invoice', () => {
    const { store, customer, product } = createHarness('cancel-method');
    const sale = completeSale(store, customer, product, 100000);
    customerPayment(store, customer, 50000, 'Chuyển khoản');

    store.cancelPosDocument(sale.id);

    expect(refundEntries(store, 'pos-cancel-reversal', sale.id)).toEqual([
      expect.objectContaining({ amount: 50000, paymentMethod: 'Chuyển khoản' })
    ]);
  });

  it('splits a revision refund by the actual methods and source receipts', () => {
    const { store, customer, product } = createHarness('revision-methods');
    const sale = completeSale(store, customer, product, 100000);
    const cashPayment = customerPayment(store, customer, 60000, 'Tiền mặt');
    const bankPayment = customerPayment(store, customer, 40000, 'Chuyển khoản');

    const revised = reviseSale(store, sale, 30000);
    const refunds = refundEntries(store, 'pos-revision-refund', revised.id);

    expect(refunds).toEqual(expect.arrayContaining([
      expect.objectContaining({
        amount: 30000,
        paymentMethod: 'Tiền mặt',
        paymentAllocations: [expect.objectContaining({ paymentId: cashPayment.entry.id, amount: 30000 })]
      }),
      expect.objectContaining({
        amount: 40000,
        paymentMethod: 'Chuyển khoản',
        paymentAllocations: [expect.objectContaining({ paymentId: bankPayment.entry.id, amount: 40000 })]
      })
    ]));
    expect(refunds).toHaveLength(2);
    expect(refunds.reduce((sum, entry) => sum + entry.amount, 0)).toBe(70000);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
  });

  it('separates direct invoice cash from a bank debt-payment refund', () => {
    const { store, customer, product } = createHarness('mixed-direct');
    const sale = completeSale(store, customer, product, 100000, 20000);
    const bankPayment = customerPayment(store, customer, 50000, 'Chuyển khoản');

    store.cancelPosDocument(sale.id);
    const refunds = refundEntries(store, 'pos-cancel-reversal', sale.id);

    expect(refunds).toEqual(expect.arrayContaining([
      expect.objectContaining({ amount: 20000, paymentMethod: 'Tiền mặt' }),
      expect.objectContaining({
        amount: 50000,
        paymentMethod: 'Chuyển khoản',
        paymentAllocations: [expect.objectContaining({ paymentId: bankPayment.entry.id, amount: 50000 })]
      })
    ]));
    expect(refunds).toHaveLength(2);
    expect(refunds.reduce((sum, entry) => sum + entry.amount, 0)).toBe(70000);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
  });
});
