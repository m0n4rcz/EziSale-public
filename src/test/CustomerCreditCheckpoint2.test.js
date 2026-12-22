import { resolve } from 'node:path';
import { existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

function createIsolatedTempStore() {
  const tmpDir = resolve(process.cwd(), '.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_test_cp2_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
  const store = new PosDocumentsStore({
    runtimeFilePath: tempPath,
    seedDocuments: []
  });
  const cleanup = () => {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
      if (existsSync(tempPath + '-wal')) unlinkSync(tempPath + '-wal');
      if (existsSync(tempPath + '-shm')) unlinkSync(tempPath + '-shm');
    } catch {
      // ignore
    }
  };
  return { store, tempPath, cleanup };
}

describe('Customer Credit Checkpoint 2: Customer Payment Overpayment & Cashbook Split', () => {
  it('1. Core: Customer owes 50M, pays 100M -> splits into debt_payment (50M) + credit_deposit (50M)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Công ty ABC', code: 'KH_ABC' });
      
      // Create initial sales debt of 50M
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng hóa 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      // Verify pre-payment debt
      const preSummary = store.getCustomerDebtSummary(customer.id);
      expect(preSummary.receivableDebt).toBe(50000000);
      expect(preSummary.availableCredit).toBe(0);
      expect(preSummary.netBalance).toBe(50000000);

      // Customer pays 100M
      const paymentResult = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt',
        note: 'Khách thanh toán 100M'
      });

      // Verify returned entries
      expect(paymentResult.entries).toBeDefined();
      expect(paymentResult.entries.length).toBe(2);

      const debtEntry = paymentResult.entries.find((e) => e.entryType === 'debt_payment');
      const creditEntry = paymentResult.entries.find((e) => e.entryType === 'credit_deposit');

      expect(debtEntry).toBeDefined();
      expect(debtEntry.amount).toBe(50000000);
      expect(debtEntry.documentCode).toMatch(/^PT\d+$/);

      expect(creditEntry).toBeDefined();
      expect(creditEntry.amount).toBe(50000000);
      expect(creditEntry.documentCode).toBe(debtEntry.documentCode);
      expect(creditEntry.documentId).toBe(debtEntry.documentId);

      // Verify post-payment summary
      const postSummary = store.getCustomerDebtSummary(customer.id);
      expect(postSummary.receivableDebt).toBe(0);
      expect(postSummary.availableCredit).toBe(50000000);
      expect(postSummary.netBalance).toBe(-50000000);

      // Verify customer model projection
      const updatedCustomer = store.getCustomerById(customer.id);
      expect(updatedCustomer.debt).toBe(0);
      expect(updatedCustomer.credit).toBe(50000000);
      expect(updatedCustomer.netBalance).toBe(-50000000);
    } finally {
      cleanup();
    }
  });

  it('2. Cashbook: Records exactly +100M real cash received without double counting', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng Cashbook', code: 'KH_CB' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      const cashbook = store.getCashbookEntries();
      const customerPaymentReceipts = cashbook.filter((c) => c.sourceType === 'customer-payment');

      // Must be grouped as 1 receipt for the payment transaction
      expect(customerPaymentReceipts.length).toBe(1);
      expect(customerPaymentReceipts[0].amount).toBe(100000000);
      expect(customerPaymentReceipts[0].type).toBe('receipt');

      // Total receipts in endOfDay report must reflect +100M
      const report = store.getReportSummary();
      expect(report.endOfDay.customerPaymentTotal).toBe(100000000);
    } finally {
      cleanup();
    }
  });

  it('3. Exact payment: Customer owes 50M, pays 50M -> only 1 debt_payment entry', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng Exact', code: 'KH_EXACT' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000000,
        paymentMethod: 'Chuyển khoản'
      });

      expect(payment.entries.length).toBe(1);
      expect(payment.entries[0].entryType).toBe('debt_payment');
      expect(payment.entries[0].amount).toBe(50000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(0);

      const cashbook = store.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(cashbook.length).toBe(1);
      expect(cashbook[0].amount).toBe(50000000);
    } finally {
      cleanup();
    }
  });

  it('4. Underpayment: Customer owes 50M, pays 30M -> debt decreases to 20M, 0 credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng Thiếu', code: 'KH_UNDER' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 30000000,
        paymentMethod: 'Tiền mặt'
      });

      expect(payment.entries.length).toBe(1);
      expect(payment.entries[0].entryType).toBe('debt_payment');
      expect(payment.entries[0].amount).toBe(30000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(20000000);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(20000000);
    } finally {
      cleanup();
    }
  });

  it('5. Standalone Credit Deposit: Customer owes 0, deposits 100M -> only 1 credit_deposit entry', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng Trả Trước', code: 'KH_PREPAY' });
      
      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Chuyển khoản',
        note: 'Nạp tiền trước'
      });

      expect(payment.entries.length).toBe(1);
      expect(payment.entries[0].entryType).toBe('credit_deposit');
      expect(payment.entries[0].amount).toBe(100000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(100000000);
      expect(summary.netBalance).toBe(-100000000);

      const cashbook = store.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(cashbook.length).toBe(1);
      expect(cashbook[0].amount).toBe(100000000);
    } finally {
      cleanup();
    }
  });

  it('6. Guest customer protection: guest-new and KH_MOI cannot overpay or make customer payment', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      expect(() => {
        store.createCustomerPayment({
          customerId: 'guest-new',
          amount: 100000,
          paymentMethod: 'Tiền mặt'
        });
      }).toThrow('PAYMENT_AMOUNT_INVALID');

      const guestCustomer = store.customers.find((c) => c.code === 'KH_MOI') || store.findCustomerById('guest-new');
      expect(() => {
        store.createCustomerPayment({
          customerId: guestCustomer.id,
          amount: 500000,
          paymentMethod: 'Tiền mặt'
        });
      }).toThrow('PAYMENT_AMOUNT_INVALID');

      // Also reject payment amount <= 0
      const customer = store.createCustomer({ name: 'Khách Bình Thường', code: 'KH_NORM' });
      expect(() => {
        store.createCustomerPayment({
          customerId: customer.id,
          amount: 0,
          paymentMethod: 'Tiền mặt'
        });
      }).toThrow('PAYMENT_AMOUNT_INVALID');
    } finally {
      cleanup();
    }
  });

  it('7. Deletion: Deleting a split payment receipt cleanly removes both parts without leaking credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Delete Test', code: 'KH_DEL' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      expect(payment.entries.length).toBe(2);
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(50000000);

      // Delete by receipt documentCode or documentId
      const deleteResult = store.deleteCustomerPayment(customer.id, payment.entry.documentCode);
      expect(deleteResult.success).toBe(true);
      expect(deleteResult.deletedAmount).toBe(100000000);

      // Verify customer state restored exactly
      const summaryAfterDelete = store.getCustomerDebtSummary(customer.id);
      expect(summaryAfterDelete.receivableDebt).toBe(50000000);
      expect(summaryAfterDelete.availableCredit).toBe(0);
      expect(summaryAfterDelete.netBalance).toBe(50000000);

      // Cashbook receipt must be removed
      const cashbook = store.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(cashbook.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('8. Update amount increase: Updates payment from 100M to 120M -> 50M debt + 70M credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Update Inc', code: 'KH_UP_INC' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      // Update to 120M
      const updateResult = store.updateCustomerPayment(customer.id, payment.entry.documentCode, {
        amount: 120000000,
        paymentMethod: 'Chuyển khoản'
      });

      expect(updateResult.entries.length).toBe(2);
      const debtPart = updateResult.entries.find((e) => e.entryType === 'debt_payment');
      const creditPart = updateResult.entries.find((e) => e.entryType === 'credit_deposit');

      expect(debtPart.amount).toBe(50000000);
      expect(creditPart.amount).toBe(70000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(70000000);
      expect(summary.netBalance).toBe(-70000000);

      const cashbook = store.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(cashbook.length).toBe(1);
      expect(cashbook[0].amount).toBe(120000000);
    } finally {
      cleanup();
    }
  });

  it('9. Update amount decrease: Updates payment from 100M to 40M -> 40M debt + 0 credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Update Dec', code: 'KH_UP_DEC' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      // Update down to 40M
      const updateResult = store.updateCustomerPayment(customer.id, payment.entry.documentCode, {
        amount: 40000000,
        paymentMethod: 'Tiền mặt'
      });

      expect(updateResult.entries.length).toBe(1);
      expect(updateResult.entries[0].entryType).toBe('debt_payment');
      expect(updateResult.entries[0].amount).toBe(40000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(10000000);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(10000000);

      const cashbook = store.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(cashbook.length).toBe(1);
      expect(cashbook[0].amount).toBe(40000000);
    } finally {
      cleanup();
    }
  });

  it('10. Print Detail: getPaymentReceiptPrintDetail returns full receipt amount of 100M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách In Phiếu', code: 'KH_PRINT' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      const printDetail = store.getPaymentReceiptPrintDetail(payment.entry.documentCode);
      expect(printDetail).toBeDefined();
      expect(printDetail.amount).toBe(100000000);
      expect(printDetail.paidAmount).toBe(100000000);
      expect(printDetail.previousBalance).toBe(50000000);
      expect(printDetail.remainingAmount).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('11. Customer Statement: Statement tracks split payments with running balance ending at -50M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Sao Kê', code: 'KH_STATEMENT' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      expect(statement).toBeDefined();

      const lastRow = statement.rows[statement.rows.length - 1];
      expect(lastRow.runningBalanceAfter).toBe(-50000000);
      expect(statement.closingBalance).toBe(-50000000);
    } finally {
      cleanup();
    }
  });

  it('12. SQLite Persistence & Clone Reload: Preserves debt, credit, and cashbook across reload', () => {
    const { store: store1, tempPath, cleanup } = createIsolatedTempStore();
    try {
      const customer = store1.createCustomer({ name: 'Khách Reload Test', code: 'KH_RELOAD' });
      const doc = store1.createDocument({ kind: 'sales', customerId: customer.id });
      store1.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store1.completeDocument(doc.id);

      store1.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      // Open a second store instance on the same temp clone sqlite database
      const store2 = new PosDocumentsStore({
        runtimeFilePath: tempPath,
        seedDocuments: []
      });

      const reloadedSummary = store2.getCustomerDebtSummary(customer.id);
      expect(reloadedSummary.receivableDebt).toBe(0);
      expect(reloadedSummary.availableCredit).toBe(50000000);
      expect(reloadedSummary.netBalance).toBe(-50000000);

      const reloadedCustomer = store2.getCustomerById(customer.id);
      expect(reloadedCustomer.debt).toBe(0);
      expect(reloadedCustomer.credit).toBe(50000000);
      expect(reloadedCustomer.netBalance).toBe(-50000000);

      const reloadedCashbook = store2.getCashbookEntries().filter((c) => c.sourceType === 'customer-payment');
      expect(reloadedCashbook.length).toBe(1);
      expect(reloadedCashbook[0].amount).toBe(100000000);
    } finally {
      cleanup();
    }
  });
});
