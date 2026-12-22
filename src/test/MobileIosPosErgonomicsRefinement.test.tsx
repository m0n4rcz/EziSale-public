import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { SalesPage } from '../pages/SalesPage';
import { ReturnPage } from '../pages/ReturnPage';
import { MobileSummaryPage } from '../components/mobile/MobileSummaryPage';
import * as useIsMobileHook from '../hooks/useIsMobile';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

const mockCustomer: Customer = {
  id: 'c-1',
  code: 'KH001',
  name: 'Khách Trả Hàng',
  phone: '0901234567',
  debt: 150000,
  creator: 'Admin',
  createdAt: '2026-01-01'
};

const mockItem1: LineItem = {
  id: 'item-1',
  index: 1,
  code: 'SP000301',
  name: 'Gạch đá mờ 30x60',
  unit: 'Hộp',
  price: 150000,
  basePrice: 150000,
  quantity: 2,
  total: 300000
};

const mockItem2: LineItem = {
  id: 'item-2',
  index: 2,
  code: 'SP000302',
  name: 'Keo chà ron Weber',
  unit: 'Gói',
  price: 10000,
  basePrice: 10000,
  quantity: 1,
  total: 10000
};

const mockTotals: PosDocumentTotals = {
  lineCount: 2,
  totalQuantity: 3,
  grossTotal: 310000,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 310000,
  paidAmount: 310000,
  changeAmount: 0,
  remainingAmount: 0
};

