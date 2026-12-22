import { describe, it, expect } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildPosPrintPayload } from '../server/services/printPayloadService.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

function createIsolatedStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-chrono-test-'));
  const runtimeFilePath = join(dir, 'test-db.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath });
  return {
    store,
    dir,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    }
  };
}

describe('Chronological Debt Print Order Regression Test Suite', () => {
  it('1. User Benchmark: HD1 (09/10, 500k) -> HD2 (10/10, 1M) -> back-dated HD3 (09/10, 300k)', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách A', phone: '0912345678' });
      const product = store.createProduct({
        code: 'SP1',
        name: 'Sản phẩm 1',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Step 1: Create HD1 on 09/10 (500k, unpaid)
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      const hd1 = store.completeDocument(d1.id);

      // Step 2: Create HD2 on 10/10 (1.000k, unpaid)
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-10T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 10, price: 100000, total: 1000000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);

      // Step 3: Later, create HD3 on 09/10 (300k, unpaid)
      const d3 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T14:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 0
      });
      const hd3 = store.completeDocument(d3.id);

      // Verify Print Payload for HD1 (09/10): Nợ cũ 0đ, còn nợ 500.000đ
      const p1 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd1.id));
      expect(p1.summary.previousBalance).toBe(0);
      expect(p1.summary.grandTotal).toBe(500000);
      expect(p1.summary.remainingBalance).toBe(500000);

      // Verify Print Payload for HD3 (09/10): Nợ cũ 500.000đ, còn nợ 800.000đ
      const p3 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd3.id));
      expect(p3.summary.previousBalance).toBe(500000);
      expect(p3.summary.grandTotal).toBe(300000);
      expect(p3.summary.remainingBalance).toBe(800000);

      // Verify Print Payload for HD2 (10/10): Nợ cũ 800.000đ, còn nợ 1.800.000đ
      const p2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(p2.summary.previousBalance).toBe(800000);
      expect(p2.summary.grandTotal).toBe(1000000);
      expect(p2.summary.remainingBalance).toBe(1800000);

      // Verify Opening invoices via getPosDocumentById
      const opened1 = store.getPosDocumentById(hd1.id);
      expect(opened1.previousDebt).toBe(0);
      expect(opened1.debtAfter).toBe(500000);

      const opened3 = store.getPosDocumentById(hd3.id);
      expect(opened3.previousDebt).toBe(500000);
      expect(opened3.debtAfter).toBe(800000);

      const opened2 = store.getPosDocumentById(hd2.id);
      expect(opened2.previousDebt).toBe(800000);
      expect(opened2.debtAfter).toBe(1800000);

      // Verify Customer Debt Statement ordering matches chronological balances
      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      const txRows = statement.rows.filter((r) => r.rowKind === 'transaction');
      expect(txRows.length).toBe(3);
      expect(txRows[0].documentCode).toBe(hd1.code);
      expect(txRows[0].runningBalanceAfter).toBe(500000);
      expect(txRows[1].documentCode).toBe(hd3.code);
      expect(txRows[1].runningBalanceAfter).toBe(800000);
      expect(txRows[2].documentCode).toBe(hd2.code);
      expect(txRows[2].runningBalanceAfter).toBe(1800000);

      // Current customer total debt
      const customerDebt = store.getCustomerDebtSummary(customer.id);
      expect(customerDebt.receivableDebt).toBe(1800000);
    } finally {
      cleanup();
    }
  });

  it('2. Same-day invoices with immediate partial payments', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách B', phone: '0922334455' });
      const product = store.createProduct({
        code: 'SP2',
        name: 'Sản phẩm 2',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // HD1 (09/10): Total 500k, paid 200k -> debt added 300k
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 200000
      });
      const hd1 = store.completeDocument(d1.id);

      // HD2 (09/10): Total 400k, paid 100k -> debt added 300k
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T14:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 4, price: 100000, total: 400000 }],
        paidAmount: 100000
      });
      const hd2 = store.completeDocument(d2.id);

      // HD1 check
      const p1 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd1.id));
      expect(p1.summary.previousBalance).toBe(0);
      expect(p1.summary.grandTotal).toBe(500000);
      expect(p1.summary.paidAmount).toBe(200000);
      expect(p1.summary.remainingBalance).toBe(300000);

      // HD2 check: previousBalance 300k, total 400k, paid 100k -> remaining 600k
      const p2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(p2.summary.previousBalance).toBe(300000);
      expect(p2.summary.grandTotal).toBe(400000);
      expect(p2.summary.paidAmount).toBe(100000);
      expect(p2.summary.remainingBalance).toBe(600000);

      const opened2 = store.getPosDocumentById(hd2.id);
      expect(opened2.previousDebt).toBe(300000);
      expect(opened2.debtAfter).toBe(600000);
    } finally {
      cleanup();
    }
  });

  it('3. Customer payment receipt (phiếu thu) between chronological sales invoices', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách C', phone: '0933445566' });
      const product = store.createProduct({
        code: 'SP3',
        name: 'Sản phẩm 3',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // HD1 (09/10): Total 1.000k unpaid -> debt = 1.000k
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 10, price: 100000, total: 1000000 }],
        paidAmount: 0
      });
      const hd1 = store.completeDocument(d1.id);

      // Payment receipt on 09/10 at 12:00: paid 400k -> debt reduced to 600k
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 400000,
        createdAt: '2026-10-09T12:00:00.000Z',
        paymentMethod: 'cash',
        note: 'Khách thanh toán 400k tiền nợ'
      });

      // HD2 on 09/10 at 16:00: Total 500k unpaid
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T16:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);

      // Check HD2: previousBalance should reflect 600k (1.000k - 400k), remaining should be 1.100k
      const p2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(p2.summary.previousBalance).toBe(600000);
      expect(p2.summary.grandTotal).toBe(500000);
      expect(p2.summary.remainingBalance).toBe(1100000);

      const opened2 = store.getPosDocumentById(hd2.id);
      expect(opened2.previousDebt).toBe(600000);
      expect(opened2.debtAfter).toBe(1100000);
    } finally {
      cleanup();
    }
  });

  it('4. Sales return (trả hàng cấn trừ nợ) between chronological sales invoices', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách D', phone: '0944556677' });
      const product = store.createProduct({
        code: 'SP4',
        name: 'Sản phẩm 4',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // HD1 (09/10): Total 1.000k unpaid -> debt = 1.000k
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 10, price: 100000, total: 1000000 }],
        paidAmount: 0
      });
      const hd1 = store.completeDocument(d1.id);

      // Return invoice TH1 (09/10 at 12:00) referencing HD1: return 3 units (300k), debtOffsetAmount = 300k
      const retDraft = store.createDocument({
        kind: 'return',
        customer,
        allocationMode: 'debt_offset',
        referenceDocumentId: hd1.id,
        invoiceDate: '2026-10-09T12:00:00.000Z',
        items: [{
          id: 'ret-item-1',
          baseLineId: hd1.items[0].id,
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: 'cái',
          quantity: 3,
          price: 100000,
          total: 300000,
          lineKind: 'return'
        }],
        debtOffsetAmount: 300000
      });
      const retDoc = store.completeDocument(retDraft.id);

      // HD2 (09/10 at 16:00): Total 500k unpaid
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T16:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);

      // Check TH1: previousDebt = 1.000k, debtAfter = 700k
      const openedRet = store.getPosDocumentById(retDoc.id);
      expect(openedRet.previousDebt).toBe(1000000);
      expect(openedRet.debtAfter).toBe(700000);

      // Check HD2: previousBalance = 700k, grandTotal = 500k, remaining = 1.200k
      const p2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(p2.summary.previousBalance).toBe(700000);
      expect(p2.summary.grandTotal).toBe(500000);
      expect(p2.summary.remainingBalance).toBe(1200000);
    } finally {
      cleanup();
    }
  });

  it('5. Guest customer (KH_MOI / guest-new) always has zero debt in print & open flows', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const guest = store.customers.find((c) => c.id === 'guest-new' || c.code === 'KH_MOI');
      const product = store.createProduct({
        code: 'SP-GUEST',
        name: 'Sản phẩm Guest',
        unit: 'cái',
        basePrice: 50000,
        stockOnHand: 50
      });

      const d1 = store.createDocument({
        kind: 'sales',
        customer: guest,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 50000, total: 100000 }],
        paidAmount: 100000
      });
      const hd1 = store.completeDocument(d1.id);

      const p1 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd1.id));
      expect(p1.summary.previousBalance).toBe(0);
      expect(p1.summary.remainingBalance).toBe(0);

      const opened1 = store.getPosDocumentById(hd1.id);
      expect(opened1.previousDebt).toBe(0);
      expect(opened1.debtAfter).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('6. Persistence & SQLite reload invariance across store restart', () => {
    const { store: initialStore, dir, cleanup } = createIsolatedStore();
    try {
      const runtimeFilePath = join(dir, 'test-db.sqlite');
      const customer = initialStore.createCustomer({ name: 'Khách Persist', phone: '0988776655' });
      const product = initialStore.createProduct({
        code: 'SP-P',
        name: 'Sản phẩm P',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 50
      });

      const d1 = initialStore.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 0
      });
      const hd1 = initialStore.completeDocument(d1.id);

      const d2 = initialStore.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-10T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 0
      });
      const hd2 = initialStore.completeDocument(d2.id);

      // Back-dated HD3 on 09/10
      const d3 = initialStore.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T12:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      const hd3 = initialStore.completeDocument(d3.id);

      // Reload store from disk
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath });

      const p1 = buildPosPrintPayload(reloadedStore.getPrintablePosDocumentById(hd1.id));
      expect(p1.summary.previousBalance).toBe(0);
      expect(p1.summary.remainingBalance).toBe(200000);

      const p3 = buildPosPrintPayload(reloadedStore.getPrintablePosDocumentById(hd3.id));
      expect(p3.summary.previousBalance).toBe(200000);
      expect(p3.summary.remainingBalance).toBe(300000);

      const p2 = buildPosPrintPayload(reloadedStore.getPrintablePosDocumentById(hd2.id));
      expect(p2.summary.previousBalance).toBe(300000);
      expect(p2.summary.remainingBalance).toBe(600000);
    } finally {
      cleanup();
    }
  });

  it('7. Same-day revision ordering: original invoice, reversal, and revised invoice maintain exact chronological balance', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise Same Day', phone: '0977665544' });
      const product = store.createProduct({
        code: 'SP-REV',
        name: 'Sản phẩm Rev',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Step 1: Create and complete original invoice HD1 on 09/10 (100k, unpaid)
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T12:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      const hd1 = store.completeDocument(d1.id);
      expect(hd1.previousDebt).toBe(0);
      expect(hd1.debtAfter).toBe(100000);

      // Step 2: Revise HD1 on same date 09/10 to 150k unpaid
      const rev1 = store.reviseDocument(hd1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1.5, price: 100000, total: 150000 }],
        paidAmount: 0
      });

      // Before fix: rev1.debtAfter is 50000 (BUG!), should be 150000!
      expect(rev1.previousDebt).toBe(0);
      expect(rev1.debtAfter).toBe(150000);

      // Check opening the revised invoice via getPosDocumentById
      const openedRev = store.getPosDocumentById(rev1.id);
      expect(openedRev.previousDebt).toBe(0);
      expect(openedRev.debtAfter).toBe(150000);

      // Check print payload for revised invoice
      const printRev = buildPosPrintPayload(store.getPrintablePosDocumentById(rev1.id));
      expect(printRev.summary.previousBalance).toBe(0);
      expect(printRev.summary.grandTotal).toBe(150000);
      expect(printRev.summary.remainingBalance).toBe(150000);

      // Check customer debt statement: row for revised invoice must show runningBalanceAfter = 150000
      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      const revRow = statement.rows.find((r) => r.documentCode === rev1.code);
      expect(revRow).toBeDefined();
      expect(revRow.debtIncrease).toBe(150000);
      expect(revRow.runningBalanceAfter).toBe(150000);

      // Step 3: Revise again on same day 09/10 to 200k unpaid
      const rev2 = store.reviseDocument(rev1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 0
      });
      expect(rev2.previousDebt).toBe(0);
      expect(rev2.debtAfter).toBe(200000);

      const openedRev2 = store.getPosDocumentById(rev2.id);
      expect(openedRev2.previousDebt).toBe(0);
      expect(openedRev2.debtAfter).toBe(200000);

      const stmt2 = store.getCustomerDebtStatement({ customerId: customer.id });
      const rev2Row = stmt2.rows.find((r) => r.documentCode === rev2.code);
      expect(rev2Row).toBeDefined();
      expect(rev2Row.debtIncrease).toBe(200000);
      expect(rev2Row.runningBalanceAfter).toBe(200000);

      // Step 4: Create subsequent invoice on 10/10 (50k unpaid)
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-10T12:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 0.5, price: 100000, total: 50000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);
      expect(hd2.previousDebt).toBe(200000);
      expect(hd2.debtAfter).toBe(250000);

      const openedHd2 = store.getPosDocumentById(hd2.id);
      expect(openedHd2.previousDebt).toBe(200000);
      expect(openedHd2.debtAfter).toBe(250000);
    } finally {
      cleanup();
    }
  });

  it('8. Same-day multiple revisions with partial payment & subsequent same-day invoices', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Revise Partial', phone: '0988776655' });
      const product = store.createProduct({
        code: 'SP-PART',
        name: 'Sản phẩm Partial',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // HD1 on 09/10: 200k total, 50k paid -> debt = 150k
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 50000
      });
      const hd1 = store.completeDocument(d1.id);
      expect(hd1.previousDebt).toBe(0);
      expect(hd1.debtAfter).toBe(150000);

      // HD2 on 09/10: 100k unpaid -> previous = 150k, debtAfter = 250k
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T14:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);
      expect(hd2.previousDebt).toBe(150000);
      expect(hd2.debtAfter).toBe(250000);

      // Revise HD1 on same date: change total to 300k, paid 50k -> debt = 250k
      const rev1 = store.reviseDocument(hd1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 50000
      });
      expect(rev1.previousDebt).toBe(0);
      expect(rev1.debtAfter).toBe(250000);

      // Reload & print HD2: previous should now be 250k, remaining 350k
      const openedHd2AfterRev1 = store.getPosDocumentById(hd2.id);
      expect(openedHd2AfterRev1.previousDebt).toBe(250000);
      expect(openedHd2AfterRev1.debtAfter).toBe(350000);

      const printHd2AfterRev1 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(printHd2AfterRev1.summary.previousBalance).toBe(250000);
      expect(printHd2AfterRev1.summary.grandTotal).toBe(100000);
      expect(printHd2AfterRev1.summary.remainingBalance).toBe(350000);

      // Revise HD1 second time on 09/10: change total to 400k, paid 100k -> debt = 300k
      const rev2 = store.reviseDocument(rev1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 4, price: 100000, total: 400000 }],
        paidAmount: 100000
      });
      expect(rev2.previousDebt).toBe(0);
      expect(rev2.debtAfter).toBe(300000);

      // Reload & print HD2 again: previous should now be 300k, remaining 400k
      const openedHd2AfterRev2 = store.getPosDocumentById(hd2.id);
      expect(openedHd2AfterRev2.previousDebt).toBe(300000);
      expect(openedHd2AfterRev2.debtAfter).toBe(400000);

      const printHd2AfterRev2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(printHd2AfterRev2.summary.previousBalance).toBe(300000);
      expect(printHd2AfterRev2.summary.remainingBalance).toBe(400000);

      // Verify Customer Debt Statement rows
      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      const rev2Row = statement.rows.find((r) => r.documentCode === rev2.code);
      const hd2Row = statement.rows.find((r) => r.documentCode === hd2.code);
      expect(rev2Row).toBeDefined();
      expect(rev2Row.debtIncrease).toBe(300000);
      expect(rev2Row.runningBalanceAfter).toBe(300000);

      expect(hd2Row).toBeDefined();
      expect(hd2Row.debtIncrease).toBe(100000);
      expect(hd2Row.runningBalanceAfter).toBe(400000);

      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(400000);
    } finally {
      cleanup();
    }
  });

  it('9. Return invoice revision on same day updates subsequent invoices correctly', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return Rev', phone: '0911223344' });
      const product = store.createProduct({
        code: 'SP-RET',
        name: 'Sản phẩm Return',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // HD1 on 09/10 (500k unpaid)
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09T08:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      const hd1 = store.completeDocument(d1.id);
      expect(hd1.debtAfter).toBe(500000);

      // Return TH1 on 09/10: 1 unit (100k), offset debt 100k -> debt 400k
      const retDraft = store.createDocument({
        kind: 'return',
        customer,
        allocationMode: 'debt_offset',
        referenceDocumentId: hd1.id,
        invoiceDate: '2026-10-09T10:00:00.000Z',
        items: [{
          id: 'ret-item-1',
          baseLineId: hd1.items[0].id,
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: 'cái',
          quantity: 1,
          price: 100000,
          total: 100000,
          lineKind: 'return'
        }],
        debtOffsetAmount: 100000
      });
      const th1 = store.completeDocument(retDraft.id);
      expect(th1.previousDebt).toBe(500000);
      expect(th1.debtAfter).toBe(400000);

      // HD2 on 10/10 (300k unpaid) -> previous 400k, debtAfter 700k
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-10T12:00:00.000Z',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 0
      });
      const hd2 = store.completeDocument(d2.id);
      expect(hd2.previousDebt).toBe(400000);
      expect(hd2.debtAfter).toBe(700000);

      // Revise TH1 on 09/10: increase return to 2 units (200k), offset debt 200k
      const revTh1 = store.reviseDocument(th1.id, {
        items: [{
          id: 'ret-item-1',
          baseLineId: hd1.items[0].id,
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: 'cái',
          quantity: 2,
          price: 100000,
          total: 200000,
          lineKind: 'return'
        }],
        debtOffsetAmount: 200000
      });
      expect(revTh1.previousDebt).toBe(500000);
      expect(revTh1.debtAfter).toBe(300000);

      // HD2 reloaded & printed should now reflect previousDebt = 300k, debtAfter = 600k!
      const openedHd2 = store.getPosDocumentById(hd2.id);
      expect(openedHd2.previousDebt).toBe(300000);
      expect(openedHd2.debtAfter).toBe(600000);

      const printHd2 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd2.id));
      expect(printHd2.summary.previousBalance).toBe(300000);
      expect(printHd2.summary.remainingBalance).toBe(600000);

      // Total customer debt
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(600000);
    } finally {
      cleanup();
    }
  });

  it('10. Natural numeric sequence ordering: sales-999 precedes sales-1000 on identical timestamps', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Sequence 999-1000', phone: '0922334455' });
      const product = store.createProduct({
        code: 'SP-SEQ',
        name: 'Sản phẩm Seq',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Advance sequence counter to 998 so the next two documents receive 999 and 1000
      store.sequence = 998;

      // Create HD999 on 09/10 (500k unpaid)
      const d999 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      expect(d999.id).toBe('sales-999');
      const hd999 = store.completeDocument(d999.id);
      expect(hd999.previousDebt).toBe(0);
      expect(hd999.debtAfter).toBe(500000);

      // Create HD1000 on same date 09/10 (300k unpaid)
      const d1000 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 0
      });
      expect(d1000.id).toBe('sales-1000');
      const hd1000 = store.completeDocument(d1000.id);

      // HD1000 must strictly come after HD999
      expect(hd1000.previousDebt).toBe(500000);
      expect(hd1000.debtAfter).toBe(800000);

      // Verify reloaded document and print payload
      const openedHd1000 = store.getPosDocumentById(hd1000.id);
      expect(openedHd1000.previousDebt).toBe(500000);
      expect(openedHd1000.debtAfter).toBe(800000);

      const printHd1000 = buildPosPrintPayload(store.getPrintablePosDocumentById(hd1000.id));
      expect(printHd1000.summary.previousBalance).toBe(500000);
      expect(printHd1000.summary.remainingBalance).toBe(800000);

      // Verify Customer Debt Statement: HD999 row must appear BEFORE HD1000 row
      const statement = store.getCustomerDebtStatement({ customerId: customer.id });
      const row999Index = statement.rows.findIndex((r) => r.documentCode === hd999.code);
      const row1000Index = statement.rows.findIndex((r) => r.documentCode === hd1000.code);
      expect(row999Index).toBeGreaterThanOrEqual(0);
      expect(row1000Index).toBeGreaterThanOrEqual(0);
      expect(row999Index).toBeLessThan(row1000Index);

      expect(statement.rows[row999Index].runningBalanceAfter).toBe(500000);
      expect(statement.rows[row1000Index].runningBalanceAfter).toBe(800000);
    } finally {
      cleanup();
    }
  });

  it('11. Multi-document comprehensive scenario: 5 on 09/10, 5 on 10/10 -> add 1 on 09/10 -> add 1 on 08/10 -> cancel/delete 1 on 09/10', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Scenario Multi-Doc', phone: '0933221100' });
      const product = store.createProduct({
        code: 'SP-MULTI',
        name: 'Sản phẩm Multi',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 1000
      });

      // --- BƯỚC 1: Tạo 5 hóa đơn ngày 09/10 (100k mỗi HĐ) và 5 hóa đơn ngày 10/10 (200k mỗi HĐ) ---
      const docs09 = [];
      for (let i = 1; i <= 5; i += 1) {
        const draft = store.createDocument({
          kind: 'sales',
          customer,
          invoiceDate: '2026-10-09',
          items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
          paidAmount: 0
        });
        docs09.push(store.completeDocument(draft.id));
      }

      const docs10 = [];
      for (let i = 1; i <= 5; i += 1) {
        const draft = store.createDocument({
          kind: 'sales',
          customer,
          invoiceDate: '2026-10-10',
          items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
          paidAmount: 0
        });
        docs10.push(store.completeDocument(draft.id));
      }

      // Kiểm tra Bước 1:
      // 09/10: HD1..HD5 nợ tích lũy từ 100k đến 500k
      for (let i = 0; i < 5; i += 1) {
        const expectedPrev = i * 100000;
        const expectedAfter = (i + 1) * 100000;
        expect(docs09[i].previousDebt).toBe(expectedPrev);
        expect(docs09[i].debtAfter).toBe(expectedAfter);
      }
      // 10/10: HD6..HD10 nợ tích lũy từ 500k đến 1.500k
      for (let i = 0; i < 5; i += 1) {
        const expectedPrev = 500000 + i * 200000;
        const expectedAfter = 500000 + (i + 1) * 200000;
        expect(docs10[i].previousDebt).toBe(expectedPrev);
        expect(docs10[i].debtAfter).toBe(expectedAfter);
      }
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1500000);

      const stmt1 = store.getCustomerDebtStatement({ customerId: customer.id });
      const activeRows1 = stmt1.rows.filter((r) => r.rowKind === 'transaction');
      expect(activeRows1).toHaveLength(10);
      expect(activeRows1[9].runningBalanceAfter).toBe(1500000);

      // --- BƯỚC 2: Tạo thêm 1 hóa đơn ngày 09/10 (HD11: 150k) ---
      const draft11 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-09',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1.5, price: 100000, total: 150000 }],
        paidAmount: 0
      });
      const hd11 = store.completeDocument(draft11.id);

      // HD11 phải đứng sau HD5 trên ngày 09/10
      expect(hd11.previousDebt).toBe(500000);
      expect(hd11.debtAfter).toBe(650000);

      // Các hóa đơn 09/10 cũ (HD1..HD5) không đổi:
      for (let i = 0; i < 5; i += 1) {
        const opened = store.getPosDocumentById(docs09[i].id);
        expect(opened.previousDebt).toBe(i * 100000);
        expect(opened.debtAfter).toBe((i + 1) * 100000);
      }

      // Toàn bộ các hóa đơn 10/10 (HD6..HD10) phải tăng thêm 150k nợ cũ:
      for (let i = 0; i < 5; i += 1) {
        const opened = store.getPosDocumentById(docs10[i].id);
        const expectedPrev = 650000 + i * 200000;
        const expectedAfter = 650000 + (i + 1) * 200000;
        expect(opened.previousDebt).toBe(expectedPrev);
        expect(opened.debtAfter).toBe(expectedAfter);

        const printPayload = buildPosPrintPayload(store.getPrintablePosDocumentById(docs10[i].id));
        expect(printPayload.summary.previousBalance).toBe(expectedPrev);
        expect(printPayload.summary.remainingBalance).toBe(expectedAfter);
      }
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1650000);

      const stmt2 = store.getCustomerDebtStatement({ customerId: customer.id });
      const activeRows2 = stmt2.rows.filter((r) => r.rowKind === 'transaction');
      expect(activeRows2).toHaveLength(11);
      expect(activeRows2[10].runningBalanceAfter).toBe(1650000);

      // --- BƯỚC 3: Tạo thêm 1 hóa đơn ngày 08/10 (HD00: 300k) ---
      const draft00 = store.createDocument({
        kind: 'sales',
        customer,
        invoiceDate: '2026-10-08',
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 0
      });
      const hd00 = store.completeDocument(draft00.id);

      // HD00 là ngày 08/10 (đầu tiên): previousDebt = 0, debtAfter = 300k
      expect(hd00.previousDebt).toBe(0);
      expect(hd00.debtAfter).toBe(300000);

      // Toàn bộ hóa đơn 09/10 (HD1..HD5, HD11) đều phải tăng thêm 300k:
      for (let i = 0; i < 5; i += 1) {
        const opened = store.getPosDocumentById(docs09[i].id);
        const expectedPrev = 300000 + i * 100000;
        const expectedAfter = 300000 + (i + 1) * 100000;
        expect(opened.previousDebt).toBe(expectedPrev);
        expect(opened.debtAfter).toBe(expectedAfter);
      }
      const openedHd11 = store.getPosDocumentById(hd11.id);
      expect(openedHd11.previousDebt).toBe(800000);
      expect(openedHd11.debtAfter).toBe(950000);

      // Toàn bộ hóa đơn 10/10 (HD6..HD10) đều phải tăng thêm 300k (tổng nợ cũ tăng từ 650k lên 950k):
      for (let i = 0; i < 5; i += 1) {
        const opened = store.getPosDocumentById(docs10[i].id);
        const expectedPrev = 950000 + i * 200000;
        const expectedAfter = 950000 + (i + 1) * 200000;
        expect(opened.previousDebt).toBe(expectedPrev);
        expect(opened.debtAfter).toBe(expectedAfter);
      }
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1950000);

      const stmt3 = store.getCustomerDebtStatement({ customerId: customer.id });
      const activeRows3 = stmt3.rows.filter((r) => r.rowKind === 'transaction');
      expect(activeRows3).toHaveLength(12);
      expect(activeRows3[0].documentCode).toBe(hd00.code);
      expect(activeRows3[0].runningBalanceAfter).toBe(300000);
      expect(activeRows3[11].runningBalanceAfter).toBe(1950000);


      // BƯỚC 4: Hủy 1 hóa đơn ngày 09/10 (hủy HD3 - docs09[2] trị giá 100k)
      const targetHd3 = docs09[2];
      store.cancelPosDocument(targetHd3.id);
      expect(store.getById(targetHd3.id).status).toBe('cancelled');

      // 1. Tổng công nợ khách hàng giảm đúng 100.000đ: từ 1.950.000đ -> 1.850.000đ
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1850000);

      // Các hóa đơn trước HD3 (HD00 ngày 08/10, HD1, HD2 ngày 09/10) giữ nguyên:
      expect(store.getPosDocumentById(hd00.id).previousDebt).toBe(0);
      expect(store.getPosDocumentById(hd00.id).debtAfter).toBe(300000);

      expect(store.getPosDocumentById(docs09[0].id).previousDebt).toBe(300000);
      expect(store.getPosDocumentById(docs09[0].id).debtAfter).toBe(400000);

      expect(store.getPosDocumentById(docs09[1].id).previousDebt).toBe(400000);
      expect(store.getPosDocumentById(docs09[1].id).debtAfter).toBe(500000);

      // 2. Các hóa đơn phía sau HD3 tự động tính lại chính xác previousDebt và debtAfter:
      const openedHd4 = store.getPosDocumentById(docs09[3].id);
      expect(openedHd4.previousDebt).toBe(500000);
      expect(openedHd4.debtAfter).toBe(600000);

      const openedHd5 = store.getPosDocumentById(docs09[4].id);
      expect(openedHd5.previousDebt).toBe(600000);
      expect(openedHd5.debtAfter).toBe(700000);

      const openedHd11AfterCancel = store.getPosDocumentById(hd11.id);
      expect(openedHd11AfterCancel.previousDebt).toBe(700000);
      expect(openedHd11AfterCancel.debtAfter).toBe(850000);

      // Toàn bộ hóa đơn ngày 10/10 (HD6..HD10) giảm đúng 100k nợ cũ:
      for (let i = 0; i < 5; i += 1) {
        const opened = store.getPosDocumentById(docs10[i].id);
        const expectedPrev = 850000 + i * 200000;
        const expectedAfter = 850000 + (i + 1) * 200000;
        expect(opened.previousDebt).toBe(expectedPrev);
        expect(opened.debtAfter).toBe(expectedAfter);

        const printPayload = buildPosPrintPayload(store.getPrintablePosDocumentById(docs10[i].id));
        expect(printPayload.summary.previousBalance).toBe(expectedPrev);
        expect(printPayload.summary.remainingBalance).toBe(expectedAfter);
      }

      // 3. Sổ chi tiết không nhảy cóc số dư; số dư từng dòng khớp phép tính:
      const stmt4 = store.getCustomerDebtStatement({ customerId: customer.id });
      const activeRows4 = stmt4.rows.filter((r) => r.rowKind === 'transaction');
      expect(activeRows4).toHaveLength(11);
      expect(activeRows4.find((r) => r.documentCode === targetHd3.code)).toBeUndefined();

      // Kiểm tra tính liên tục của số dư lũy kế trên sổ:
      // HD00 (300k) -> HD1 (+100k: 400k) -> HD2 (+100k: 500k) -> HD4 (+100k: 600k) -> HD5 (+100k: 700k) -> HD11 (+150k: 850k)
      expect(activeRows4[0].documentCode).toBe(hd00.code);
      expect(activeRows4[0].runningBalanceAfter).toBe(300000);
      expect(activeRows4[1].documentCode).toBe(docs09[0].code);
      expect(activeRows4[1].runningBalanceAfter).toBe(400000);
      expect(activeRows4[2].documentCode).toBe(docs09[1].code);
      expect(activeRows4[2].runningBalanceAfter).toBe(500000);
      expect(activeRows4[3].documentCode).toBe(docs09[3].code);
      expect(activeRows4[3].runningBalanceAfter).toBe(600000); // 500k + 100k = 600k (không nhảy cóc!)
      expect(activeRows4[4].documentCode).toBe(docs09[4].code);
      expect(activeRows4[4].runningBalanceAfter).toBe(700000);
      expect(activeRows4[5].documentCode).toBe(hd11.code);
      expect(activeRows4[5].runningBalanceAfter).toBe(850000);

      // 4. Dòng cuối cùng của sổ (HD10) khớp chính xác với số dư cuối kỳ và tổng nợ khách hàng:
      expect(activeRows4[10].documentCode).toBe(docs10[4].code);
      expect(activeRows4[10].runningBalanceAfter).toBe(1850000);
      expect(stmt4.closingBalance).toBe(1850000);
      expect(stmt4.closingDebt).toBe(1850000);
    } finally {
      cleanup();
    }
  });
});
