import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SalesPage } from '../pages/SalesPage';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

const mockCustomer: Customer = {
  id: 'cust-1',
  code: 'KH001',
  name: 'Anh Nam Long An',
  phone: '0909123456',
  debt: 500000,
  creator: 'Admin',
  createdAt: '2026-01-01'
};

const mockItem: LineItem = {
  id: 'item-1',
  index: 1,
  code: 'SP001',
  name: 'Sơn nước Dulux Weathershield 5L',
  price: 450000,
  basePrice: 450000,
  quantity: 2,
  total: 900000,
  unit: 'Thùng'
};

const mockTotals: PosDocumentTotals = {
  lineCount: 1,
  totalQuantity: 2,
  grossTotal: 900000,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 900000,
  paidAmount: 900000,
  changeAmount: 0,
  remainingAmount: 0
};

describe('SalesPage UI Enhancements (Immediate Delete & Khách trả)', () => {
  function renderSalesPage(overrides: Partial<React.ComponentProps<typeof SalesPage>> = {}) {
    const handleRemoveItem = vi.fn();
    const handlePaidAmountChange = vi.fn();

    const result = render(
      <SalesPage
        tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="tab-1"
        menuOpen={false}
        items={[mockItem]}
        customer={mockCustomer}
        customers={[mockCustomer]}
        products={[]}
        totals={mockTotals}
        status="draft"
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onSearchProduct={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={handlePaidAmountChange}
        onPaymentMethodChange={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={handleRemoveItem}
        {...overrides}
      />
    );

    return { ...result, handleRemoveItem, handlePaidAmountChange };
  }

  it('1. Immediately deletes item when trash can button is clicked without confirmation prompt or modal', () => {
    const { handleRemoveItem } = renderSalesPage();

    const deleteBtn = screen.getByRole('button', { name: `Xóa ${mockItem.name}` });
    expect(deleteBtn).toBeInTheDocument();

    // Click trash can button once
    fireEvent.click(deleteBtn);

    // Should call onRemoveItem immediately
    expect(handleRemoveItem).toHaveBeenCalledWith('item-1');
    expect(handleRemoveItem).toHaveBeenCalledTimes(1);

    // No confirmation button "Xác nhận" or dialog should be rendered
    expect(screen.queryByRole('button', { name: /Xác nhận/i })).not.toBeInTheDocument();
  });

  it('2. Does not show deleted notification banner or undo action', () => {
    const { handleRemoveItem } = renderSalesPage();

    const deleteBtn = screen.getByRole('button', { name: `Xóa ${mockItem.name}` });
    fireEvent.click(deleteBtn);

    // No undo banner or button "Hoàn tác"
    expect(screen.queryByText(/Đã xóa/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /hoàn tác/i })).not.toBeInTheDocument();
  });

  it('3. Renders clean label "Khách trả" without verbose "Khách đưa (Khách đã trả)"', () => {
    renderSalesPage();

    // "Khách trả" label is present
    expect(screen.getByText('Khách trả')).toBeInTheDocument();

    // Redundant text "Khách đưa (Khách đã trả)" is absent
    expect(screen.queryByText(/Khách đưa \(Khách đã trả\)/i)).not.toBeInTheDocument();
  });

  it('4. Allows entering amount into "Khách trả" input and fires onPaidAmountChange', () => {
    const { handlePaidAmountChange } = renderSalesPage();

    const paidInput = screen.getByLabelText('Khách trả');
    expect(paidInput).toBeInTheDocument();

    fireEvent.change(paidInput, { target: { value: '500.000' } });
    expect(handlePaidAmountChange).toHaveBeenCalledWith(500000);
  });
});
