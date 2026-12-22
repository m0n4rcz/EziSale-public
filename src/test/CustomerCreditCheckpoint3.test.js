import { resolve } from 'node:path';
import { existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

function createIsolatedTempStore() {
  const tmpDir = resolve(process.cwd(), '.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_test_cp3_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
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

describe('Customer Credit Checkpoint 3: Invoice Credit Settlement', () => {
  it('1. Case A: Customer has 50M credit, invoice 20M -> creditUsed=20M, paidAmount=0, debtAmount=0, availableCredit=30M, no sales_debt, no cashbook receipt', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng A', code: 'KH_A' });

      // Customer deposits 50M credit
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000000,
        paymentMethod: 'Tiền mặt',
        note: 'Đặt cọc / thanh toán dư 50M'
      });

      const preSummary = store.getCustomerDebtSummary(customer.id);
      expect(preSummary.availableCredit).toBe(50000000);
      expect(preSummary.receivableDebt).toBe(0);
      expect(preSummary.netBalance).toBe(-50000000);

      const cashbookBefore = store.getCashbookEntries();
      const salesReceiptsBefore = cashbookBefore.filter((e) => e.sourceType === 'sales');

      // Create new sales invoice 20M
      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 20000000, total: 20000000 }]
      });

      const completed = store.completeDocument(draft.id);

      // Verify completed document fields
      expect(completed.creditUsed).toBe(20000000);
      expect(completed.amountDueAfterCredit).toBe(0);
      expect(completed.paidAmount).toBe(0);
      expect(completed.debtAmount).toBe(0);
      expect(completed.previousBalance).toBe(0);
      expect(completed.debtAfter).toBe(0);
      expect(completed.creditAfter).toBe(30000000);
      expect(completed.netBalanceAfter).toBe(-30000000);

      // Verify debt ledger: credit_offset exists, NO sales_debt
      const ledger = store.getCustomerDebtLedger(customer.id);
      const creditOffsetEntry = ledger.find((e) => e.documentId === completed.id && e.entryType === 'credit_offset');
      expect(creditOffsetEntry).toBeDefined();
      expect(creditOffsetEntry.amount).toBe(20000000);
      expect(creditOffsetEntry.direction).toBe('decrease');

      const salesDebtEntry = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_debt');
      expect(salesDebtEntry).toBeUndefined();

      // Verify no cashbook receipt for creditUsed
      const cashbookAfter = store.getCashbookEntries();
      const salesReceiptsAfter = cashbookAfter.filter((e) => e.sourceType === 'sales');
      expect(salesReceiptsAfter.length).toBe(salesReceiptsBefore.length);

      // Verify post-completion customer summary & model projection
      const postSummary = store.getCustomerDebtSummary(customer.id);
      expect(postSummary.availableCredit).toBe(30000000);
      expect(postSummary.receivableDebt).toBe(0);
      expect(postSummary.netBalance).toBe(-30000000);

      const customerModel = store.getCustomerById(customer.id);
      expect(customerModel.credit).toBe(30000000);
      expect(customerModel.debt).toBe(0);
      expect(customerModel.netBalance).toBe(-30000000);
    } finally {
      cleanup();
    }
  });

  it('2. Case B: Customer has 30M credit, invoice 40M -> creditUsed=30M, amountDueAfterCredit=10M, paidAmount=0, debtAmount=10M, availableCredit=0, receivableDebt=10M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng B', code: 'KH_B' });

      // Setup 30M available credit
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 30000000,
        paymentMethod: 'Chuyển khoản'
      });

      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-2', code: 'SP02', name: 'Sản phẩm 2', unit: 'Bộ', quantity: 2, price: 20000000, total: 40000000 }]
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(30000000);
      expect(completed.amountDueAfterCredit).toBe(10000000);
      expect(completed.paidAmount).toBe(0);
      expect(completed.debtAmount).toBe(10000000);
      expect(completed.debtAfter).toBe(10000000);
      expect(completed.creditAfter).toBe(0);
      expect(completed.netBalanceAfter).toBe(10000000);

      // Ledger: credit_offset = 30M, sales_debt = 10M
      const ledger = store.getCustomerDebtLedger(customer.id);
      const creditOffset = ledger.find((e) => e.documentId === completed.id && e.entryType === 'credit_offset');
      const salesDebt = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_debt');

      expect(creditOffset).toBeDefined();
      expect(creditOffset.amount).toBe(30000000);
      expect(salesDebt).toBeDefined();
      expect(salesDebt.amount).toBe(10000000);

      // No cashbook receipt because paidAmount = 0
      const cashbook = store.getCashbookEntries();
      const invoiceReceipt = cashbook.find((e) => e.sourceId === completed.id && e.sourceType === 'sales');
      expect(invoiceReceipt).toBeUndefined();

      // Customer summary
      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.receivableDebt).toBe(10000000);
      expect(summary.netBalance).toBe(10000000);

      const customerModel = store.getCustomerById(customer.id);
      expect(customerModel.credit).toBe(0);
      expect(customerModel.debt).toBe(10000000);
      expect(customerModel.netBalance).toBe(10000000);
    } finally {
      cleanup();
    }
  });

  it('3. Case C: Customer has 50M credit, invoice 20M, opt-out (useCredit = false), customer pays 20M cash -> creditUsed=0, credit remains 50M, cashbook +20M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng C', code: 'KH_C' });

      // Customer has 50M credit
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000000,
        paymentMethod: 'Tiền mặt'
      });

      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-3', code: 'SP03', name: 'Sản phẩm 3', unit: 'Cái', quantity: 1, price: 20000000, total: 20000000 }],
        useCredit: false,
        paidAmount: 20000000
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(0);
      expect(completed.amountDueAfterCredit).toBe(20000000);
      expect(completed.paidAmount).toBe(20000000);
      expect(completed.debtAmount).toBe(0);

      // Ledger: NO credit_offset, NO sales_debt, only sales_payment
      const ledger = store.getCustomerDebtLedger(customer.id);
      const creditOffset = ledger.find((e) => e.documentId === completed.id && e.entryType === 'credit_offset');
      const salesDebt = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_debt');
      expect(creditOffset).toBeUndefined();
      expect(salesDebt).toBeUndefined();

      // Cashbook receives +20M from the sales payment
      const cashbook = store.getCashbookEntries();
      const invoiceReceipt = cashbook.find((e) => e.sourceId === completed.id && e.sourceType === 'sales');
      expect(invoiceReceipt).toBeDefined();
      expect(invoiceReceipt.amount).toBe(20000000);

      // Customer availableCredit remains 50M
      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(50000000);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.netBalance).toBe(-50000000);

      const customerModel = store.getCustomerById(customer.id);
      expect(customerModel.credit).toBe(50000000);
      expect(customerModel.debt).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('4. Case D: Partial credit (30M) + partial cash payment (15M) on 50M invoice -> creditUsed=30M, paidAmount=15M, debtAmount=5M', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng D', code: 'KH_D' });

      store.createCustomerPayment({
        customerId: customer.id,
        amount: 30000000,
        paymentMethod: 'Tiền mặt'
      });

      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-4', code: 'SP04', name: 'Sản phẩm 4', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 15000000
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(30000000);
      expect(completed.amountDueAfterCredit).toBe(20000000);
      expect(completed.paidAmount).toBe(15000000);
      expect(completed.debtAmount).toBe(5000000);

      // Ledger: credit_offset = 30M, sales_payment = 15M, sales_debt = 5M
      const ledger = store.getCustomerDebtLedger(customer.id);
      const creditOffset = ledger.find((e) => e.documentId === completed.id && e.entryType === 'credit_offset');
      const salesPayment = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_payment');
      const salesDebt = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_debt');

      expect(creditOffset?.amount).toBe(30000000);
      expect(salesPayment?.amount).toBe(15000000);
      expect(salesDebt?.amount).toBe(5000000);

      // Cashbook records only real cash: 15M
      const cashbook = store.getCashbookEntries();
      const invoiceReceipt = cashbook.find((e) => e.sourceId === completed.id && e.sourceType === 'sales');
      expect(invoiceReceipt?.amount).toBe(15000000);

      // Customer summary
      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.receivableDebt).toBe(5000000);
      expect(summary.netBalance).toBe(5000000);
    } finally {
      cleanup();
    }
  });

  it('5. Case E: Exact credit match: invoice 25M, credit 25M -> creditUsed=25M, debt=0, credit=0', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng E', code: 'KH_E' });

      store.createCustomerPayment({
        customerId: customer.id,
        amount: 25000000,
        paymentMethod: 'Tiền mặt'
      });

      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-5', code: 'SP05', name: 'Sản phẩm 5', unit: 'Cái', quantity: 1, price: 25000000, total: 25000000 }]
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(25000000);
      expect(completed.amountDueAfterCredit).toBe(0);
      expect(completed.debtAmount).toBe(0);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('6. Case F: Customer with 0 credit -> invoice 10M creates sales_debt if unpaid, no credit_offset', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng F', code: 'KH_F' });

      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-6', code: 'SP06', name: 'Sản phẩm 6', unit: 'Cái', quantity: 1, price: 10000000, total: 10000000 }],
        paidAmount: 0
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(0);
      expect(completed.amountDueAfterCredit).toBe(10000000);
      expect(completed.debtAmount).toBe(10000000);

      const ledger = store.getCustomerDebtLedger(customer.id);
      expect(ledger.some((e) => e.entryType === 'credit_offset')).toBe(false);
      expect(ledger.some((e) => e.entryType === 'sales_debt' && e.amount === 10000000)).toBe(true);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(10000000);
      expect(summary.availableCredit).toBe(0);
      expect(summary.netBalance).toBe(10000000);
    } finally {
      cleanup();
    }
  });

  it('7. Case G: Server live credit takes precedence over stale draft/tab requested credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng G', code: 'KH_G' });

      // Customer initially has 50M
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000000,
        paymentMethod: 'Tiền mặt'
      });

      // Draft 1 created when customer still had 50M credit, claims creditUsed = 50M
      const draft1 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft1.id, {
        items: [{ id: 'sp-7a', code: 'SP07A', name: 'Sản phẩm 7A', unit: 'Cái', quantity: 1, price: 20000000, total: 20000000 }],
        creditUsed: 50000000
      });

      // Meanwhile, another invoice completes first and consumes 40M!
      const concurrentDraft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(concurrentDraft.id, {
        items: [{ id: 'sp-7b', code: 'SP07B', name: 'Sản phẩm 7B', unit: 'Cái', quantity: 1, price: 40000000, total: 40000000 }]
      });
      store.completeDocument(concurrentDraft.id);

      // Now customer only has 10M credit remaining
      const midSummary = store.getCustomerDebtSummary(customer.id);
      expect(midSummary.availableCredit).toBe(10000000);

      // Now complete draft1 (which requested 50M)
      const completed1 = store.completeDocument(draft1.id);

      // Server must clamp creditUsed to live available credit (10M), NOT stale 50M!
      expect(completed1.creditUsed).toBe(10000000);
      expect(completed1.amountDueAfterCredit).toBe(10000000);
      expect(completed1.debtAmount).toBe(10000000);

      const finalSummary = store.getCustomerDebtSummary(customer.id);
      expect(finalSummary.availableCredit).toBe(0);
      expect(finalSummary.receivableDebt).toBe(10000000);
      expect(finalSummary.netBalance).toBe(10000000);
    } finally {
      cleanup();
    }
  });

  it('8. Case H: guest-new and KH_MOI can NEVER use credit or create credit_offset', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const guestDraft = store.createDocument({
        kind: 'sales',
        customerId: 'guest-new',
        creditUsed: 10000000,
        useCredit: true
      });
      store.updateDocument(guestDraft.id, {
        items: [{ id: 'sp-8', code: 'SP08', name: 'Sản phẩm 8', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 500000,
        creditUsed: 10000000,
        useCredit: true
      });

      const completed = store.completeDocument(guestDraft.id);

      expect(completed.creditUsed).toBe(0);
      expect(completed.debtAmount).toBe(0);

      const guestLedger = store.getCustomerDebtLedger('guest-new');
      expect(guestLedger.length).toBe(0);

      const guestSummary = store.getCustomerDebtSummary('guest-new');
      expect(guestSummary.availableCredit).toBe(0);
      expect(guestSummary.receivableDebt).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('9. Case I: Order deposit + Credit combo settlement', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng I', code: 'KH_I' });

      // Has 20M credit
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 20000000,
        paymentMethod: 'Tiền mặt'
      });

      // Invoice total: 50M, with 10M pre-existing order deposit
      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-9', code: 'SP09', name: 'Sản phẩm 9', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        orderDepositAmount: 10000000,
        paidAmount: 20000000
      });

      const completed = store.completeDocument(draft.id);

      // netTotal = 50M, orderDeposit = 10M -> amountDueAfterDeposit = 40M
      // creditUsed = 20M -> amountDueAfterCredit = 20M
      // paidAmount = 20M -> debtAmount = 0
      expect(completed.creditUsed).toBe(20000000);
      expect(completed.amountDueAfterCredit).toBe(20000000);
      expect(completed.paidAmount).toBe(20000000);
      expect(completed.debtAmount).toBe(0);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(0);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.netBalance).toBe(0);

      // Cashbook records only the 20M real cash
      const cashbook = store.getCashbookEntries();
      const invoiceReceipt = cashbook.find((e) => e.sourceId === completed.id && e.sourceType === 'sales');
      expect(invoiceReceipt?.amount).toBe(20000000);
    } finally {
      cleanup();
    }
  });

  it('10. Case J: Cash overpayment at checkout after credit offset defaults change to 0 and deposits excess to credit', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng J', code: 'KH_J' });

      // Has 10M credit
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 10000000,
        paymentMethod: 'Tiền mặt'
      });

      // Invoice 25M -> creditUsed = 10M -> amountDueAfterCredit = 15M
      // Customer hands 20M cash at POS counter, default change = 0 -> 5M credit deposit
      const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft.id, {
        items: [{ id: 'sp-10', code: 'SP10', name: 'Sản phẩm 10', unit: 'Cái', quantity: 1, price: 25000000, total: 25000000 }],
        receivedAmount: 20000000
      });

      const completed = store.completeDocument(draft.id);

      expect(completed.creditUsed).toBe(10000000);
      expect(completed.amountDueAfterCredit).toBe(15000000);
      expect(completed.paidAmount).toBe(15000000);
      expect(completed.changeAmount).toBe(0); // Default change = 0 for registered customer
      expect(completed.grossExcess).toBe(5000000);
      expect(completed.retainedExcess).toBe(5000000);
      expect(completed.creditDeposit).toBe(5000000);
      expect(completed.debtAmount).toBe(0);

      // Cashbook records real net cash collected: 20M
      const cashbook = store.getCashbookEntries();
      const invoiceReceipt = cashbook.find((e) => e.sourceId === completed.id && e.sourceType === 'sales');
      expect(invoiceReceipt?.amount).toBe(20000000);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.availableCredit).toBe(5000000);
      expect(summary.receivableDebt).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('11. Case K: Customer debt statement (sao kê) accounts for credit offsets and preserves running balance', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng K', code: 'KH_K' });

      // Step 1: Customer deposits 50M
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000000,
        paymentMethod: 'Tiền mặt'
      });

      // Step 2: Invoice 1 for 20M (100% paid by credit)
      const draft1 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft1.id, {
        items: [{ id: 'sp-k1', code: 'SPK1', name: 'Bàn ghế', unit: 'Bộ', quantity: 1, price: 20000000, total: 20000000 }]
      });
      const completed1 = store.completeDocument(draft1.id);

      // Step 3: Invoice 2 for 40M (30M credit + 10M debt)
      const draft2 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(draft2.id, {
        items: [{ id: 'sp-k2', code: 'SPK2', name: 'Tủ gỗ', unit: 'Cái', quantity: 1, price: 40000000, total: 40000000 }]
      });
      const completed2 = store.completeDocument(draft2.id);

      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      expect(statement).not.toBeNull();
      expect(statement.closingBalance).toBe(10000000);
      expect(statement.closingDebt).toBe(10000000);
      expect(statement.closingCredit).toBe(0);

      // Verify transactions exist for both invoices
      const txDocCodes = statement.transactions.map((t) => t.header.documentCode);
      expect(txDocCodes).toContain(completed1.code);
      expect(txDocCodes).toContain(completed2.code);
    } finally {
      cleanup();
    }
  });

  it('12. Case L: Full lifecycle persistence roundtrip across database reloads', () => {
    const { store, tempPath, cleanup } = createIsolatedTempStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Hàng L', code: 'KH_L' });

      // Step 1: Customer owes 50M
      const debtDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(debtDoc.id, {
        items: [{ id: 'sp-l1', code: 'SPL1', name: 'Hàng ban đầu', unit: 'Cái', quantity: 1, price: 50000000, total: 50000000 }],
        paidAmount: 0
      });
      store.completeDocument(debtDoc.id);

      // Step 2: Customer pays 100M -> splits to debt_payment 50M + credit_deposit 50M
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000000,
        paymentMethod: 'Tiền mặt'
      });

      // Step 3: Invoice 1: 20M -> creditUsed = 20M, remaining credit = 30M
      const inv1 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(inv1.id, {
        items: [{ id: 'sp-l2', code: 'SPL2', name: 'Hàng đợt 2', unit: 'Cái', quantity: 1, price: 20000000, total: 20000000 }]
      });
      store.completeDocument(inv1.id);

      // Step 4: Invoice 2: 40M -> creditUsed = 30M, debtAmount = 10M, remaining credit = 0
      const inv2 = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(inv2.id, {
        items: [{ id: 'sp-l3', code: 'SPL3', name: 'Hàng đợt 3', unit: 'Cái', quantity: 1, price: 40000000, total: 40000000 }]
      });
      store.completeDocument(inv2.id);

      // Reopen new store from the same SQLite file
      const reloadedStore = new PosDocumentsStore({
        runtimeFilePath: tempPath,
        seedDocuments: []
      });

      const reloadedSummary = reloadedStore.getCustomerDebtSummary(customer.id);
      expect(reloadedSummary.receivableDebt).toBe(10000000);
      expect(reloadedSummary.availableCredit).toBe(0);
      expect(reloadedSummary.netBalance).toBe(10000000);

      const reloadedCustomer = reloadedStore.getCustomerById(customer.id);
      expect(reloadedCustomer.debt).toBe(10000000);
      expect(reloadedCustomer.credit).toBe(0);
      expect(reloadedCustomer.netBalance).toBe(10000000);

      const reloadedInv1 = reloadedStore.getById(inv1.id);
      expect(reloadedInv1.creditUsed).toBe(20000000);
      expect(reloadedInv1.amountDueAfterCredit).toBe(0);
      expect(reloadedInv1.paidAmount).toBe(0);
      expect(reloadedInv1.debtAmount).toBe(0);

      const reloadedInv2 = reloadedStore.getById(inv2.id);
      expect(reloadedInv2.creditUsed).toBe(30000000);
      expect(reloadedInv2.amountDueAfterCredit).toBe(10000000);
      expect(reloadedInv2.paidAmount).toBe(0);
      expect(reloadedInv2.debtAmount).toBe(10000000);

      // Cashbook integrity check: only real cash (the 100M payment) exists as customer payment receipt
      const cashbook = reloadedStore.getCashbookEntries();
      const customerReceipts = cashbook.filter((e) => e.partnerId === customer.id);
      expect(customerReceipts.length).toBe(1);
      expect(customerReceipts[0].amount).toBe(100000000);
    } finally {
      cleanup();
    }
  });
});
