import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { resolve } from 'node:path';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
// @ts-expect-error JS store module without .d.ts declaration
import { calculateDebtSummaryFromEntries, PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildSalesInvoicePayload } from '../lib/printEngine/payloadBuilders';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import { InvoiceDetailSheetModal } from '../components/modals/InvoiceDetailSheetModal';
import { SalesPage } from '../pages/SalesPage';

function createIsolatedStore() {
  const tmpDir = resolve(process.cwd(), '.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_incidents_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
  const store = new PosDocumentsStore({ runtimeFilePath: tempPath, seedDocuments: [] });
  const cleanup = () => {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        if (existsSync(tempPath + suffix)) unlinkSync(tempPath + suffix);
      } catch {}
    }
  };
  return { store, cleanup };
}

describe('Production Incidents Regression Suite (P0/P1/P2)', () => {
  it('P0.2: legacy customer_refund overpayment is reflected in availableCredit and consistent with netBalance', () => {
    const entries = [
      { id: '1', entryType: 'sales_debt', amount: 8991000, direction: 'increase' },
      { id: '2', entryType: 'sales_debt', amount: 2750000, direction: 'increase' },
      { id: '3', entryType: 'debt_payment', amount: 11741000, direction: 'decrease' },
      { id: '4', entryType: 'customer_refund', amount: 6000000, direction: 'decrease' }
    ];
    const summary = calculateDebtSummaryFromEntries(entries);
    expect(summary.receivableDebt).toBe(0);
    expect(summary.availableCredit).toBe(6000000);
    expect(summary.netBalance).toBe(-6000000);

    // Consuming that credit via credit_offset settles it cleanly to 0
    const afterOffset = calculateDebtSummaryFromEntries([
      ...entries,
      { id: '5', entryType: 'credit_offset', amount: 6000000, direction: 'decrease' }
    ]);
    expect(afterOffset.receivableDebt).toBe(0);
    expect(afterOffset.availableCredit).toBe(0);
    expect(afterOffset.netBalance).toBe(0);
  });

  it('P0.1: draft sales invoice print includes PHIẾU TẠM watermark while completed print does not', () => {
    const baseDoc: any = {
      id: 'sales-draft-1',
      code: 'TAM001',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'c1', code: 'KH01', name: 'C MAI', debt: 0, credit: 0 },
      items: [{ id: 'l1', code: 'SP1', name: '3060', unit: 'MÉT', quantity: 2, price: 100000, total: 200000, note: 'DATALA004' }],
      discount: 0,
      fee: 0,
      paidAmount: 0
    };

    const draftHtml = renderSalesInvoiceHtml(DEFAULT_SALES_INVOICE_TEMPLATE, buildSalesInvoicePayload(baseDoc));
    expect(draftHtml).toContain('PHIẾU TẠM (CHƯA HOÀN TẤT)');

    const completedHtml = renderSalesInvoiceHtml(
      DEFAULT_SALES_INVOICE_TEMPLATE,
      buildSalesInvoicePayload({ ...baseDoc, status: 'completed', code: 'HD001' })
    );
    expect(completedHtml).not.toContain('PHIẾU TẠM (CHƯA HOÀN TẤT)');
  });

  it('P1.1: completed sales invoice allows itemNotes metadata patch without mutating totals or requiring revision', () => {
    const { store, cleanup } = createIsolatedStore();
    try {
      const customer = store.createCustomer({ name: 'C MAI TEST', phone: '0901234567' });
      const product = store.createProduct({ name: 'VÒI', unit: 'CÁI', basePrice: 385000, stockOnHand: 10 });
      const draft = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [{ id: 'line-1', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 2, price: 150000, note: 'OLD' }]
      });
      const completed = store.completeDocument(draft.id, { expectedVersion: draft.version, requireVersion: true });
      const originalTotal = completed.items[0].total;

      const updated = store.updateDocument(
        completed.id,
        { itemNotes: { 'line-1': '27C CASA' }, note: 'Giao sáng' },
        { expectedVersion: completed.version, requireVersion: true }
      );

      expect(updated.items[0].note).toBe('27C CASA');
      expect(updated.items[0].total).toBe(originalTotal);
      expect(updated.note).toBe('Giao sáng');
      expect(updated.version).toBe(completed.version + 1);

      // Non-metadata mutations remain blocked on completed documents
      expect(() =>
        store.updateDocument(completed.id, { discount: 5000 }, { expectedVersion: updated.version, requireVersion: true })
      ).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');
    } finally {
      cleanup();
    }
  });

  it('P1.2 & P1.3: InvoiceDetailSheetModal shows inline error when onSaveNote rejects and labels View POS when onEdit is absent', async () => {
    const invoice: any = {
      id: 'inv-1',
      code: 'HD1163',
      status: 'Hoàn thành',
      rawStatus: 'completed',
      createdAt: '2026-11-04T06:56:37.975Z',
      customerName: 'C MAI',
      total: 5545600,
      discount: 0,
      amountDue: 5545600,
      paidAmount: 0,
      items: []
    };
    const onSaveNote = vi.fn().mockRejectedValue(new Error('Lỗi xung đột phiên bản'));
    const onOpenPos = vi.fn();

    render(
      <InvoiceDetailSheetModal
        invoice={invoice}
        onClose={vi.fn()}
        onSaveNote={onSaveNote}
        onOpenPos={onOpenPos}
      />
    );

    expect(screen.getByText('Xem POS')).toBeInTheDocument();
    expect(screen.queryByText('Chỉnh sửa')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Lưu ghi chú'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Lỗi xung đột phiên bản');
    });
  });

  it('P2.1 & P1.3: Desktop SalesPage decimal quantity input accepts 10.24 / 10,24 directly without forcing leading 0, and shows read-only banner', () => {
    const onQuantityChange = vi.fn();
    const onSwitchViewToEdit = vi.fn();
    const baseProps: any = {
      tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: 'tab-1',
      menuOpen: false,
      items: [
        {
          id: 'item-1',
          index: 1,
          code: 'SP01',
          name: 'Gạch 3060',
          unit: 'MÉT',
          quantity: 1,
          price: 241000,
          basePrice: 241000,
          total: 241000,
          note: ''
        }
      ],
      customer: { id: 'c1', code: 'KH01', name: 'C MAI', debt: 0, credit: 0 },
      customers: [],
      products: [],
      totals: {
        subtotal: 241000,
        discount: 0,
        fee: 0,
        grandTotal: 241000,
        paidAmount: 0,
        changeAmount: 0,
        debtAmount: 241000,
        creditUsed: 0,
        amountDueAfterCredit: 241000
      },
      status: 'draft',
      paymentMethod: 'cash',
      onToggleMenu: vi.fn(),
      onOpenCustomerModal: vi.fn(),
      onOpenCustomerDetails: vi.fn(),
      onOpenDashboard: vi.fn(),
      onOpenReturnInvoiceModal: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenOrdersPage: vi.fn(),
      onOpenReportsPage: vi.fn(),
      onSearchProduct: vi.fn(),
      onAssignCustomer: vi.fn(),
      onDiscountChange: vi.fn(),
      onPaidAmountChange: vi.fn(),
      onPaymentMethodChange: vi.fn(),
      onCompleteDocument: vi.fn(),
      onSelectTab: vi.fn(),
      onAddTab: vi.fn(),
      onAddReturnTab: vi.fn(),
      onCloseTab: vi.fn(),
      onQuantityChange,
      onPriceChange: vi.fn(),
      onNoteChange: vi.fn(),
      onRemoveItem: vi.fn(),
      onDuplicateItem: vi.fn()
    };

    const { rerender } = render(<SalesPage {...baseProps} />);
    const qtyInput = screen.getByLabelText('Số lượng Gạch 3060') as HTMLInputElement;

    // Focus, clear completely, then type 10.24 directly without forcing 0
    fireEvent.focus(qtyInput);
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(qtyInput.value).toBe('');
    expect(onQuantityChange).not.toHaveBeenCalledWith('item-1', 0);

    fireEvent.change(qtyInput, { target: { value: '10.' } });
    expect(qtyInput.value).toBe('10.');

    fireEvent.change(qtyInput, { target: { value: '10.0' } });
    expect(qtyInput.value).toBe('10.0');

    fireEvent.change(qtyInput, { target: { value: '10.24' } });
    expect(qtyInput.value).toBe('10.24');
    expect(onQuantityChange).toHaveBeenLastCalledWith('item-1', 10.24);

    // Comma decimal separator also works
    fireEvent.change(qtyInput, { target: { value: '21,6' } });
    expect(qtyInput.value).toBe('21.6');
    expect(onQuantityChange).toHaveBeenLastCalledWith('item-1', 21.6);

    // Read-only banner & switch-to-edit button for admin
    rerender(<SalesPage {...baseProps} isReadOnly={true} isCashier={false} onSwitchViewToEdit={onSwitchViewToEdit} />);
    expect(screen.getByTestId('pos-readonly-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pos-readonly-switch-to-edit'));
    expect(onSwitchViewToEdit).toHaveBeenCalledTimes(1);

    // Switch-to-edit hidden for cashier
    rerender(<SalesPage {...baseProps} isReadOnly={true} isCashier={true} onSwitchViewToEdit={onSwitchViewToEdit} />);
    expect(screen.queryByTestId('pos-readonly-switch-to-edit')).not.toBeInTheDocument();
  });
});
