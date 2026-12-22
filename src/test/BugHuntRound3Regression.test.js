import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildCustomerDebtStatementPayload,
  buildPosPrintPayload
} from '../server/services/printPayloadService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function createHarness(label) {
  const dir = mkdtempSync(join(tmpdir(), `ezisale-round3-${label}-`));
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
  return { store, customer, product, runtimeFilePath };
}

function completeSale(store, customer, product, total, options = {}) {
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
    receivedAmount: options.receivedAmount ?? 0,
    paidAmount: options.receivedAmount ?? 0,
    changeAmount: 0,
    useCredit: false,
    creditUsed: 0,
    paymentMethod: options.paymentMethod ?? 'Tiền mặt',
    ...(options.invoiceDate ? { invoiceDate: options.invoiceDate } : {})
  });
  return store.completeDocument(draft.id);
}

function reviseDebtSale(store, sale, total) {
  return store.reviseDocument(sale.id, {
    items: sale.items.map((item) => ({ ...item, price: total, total })),
    receivedAmount: 0,
    paidAmount: 0,
    adjustmentReason: `Điều chỉnh ${sale.code}`
  });
}

describe('Bug hunt vòng 3 — các invariant còn hỏng', () => {
  it('BUG-16: revision hóa đơn ngày cũ vẫn phải hoàn phần thu nợ vượt', () => {
    const { store, customer, product } = createHarness('backdated-revision');
    const sale = completeSale(store, customer, product, 100000, {
      invoiceDate: '2026-01-10T08:00:00.000Z'
    });
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Chuyển khoản'
    });
    expect(store.getPaymentReceiptPrintDetail(payment.entry.id)).toMatchObject({
      debtBefore: 100000,
      debtAfter: 50000,
      creditAfter: 0
    });

    const revised = reviseDebtSale(store, sale, 30000);
    const refunds = store.getCashbookEntries().filter(
      (entry) => entry.sourceType === 'pos-revision-refund' && entry.sourceId === revised.id
    );

    expect(refunds).toEqual([
      expect.objectContaining({ amount: 20000, paymentMethod: 'Chuyển khoản' })
    ]);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
    expect(store.getPaymentReceiptPrintDetail(payment.entry.id)).toMatchObject({
      debtBefore: 100000,
      debtAfter: 50000,
      creditAfter: 0
    });
  });

  it('BUG-17: sửa ngày hóa đơn không được làm mất allocation và khóa hoàn tiền khi hủy', () => {
    const { store, customer, product, runtimeFilePath } = createHarness('date-edit-cancel');
    const sale = completeSale(store, customer, product, 100000, {
      invoiceDate: '2026-01-10T08:00:00.000Z'
    });
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Chuyển khoản'
    });
    const paymentTime = new Date(payment.entry.createdAt).getTime();
    const movedInvoiceDate = new Date(paymentTime + 24 * 60 * 60 * 1000).toISOString();
    const originalDebtEntry = store.getCustomerDebtLedger(customer.id).find(
      (entry) => entry.documentId === sale.id && entry.entryType === 'sales_debt'
    );
    const edited = store.updateDocument(sale.id, { invoiceDate: movedInvoiceDate });
    const editedDebtEntry = store.getCustomerDebtLedger(customer.id).find(
      (entry) => entry.documentId === sale.id && entry.entryType === 'sales_debt'
    );

    expect(editedDebtEntry).toMatchObject({
      createdAt: movedInvoiceDate,
      allocationAt: originalDebtEntry.allocationAt
    });

    store.cancelPosDocument(edited.id);

    expect(store.getCashbookEntries()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceType: 'pos-cancel-reversal',
        sourceId: edited.id,
        type: 'payment',
        amount: 50000,
        paymentMethod: 'Chuyển khoản'
      })
    ]));
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });
    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getCashbookEntries()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceType: 'pos-cancel-reversal',
        sourceId: edited.id,
        amount: 50000,
        paymentAllocations: [expect.objectContaining({ paymentId: payment.entry.id, amount: 50000 })]
      })
    ]));
    expect(() => reloaded.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  it('BUG-18: các dòng hiển thị trên bảng kê phải cộng đúng ra số dư cuối sau revision refund', () => {
    const { store, customer, product } = createHarness('statement-refund');
    const sale = completeSale(store, customer, product, 100000);
    store.createCustomerPayment({ customerId: customer.id, amount: 50000, paymentMethod: 'Tiền mặt' });
    reviseDebtSale(store, sale, 30000);

    const statement = store.getCustomerDebtStatement({ customerId: customer.id });
    const visibleEffect = statement.rows
      .filter((row) => row.rowKind === 'transaction')
      .reduce((sum, row) => sum + row.financialEffect, 0);
    const refundRow = statement.rows.find((row) => row.documentType === 'refund');
    const printPayload = buildCustomerDebtStatementPayload(statement);
    const summaryReport = store.getCustomerDebtSummaryReport({ customerId: customer.id });
    const customerSummary = summaryReport.customers.find((item) => item.id === customer.id);

    expect(statement.openingBalance + visibleEffect).toBe(statement.closingBalance);
    expect(refundRow).toMatchObject({
      description: 'Điều chỉnh thu nợ',
      debtIncrease: 20000,
      debtDecrease: null,
      financialEffect: 20000
    });
    expect(statement).toMatchObject({
      totalSales: 30000,
      totalPaid: 50000,
      totalDebtIncrease: 50000,
      totalDebtDecrease: 50000,
      totalRefundIncrease: 20000,
      closingBalance: 0
    });
    expect(printPayload.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ documentType: 'refund', debtIncrease: 20000, financialEffect: 20000 })
    ]));
    expect(customerSummary).toMatchObject({
      refundIncrease: 20000,
      debtIncrease: customerSummary.salesIncrease + 20000
    });
    expect(summaryReport).toMatchObject({
      totalRefundIncrease: 20000,
      totalIncrease: summaryReport.totalSales + 20000
    });
  });

  it('BUG-19: phiếu trả revision phải in số dư mới thay vì netBalanceAfter của bản cũ', () => {
    const { store, customer, product, runtimeFilePath } = createHarness('return-print-balance');
    completeSale(store, customer, product, 200000);

    let draft = store.createDocument({ kind: 'return', customerId: customer.id });
    draft = store.updateDocument(draft.id, {
      items: [{
        id: `${draft.id}-line`,
        productId: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        quantity: 1,
        price: 100000,
        total: 100000,
        lineKind: 'return'
      }],
      allocationMode: 'debt_offset',
      debtOffsetAmount: 100000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0
    });
    const original = store.completeDocument(draft.id);
    const revised = store.reviseDocument(original.id, {
      items: original.items.map((item) => ({ ...item, price: 60000, total: 60000 })),
      allocationMode: 'debt_offset',
      debtOffsetAmount: 60000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0,
      adjustmentReason: `Điều chỉnh ${original.code}`
    });
    const summary = store.getCustomerDebtSummary(customer.id);
    const payload = buildPosPrintPayload(store.getPrintablePosDocumentById(revised.id));

    expect(summary.netBalance).toBe(140000);
    expect(revised.netBalanceAfter).toBe(140000);
    expect(payload.summary.remainingBalance).toBe(140000);
    expect(buildPosPrintPayload({ ...revised, netBalanceAfter: 100000 }).summary.remainingBalance).toBe(140000);

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const persistedRevision = reloaded.getPrintablePosDocumentById(revised.id);
    expect(persistedRevision).toMatchObject({
      debtAfter: 140000,
      creditAfter: 0,
      netBalanceAfter: 140000
    });
    expect(buildPosPrintPayload(persistedRevision).summary.remainingBalance).toBe(140000);
  });
});
