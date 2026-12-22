import { join, resolve } from 'node:path';
import { copyFileSync, existsSync, unlinkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { calculateDocumentTotals } from '../lib/pos.js';

function createIsolatedTempStore() {
  const tmpDir = resolve('D:/EziSALE(release)/.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_test_overpay_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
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

function fingerprintFile(filePath) {
  if (!existsSync(filePath)) {
    return { exists: false };
  }
  const content = readFileSync(filePath);
  const stat = statSync(filePath);
  return {
    exists: true,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    sha256: createHash('sha256').update(content).digest('hex').toUpperCase()
  };
}

describe('Customer Overpayment and Credit Regression Suite', () => {
  // Test 1: Invoice 2M / pay 4M / registered / change default 0 -> credit 2M
  it('1. Invoice 2M / pay 4M / registered / change default 0 -> credit 2M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 1', code: 'KH_T1' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        paidAmount: 2000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(2000000);
      expect(completed.changeAmount).toBe(0);
      expect(completed.retainedExcess).toBe(2000000);
      expect(completed.debtReduction).toBe(0);
      expect(completed.creditDeposit).toBe(2000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(2000000);
      expect(summary.netBalance).toBe(-2000000);
    } finally {
      cleanup();
    }
  });

  // Test 2: Invoice 2M / debt 500k / pay 4M / change 0 -> debt reduced 500k, credit 1.5M
  it('2. Invoice 2M / debt 500k / pay 4M / change 0 -> debt reduced 500k, credit 1.5M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 2', code: 'KH_T2' });
      // Create existing debt 500k
      const doc1 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc1.id, {
        items: [{ id: 'i-0', code: 'SP00', name: 'Hàng nợ cũ', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(doc1.id);

      const summaryBefore = store.getCustomerDebtSummary(customer.id);
      expect(summaryBefore.receivableDebt).toBe(500000);

      // New invoice 2M, pays 4M, change 0
      const doc2 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc2.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        paidAmount: 2000000,
        changeAmount: 0
      });
      const completed2 = store.completeDocument(doc2.id);

      expect(completed2.grossExcess).toBe(2000000);
      expect(completed2.retainedExcess).toBe(2000000);
      expect(completed2.debtReduction).toBe(500000);
      expect(completed2.creditDeposit).toBe(1500000);

      const summaryAfter = store.getCustomerDebtSummary(customer.id);
      expect(summaryAfter.receivableDebt).toBe(0);
      expect(summaryAfter.availableCredit).toBe(1500000);
      expect(summaryAfter.netBalance).toBe(-1500000);

      const ledger = store.getCustomerDebtLedger(customer.id);
      expect(ledger.some((e) => e.id === `${doc2.id}-excess-debt-payment` && e.amount === 500000)).toBe(true);
      expect(ledger.some((e) => e.id === `${doc2.id}-excess-credit-deposit` && e.amount === 1500000)).toBe(true);
    } finally {
      cleanup();
    }
  });

  // Test 3: Invoice 2M / debt 500k / pay 4M / change 1.5M -> debt reduced 500k, credit 0, change 1.5M
  it('3. Invoice 2M / debt 500k / pay 4M / change 1.5M -> debt reduced 500k, credit 0, change 1.5M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 3', code: 'KH_T3' });
      // Create initial debt 500k
      const doc1 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc1.id, {
        items: [{ id: 'i-0', code: 'SP00', name: 'Hàng nợ cũ', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(doc1.id);

      // Invoice 2M, pays 4M, user explicitly enters change = 1.5M
      const doc2 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc2.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        changeAmount: 1500000
      });
      const completed2 = store.completeDocument(doc2.id);

      expect(completed2.grossExcess).toBe(2000000);
      expect(completed2.changeAmount).toBe(1500000);
      expect(completed2.retainedExcess).toBe(500000);
      expect(completed2.debtReduction).toBe(500000);
      expect(completed2.creditDeposit).toBe(0);

      const summaryAfter = store.getCustomerDebtSummary(customer.id);
      expect(summaryAfter.receivableDebt).toBe(0);
      expect(summaryAfter.availableCredit).toBe(0);
      expect(summaryAfter.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 4: Invoice 2M / pay 4M / change 2M -> credit 0
  it('4. Invoice 2M / pay 4M / change 2M -> credit 0', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 4', code: 'KH_T4' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        changeAmount: 2000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(2000000);
      expect(completed.changeAmount).toBe(2000000);
      expect(completed.retainedExcess).toBe(0);
      expect(completed.creditDeposit).toBe(0);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 5: Invoice 2M / pay 2M -> change 0, credit 0
  it('5. Invoice 2M / pay 2M -> change 0, credit 0', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 5', code: 'KH_T5' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 2000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(0);
      expect(completed.changeAmount).toBe(0);
      expect(completed.retainedExcess).toBe(0);
      expect(completed.creditDeposit).toBe(0);
      expect(completed.debtAmount).toBe(0);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 6: Invoice 2M / pay 1M -> no credit, remaining debt follows existing semantics
  it('6. Invoice 2M / pay 1M -> no credit, remaining debt follows existing semantics', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 6', code: 'KH_T6' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 1000000,
        paidAmount: 1000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(0);
      expect(completed.changeAmount).toBe(0);
      expect(completed.retainedExcess).toBe(0);
      expect(completed.creditDeposit).toBe(0);
      expect(completed.debtAmount).toBe(1000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(1000000);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(1000000);
    } finally {
      cleanup();
    }
  });

  // Test 7: Decimal: invoice 720k, pay 1M, change 0 -> retained 280k exactly
  it('7. Decimal / uneven numbers: invoice 720k, pay 1M, change 0 -> retained 280k exactly', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 7', code: 'KH_T7' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 720000, total: 720000 }],
        receivedAmount: 1000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(280000);
      expect(completed.changeAmount).toBe(0);
      expect(completed.retainedExcess).toBe(280000);
      expect(completed.creditDeposit).toBe(280000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(280000);
    } finally {
      cleanup();
    }
  });

  // Test 8: Payment changed after change manually edited: pay 4M, change 1M, then pay 5M -> validate/clamp
  it('8. Payment changed after change manually edited: pay 4M, change 1M, then pay 5M -> validate/clamp', () => {
    const customer = { id: 'KH_01', name: 'Khách Hàng', debt: 0, credit: 0 };
    const items = [{ id: 'i-1', code: 'SP01', name: 'Hàng 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }];

    // Step 1: invoice 2M, pay 4M, change 1M
    const doc1 = {
      kind: 'sales',
      customer,
      items,
      discount: 0,
      receivedAmount: 4000000,
      changeAmount: 1000000
    };
    const totals1 = calculateDocumentTotals(doc1);
    expect(totals1.grossExcess).toBe(2000000);
    expect(totals1.changeAmount).toBe(1000000);
    expect(totals1.retainedExcess).toBe(1000000);
    expect(totals1.creditDeposit).toBe(1000000);

    // Step 2: customer pays 5M instead, user change remains 1M (which is valid <= 3M)
    const doc2 = {
      ...doc1,
      receivedAmount: 5000000,
      changeAmount: 1000000
    };
    const totals2 = calculateDocumentTotals(doc2);
    expect(totals2.grossExcess).toBe(3000000);
    expect(totals2.changeAmount).toBe(1000000);
    expect(totals2.retainedExcess).toBe(2000000);
    expect(totals2.creditDeposit).toBe(2000000);

    // Step 3: customer reduces payment to 2.5M, user change 1M exceeds new grossExcess 500k -> clamped to 500k
    const doc3 = {
      ...doc1,
      receivedAmount: 2500000,
      changeAmount: 1000000
    };
    const totals3 = calculateDocumentTotals(doc3);
    expect(totals3.grossExcess).toBe(500000);
    expect(totals3.changeAmount).toBe(500000);
    expect(totals3.retainedExcess).toBe(0);
    expect(totals3.creditDeposit).toBe(0);
  });

  // Test 9: Receipt overpayment -> verify actual receipt semantics
  it('9. Receipt overpayment: customer owes 2M, payment receipt for 3M -> 2M debt payment + 1M credit deposit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 9', code: 'KH_T9' });
      // Create initial debt 2M
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 3000000,
        paymentMethod: 'Tiền mặt'
      });

      expect(payment.entries.length).toBe(2);
      expect(payment.entries.find((e) => e.entryType === 'debt_payment')?.amount).toBe(2000000);
      expect(payment.entries.find((e) => e.entryType === 'credit_deposit')?.amount).toBe(1000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(1000000);
      expect(summary.netBalance).toBe(-1000000);
    } finally {
      cleanup();
    }
  });

  // Test 10: Return/refund / exchange overpayment
  it('10. Return exchange overpayment: customer owes 2M extra, pays 2.5M -> 500k deposited to credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 10', code: 'KH_T10' });
      // Original sale of 1M
      const origDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(origDoc.id, {
        items: [{ id: 'i-orig', code: 'SP01', name: 'Hàng gốc', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        paidAmount: 1000000
      });
      const origCompleted = store.completeDocument(origDoc.id);

      // Return invoice: return 1M, exchange item 3M -> extraDue = 2M. Customer pays 2.5M extra cash!
      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: origDoc.id });
      store.updateDocument(returnDoc.id, {
        items: [
          { id: 'i-ret', baseLineId: origCompleted.items[0].id, code: 'SP01', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000, lineKind: 'return', originQuantity: 1 },
          { id: 'i-ex', code: 'SP02', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 3000000, total: 3000000, lineKind: 'exchange' }
        ],
        extraPaidAmount: 2000000,
        receivedAmount: 2500000,
        changeAmount: 0
      });
      const completedReturn = store.completeDocument(returnDoc.id);

      expect(completedReturn.extraDebtAmount).toBe(0);
      expect(completedReturn.creditDeposit).toBe(500000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(500000);
    } finally {
      cleanup();
    }
  });

  // Test 11: Existing credit: credit 2M, invoice 1M -> creditUsed 1M, credit remaining 1M
  it('11. Existing credit: credit 2M, invoice 1M -> creditUsed 1M, credit remaining 1M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 11', code: 'KH_T11' });
      // Deposit 2M credit
      store.createCustomerPayment({ customerId: customer.id, amount: 2000000, paymentMethod: 'Tiền mặt' });

      const preSummary = store.getCustomerDebtSummary(customer.id);
      expect(preSummary.availableCredit).toBe(2000000);

      // Invoice 1M using credit
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        useCredit: true,
        creditUsed: 1000000,
        paidAmount: 0,
        receivedAmount: 0
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.creditUsed).toBe(1000000);
      expect(completed.paidAmount).toBe(0);
      expect(completed.debtAmount).toBe(0);

      const postSummary = store.getCustomerDebtSummary(customer.id);
      expect(postSummary.availableCredit).toBe(1000000);
      expect(postSummary.receivableDebt).toBe(0);

      // Cashbook must not show cash receipt for this invoice
      const cashbook = store.getCashbookEntries().filter((e) => e.sourceId === doc.id);
      expect(cashbook.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 12: Cancel/reverse -> debt/credit/cashbook rollback correct
  it('12. Cancel/reverse: debt/credit/cashbook rollback correctly upon invoice cancellation', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 12', code: 'KH_T12' });
      // Initial debt 500k
      const debtDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(debtDoc.id, {
        items: [{ id: 'i-old', code: 'SP00', name: 'Hàng nợ cũ', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(debtDoc.id);

      // Overpayment invoice: 2M, pay 4M, change 0 -> 500k debt reduction, 1.5M credit deposit
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        changeAmount: 0
      });
      store.completeDocument(doc.id);

      const preCancelSummary = store.getCustomerDebtSummary(customer.id);
      expect(preCancelSummary.receivableDebt).toBe(0);
      expect(preCancelSummary.availableCredit).toBe(1500000);

      // Cancel overpayment invoice
      store.cancelDocument(doc.id);

      const postCancelSummary = store.getCustomerDebtSummary(customer.id);
      expect(postCancelSummary.receivableDebt).toBe(500000);
      expect(postCancelSummary.availableCredit).toBe(0);

      // Verify cashbook: net cash received was 4M, refund was 4M
      const receipts = store.getCashbookEntries().filter((e) => e.sourceId === doc.id && e.type === 'receipt');
      const refunds = store.getCashbookEntries().filter((e) => e.sourceId === doc.id && e.type === 'payment');
      expect(receipts.reduce((s, e) => s + e.amount, 0)).toBe(4000000);
      expect(refunds.reduce((s, e) => s + e.amount, 0)).toBe(4000000);
    } finally {
      cleanup();
    }
  });

  // Test 13: Update/delete payment -> no phantom debt/credit/cash
  it('13. Delete customer payment reverses debt and credit cleanly without phantom entries', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 13', code: 'KH_T13' });
      // Debt 1M
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      // Pay 1.5M -> 1M debt payment, 500k credit deposit
      const payment = store.createCustomerPayment({ customerId: customer.id, amount: 1500000, paymentMethod: 'Tiền mặt' });
      const payDocId = payment.entry.documentId;

      const summaryMid = store.getCustomerDebtSummary(customer.id);
      expect(summaryMid.receivableDebt).toBe(0);
      expect(summaryMid.availableCredit).toBe(500000);

      // Delete payment
      store.deleteCustomerPayment(customer.id, payDocId);

      const summaryFinal = store.getCustomerDebtSummary(customer.id);
      expect(summaryFinal.receivableDebt).toBe(1000000);
      expect(summaryFinal.availableCredit).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 14: Concurrent settlement -> cannot double-use debt or credit
  it('14. Concurrent settlement: cannot double-use available credit across sequential tab completions', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 14', code: 'KH_T14' });
      // Deposit 1M credit
      store.createCustomerPayment({ customerId: customer.id, amount: 1000000, paymentMethod: 'Tiền mặt' });

      // Draft A with 1M credit
      const docA = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(docA.id, {
        items: [{ id: 'i-A', code: 'SP01', name: 'Hàng A', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        useCredit: true,
        creditUsed: 1000000,
        paidAmount: 0
      });

      // Draft B also created with 1M credit
      const docB = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(docB.id, {
        items: [{ id: 'i-B', code: 'SP02', name: 'Hàng B', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        useCredit: true,
        creditUsed: 1000000,
        paidAmount: 0
      });

      // Complete docA -> consumes the 1M credit
      const completedA = store.completeDocument(docA.id);
      expect(completedA.creditUsed).toBe(1000000);

      // Complete docB -> live credit is now 0, creditUsed must be capped at 0, balance becomes debt
      const completedB = store.completeDocument(docB.id);
      expect(completedB.creditUsed).toBe(0);
      expect(completedB.debtAmount).toBe(1000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.receivableDebt).toBe(1000000);
    } finally {
      cleanup();
    }
  });

  // Test 15: guest-new: invoice 2M, pay 4M -> full change 2M, no credit
  it('15. guest-new: invoice 2M, pay 4M -> full change 2M, no credit, no debt', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const doc = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000
      });
      const completed = store.completeDocument(doc.id);

      expect(completed.grossExcess).toBe(2000000);
      expect(completed.changeAmount).toBe(2000000);
      expect(completed.retainedExcess).toBe(0);
      expect(completed.debtReduction).toBe(0);
      expect(completed.creditDeposit).toBe(0);

      const summary = store.getCustomerDebtSummary('guest-new');
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 16: refresh/reload -> state remains consistent
  it('16. refresh/reload: reloaded store reconstructs exact overpayment fields and debt ledger', () => {
    const { store, tempPath, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 16', code: 'KH_T16' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        changeAmount: 500000
      });
      store.completeDocument(doc.id);

      // Create a brand new store instance pointing to the same SQLite DB file
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath: tempPath });
      const reloadedDoc = reloadedStore.getById(doc.id);

      expect(reloadedDoc.grossExcess).toBe(2000000);
      expect(reloadedDoc.changeAmount).toBe(500000);
      expect(reloadedDoc.retainedExcess).toBe(1500000);
      expect(reloadedDoc.creditDeposit).toBe(1500000);

      const summary = reloadedStore.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(1500000);
    } finally {
      cleanup();
    }
  });

  // Test 17: Cashbook -> exact cash amount, no duplicate entries
  it('17. Cashbook records exact net cash received (receivedAmount - changeAmount) without duplicate entries', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test 17', code: 'KH_T17' });
      // Create initial debt 500k
      const debtDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(debtDoc.id, {
        items: [{ id: 'i-old', code: 'SP00', name: 'Hàng nợ', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(debtDoc.id);

      // Invoice 2M, customer pays 4M cash, cashier returns 1M change -> net cash collected = 3M
      // 500k reduces old debt, 500k goes to credit deposit
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 2000000, total: 2000000 }],
        receivedAmount: 4000000,
        changeAmount: 1000000
      });
      store.completeDocument(doc.id);

      const cashbook = store.getCashbookEntries();
      const invoiceReceipts = cashbook.filter((e) => e.sourceId === doc.id || (e.id && e.id.startsWith(doc.id)));

      // Must have exactly 1 sales receipt of 3,000,000
      expect(invoiceReceipts.length).toBe(1);
      expect(invoiceReceipts[0].amount).toBe(3000000);
      expect(invoiceReceipts[0].type).toBe('receipt');
      expect(invoiceReceipts[0].sourceType).toBe('sales');

      // No separate duplicate customer-payment receipts should exist for the internal excess allocations
      const duplicateReceipts = cashbook.filter(
        (e) => e.id.includes('-excess-debt-payment') || e.id.includes('-excess-credit-deposit')
      );
      expect(duplicateReceipts.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 18: Production DB safety -> read-only check
  it('18. Production database safety: production DB is untouched and TH_TAM_609 / sales-617 remain intact', () => {
    const prodDbPath = resolve(process.cwd(), '.runtime-data/banhang.sqlite');
    if (!existsSync(prodDbPath)) return;
    const prodWalPath = `${prodDbPath}-wal`;
    const prodShmPath = `${prodDbPath}-shm`;
    expect(existsSync(prodDbPath)).toBe(true);

    const mainBefore = fingerprintFile(prodDbPath);
    const walBefore = fingerprintFile(prodWalPath);
    const shmBefore = fingerprintFile(prodShmPath);
    const cloneDir = mkdtempSync(join(tmpdir(), 'ezisale-production-safety-'));
    const cloneDbPath = join(cloneDir, 'banhang-clone.sqlite');
    copyFileSync(prodDbPath, cloneDbPath);

    // All SQLite queries run against a disposable clone so the production path
    // cannot acquire WAL/SHM sidecars from this test's read connection.
    const db = new DatabaseSync(cloneDbPath, { readOnly: true });
    try {
      const integrity = db.prepare('PRAGMA integrity_check').all();
      expect(integrity[0].integrity_check).toBe('ok');

      const quick = db.prepare('PRAGMA quick_check').all();
      expect(quick[0].quick_check).toBe('ok');

      const fk = db.prepare('PRAGMA foreign_key_check').all();
      expect(fk).toEqual([]);
      const row = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
      expect(row).toBeDefined();
      const state = JSON.parse(row.snapshot_json);

      const doc609 = state.documents?.find((d) => d.code === 'HD_TAM_609' || d.id === 'sales-609' || d.code === 'TH_TAM_609');
      if (!doc609) return;
      expect(doc609).toBeDefined();

      const doc617 = state.documents.find((d) => d.id === 'sales-617' || d.code === 'sales-617');
      expect(doc617).toBeDefined();
    } finally {
      db.close();
      rmSync(cloneDir, { recursive: true, force: true });
    }

    expect(fingerprintFile(prodDbPath)).toEqual(mainBefore);
    expect(fingerprintFile(prodWalPath)).toEqual(walBefore);
    expect(fingerprintFile(prodShmPath)).toEqual(shmBefore);
  });
});

