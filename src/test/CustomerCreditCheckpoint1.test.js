import { resolve } from 'node:path';
import { existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculateDebtSummaryFromEntries, PosDocumentsStore } from '../server/store/posDocuments.js';

describe('Customer Credit Checkpoint 1: Ledger Types, Calculations & Projections', () => {
  it('1. Calculates receivableDebt, availableCredit, and netBalance when customer only has sales debt', () => {
    const entries = [
      { id: '1', entryType: 'sales_debt', amount: 50000000, direction: 'increase' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(50000000);
    expect(summary.availableCredit).toBe(0);
    expect(summary.refundableCredit).toBe(0);
    expect(summary.netBalance).toBe(50000000);
  });

  it('2. Calculates zero debt and zero credit when sales debt equals debt payment', () => {
    const entries = [
      { id: '1', entryType: 'sales_debt', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'debt_payment', amount: 50000000, direction: 'decrease' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(0);
    expect(summary.netBalance).toBe(0);
  });

  it('3. Calculates credit_deposit as available credit with negative netBalance', () => {
    const entries = [
      { id: '1', entryType: 'sales_debt', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'debt_payment', amount: 50000000, direction: 'decrease' },
      { id: '3', entryType: 'credit_deposit', amount: 50000000, direction: 'increase' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(50000000);
    expect(summary.netBalance).toBe(-50000000);
  });

  it('4. Handles credit_offset consumption reducing availableCredit', () => {
    const entries = [
      { id: '1', entryType: 'credit_deposit', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'credit_offset', amount: 20000000, direction: 'decrease' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(30000000);
    expect(summary.netBalance).toBe(-30000000);
  });

  it('5. Handles credit_restore restoring availableCredit after cancel/revision', () => {
    const entries = [
      { id: '1', entryType: 'credit_deposit', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'credit_offset', amount: 20000000, direction: 'decrease' },
      { id: '3', entryType: 'credit_restore', amount: 20000000, direction: 'increase' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(50000000);
    expect(summary.netBalance).toBe(-50000000);
  });

  it('6. Handles credit_refund reducing availableCredit via cash payout', () => {
    const entries = [
      { id: '1', entryType: 'credit_deposit', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'credit_refund', amount: 15000000, direction: 'decrease' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(35000000);
    expect(summary.netBalance).toBe(-35000000);
  });

  it('7. Handles combined scenario: credit exhausted and new sales debt arises', () => {
    // Started with 50M credit, spent 20M, then spent remaining 30M with 10M unpaid
    const entries = [
      { id: '1', entryType: 'credit_deposit', amount: 50000000, direction: 'increase' },
      { id: '2', entryType: 'credit_offset', amount: 20000000, direction: 'decrease' },
      { id: '3', entryType: 'credit_offset', amount: 30000000, direction: 'decrease' },
      { id: '4', entryType: 'sales_debt', amount: 10000000, direction: 'increase' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(10000000);
    expect(summary.availableCredit).toBe(0);
    expect(summary.netBalance).toBe(10000000);
  });

  it('8. Backward compatibility: legacy excess debt_payment is treated as availableCredit', () => {
    const entries = [
      { id: '1', entryType: 'sales_debt', amount: 100000, direction: 'increase' },
      { id: '2', entryType: 'debt_payment', amount: 177000, direction: 'decrease' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(77000);
    expect(summary.netBalance).toBe(-77000);
  });

function createIsolatedTempStore() {
  const tmpDir = resolve(process.cwd(), '.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_test_cp1_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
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
  return { store, cleanup };
}

  it('9. Rule 9: guest-new and KH_MOI strictly have 0 debt and 0 credit in projections and summary', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const guestSummary = store.getCustomerDebtSummary('guest-new');
      expect(guestSummary).not.toBeNull();
      expect(guestSummary?.receivableDebt).toBe(0);
      expect(guestSummary?.availableCredit).toBe(0);
      expect(guestSummary?.netBalance).toBe(0);

      const guestCustomer = store.getCustomerById('guest-new');
      expect(guestCustomer).not.toBeNull();
      expect(guestCustomer.debt).toBe(0);
      expect(guestCustomer.credit).toBe(0);
      expect(guestCustomer.netBalance).toBe(0);

      // Even if an entry somehow gets associated with guest-new
      store.customerDebtEntries.push({
        id: 'rogue-entry',
        customerId: 'guest-new',
        documentId: 'doc-1',
        documentCode: 'HD001',
        entryType: 'sales_debt',
        amount: 500000,
        direction: 'increase'
      });
      store.syncCustomerDebtProjection('guest-new');

      const guestAfterRogue = store.getCustomerById('guest-new');
      expect(guestAfterRogue.debt).toBe(0);
      expect(guestAfterRogue.credit).toBe(0);
      expect(guestAfterRogue.netBalance).toBe(0);

      const summaryAfterRogue = store.getCustomerDebtSummary('guest-new');
      expect(summaryAfterRogue?.receivableDebt).toBe(0);
      expect(summaryAfterRogue?.availableCredit).toBe(0);
      expect(summaryAfterRogue?.netBalance).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('10. Projection synchronization updates customer.debt, customer.credit, customer.netBalance', () => {
    const { store, cleanup } = createIsolatedTempStore();
    try {
      const testCust = store.createCustomer({
        code: 'KH_PROJ_' + Date.now(),
        name: 'Khách Test Projection'
      });

      // Add 50M credit deposit
      store.customerDebtEntries.push({
        id: 'cred-1',
        customerId: testCust.id,
        documentId: 'pay-1',
        documentCode: 'PT000001',
        entryType: 'credit_deposit',
        amount: 50000000,
        direction: 'increase'
      });
      store.syncCustomerDebtProjection(testCust.id);

      const hydrated = store.getCustomerById(testCust.id);
      expect(hydrated.credit).toBe(50000000);
      expect(hydrated.debt).toBe(0);
      expect(hydrated.netBalance).toBe(-50000000);

      const summary = store.getCustomerDebtSummary(testCust.id);
      expect(summary?.receivableDebt).toBe(0);
      expect(summary?.availableCredit).toBe(50000000);
      expect(summary?.netBalance).toBe(-50000000);
    } finally {
      cleanup();
    }
  });
});
