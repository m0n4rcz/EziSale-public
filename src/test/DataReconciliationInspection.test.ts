// @ts-nocheck
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { PosDocumentsStore, calculateDebtSummaryFromEntries } from '../server/store/posDocuments.js';
import { buildSalesInvoicePayload, buildReturnInvoicePayload } from '../lib/printEngine/payloadBuilders.js';

const clampNumber = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

describe('Data Reconciliation & Chronological Continuity Test (CS01 & CS02)', () => {
  function getStoreSnapshot(storeCode: string) {
    const dbPath = path.resolve(process.cwd(), '.runtime-data', 'tenants', `${storeCode}.sqlite`);
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare('SELECT id, version, saved_at, snapshot_json FROM app_state WHERE id = 1').get() as any;
    db.close();
    expect(row).toBeDefined();
    expect(row.snapshot_json).toBeDefined();
    return JSON.parse(row.snapshot_json);
  }

  it('reconciles CS01 data before and after applying new logic', () => {
    const rawSnapshot = getStoreSnapshot('CS01');
    const rawCustomers = rawSnapshot.customers || [];
    const rawDebtEntries = rawSnapshot.customerDebtEntries || [];
    const rawDocuments = rawSnapshot.documents || [];

    const beforeTotalDebt = rawCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.debt), 0);
    const beforeTotalCredit = rawCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.credit), 0);
    const beforeTotalNet = rawCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.netBalance), 0);

    // In-memory dry run
    const store = new PosDocumentsStore({ runtimeFilePath: null as any, seedDocuments: [] });
    store.hydrateFromSnapshot(rawSnapshot);

    const afterCustomers = store.getCustomers();
    const afterTotalDebt = afterCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.debt), 0);
    const afterTotalCredit = afterCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.credit), 0);
    const afterTotalNet = afterCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.netBalance), 0);

    // Ghost entries on guest accounts should be purged
    const guestEntriesAfter = store.customerDebtEntries.filter(
      (e) => !e.customerId || e.customerId === 'guest-new' || e.customerId === 'KH_MOI'
    );
    expect(guestEntriesAfter.length).toBe(0);

    // Verify chronological continuity for ĐỀN THỜ PHẬT MẪU
    const phatMauDocs = Array.from(store.documents.values())
      .filter((d: any) => d.customer?.name?.includes('PHẬT MẪU') && !d.adjustedById)
      .sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    for (const doc of phatMauDocs) {
      const balances = store.getDocumentChronologicalBalances(doc);
      const partner = store.getCustomerById(doc.customer.id);
      const payload = buildSalesInvoicePayload(doc, partner);
      // Historical print does not leak current debt
      expect(payload.summary.previousBalance).toBe(balances.previousDebt);
      expect(payload.summary.remainingBalance).toBe(balances.debtAfter);
    }
  });

  it('reconciles CS02 data before and after applying new logic', () => {
    const rawSnapshot = getStoreSnapshot('CS02');
    const rawCustomers = rawSnapshot.customers || [];
    const rawDebtEntries = rawSnapshot.customerDebtEntries || [];

    const beforeTotalDebt = rawCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.debt), 0);

    // In-memory dry run
    const store = new PosDocumentsStore({ runtimeFilePath: null as any, seedDocuments: [] });
    store.hydrateFromSnapshot(rawSnapshot);

    const afterCustomers = store.getCustomers();
    const afterTotalDebt = afterCustomers.reduce((sum: number, c: any) => sum + clampNumber(c.debt), 0);

    // Cancelled document sales-683 was balanced (+180,000)
    expect(afterTotalDebt).toBe(beforeTotalDebt + 180000);

    // Case A ĐỨC should retain clean debt without double debiting
    const aDucCust = afterCustomers.find((c: any) => c.name?.includes('A ĐỨC') || c.code?.includes('ĐỨC'));
    if (aDucCust) {
      expect(aDucCust.debt).toBe(3791800);
    }
  });
});