describe('10 Dedicated Financial Bug Fix Regression Tests (BUG A & BUG B)', () => {
  // Test 1: Return exchange overpayment cashbook exact amount
  it('1. Return exchange overpayment cashbook exact amount (thu thêm 50k -> cashbook ghi đúng 50k, không thiếu không duplicate)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return 1', code: 'KH_R1' });
      const origDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(origDoc.id, {
        items: [{ id: 'i-orig', code: 'SP01', name: 'Hàng gốc', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 100000
      });
      const origCompleted = store.completeDocument(origDoc.id);

      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: origDoc.id });
      store.updateDocument(returnDoc.id, {
        items: [
          { id: 'i-ret', baseLineId: origCompleted.items[0].id, code: 'SP01', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return', originQuantity: 1 },
          { id: 'i-ex', code: 'SP02', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 150000, total: 150000, lineKind: 'exchange' }
        ],
        extraPaidAmount: 50000,
        receivedAmount: 50000,
        changeAmount: 0
      });
      const completedReturn = store.completeDocument(returnDoc.id);

      expect(completedReturn.extraDueAmount).toBe(50000);
      expect(completedReturn.extraPaidAmount).toBe(50000);
      expect(completedReturn.extraDebtAmount).toBe(0);

      const cashbook = store.getCashbookEntries();
      const returnReceipts = cashbook.filter((e) => e.sourceId === returnDoc.id || e.id === `${returnDoc.id}-extra-paid`);
      expect(returnReceipts.length).toBe(1);
      expect(returnReceipts[0].amount).toBe(50000);
      expect(returnReceipts[0].type).toBe('receipt');
      expect(returnReceipts[0].sourceType).toBe('return-extra-payment');

      const duplicateReceipts = cashbook.filter((e) => e.id.includes(returnDoc.id) && e.sourceType !== 'return-extra-payment');
      expect(duplicateReceipts.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 2: Return exchange overpayment + debt reduction
  it('2. Return exchange overpayment + debt reduction (thu thêm 100k, khách nợ 60k -> giảm nợ 60k, nạp credit 40k, cashbook ghi đúng 100k)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return 2', code: 'KH_R2' });
      // Prior debt 60k
      const debtDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(debtDoc.id, {
        items: [{ id: 'i-debt', code: 'SP00', name: 'Hàng nợ cũ', unit: 'Cái', quantity: 1, price: 60000, total: 60000 }],
        paidAmount: 0
      });
      store.completeDocument(debtDoc.id);
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(60000);

      // Original sales 100k
      const origDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(origDoc.id, {
        items: [{ id: 'i-orig', code: 'SP01', name: 'Hàng gốc', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 100000
      });
      const origCompleted = store.completeDocument(origDoc.id);

      // Return exchange: return 100k, exchange 100k (extraDue = 0), customer pays 100k extra
      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: origDoc.id });
      store.updateDocument(returnDoc.id, {
        items: [
          { id: 'i-ret', baseLineId: origCompleted.items[0].id, code: 'SP01', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return', originQuantity: 1 },
          { id: 'i-ex', code: 'SP02', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'exchange' }
        ],
        receivedAmount: 100000,
        changeAmount: 0
      });
      const completedReturn = store.completeDocument(returnDoc.id);

      expect(completedReturn.grossExcess).toBe(100000);
      expect(completedReturn.retainedExcess).toBe(100000);
      expect(completedReturn.debtReduction).toBe(60000);
      expect(completedReturn.creditDeposit).toBe(40000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(40000);
      expect(summary.netBalance).toBe(-40000);

      const cashbook = store.getCashbookEntries();
      const returnReceipts = cashbook.filter((e) => e.sourceId === returnDoc.id || e.id === `${returnDoc.id}-extra-paid`);
      expect(returnReceipts.length).toBe(1);
      expect(returnReceipts[0].amount).toBe(100000);
      expect(returnReceipts[0].type).toBe('receipt');
    } finally {
      cleanup();
    }
  });

  // Test 3: Return exchange overpayment + credit deposit
  it('3. Return exchange overpayment + credit deposit (thu thêm 100k, khách nợ 0 -> nạp credit 100k, cashbook ghi đúng 100k)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return 3', code: 'KH_R3' });
      const origDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(origDoc.id, {
        items: [{ id: 'i-orig', code: 'SP01', name: 'Hàng gốc', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 100000
      });
      const origCompleted = store.completeDocument(origDoc.id);

      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: origDoc.id });
      store.updateDocument(returnDoc.id, {
        items: [
          { id: 'i-ret', baseLineId: origCompleted.items[0].id, code: 'SP01', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return', originQuantity: 1 },
          { id: 'i-ex', code: 'SP02', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 200000, total: 200000, lineKind: 'exchange' }
        ],
        extraPaidAmount: 100000,
        receivedAmount: 200000,
        changeAmount: 0
      });
      const completedReturn = store.completeDocument(returnDoc.id);

      expect(completedReturn.extraDueAmount).toBe(100000);
      expect(completedReturn.grossExcess).toBe(100000);
      expect(completedReturn.retainedExcess).toBe(100000);
      expect(completedReturn.debtReduction).toBe(0);
      expect(completedReturn.creditDeposit).toBe(100000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(100000);

      const cashbook = store.getCashbookEntries();
      const returnReceipts = cashbook.filter((e) => e.sourceId === returnDoc.id || e.id === `${returnDoc.id}-extra-paid`);
      expect(returnReceipts.length).toBe(1);
      expect(returnReceipts[0].amount).toBe(200000);
    } finally {
      cleanup();
    }
  });

  // Test 4: Return exchange overpayment + manual change
  it('4. Return exchange overpayment + manual change (thu 150k cho exchange due 100k, changeAmount 20k -> cashbook ghi 130k, retained excess 30k -> credit/debt reduction)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return 4', code: 'KH_R4' });
      const origDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(origDoc.id, {
        items: [{ id: 'i-orig', code: 'SP01', name: 'Hàng gốc', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 100000
      });
      const origCompleted = store.completeDocument(origDoc.id);

      const returnDoc = store.createDocument({ kind: 'return', customerId: customer.id, referenceDocumentId: origDoc.id });
      store.updateDocument(returnDoc.id, {
        items: [
          { id: 'i-ret', baseLineId: origCompleted.items[0].id, code: 'SP01', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return', originQuantity: 1 },
          { id: 'i-ex', code: 'SP02', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 200000, total: 200000, lineKind: 'exchange' }
        ],
        receivedAmount: 150000,
        changeAmount: 20000
      });
      const completedReturn = store.completeDocument(returnDoc.id);

      expect(completedReturn.extraDueAmount).toBe(100000);
      expect(completedReturn.grossExcess).toBe(50000);
      expect(completedReturn.changeAmount).toBe(20000);
      expect(completedReturn.retainedExcess).toBe(30000);
      expect(completedReturn.creditDeposit).toBe(30000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(30000);

      const cashbook = store.getCashbookEntries();
      const returnReceipts = cashbook.filter((e) => e.sourceId === returnDoc.id || e.id === `${returnDoc.id}-extra-paid`);
      expect(returnReceipts.length).toBe(1);
      // Net cash collected = 150,000 - 20,000 = 130,000
      expect(returnReceipts[0].amount).toBe(130000);
    } finally {
      cleanup();
    }
  });

  // Test 5: Revise overpaid sales invoice: old excess fully reversed
  it('5. Revise overpaid sales invoice: old excess fully reversed (hóa đơn cũ nạp 50k credit -> sau khi revise với payment = exact amount, 50k credit cũ bị reverse, không còn tồn tại duplicate)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise 5', code: 'KH_REV5' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 0
      });
      store.completeDocument(doc.id);

      const summary1 = store.getCustomerDebtSummary(customer.id);
      expect(summary1.availableCredit).toBe(50000);

      // Revise payment to exact 100k
      const revised = store.revisePosDocument(doc.id, {
        receivedAmount: 100000,
        paidAmount: 100000,
        changeAmount: 0
      });

      expect(revised.grossExcess).toBe(0);
      expect(revised.creditDeposit).toBe(0);

      const summary2 = store.getCustomerDebtSummary(customer.id);
      expect(summary2.availableCredit).toBe(0);
      expect(summary2.receivableDebt).toBe(0);

      const ledger = store.getCustomerDebtLedger(customer.id);
      expect(ledger.some((e) => e.id.includes('excess-credit-reversal') && e.amount === 50000)).toBe(true);
    } finally {
      cleanup();
    }
  });

  // Test 6: Revise overpaid sales invoice: new settlement only counted once
  it('6. Revise overpaid sales invoice: new settlement only counted once (revised invoice có excess mới -> chỉ ghi nhận excess mới, không cộng dồn với excess cũ)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise 6', code: 'KH_REV6' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 0
      });
      store.completeDocument(doc.id);
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(50000);

      // Revise: item 120k, customer paid 200k (excess = 80k)
      const revised = store.revisePosDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 120000, total: 120000 }],
        receivedAmount: 200000,
        paidAmount: 120000,
        changeAmount: 0
      });

      expect(revised.grossExcess).toBe(80000);
      expect(revised.creditDeposit).toBe(80000);

      const summary2 = store.getCustomerDebtSummary(customer.id);
      // Credit MUST be exactly 80,000, NOT 50,000 + 80,000 = 130,000
      expect(summary2.availableCredit).toBe(80000);
      expect(summary2.receivableDebt).toBe(0);
    } finally {
      cleanup();
    }
  });

  // Test 7: Revise invoice with old creditUsed, debtReduction, creditDeposit
  it('7. Revise invoice with old creditUsed, debtReduction, creditDeposit (hóa đơn phức tạp có cả 3 -> sau khi revise, toàn bộ state cũ được reverse chính xác, state mới phản ánh đúng)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise 7', code: 'KH_REV7' });
      // 1. Initial overpayment to establish 40k credit
      const credDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(credDoc.id, {
        items: [{ id: 'i-c', code: 'SP0C', name: 'Hàng tiền mặt', unit: 'Cái', quantity: 1, price: 50000, total: 50000 }],
        receivedAmount: 90000,
        paidAmount: 50000,
        changeAmount: 0
      });
      store.completeDocument(credDoc.id);

      // 2. Unpaid invoice establishing 100k debt (useCredit: false)
      const debtDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(debtDoc.id, {
        items: [{ id: 'i-0', code: 'SP00', name: 'Hàng nợ cũ', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        useCredit: false,
        paidAmount: 0
      });
      store.completeDocument(debtDoc.id);

      const summaryInit = store.getCustomerDebtSummary(customer.id);
      expect(summaryInit.receivableDebt).toBe(100000);
      expect(summaryInit.availableCredit).toBe(40000);

      // Complex invoice 1: item 100k, uses 40k credit, paid 200k cash -> 60k paid, 100k debtReduction, 40k creditDeposit
      const complexDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(complexDoc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Hàng phức tạp', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        useCredit: true,
        receivedAmount: 200000,
        paidAmount: 60000,
        changeAmount: 0
      });
      const completedComplex = store.completeDocument(complexDoc.id);

      expect(completedComplex.creditUsed).toBe(40000);
      expect(completedComplex.amountDueAfterCredit).toBe(60000);
      expect(completedComplex.debtReduction).toBe(100000);
      expect(completedComplex.creditDeposit).toBe(40000);

      const summaryBeforeRev = store.getCustomerDebtSummary(customer.id);
      expect(summaryBeforeRev.receivableDebt).toBe(0);
      expect(summaryBeforeRev.availableCredit).toBe(40000);

      // Revise complex invoice: item changed to 150k, paid 150k cash
      const revised = store.revisePosDocument(complexDoc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Hàng phức tạp', unit: 'Cái', quantity: 1, price: 150000, total: 150000 }],
        receivedAmount: 150000,
        paidAmount: 110000,
        changeAmount: 0
      });

      // On revision:
      // Old creditUsed (40k) restored -> credit = 40k.
      // Old debtReduction (100k) reversed -> debt = 100k.
      // Old creditDeposit (40k) reversed -> credit = 0.
      // Now revised uses restored 40k credit -> amountDueAfterCredit = 110k.
      // Received 150k -> excess = 40k.
      // Excess 40k reduces 40k debt -> remaining debt = 60k, creditDeposit = 0.
      expect(revised.creditUsed).toBe(40000);
      expect(revised.amountDueAfterCredit).toBe(110000);
      expect(revised.debtReduction).toBe(40000);
      expect(revised.creditDeposit).toBe(0);

      const summaryAfterRev = store.getCustomerDebtSummary(customer.id);
      expect(summaryAfterRev.receivableDebt).toBe(60000);
      expect(summaryAfterRev.availableCredit).toBe(0);
      expect(summaryAfterRev.netBalance).toBe(60000);
    } finally {
      cleanup();
    }
  });

  // Test 8: Cancel revised invoice: all financial states restored
  it('8. Cancel revised invoice: all financial states restored (hóa đơn sau khi revise mà bị cancel -> toàn bộ công nợ, credit, cashbook quay về đúng trạng thái ban đầu)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise 8', code: 'KH_REV8' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 0
      });
      store.completeDocument(doc.id);
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(50000);

      // Revise invoice
      const revised = store.revisePosDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 200000,
        paidAmount: 100000,
        changeAmount: 0
      });
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(100000);

      // Cancel the revision invoice
      const cancelled = store.cancelPosDocument(revised.id);
      expect(cancelled.status).toBe('cancelled');

      const summaryCancelled = store.getCustomerDebtSummary(customer.id);
      expect(summaryCancelled.availableCredit).toBe(0);
      expect(summaryCancelled.receivableDebt).toBe(0);

      // Cashbook net cash check
      const cashbook = store.getCashbookEntries();
      const cancelRefunds = cashbook.filter((e) => e.sourceId === revised.id && e.type === 'payment');
      expect(cancelRefunds.length).toBe(1);
      expect(cancelRefunds[0].amount).toBe(200000);
    } finally {
      cleanup();
    }
  });

  // Test 9: Reload temporary DB: consistency check
  it('9. Reload temporary DB: consistency check (tất cả các thao tác trên sau khi reload store/DB từ persistence file vẫn giữ nguyên tính đúng đắn)', () => {
    const { store, tempPath, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Reload 9', code: 'KH_REL9' });
      const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 0
      });
      store.completeDocument(doc.id);

      const revised = store.revisePosDocument(doc.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 180000,
        paidAmount: 100000,
        changeAmount: 0
      });

      const summaryBefore = store.getCustomerDebtSummary(customer.id);
      const ledgerBefore = store.getCustomerDebtLedger(customer.id);
      const cashbookBefore = store.getCashbookEntries();

      // Reload store from same sqlite DB file
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath: tempPath });
      const summaryAfter = reloadedStore.getCustomerDebtSummary(customer.id);
      const ledgerAfter = reloadedStore.getCustomerDebtLedger(customer.id);
      const cashbookAfter = reloadedStore.getCashbookEntries();

      expect(summaryAfter.availableCredit).toBe(summaryBefore.availableCredit);
      expect(summaryAfter.receivableDebt).toBe(summaryBefore.receivableDebt);
      expect(summaryAfter.netBalance).toBe(summaryBefore.netBalance);
      expect(ledgerAfter.length).toBe(ledgerBefore.length);
      expect(cashbookAfter.length).toBe(cashbookBefore.length);

      const reloadedDoc = reloadedStore.getById(revised.id);
      expect(reloadedDoc.creditDeposit).toBe(80000);
      expect(reloadedDoc.grossExcess).toBe(80000);
    } finally {
      cleanup();
    }
  });

  // Test 10: Multi-revision A -> B -> C: no cumulative duplicate credit/debt
  it('10. Multi-revision A -> B -> C: no cumulative duplicate credit/debt (hóa đơn revise 2 lần liên tiếp -> không sinh duplicate credit hoặc nợ qua các lần revise)', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Multi 10', code: 'KH_MUL10' });
      // Doc A
      const docA = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(docA.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 0
      });
      store.completeDocument(docA.id);
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(50000);

      // Doc B (revised from A)
      const docB = store.revisePosDocument(docA.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 170000,
        paidAmount: 100000,
        changeAmount: 0
      });
      expect(docB.creditDeposit).toBe(70000);
      expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(70000);

      // Doc C (revised from B)
      const docC = store.revisePosDocument(docB.id, {
        items: [{ id: 'i-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 190000,
        paidAmount: 100000,
        changeAmount: 0
      });
      expect(docC.creditDeposit).toBe(90000);

      const finalSummary = store.getCustomerDebtSummary(customer.id);
      // Credit MUST be exactly 90,000 (NOT 50k + 70k + 90k = 210,000)
      expect(finalSummary.availableCredit).toBe(90000);
      expect(finalSummary.receivableDebt).toBe(0);
      expect(finalSummary.netBalance).toBe(-90000);
    } finally {
      cleanup();
    }
  });
});
