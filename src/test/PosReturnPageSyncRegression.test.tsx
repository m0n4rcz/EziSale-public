import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReturnPage } from '../pages/ReturnPage';
import type { Customer, PosDocumentTotals, Product } from '../types/sales';

describe('PosReturnPageSyncRegression', () => {
  const dummyCustomer: Customer = {
    id: 'c-1',
    code: 'KH01',
    name: 'Công ty XD Thắng Lợi',
    debt: 5000000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 2,
    grossTotal: 200000,
    returnValue: 200000,
    exchangeValue: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 200000,
    paidAmount: 0,
    remainingAmount: 0,
    returnBalance: 200000
  };

  const dummyProducts: Product[] = [
    {
      id: 'p-1',
      code: 'XM01',
      name: 'Xi măng Nghi Sơn',
      category: 'VLXD',
      basePrice: 85000,
      unit: 'Bao',
      stockOnHand: 150
    },
    {
      id: 'p-2',
      code: 'G01',
      name: 'Gạch ống 4 lỗ',
      category: 'VLXD',
      basePrice: 1200,
      unit: 'Viên',
      stockOnHand: 5000
    }
  ];

  it('renders ExchangeProductSearchBar and triggers onSearchExchangeProduct on submit', () => {
    const onSearchExchangeProduct = vi.fn();

    render(
      <ReturnPage
        tabs={[{ id: 'tab-1', label: 'Trả hàng 1', kind: 'return' }]}
        activeTabId="tab-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        customers={[dummyCustomer]}
        products={dummyProducts}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        onSearchReturnProduct={vi.fn()}
        onSearchExchangeProduct={onSearchExchangeProduct}
        onOpenCustomerModal={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onFeeChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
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
        onRemoveItem={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onToggleMenu={vi.fn()}
      />
    );

    const exchangeInput = screen.getByPlaceholderText(/Tìm.*hàng đổi/i);
    expect(exchangeInput).toBeInTheDocument();

    // Type and press Enter
    fireEvent.change(exchangeInput, { target: { value: 'XM01' } });
    fireEvent.keyDown(exchangeInput, { key: 'Enter', code: 'Enter' });
    expect(onSearchExchangeProduct).toHaveBeenCalledWith('XM01');
  });

  it('renders documentNote delivery alert in ReturnPage PaymentSidebar', () => {
    render(
      <ReturnPage
        tabs={[{ id: 'tab-1', label: 'Trả hàng 1', kind: 'return' }]}
        activeTabId="tab-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        customers={[dummyCustomer]}
        products={dummyProducts}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        documentNote="Xe tải thu hồi gạch vỡ, cước 100k"
        onSearchReturnProduct={vi.fn()}
        onSearchExchangeProduct={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onFeeChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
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
        onRemoveItem={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onToggleMenu={vi.fn()}
      />
    );

    const noteAlert = screen.getByTestId('pos-document-note-summary');
    expect(noteAlert).toBeInTheDocument();
    expect(noteAlert).toHaveValue('Xe tải thu hồi gạch vỡ, cước 100k');
  });
});
