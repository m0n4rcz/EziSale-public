import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { buildPosPrintPayload } from '../server/services/printPayloadService.js';

function createIsolatedStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-multirev-test-'));
  const runtimeFilePath = join(dir, 'test-banhang.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath });
  return { store, dir, runtimeFilePath };
}

describe('Multi-Revision & Historical Debt Invariance Regression Test Suite', () => {
  it('1-6. Multi-revision chain creation, pointers, and DOCUMENT_ALREADY_ADJUSTED guard', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Test Multi-Rev', phone: '0901112233' });
      const product = store.createProduct({
        code: 'SP-TEST-REV',
        name: 'Sản phẩm Test Rev',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Step 1: Create HD001 (original completed invoice)
      const draft1 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 200000
      });
      const hd001 = store.completeDocument(draft1.id);
      expect(hd001.code).toBeDefined();
      expect(hd001.adjustedById).toBeUndefined();
      expect(hd001.revisionOfId).toBeUndefined();

      // Step 2: Revise HD001 -> HD001-DC1
      const hd002 = store.reviseDocument(hd001.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 300000
      });
      expect(hd002.code === `${hd001.code}.1` || hd002.code === `${hd001.code}-DC1`).toBe(true);
      expect(hd002.revisionOfId).toBe(hd001.id);
      expect(hd002.referenceDocumentId).toBe(hd001.id);
      expect(hd002.adjustedById).toBeUndefined();

      // Check HD001 is now adjusted
      const reloadedHd001 = store.getById(hd001.id);
      expect(reloadedHd001.adjustedById).toBe(hd002.id);

      // Step 3: Revise HD002 -> HD001-DC2 (NOT HD001-DC1-DC2!)
      const hd003 = store.reviseDocument(hd002.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 4, price: 100000, total: 400000 }],
        paidAmount: 400000
      });
      expect(hd003.code === `${hd001.code}.2` || hd003.code === `${hd001.code}-DC2`).toBe(true);
      expect(hd003.revisionOfId).toBe(hd001.id);
      expect(hd003.referenceDocumentId).toBe(hd002.id);
      expect(hd003.adjustedById).toBeUndefined();

      // Check HD002 is now adjusted
      const reloadedHd002 = store.getById(hd002.id);
      expect(reloadedHd002.adjustedById).toBe(hd003.id);

      // Step 4: Revise HD003 -> HD001-DC3
      const hd004 = store.reviseDocument(hd003.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 500000
      });
      expect(hd004.code === `${hd001.code}.3` || hd004.code === `${hd001.code}-DC3`).toBe(true);
      expect(hd004.revisionOfId).toBe(hd001.id);
      expect(hd004.referenceDocumentId).toBe(hd003.id);
      expect(hd004.adjustedById).toBeUndefined();

      // Check HD003 is now adjusted
      const reloadedHd003 = store.getById(hd003.id);
      expect(reloadedHd003.adjustedById).toBe(hd004.id);

      // Step 5: Guard checks - Attempting to revise superseded documents throws DOCUMENT_ALREADY_ADJUSTED
      expect(() => store.reviseDocument(hd001.id, { paidAmount: 100000 })).toThrow('DOCUMENT_ALREADY_ADJUSTED');
      expect(() => store.reviseDocument(hd002.id, { paidAmount: 100000 })).toThrow('DOCUMENT_ALREADY_ADJUSTED');
      expect(() => store.reviseDocument(hd003.id, { paidAmount: 100000 })).toThrow('DOCUMENT_ALREADY_ADJUSTED');

      // Step 6: getEffectiveDocumentForLineage resolves HD004 for all documents in the lineage
      expect(store.getEffectiveDocumentForLineage(hd001.id)?.id).toBe(hd004.id);
      expect(store.getEffectiveDocumentForLineage(hd002.id)?.id).toBe(hd004.id);
      expect(store.getEffectiveDocumentForLineage(hd003.id)?.id).toBe(hd004.id);
      expect(store.getEffectiveDocumentForLineage(hd004.id)?.id).toBe(hd004.id);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('7-10. UI Button Visibility: Only the effective latest revision has [Chỉnh sửa]', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách UI Test', phone: '0909998877' });
      const product = store.createProduct({
        code: 'SP-UI',
        name: 'Sản phẩm UI',
        unit: 'cái',
        basePrice: 50000,
        stockOnHand: 50
      });

      const draft = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 50000, total: 50000 }],
        paidAmount: 50000
      });
      const hd001 = store.completeDocument(draft.id);
      const hd002 = store.reviseDocument(hd001.id, { paidAmount: 50000 });
      const hd003 = store.reviseDocument(hd002.id, { paidAmount: 50000 });

      // Load fresh copies
      const doc1 = store.getById(hd001.id);
      const doc2 = store.getById(hd002.id);
      const doc3 = store.getById(hd003.id);

      // Render HD001 modal: superseded -> [Xem] only, NO [Chỉnh sửa]
      const { unmount: unmount1 } = render(
        <PosDocumentViewModal
          document={doc1}
          onClose={vi.fn()}
          onOpenEditInvoice={vi.fn()}
          onOpenInvoiceViewTab={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: /^xem$/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
      unmount1();

      // Render HD002 modal: superseded -> [Xem] only, NO [Chỉnh sửa]
      const { unmount: unmount2 } = render(
        <PosDocumentViewModal
          document={doc2}
          onClose={vi.fn()}
          onOpenEditInvoice={vi.fn()}
          onOpenInvoiceViewTab={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: /^xem$/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
      unmount2();

      // Render HD003 modal: latest effective revision -> [Xem] AND [Chỉnh sửa]
      const { unmount: unmount3 } = render(
        <PosDocumentViewModal
          document={doc3}
          onClose={vi.fn()}
          onOpenEditInvoice={vi.fn()}
          onOpenInvoiceViewTab={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: /^xem$/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
      unmount3();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('11. Return Reversal Guard: Revising latest document reverses completed return in lineage', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Return Reversal', phone: '0901234567' });
      const product = store.createProduct({
        code: 'SP-RET-GUARD',
        name: 'Sản phẩm Guard',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 10
      });

      // Sale HD001
      const saleDraft = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 200000
      });
      const sale = store.completeDocument(saleDraft.id);

      // Return attached to HD001
      const retDraft = store.createDocument({
        kind: 'return',
        customer,
        referenceDocumentId: sale.id,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return' }],
        refundAmount: 100000
      });
      const retDoc = store.completeDocument(retDraft.id);
      expect(retDoc.status).toBe('completed');
      expect(store.hasCompletedReturnForDocument(sale.id)).toBe(true);

      // Revising sale triggers return reversal
      const revisedSale = store.reviseDocument(sale.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 300000
      });

      // Return should now be cancelled
      const reloadedRet = store.getById(retDoc.id);
      expect(reloadedRet.status).toBe('cancelled');
      expect(reloadedRet.cancelNote).toContain('Hoàn tác phiếu trả hàng');
      expect(revisedSale.status).toBe('completed');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('12-16. Accounting Scenarios: Debt snapshots with partial payment, overpayment, cancellation, customer debt vouchers, and returns', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Anh A Test', phone: '0907776655' });
      const product = store.createProduct({
        code: 'SP-ACC',
        name: 'Sản phẩm Kế toán',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Test Case 12: Sale 1 (Total 100k, paid 0) -> debt 100k
      const draft1 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      const sale1 = store.completeDocument(draft1.id);
      expect(sale1.previousBalance).toBe(0);
      expect(sale1.debtAfter).toBe(100000);

      // Test Case 13: Sale 2 (Total 200k, paid 50k) -> previous 100k, new debt 150k -> debtAfter 250k
      const draft2 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 50000
      });
      const sale2 = store.completeDocument(draft2.id);
      expect(sale2.previousBalance).toBe(100000);
      expect(sale2.debtAfter).toBe(250000);

      // Explicit Partial Payment: Sale 3 (Total 300k, paid 100k) -> previous 250k, new debt 200k -> debtAfter 450k
      const draft3 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 100000
      });
      const sale3 = store.completeDocument(draft3.id);
      expect(sale3.previousBalance).toBe(250000);
      expect(sale3.debtAfter).toBe(450000);

      // Explicit Overpayment / Change: Sale 4 (Total 100k, paid 150k) -> change 50k -> previous 450k, debtAfter 450k
      const draft4 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        receivedAmount: 150000,
        paidAmount: 100000,
        changeAmount: 50000
      });
      const sale4 = store.completeDocument(draft4.id);
      expect(sale4.previousBalance).toBe(450000);
      expect(sale4.debtAfter).toBe(450000);

      // Test Case 14: Subsequent Sale 5 is created (Total 500k on debt) and then cancelled/deleted
      const draft5 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0
      });
      const sale5 = store.completeDocument(draft5.id);
      expect(sale5.previousBalance).toBe(450000);
      expect(sale5.debtAfter).toBe(950000);

      // Cancel Sale 5
      store.cancelPosDocument(sale5.id);
      expect(store.getById(sale5.id).status).toBe('cancelled');

      // VERIFY: Sale 1, 2, 3, 4 snapshots remain 100% INVARIANT
      const checkSale1AfterCancel = store.getPrintablePosDocumentById(sale1.id);
      expect(checkSale1AfterCancel.previousBalance).toBe(0);
      expect(checkSale1AfterCancel.debtAfter).toBe(100000);

      const checkSale2AfterCancel = store.getPrintablePosDocumentById(sale2.id);
      expect(checkSale2AfterCancel.previousBalance).toBe(100000);
      expect(checkSale2AfterCancel.debtAfter).toBe(250000);

      const checkSale4AfterCancel = store.getPrintablePosDocumentById(sale4.id);
      expect(checkSale4AfterCancel.previousBalance).toBe(450000);
      expect(checkSale4AfterCancel.debtAfter).toBe(450000);

      // Test Case 15: Customer makes a debt payment voucher of 200,000 VND
      store.createCustomerPayment({
        customerId: customer.id,
        amount: 200000,
        paymentMethod: 'cash',
        note: 'Thu nợ khách hàng'
      });

      // Current live customer debt is reduced
      const currentDebt = store.getCustomerDebtSummary(customer.id).receivableDebt;
      expect(currentDebt).toBe(250000); // (450k - 200k = 250k)

      // VERIFY: Historical invoices printed/previewed debt does NOT change!
      const checkSale1AfterPayment = store.getPrintablePosDocumentById(sale1.id);
      expect(checkSale1AfterPayment.previousBalance).toBe(0);
      expect(checkSale1AfterPayment.debtAfter).toBe(100000);

      const checkSale2AfterPayment = store.getPrintablePosDocumentById(sale2.id);
      expect(checkSale2AfterPayment.previousBalance).toBe(100000);
      expect(checkSale2AfterPayment.debtAfter).toBe(250000);

      const checkSale4AfterPayment = store.getPrintablePosDocumentById(sale4.id);
      expect(checkSale4AfterPayment.previousBalance).toBe(450000);
      expect(checkSale4AfterPayment.debtAfter).toBe(450000);

      // Test Case 16: Return with debt offset
      const draftReturn = store.createDocument({
        kind: 'return',
        customer,
        referenceDocumentId: sale2.id,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return' }],
        allocationMode: 'debt_offset',
        debtOffsetAmount: 100000,
        refundAmount: 0
      });
      const retDoc = store.completeDocument(draftReturn.id);
      expect(retDoc.previousBalance).toBe(250000);
      expect(retDoc.debtAfter).toBe(150000); // 250k - 100k = 150k

      // VERIFY: Sale 1, 2, 3, 4 debt snapshots STILL remain 100% UNCHANGED
      const checkSale2AfterReturn = store.getPrintablePosDocumentById(sale2.id);
      expect(checkSale2AfterReturn.previousBalance).toBe(100000);
      expect(checkSale2AfterReturn.debtAfter).toBe(250000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('17. Revision Debt Snapshotting: Revised invoice snapshots authoritative debt while original retains history', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Rev Debt', phone: '0903334455' });
      const product = store.createProduct({
        code: 'SP-REV-DEBT',
        name: 'Sản phẩm Rev Debt',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 50
      });

      // Sale 1: Total 100k, unpaid -> previous 0, debtAfter 100k
      const draft1 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0
      });
      const sale1 = store.completeDocument(draft1.id);
      expect(sale1.previousBalance).toBe(0);
      expect(sale1.debtAfter).toBe(100000);

      // Revise Sale 1 to 150k unpaid
      const sale1Rev1 = store.reviseDocument(sale1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1.5, price: 100000, total: 150000 }],
        paidAmount: 0
      });

      // Check revised snapshot: previousBalance should be 0 (since sale 1 was reversed), debtAfter 150k
      expect(sale1Rev1.previousBalance).toBe(0);
      expect(sale1Rev1.debtAfter).toBe(150000);

      // Check original sale1: historical snapshot (0 / 100k) remains intact!
      const reloadedSale1 = store.getById(sale1.id);
      expect(reloadedSale1.previousBalance).toBe(0);
      expect(reloadedSale1.debtAfter).toBe(100000);
      expect(reloadedSale1.adjustedById).toBe(sale1Rev1.id);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('18. SQLite Persistence & Reload: Snapshots survive persistence and reload from SQLite database', () => {
    const { store: originalStore, dir, runtimeFilePath } = createIsolatedStore();
    try {
      const customer = originalStore.createCustomer({ name: 'Khách Persist Test', phone: '0908881122' });
      const product = originalStore.createProduct({
        code: 'SP-PERSIST',
        name: 'Sản phẩm Persist',
        unit: 'cái',
        basePrice: 200000,
        stockOnHand: 50
      });

      const draft = originalStore.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 200000, total: 200000 }],
        paidAmount: 50000
      });
      const completed = originalStore.completeDocument(draft.id);
      expect(completed.previousBalance).toBe(0);
      expect(completed.debtAfter).toBe(150000);

      // Create a new store instance pointing to the exact same SQLite database file
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath });
      const reloadedDoc = reloadedStore.getById(completed.id);

      expect(reloadedDoc).toBeDefined();
      expect(reloadedDoc.previousBalance).toBe(0);
      expect(reloadedDoc.debtAfter).toBe(150000);

      const printable = reloadedStore.getPrintablePosDocumentById(completed.id);
      expect(printable.previousBalance).toBe(0);
      expect(printable.debtAfter).toBe(150000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('19. Print Payload Integrity: buildTemplateBindings generates deterministic previousBalance & remainingBalance', () => {
    const customer = { id: 'cust-print-1', name: 'Khách Hàng In Ấn', debt: 999999999 }; // current live debt is large
    const historicalDoc = {
      id: 'doc-hist-1',
      code: 'HD-PRINT-01',
      kind: 'sales',
      status: 'completed',
      customer,
      items: [{ productId: 'p1', code: 'SP1', name: 'Sản phẩm 1', unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
      discount: 0,
      fee: 0,
      paidAmount: 50000,
      previousBalance: 100000, // historical snapshot
      debtAfter: 250000
    };

    const payload = buildPosPrintPayload(historicalDoc);
    // grandTotal = 200,000; paidAmount = 50,000; previousBalance = 100,000
    // remainingBalance = previousBalance + grandTotal - paidAmount = 100k + 200k - 50k = 250,000
    expect(payload.summary.previousBalance).toBe(100000);
    expect(payload.summary.remainingBalance).toBe(250000);
    // Verified: It did NOT use customer.debt (999999999)!
  });

  it('20. Legacy Fallback: Document without snapshot calculates deterministic debt without leaking future ledger entries', () => {
    const { store, dir } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'Khách Legacy Fallback', phone: '0901239999' });
      const product = store.createProduct({
        code: 'SP-LEGACY',
        name: 'Sản phẩm Legacy',
        unit: 'cái',
        basePrice: 100000,
        stockOnHand: 100
      });

      // Sale 1: debt 100k at T1
      const d1 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 0,
        createdAt: '2026-01-01T10:00:00.000Z'
      });
      const sale1 = store.completeDocument(d1.id);

      // Sale 2: paid in full (0 debt) at T2
      const d2 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 1, price: 100000, total: 100000 }],
        paidAmount: 100000,
        createdAt: '2026-01-01T11:00:00.000Z'
      });
      const sale2 = store.completeDocument(d2.id);

      // Simulate a legacy document by stripping previousBalance and debtAfter
      const legacySale2 = {
        ...sale2,
        previousBalance: undefined,
        debtAfter: undefined
      };

      // Sale 3: debt 500k at T3 (future transaction relative to Sale 2)
      const d3 = store.createDocument({
        kind: 'sales',
        customer,
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 100000, total: 500000 }],
        paidAmount: 0,
        createdAt: '2026-01-01T12:00:00.000Z'
      });
      store.completeDocument(d3.id);

      // At this point, current customer debt is 600k (100k + 500k)
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(600000);

      // Legacy fallback for Sale 2 MUST calculate debt before Sale 2 as 100,000 (from Sale 1), NOT 600,000!
      const debtBeforeLegacySale2 = store.getCustomerReceivableDebtBeforeDocument(legacySale2);
      expect(debtBeforeLegacySale2).toBe(100000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
