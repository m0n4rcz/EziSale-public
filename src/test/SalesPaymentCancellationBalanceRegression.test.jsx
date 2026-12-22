import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';

describe('Sales Payment Cancellation Balance Regression Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-sales-payment-test-'));
    tempDirs.push(dir);
    return new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json'),
      ...options
    });
  };

  async function startTestServer(options = {}) {
    const store = options.store ?? createTempStore(options.storeOptions);
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
    const server = createServer(async (request, response) => {
      if (await handler(request, response)) {
        return;
      }
      response.statusCode = 404;
      response.end();
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Failed to resolve test server address');
    }

    return { baseUrl: `http://127.0.0.1:${address.port}`, store };
  }

  afterEach(async () => {
    while (servers.length) {
      const s = servers.pop();
      try {
        await new Promise((resolve) => s.close(resolve));
      } catch {}
    }
    while (tempDirs.length) {
      const dir = tempDirs.pop();
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    }
  });

  function setupCustomerWithCompletedInvoice(store, { customerName = 'Khách Test', price = 100000, paidAmount = 0 } = {}) {
    const customer = store.createCustomer({ name: customerName, debt: 0 });
    const product = store.createProduct({ name: 'SP Test', price, basePrice: price, stockOnHand: 50 });
    const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(doc.id, {
      items: [{ productId: product.id, quantity: 1, price, basePrice: price, total: price }],
      receivedAmount: paidAmount,
      paidAmount
    });
    const completed = store.completeDocument(doc.id, {
      receivedAmount: paidAmount,
      paidAmount,
      paymentMethod: paidAmount >= price ? 'cash' : 'debt'
    });
    return { customer, product, completed };
  }

  // 1. 100% paid at sale + cancel
  it('1. 100% paid at sale + cancel: creates sales_payment_refund and balances ledger to 0', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 500000,
      paidAmount: 500000
    });

    // Before cancellation: customer has 1 sales_payment (-500k)
    let ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.length).toBe(1);
    expect(ledger[0]).toMatchObject({
      entryType: 'sales_payment',
      direction: 'decrease',
      amount: 500000
    });

    // Cancel invoice
    store.cancelPosDocument(completed.id, { note: 'Hủy đơn thanh toán 100%' });

    // After cancellation:
    // Cashbook has refund 500k
    const refund = store.getCashbookEntries().find((cb) => cb.sourceId === completed.id && cb.sourceType === 'pos-cancel-reversal');
    expect(refund).toBeTruthy();
    expect(refund.amount).toBe(500000);
    expect(refund.type).toBe('payment');

    // Customer ledger has sales_payment_refund (+500k)
    ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.length).toBe(2);
    const refundEntry = ledger.find((e) => e.entryType === 'sales_payment_refund');
    expect(refundEntry).toBeTruthy();
    expect(refundEntry).toMatchObject({
      documentId: completed.id,
      documentCode: completed.code,
      entryType: 'sales_payment_refund',
      direction: 'increase',
      amount: 500000
    });

    // Ledger balance check:
    const totalIncrease = ledger.filter((e) => e.direction === 'increase').reduce((s, e) => s + e.amount, 0);
    const totalDecrease = ledger.filter((e) => e.direction === 'decrease').reduce((s, e) => s + e.amount, 0);
    expect(totalIncrease).toBe(500000);
    expect(totalDecrease).toBe(500000);
    expect(totalIncrease - totalDecrease).toBe(0);

    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);
  });

  // 2. Partial paid + debt fully collected + cancel
  it('2. Partial paid + debt fully collected + cancel: balances both paid-at-sale and collected debt', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 1000000,
      paidAmount: 300000
    });

    // Customer should have sales_payment (-300k) and sales_debt (+700k)
    let ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.some((e) => e.entryType === 'sales_payment' && e.amount === 300000)).toBe(true);
    expect(ledger.some((e) => e.entryType === 'sales_debt' && e.amount === 700000)).toBe(true);

    // Customer pays remaining 700k debt
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 700000,
      paymentMethod: 'cash',
      note: 'Trả hết nợ 700k'
    });

    // Cancel invoice
    store.cancelPosDocument(completed.id, { note: 'Hủy đơn trả 1 phần đã thu nợ đủ' });

    // Cashbook refund should be 1,000,000 (300k + 700k)
    const refund = store.getCashbookEntries().find((cb) => cb.sourceId === completed.id && cb.sourceType === 'pos-cancel-reversal');
    expect(refund).toBeTruthy();
    expect(refund.amount).toBe(1000000);

    // Ledger must have sales_payment_refund (+300k)
    ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.some((e) => e.entryType === 'sales_payment_refund' && e.amount === 300000 && e.direction === 'increase')).toBe(true);

    // All ledger entries:
    // +700k (sales_debt) + 300k (sales_payment_refund) = 1,000k increase
    // -300k (sales_payment) - 700k (debt_payment) = 1,000k decrease
    const totalIncrease = ledger.filter((e) => e.direction === 'increase').reduce((s, e) => s + e.amount, 0);
    const totalDecrease = ledger.filter((e) => e.direction === 'decrease').reduce((s, e) => s + e.amount, 0);
    expect(totalIncrease).toBe(1000000);
    expect(totalDecrease).toBe(1000000);
    expect(totalIncrease - totalDecrease).toBe(0);

    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);
  });

  // 3. Partial paid + debt not collected + cancel
  it('3. Partial paid + debt not collected + cancel: cancels unpaid debt and refunds paid-at-sale', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 1000000,
      paidAmount: 400000
    });

    // Cancel invoice (remaining 600k was never paid)
    store.cancelPosDocument(completed.id, { note: 'Hủy đơn trả 1 phần chưa thu nợ' });

    // Cashbook refund should only be 400k (what customer actually paid)
    const refund = store.getCashbookEntries().find((cb) => cb.sourceId === completed.id && cb.sourceType === 'pos-cancel-reversal');
    expect(refund).toBeTruthy();
    expect(refund.amount).toBe(400000);

    // Ledger must have:
    // - sales_payment_refund: +400k (increase)
    // - cancel-debt-reversal: -600k (decrease, return_reduction)
    const ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.some((e) => e.entryType === 'sales_payment_refund' && e.amount === 400000 && e.direction === 'increase')).toBe(true);
    expect(ledger.some((e) => e.id === `${completed.id}-cancel-debt-reversal` && e.amount === 600000 && e.direction === 'decrease')).toBe(true);

    const totalIncrease = ledger.filter((e) => e.direction === 'increase').reduce((s, e) => s + e.amount, 0);
    const totalDecrease = ledger.filter((e) => e.direction === 'decrease').reduce((s, e) => s + e.amount, 0);
    expect(totalIncrease).toBe(1000000); // 600k sales_debt + 400k sales_payment_refund
    expect(totalDecrease).toBe(1000000); // 400k sales_payment + 600k cancel-debt-reversal
    expect(totalIncrease - totalDecrease).toBe(0);

    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);
  });

  // 4. No paid amount + cancel
  it('4. No paid amount + cancel: existing debt reversal behavior remains unchanged', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 250000,
      paidAmount: 0
    });

    store.cancelPosDocument(completed.id, { note: 'Hủy đơn nợ 100%' });

    // No cashbook refund
    const refund = store.getCashbookEntries().find((cb) => cb.sourceId === completed.id);
    expect(refund).toBeUndefined();

    // No sales_payment_refund
    const ledger = store.getCustomerDebtLedger(customer.id);
    expect(ledger.some((e) => e.entryType === 'sales_payment_refund')).toBe(false);

    // cancel-debt-reversal exists
    expect(ledger.some((e) => e.id === `${completed.id}-cancel-debt-reversal` && e.amount === 250000)).toBe(true);

    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);
  });

  // 5. Cancellation is idempotent / cannot create duplicate refund ledger entry
  it('5. Cancellation idempotency: cannot double cancel or create duplicate sales_payment_refund', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 200000,
      paidAmount: 200000
    });

    store.cancelPosDocument(completed.id);

    // Second cancel attempt must throw DOCUMENT_ALREADY_CANCELLED
    expect(() => store.cancelPosDocument(completed.id)).toThrow('DOCUMENT_ALREADY_CANCELLED');

    // Exactly 1 sales_payment_refund entry
    const ledger = store.getCustomerDebtLedger(customer.id);
    const refundEntries = ledger.filter((e) => e.entryType === 'sales_payment_refund');
    expect(refundEntries.length).toBe(1);
  });

  // 6. Existing cancelled-invoice debt-payment deletion guard still works
  it('6. Guard protection: deleting debt_payment allocated to cancelled invoice is still blocked', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 300000,
      paidAmount: 100000
    });

    // Pay remaining 200k debt
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 200000,
      paymentMethod: 'cash',
      note: 'Thu nợ 200k'
    });

    // Cancel invoice
    store.cancelPosDocument(completed.id);

    // Attempting to delete the 200k payment must still be rejected by the guard
    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow(
      'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT'
    );
  });

  // 7. Rejected deletion does not mutate ledger/cashbook/document
  it('7. Atomicity: rejected payment deletion leaves customerDebtEntries, cashbook, and documents untouched', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 400000,
      paidAmount: 150000
    });

    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 250000,
      paymentMethod: 'cash'
    });

    store.cancelPosDocument(completed.id);

    const debtEntriesBefore = JSON.stringify(store.customerDebtEntries);
    const cashbookBefore = JSON.stringify(store.cashbookEntries);
    const documentsBefore = JSON.stringify(Array.from(store.documents.entries()));

    try {
      store.deleteCustomerPayment(customer.id, payment.entry.id);
    } catch {}

    expect(JSON.stringify(store.customerDebtEntries)).toBe(debtEntriesBefore);
    expect(JSON.stringify(store.cashbookEntries)).toBe(cashbookBefore);
    expect(JSON.stringify(Array.from(store.documents.entries()))).toBe(documentsBefore);
  });

  // 8. Equivalent C TUYEN fixture
  it('8. Equivalent C TUYEN fixture: all 4 cancelled invoices balance to net 0 with no false credit', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'C TUYEN TEST', debt: 0 });
    const product = store.createProduct({ name: 'SP Test C Tuyen', price: 1000, basePrice: 1000, stockOnHand: 200000 });

    // Helper to create and complete invoice
    const createDoc = (total, paid) => {
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ productId: product.id, quantity: total / 1000, price: 1000, basePrice: 1000, total }],
        receivedAmount: paid,
        paidAmount: paid
      });
      return store.completeDocument(doc.id, {
        receivedAmount: paid,
        paidAmount: paid,
        paymentMethod: paid >= total ? 'cash' : 'debt'
      });
    };

    // 1. INV-1: 84,385,000 (paid 20,000,000 at checkout, debt 64,385,000)
    const inv1 = createDoc(84385000, 20000000);
    // Debt payment for INV-1: 64,385,000
    const pay1 = store.createCustomerPayment({
      customerId: customer.id,
      amount: 64385000,
      paymentMethod: 'cash',
      note: 'Thu nợ HĐ 1'
    });

    // 2. INV-2: 2,200,800 (paid 0, debt 2,200,800)
    const inv2 = createDoc(2200800, 0);
    const pay2 = store.createCustomerPayment({
      customerId: customer.id,
      amount: 2200800,
      paymentMethod: 'cash',
      note: 'Thu nợ HĐ 2'
    });

    // 3. INV-3: 2,214,000 (paid 0, debt 2,214,000)
    const inv3 = createDoc(2214000, 0);
    const pay3 = store.createCustomerPayment({
      customerId: customer.id,
      amount: 2214000,
      paymentMethod: 'cash',
      note: 'Thu nợ HĐ 3'
    });

    // 4. INV-4: 4,960,000 (paid 4,960,000 at checkout 100%, debt 0)
    const inv4 = createDoc(4960000, 4960000);

    // Cancel all 4 invoices
    store.cancelPosDocument(inv1.id);
    store.cancelPosDocument(inv2.id);
    store.cancelPosDocument(inv3.id);
    store.cancelPosDocument(inv4.id);

    // Verify ledger balance:
    const ledger = store.getCustomerDebtLedger(customer.id);
    const totalIncrease = ledger.filter((e) => e.direction === 'increase').reduce((s, e) => s + e.amount, 0);
    const totalDecrease = ledger.filter((e) => e.direction === 'decrease').reduce((s, e) => s + e.amount, 0);

    // Total increase should be 93,759,800:
    // 64,385,000 (inv1 sales_debt) + 20,000,000 (inv1 sales_payment_refund) +
    // 2,200,800 (inv2 sales_debt) + 2,214,000 (inv3 sales_debt) +
    // 4,960,000 (inv4 sales_payment_refund) = 93,759,800
    expect(totalIncrease).toBe(93759800);

    // Total decrease should be 93,759,800:
    // 20,000,000 (inv1 sales_payment) + 64,385,000 (pay1 debt_payment) +
    // 2,200,800 (pay2 debt_payment) + 2,214,000 (pay3 debt_payment) +
    // 4,960,000 (inv4 sales_payment) = 93,759,800
    expect(totalDecrease).toBe(93759800);

    // Net ledger discrepancy is EXACTLY 0 (no false 24.96M credit!)
    expect(totalIncrease - totalDecrease).toBe(0);

    // Customer debt summary is clean 0
    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);

    // Cashbook refunds: 4 PC vouchers totaling 93,759,800
    const cashRefunds = store.getCashbookEntries().filter((cb) => cb.sourceType === 'pos-cancel-reversal');
    expect(cashRefunds.length).toBe(4);
    const totalRefunded = cashRefunds.reduce((s, cb) => s + cb.amount, 0);
    expect(totalRefunded).toBe(93759800);

    // All 3 debt payments remain protected by guard
    expect(() => store.deleteCustomerPayment(customer.id, pay1.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(() => store.deleteCustomerPayment(customer.id, pay2.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(() => store.deleteCustomerPayment(customer.id, pay3.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
  });

  // 9. Normal active invoice payment deletion still works
  it('9. Active invoice payment deletion: still succeeds normally', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, {
      price: 300000,
      paidAmount: 0
    });

    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 300000,
      paymentMethod: 'cash'
    });

    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);

    const result = store.deleteCustomerPayment(customer.id, payment.entry.id);
    expect(result.success).toBe(true);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(300000);
  });
});