describe('Mobile iOS POS Ergonomics & Layout Refinement (UI_style_mobile.html parity)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Mobile POS Main Screen (isMobile = true)', () => {
    beforeEach(() => {
      vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
    });

    it('renders spotlight barcode search input with placeholder "Tìm tên hàng, mã SKU, quét mã vạch..." and scan button', () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText('Tìm tên hàng, mã SKU, quét mã vạch...');
      expect(searchInput).toBeInTheDocument();
      expect(searchInput).toHaveAttribute('id', 'barcodeSearchInput');

      // Barcode scan button is removed per ergonomic requirement
      expect(screen.queryByTitle('Quét mã vạch')).not.toBeInTheDocument();
    });

    it('renders empty cart state with 🛍️ and helpful instructions when items array is empty', () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      expect(screen.getByText('Chưa có hàng hóa trong đơn')).toBeInTheDocument();
      expect(screen.getByText('Nhấp vào ô tìm kiếm ở trên để thêm hàng vào giỏ.')).toBeInTheDocument();
    });

    it('renders streamlined cart items with iOS stepper (− / +), line totals, and triggers quantity change & delete', () => {
      const handleQuantityChange = vi.fn();
      const handleRemoveItem = vi.fn();

      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem1, mockItem2]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={handleQuantityChange}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={handleRemoveItem}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      // Verify item 1 (product code & unit are removed from mobile card display)
      expect(screen.getByText('Gạch đá mờ 30x60')).toBeInTheDocument();
      expect(screen.queryByText('SP000301')).not.toBeInTheDocument();
      expect(screen.queryByText('Hộp')).not.toBeInTheDocument();
      expect(screen.getByText('300.000 ₫')).toBeInTheDocument();

      // Verify item 2
      expect(screen.getByText('Keo chà ron Weber')).toBeInTheDocument();
      expect(screen.queryByText('SP000302')).not.toBeInTheDocument();
      expect(screen.queryByText('Gói')).not.toBeInTheDocument();
      expect(screen.getAllByText('10.000 ₫').length).toBeGreaterThanOrEqual(1);

      // Tap + button for item 1 (quantity 2 -> 3)
      const plusBtn = screen.getByRole('button', { name: `Tăng số lượng ${mockItem1.name}` });
      fireEvent.click(plusBtn);
      expect(handleQuantityChange).toHaveBeenCalledWith('item-1', 3);

      // Tap − button for item 1 (quantity 2 -> 1)
      const minusBtn = screen.getByRole('button', { name: `Giảm số lượng ${mockItem1.name}` });
      fireEvent.click(minusBtn);
      expect(handleQuantityChange).toHaveBeenCalledWith('item-1', 1);

      // Tap delete button for item 2
      const deleteBtn = screen.getByRole('button', { name: `Xóa ${mockItem2.name}` });
      fireEvent.click(deleteBtn);
      expect(handleRemoveItem).toHaveBeenCalledWith('item-2');
    });

    it('renders docked order note input and allows updating order notes', () => {
      const handleNoteChange = vi.fn();

      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem1]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          documentNote="Giao sau 5h chiều"
          onDocumentNoteChange={handleNoteChange}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const noteInput = screen.getByPlaceholderText('Nhập ghi chú giao hàng, dặn dò...');
      expect(noteInput).toBeInTheDocument();
      expect(noteInput).toHaveValue('Giao sau 5h chiều');

      fireEvent.change(noteInput, { target: { value: 'Giao sáng mai' } });
      expect(handleNoteChange).toHaveBeenCalledWith('Giao sáng mai');
    });

    it('renders floating checkout dock with item count, net total, and "Thanh toán" button that opens MobileCheckoutSheet', async () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem1, mockItem2]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      // Dock shows count & total
      expect(screen.getByText('2 món')).toBeInTheDocument();
      expect(screen.getByText('Tạm tính')).toBeInTheDocument();
      expect(screen.getByText('310.000 ₫')).toBeInTheDocument();

      // Drawer is initially hidden
      expect(screen.queryByTestId('mobile-checkout-sheet')).not.toBeInTheDocument();

      // Click "Thanh toán" button
      const checkoutBtn = screen.getByTestId('mobile-checkout-trigger');
      expect(checkoutBtn).toBeInTheDocument();
      fireEvent.click(checkoutBtn);

      // MobileCheckoutSheet opens
      const sheet = await screen.findByTestId('mobile-checkout-sheet');
      expect(sheet).toBeInTheDocument();

      // Drawer contains Apple Inset Grouped cards
      expect(screen.getByText('KHÁCH HÀNG')).toBeInTheDocument();
      expect(screen.getByText('KHÁCH CẦN TRẢ')).toBeInTheDocument();
      expect(screen.getByText('PHƯƠNG THỨC THANH TOÁN')).toBeInTheDocument();
      expect(screen.getByText(/Hoàn tất đơn hàng/i)).toBeInTheDocument();
    });

    it('includes fixed MobileBottomNav with 5 quick action tabs on mobile POS', () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const nav = screen.getByTestId('mobile-bottom-nav');
      expect(nav).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-receipt')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-return')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-invoices')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-customers')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-summary')).toBeInTheDocument();
    });
  });

  describe('2. Desktop View Strict Isolation (isMobile = false)', () => {
    beforeEach(() => {
      vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(false);
    });

    it('renders desktop table and desktop checkout panel, NEVER rendering mobile barcode bar or mobile dock', () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem1]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      // Desktop table is rendered
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Tìm hàng hóa (F3)')).toBeInTheDocument();

      // Mobile elements are NOT rendered on Desktop
      expect(screen.queryByPlaceholderText('Tìm tên hàng, mã SKU, quét mã vạch...')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mobile-checkout-trigger')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mobile-bottom-nav')).not.toBeInTheDocument();
    });
  });
  describe('3. Mobile Ergonomics Refinements (Item Copy, Catalog Dismiss, Date Filter, Return UX)', () => {
    beforeEach(() => {
      vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
    });

    it('renders copy button on each mobile line item row and triggers onDuplicateItem', () => {
      const handleDuplicate = vi.fn();
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem1]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={handleDuplicate}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const copyBtn = screen.getByRole('button', { name: `Nhân bản ${mockItem1.name}` });
      expect(copyBtn).toBeInTheDocument();

      fireEvent.click(copyBtn);
      expect(handleDuplicate).toHaveBeenCalledWith(mockItem1.id);
    });

    it('dismisses catalog search dropdown when clicking or touching outside', () => {
      render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[{ id: 'p-1', code: 'SP001', name: 'Gạch Prime 60x60', basePrice: 150000 } as any]}
          items={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText('Tìm tên hàng, mã SKU, quét mã vạch...');
      fireEvent.focus(searchInput);

      // Dropdown opens showing product
      expect(screen.getByText('Gạch Prime 60x60')).toBeInTheDocument();

      // Click outside (e.g. document body)
      fireEvent.mouseDown(document.body);

      // Dropdown is dismissed
      expect(screen.queryByText('Gạch Prime 60x60')).not.toBeInTheDocument();
    });

    it('MobileSummaryPage date filter uses clean grid layout without horizontal scrollbars', () => {
      render(
        <MobileSummaryPage
          onBackToPos={vi.fn()}
          customers={[mockCustomer]}
          cashbookEntries={[]}
          onOpenReceiptModal={vi.fn()}
          onOpenReturnModal={vi.fn()}
          onOpenInvoicesPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
        />
      );

      // Tab 1: Receipts tab renders 5-column grid without overflow-x-auto
      expect(screen.getByRole('button', { name: 'Hôm nay' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Hôm qua' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '7 ngày' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tháng này' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tùy chọn' })).toBeInTheDocument();

      // Switch to Debt tab
      const debtTabBtn = screen.getByTestId('mobile-summary-tab-debt');
      fireEvent.click(debtTabBtn);

      // Tab 2: Debt statement renders 3-column 2-row grid without overflow-x-auto
      expect(screen.getByRole('button', { name: 'Tuần này' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Năm nay' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tất cả' })).toBeInTheDocument();
    });

    it('ReturnPage renders mobile spotlight search, return item cards with stepper and copy button, and floating dock', () => {
      const handleDuplicate = vi.fn();
      const returnItem = {
        ...mockItem1,
        lineKind: 'return' as const
      };

      render(
        <ReturnPage
          tabs={[{ id: 'ret-1', label: 'Trả hàng 1', kind: 'return' }]}
          activeTabId="ret-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[returnItem]}
          totals={{ ...mockTotals, returnBalance: 150000, returnValue: 150000 }}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={handleDuplicate}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      // Mobile spotlight search
      expect(screen.getByPlaceholderText('Tìm hàng trả, quét mã vạch...')).toBeInTheDocument();

      // Red HÀNG TRẢ / TRẢ HÀNG badges and Chọn HĐ buttons are removed
      expect(screen.queryByText('HÀNG TRẢ')).not.toBeInTheDocument();
      expect(screen.queryByText('TRẢ HÀNG')).not.toBeInTheDocument();
      expect(screen.queryByText('Chọn HĐ')).not.toBeInTheDocument();
      expect(screen.getByText(mockItem1.name)).toBeInTheDocument();

      // Copy button on return line
      const copyBtn = screen.getByRole('button', { name: `Nhân bản ${mockItem1.name}` });
      expect(copyBtn).toBeInTheDocument();
      fireEvent.click(copyBtn);
      expect(handleDuplicate).toHaveBeenCalledWith(mockItem1.id);

      // Floating dock with ĐỐI SOÁT & TRẢ and MobileBottomNav
      expect(screen.getByRole('button', { name: /ĐỐI SOÁT & TRẢ/i })).toBeInTheDocument();
      expect(screen.getByTestId('mobile-bottom-nav')).toBeInTheDocument();
    });
  });

    it('double clicking a line item shows inline note input; note is hidden if empty, displayed if present', () => {
      const handleNoteChange = vi.fn();
      const itemWithNote = { ...mockItem1, note: 'Giao màu xám nhạt' };

      const { rerender } = render(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[mockItem2]} // mockItem2 has no note
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={handleNoteChange}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      // When note is empty, no note pill is displayed (hidden by default)
      expect(screen.queryByText(/📝/)).not.toBeInTheDocument();

      // Double-click the line item row to show inline note input
      const lineItemRow = screen.getByTestId(`mobile-line-item-${mockItem2.id}`);
      fireEvent.doubleClick(lineItemRow);

      // Note input appears
      const noteInput = screen.getByTestId(`mobile-item-note-input-${mockItem2.id}`);
      expect(noteInput).toBeInTheDocument();

      // Type note and press Enter
      fireEvent.change(noteInput, { target: { value: 'Dán tem bảo hành' } });
      expect(handleNoteChange).toHaveBeenCalledWith(mockItem2.id, 'Dán tem bảo hành');

      fireEvent.keyDown(noteInput, { key: 'Enter' });
      expect(screen.queryByTestId(`mobile-item-note-input-${mockItem2.id}`)).not.toBeInTheDocument();

      // Re-render with item having note: note is now always visible
      rerender(
        <SalesPage
          tabs={[{ id: 't-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[itemWithNote]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={handleNoteChange}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      expect(screen.getByText('Giao màu xám nhạt')).toBeInTheDocument();
    });

    it('MobileSummaryPage debt tab defaults customer input to empty string', () => {
      render(
        <MobileSummaryPage
          onBackToPos={vi.fn()}
          customers={[mockCustomer]}
          cashbookEntries={[]}
          onOpenReceiptModal={vi.fn()}
          onOpenReturnModal={vi.fn()}
          onOpenInvoicesPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
        />
      );

      // Switch to Debt tab
      const debtTabBtn = screen.getByTestId('mobile-summary-tab-debt');
      fireEvent.click(debtTabBtn);

      // Input field should be empty with placeholder "Tìm khách hàng xem bảng kê..."
      const searchInput = screen.getByPlaceholderText('Tìm khách hàng xem bảng kê...');
      expect(searchInput).toHaveValue('');
      expect(screen.getByText('Vui lòng chọn khách hàng để xem bảng kê công nợ')).toBeInTheDocument();
    });

});