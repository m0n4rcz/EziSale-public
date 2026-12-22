import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { ReturnPage } from '../pages/ReturnPage';
import { SalesPage } from '../pages/SalesPage';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('Invoice Date Edit in Edit Mode Regression Tests', () => {
  const dummyCustomer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Khách hàng thử nghiệm',
    phone: '0901234567',
    debt: 0
  };

  const dummyTotals = {
    grossTotal: 100000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 100000,
    paidAmount: 100000,
    receivedAmount: 100000,
    changeAmount: 0
  };

  it('1. Draft document: DatePicker is enabled and onInvoiceDateChange is fired', () => {
    const onDateChange = vi.fn();
    render(
      <PaymentSidebar
        screenMode="sales"
        status="draft"
        customer={dummyCustomer}
        totals={dummyTotals}
        invoiceDate="2026-03-01T12:00:00.000Z"
        onInvoiceDateChange={onDateChange}
      />
    );

    const dateInput = screen.getByTitle('Ngày lập phiếu (Backdate)');
    expect(dateInput).toBeInTheDocument();
    expect(dateInput).not.toBeDisabled();
    expect(dateInput.value).toBe('2026-03-01');

    fireEvent.change(dateInput, { target: { value: '2026-03-05' } });
    expect(onDateChange).toHaveBeenCalled();
  });

  it('2. Edit completed invoice: DatePicker is ENABLED when canCompleteCompleted=true (Edit mode)', () => {
    const onDateChange = vi.fn();
    render(
      <PaymentSidebar
        screenMode="sales"
        status="completed"
        canCompleteCompleted={true}
        customer={dummyCustomer}
        totals={dummyTotals}
        invoiceDate="2026-03-01T12:00:00.000Z"
        onInvoiceDateChange={onDateChange}
      />
    );

    const dateInput = screen.getByTitle('Ngày lập phiếu (Backdate)');
    expect(dateInput).toBeInTheDocument();
    // In edit mode (canCompleteCompleted=true), date picker must NOT be disabled
    expect(dateInput).not.toBeDisabled();

    fireEvent.change(dateInput, { target: { value: '2026-03-02' } });
    expect(onDateChange).toHaveBeenCalled();
  });

  it('3. Read-only completed invoice: DatePicker is DISABLED when canCompleteCompleted=false', () => {
    render(
      <PaymentSidebar
        screenMode="sales"
        status="completed"
        canCompleteCompleted={false}
        customer={dummyCustomer}
        totals={dummyTotals}
        invoiceDate="2026-03-01T12:00:00.000Z"
      />
    );

    const dateInput = screen.getByTitle('Ngày lập phiếu (Backdate)');
    expect(dateInput).toBeInTheDocument();
    // In read-only mode, date picker must be disabled
    expect(dateInput).toBeDisabled();
  });

  it('4. Backend store: Allows invoiceDate patch on completed sales invoice, updates in-place without sequence jump', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-date-edit-'));
    try {
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });

      // Create and complete a sales document
      const doc = store.createDocument({ kind: 'sales', customer: dummyCustomer });
      const initialSequence = store.sequence;
      const initialId = doc.id;
      const initialCode = doc.code;

      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 2, price: 50000 }]
      });
      const completed = store.completeDocument(doc.id);
      expect(completed.status).toBe('completed');
      const completedCode = completed.code;
      const sequenceAfterComplete = store.sequence;

      // Now edit invoiceDate on the completed document
      const newInvoiceDate = '2026-02-15T12:00:00.000Z';
      const updated = store.updateDocument(completed.id, {
        invoiceDate: newInvoiceDate
      });

      // Verification:
      // 1. New date is saved
      expect(updated.invoiceDate).toBe(newInvoiceDate);
      // 2. Identity preserved: id, code unchanged
      expect(updated.id).toBe(initialId);
      expect(updated.code).toBe(completedCode);
      // 3. Monotonic sequence did NOT increment
      expect(store.sequence).toBe(sequenceAfterComplete);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('5. Persistence & Reload: Reloading store retains updated invoiceDate', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-date-reload-'));
    try {
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store1 = new PosDocumentsStore({ runtimeFilePath: runtimePath });

      const doc = store1.createDocument({ kind: 'sales', customer: dummyCustomer });
      store1.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 100000 }]
      });
      const completed = store1.completeDocument(doc.id);

      const targetDate = '2026-01-20T12:00:00.000Z';
      store1.updateDocument(completed.id, { invoiceDate: targetDate });

      // Re-instantiate store from persisted disk snapshot
      const store2 = new PosDocumentsStore({ runtimeFilePath: runtimePath });
      const reloadedDoc = store2.getById(completed.id);

      expect(reloadedDoc).toBeDefined();
      expect(reloadedDoc.invoiceDate).toBe(targetDate);
      expect(reloadedDoc.id).toBe(completed.id);
      expect(reloadedDoc.code).toBe(completed.code);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('6. Consistency: Updating invoiceDate synchronizes related customer debt entries without modifying debt amount or stockOnHand', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-date-consistency-'));
    try {
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });

      // Create product with stock
      const product = store.createProduct({
        code: 'SP01',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        basePrice: 100000,
        stockOnHand: 10
      });
      const initialStock = product.stockOnHand;

      // Create customer with debt on purchase
      const doc = store.createDocument({
        kind: 'sales',
        customer: dummyCustomer
      });
      store.updateDocument(doc.id, {
        items: [{ id: product.id, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000 }],
        paidAmount: 0 // Debt of 100k
      });
      const completed = store.completeDocument(doc.id);

      const debtEntriesBefore = store.customerDebtEntries.filter((e) => e.documentId === completed.id);
      expect(debtEntriesBefore.length).toBeGreaterThan(0);
      const stockAfterComplete = store.getProducts().find((p) => p.id === product.id).stockOnHand;

      // Update invoiceDate
      const newDate = '2026-02-01T12:00:00.000Z';
      store.updateDocument(completed.id, { invoiceDate: newDate });

      // Debt entries should now have updated createdAt matching the invoiceDate
      const debtEntriesAfter = store.customerDebtEntries.filter((e) => e.documentId === completed.id);
      expect(debtEntriesAfter.length).toBe(debtEntriesBefore.length);
      debtEntriesAfter.forEach((entry) => {
        expect(entry.createdAt).toBe(newDate);
      });

      // Stock on hand must remain completely unchanged
      const stockAfterDateEdit = store.getProducts().find((p) => p.id === product.id).stockOnHand;
      expect(stockAfterDateEdit).toBe(stockAfterComplete);

      // Returnable invoices should also reflect updated date
      const returnables = store.getReturnableInvoices();
      const returnable = returnables.find((r) => r.id === completed.id);
      if (returnable) {
        expect(returnable.createdAt).toBe(newDate);
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('7. Immutability protection: Modifying items or staff on completed invoice directly still throws COMPLETED_DOCUMENT_IMMUTABLE', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-date-guard-'));
    try {
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });

      const doc = store.createDocument({ kind: 'sales', customer: dummyCustomer });
      store.updateDocument(doc.id, {
        items: [{ id: 'item-1', code: 'SP01', name: 'Sản phẩm 1', unit: 'Cái', quantity: 1, price: 50000 }]
      });
      const completed = store.completeDocument(doc.id);

      // Attempting to change items directly on completed document must fail
      expect(() => {
        store.updateDocument(completed.id, {
          items: [{ id: 'item-2', code: 'SP02', name: 'Sản phẩm 2', unit: 'Cái', quantity: 5, price: 10000 }]
        });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

      // Attempting to change staff directly on completed document must fail
      expect(() => {
        store.updateDocument(completed.id, { staff: 'Người khác' });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

      // Attempting to change paidAmount directly on completed document must fail
      expect(() => {
        store.updateDocument(completed.id, { paidAmount: 0 });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('8. Return invoice edit mode: DatePicker is supported on ReturnPage and in updateDocument', () => {
    const onDateChange = vi.fn();
    render(
      <ReturnPage
        tabs={[{ id: 'update-ret-1', label: 'Update TH0001', kind: 'return' }]}
        activeTabId="update-ret-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        customers={[dummyCustomer]}
        products={[]}
        totals={{ ...dummyTotals, returnValue: 50000, returnBalance: 50000 }}
        status="completed"
        canCompleteCompleted={true}
        paymentMethod="cash"
        invoiceDate="2026-03-01T12:00:00.000Z"
        onInvoiceDateChange={onDateChange}
        onToggleMenu={() => {}}
        onOpenReturnInvoiceModal={() => {}}
        onOpenInventoryPage={() => {}}
        onSearchReturnProduct={() => {}}
        onSearchExchangeProduct={() => {}}
        onOpenCustomerModal={() => {}}
        onAssignCustomer={() => {}}
        onDiscountChange={() => {}}
        onFeeChange={() => {}}
        onPaidAmountChange={() => {}}
        onPaymentMethodChange={() => {}}
        onCompleteDocument={() => {}}
        onSelectTab={() => {}}
        onAddTab={() => {}}
        onCloseTab={() => {}}
        onQuantityChange={() => {}}
        onPriceChange={() => {}}
        onPricingChange={() => {}}
        onNoteChange={() => {}}
        onDuplicateItem={() => {}}
        onRemoveItem={() => {}}
        onOpenCustomerDetails={() => {}}
      />
    );

    const dateInput = screen.getByTitle('Ngày lập phiếu (Backdate)');
    expect(dateInput).toBeInTheDocument();
    expect(dateInput).not.toBeDisabled();
    expect(dateInput.value).toBe('2026-03-01');

    fireEvent.change(dateInput, { target: { value: '2026-02-28' } });
    expect(onDateChange).toHaveBeenCalled();
  });
});
