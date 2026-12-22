import { describe, it, expect } from 'vitest';
import { PosDocumentsStore, calculateDebtSummaryFromEntries } from '../server/store/posDocuments.js';

describe('Cancelled Document Debt Safety Regression Suite', () => {
  it('1. healCancelledDocumentsDebtEntries cures un-netted cancelled documents', () => {
    const store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null });
    const customer = store.createCustomer({ name: 'KH TEST HUY', debt: 0 });

    // Simulate an invoice that was marked cancelled without a reversal entry
    const docId = 'inv-test-cancelled-unbalanced';
    store.documents.set(docId, {
      id: docId,
      code: 'HD_TEST_CANCELLED',
      kind: 'sales',
      status: 'cancelled',
      total: 5000000,
      paidAmount: 0,
      customer: { id: customer.id, name: customer.name },
      createdAt: '2026-09-01T10:00:00.000Z',
      cancelledAt: '2026-09-02T10:00:00.000Z'
    });

    // Debt entry exists for this invoice (+5,000,000)
    store.customerDebtEntries.push({
      id: `${docId}-sales-debt`,
      customerId: customer.id,
      documentId: docId,
      documentCode: 'HD_TEST_CANCELLED',
      entryType: 'sales_debt',
      amount: 5000000,
      direction: 'increase',
      createdAt: '2026-09-01T10:00:00.000Z'
    });

    // Before heal: doc entries net to +5,000,000
    const beforeEntries = store.customerDebtEntries.filter((e) => e.documentId === docId);
    const beforeNet = beforeEntries.reduce((s, e) => s + (e.direction === 'increase' ? e.amount : -e.amount), 0);
    expect(beforeNet).toBe(5000000);

    // Run heal
    const mutated = store.healCancelledDocumentsDebtEntries();
    expect(mutated).toBe(true);

    // After heal: doc entries net to exactly 0
    const afterEntries = store.customerDebtEntries.filter((e) => e.documentId === docId);
    const afterNet = afterEntries.reduce((s, e) => s + (e.direction === 'increase' ? e.amount : -e.amount), 0);
    expect(afterNet).toBe(0);

    // Balancing reversal was created
    const balanceEntry = afterEntries.find((e) => e.id === `${docId}-auto-cancel-balance`);
    expect(balanceEntry).toBeDefined();
    expect(balanceEntry?.entryType).toBe('return_reduction');
    expect(balanceEntry?.direction).toBe('decrease');
    expect(balanceEntry?.amount).toBe(5000000);

    // Customer balance projection is in sync
    const custInStore = store.getCustomerById(customer.id);
    const summary = calculateDebtSummaryFromEntries(store.customerDebtEntries.filter((e) => e.customerId === customer.id));
    expect(custInStore.debt).toBe(summary.receivableDebt);
    expect(custInStore.credit).toBe(summary.availableCredit);
  });

  it('2. healCancelledDocumentsDebtEntries purges phantom debt entries for guest-new', () => {
    const store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null });

    const guestDocId = 'inv-guest-cancelled';
    store.documents.set(guestDocId, {
      id: guestDocId,
      code: 'HD_GUEST_CANCEL',
      kind: 'sales',
      status: 'cancelled',
      total: 1000000,
      paidAmount: 1000000,
      customer: { id: 'guest-new', name: 'Khách mới' },
      createdAt: '2026-10-01T10:00:00.000Z',
      cancelledAt: '2026-10-01T10:30:00.000Z'
    });

    // Phantom entry on guest-new
    store.customerDebtEntries.push({
      id: `${guestDocId}-phantom-refund`,
      customerId: 'guest-new',
      documentId: guestDocId,
      documentCode: 'HD_GUEST_CANCEL',
      entryType: 'sales_payment_refund',
      amount: 1000000,
      direction: 'increase',
      createdAt: '2026-10-01T10:30:00.000Z'
    });

    expect(store.customerDebtEntries.some((e) => e.documentId === guestDocId)).toBe(true);

    store.healCancelledDocumentsDebtEntries();

    // Phantom entry is completely purged
    expect(store.customerDebtEntries.some((e) => e.documentId === guestDocId)).toBe(false);
  });

  it('3. healCancelledDocumentsDebtEntries handles negative un-netted cancelled documents', () => {
    const store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null });
    const customer = store.createCustomer({ name: 'KH OVER-REVERSED', debt: 0 });

    const docId = 'inv-over-reversed';
    store.documents.set(docId, {
      id: docId,
      code: 'HD_OVER_REVERSED',
      kind: 'sales',
      status: 'cancelled',
      customer: { id: customer.id, name: customer.name },
      createdAt: '2026-09-08T01:00:00.000Z',
      cancelledAt: '2026-09-08T02:00:00.000Z'
    });

    // Negative net (-65,404)
    store.customerDebtEntries.push(
      {
        id: `${docId}-sales-debt`,
        customerId: customer.id,
        documentId: docId,
        documentCode: 'HD_OVER_REVERSED',
        entryType: 'sales_debt',
        amount: 100000,
        direction: 'increase',
        createdAt: '2026-09-08T01:00:00.000Z'
      },
      {
        id: `${docId}-return-reduction`,
        customerId: customer.id,
        documentId: docId,
        documentCode: 'HD_OVER_REVERSED',
        entryType: 'return_reduction',
        amount: 165404,
        direction: 'decrease',
        createdAt: '2026-09-08T02:00:00.000Z'
      }
    );

    store.healCancelledDocumentsDebtEntries();

    const afterEntries = store.customerDebtEntries.filter((e) => e.documentId === docId);
    const afterNet = afterEntries.reduce((s, e) => s + (e.direction === 'increase' ? e.amount : -e.amount), 0);
    expect(afterNet).toBe(0);

    const balanceEntry = afterEntries.find((e) => e.id === `${docId}-auto-cancel-balance`);
    expect(balanceEntry).toBeDefined();
    expect(balanceEntry?.entryType).toBe('sales_debt');
    expect(balanceEntry?.direction).toBe('increase');
    expect(balanceEntry?.amount).toBe(65404);
  });

  it('4. Cancelled document whose debt was paid via debt payment and refunded in cash retains 0 balance for subsequent invoices', () => {
    const store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: null });
    const customer = store.createCustomer({ name: 'A ĐỨC', debt: 0 });

    // 1. Old invoice: 69.038.400
    const inv1Id = 'inv-old';
    store.documents.set(inv1Id, {
      id: inv1Id,
      code: 'INV_OLD',
      kind: 'sales',
      status: 'completed',
      customer: { id: customer.id, name: customer.name },
      createdAt: '2026-08-26T00:00:00.000Z'
    });
    store.customerDebtEntries.push({
      id: `${inv1Id}-debt`,
      customerId: customer.id,
      documentId: inv1Id,
      documentCode: 'INV_OLD',
      entryType: 'sales_debt',
      amount: 69038400,
      direction: 'increase',
      createdAt: '2026-08-26T00:00:00.000Z'
    });

    // 2. Invoice 2: 7.103.700 (later cancelled)
    const inv2Id = 'inv-cancelled-later';
    store.documents.set(inv2Id, {
      id: inv2Id,
      code: 'INV_CANCELLED',
      kind: 'sales',
      status: 'cancelled',
      customer: { id: customer.id, name: customer.name },
      createdAt: '2026-09-07T10:00:00.000Z',
      cancelledAt: '2026-09-09T07:00:00.000Z'
    });
    store.customerDebtEntries.push({
      id: `${inv2Id}-debt`,
      customerId: customer.id,
      documentId: inv2Id,
      documentCode: 'INV_CANCELLED',
      entryType: 'sales_debt',
      amount: 7103700,
      direction: 'increase',
      createdAt: '2026-09-07T10:00:00.000Z'
    });

    // 3. Debt payment: 76.142.100 (paying both inv1 and inv2)
    store.customerDebtEntries.push({
      id: 'pay-114',
      customerId: customer.id,
      entryType: 'debt_payment',
      amount: 76142100,
      direction: 'decrease',
      createdAt: '2026-09-08T02:00:00.000Z'
    });

    // 4. Cash refund upon cancellation of inv2: 7.103.700
    store.cashbookEntries.push({
      id: 'cash-000003',
      code: 'PC000003',
      partnerId: customer.id,
      partnerName: customer.name,
      type: 'payment',
      amount: 7103700,
      category: 'Hoan tien huy hoa don',
      sourceType: 'pos-cancel-reversal',
      sourceId: inv2Id,
      createdAt: '2026-09-09T07:00:00.000Z'
    });

    // 5. Subsequent invoice: HD_TAM_653 for 350.000
    const inv3Id = 'inv-subsequent';
    const inv3 = {
      id: inv3Id,
      code: 'HD_TAM_653',
      kind: 'sales',
      status: 'completed',
      customer: { id: customer.id, name: customer.name },
      createdAt: '2026-09-14T06:00:00.000Z'
    };
    store.documents.set(inv3Id, inv3);
    store.customerDebtEntries.push({
      id: `${inv3Id}-debt`,
      customerId: customer.id,
      documentId: inv3Id,
      documentCode: 'HD_TAM_653',
      entryType: 'sales_debt',
      amount: 350000,
      direction: 'increase',
      createdAt: '2026-09-14T06:00:00.000Z'
    });

    // Run heal: should NOT add auto-cancel-balance because inv2 was refunded in cash
    store.healCancelledDocumentsDebtEntries();

    const inv2BalanceEntries = store.customerDebtEntries.filter((e) => e.id === `${inv2Id}-auto-cancel-balance`);
    expect(inv2BalanceEntries).toHaveLength(0);

    // Check chronological balances for HD_TAM_653:
    const balances = store.getDocumentChronologicalBalances(inv3);
    expect(balances.previousDebt).toBe(0);
    expect(balances.previousCredit).toBe(0);
    expect(balances.previousNetBalance).toBe(0);
    expect(balances.debtAfter).toBe(350000);
    expect(balances.netBalanceAfter).toBe(350000);

    const printable = store.getPrintablePosDocumentById(inv3Id);
    expect(printable.previousDebt).toBe(0);
    expect(printable.previousCredit).toBe(0);
    expect(printable.previousNetBalance).toBe(0);
    expect(printable.debtAfter).toBe(350000);
  });
});
