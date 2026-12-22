/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReturnPage } from '../pages/ReturnPage';
import { SalesPage } from '../pages/SalesPage';
import { ReturnDetailSheetModal } from '../components/modals/ReturnDetailSheetModal';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';
import type { OrderReturnRow } from '../pages/OrderReturnsPage';

describe('Return Adjustment vs Read-Only Distinction & Pricing Discount Regression Tests', () => {
  const mockCustomer: Customer = {
    id: 'c1',
    code: 'KH001',
    name: 'A ĐỨC',
    phone: '0901234567',
    address: 'Bến Lức',
    debt: 1500000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const mockItemWithoutDiscount: LineItem = {
    id: 'item-ret-1',
    index: 1,
    code: 'SP01',
    name: 'San pham test',
    unit: 'cái',
    quantity: 1,
    price: 1500000,
    basePrice: 1500000,
    discountType: 'amount',
    discountValue: 0,
    total: 1500000,
    lineKind: 'return',
    stockOnHand: 10,
    note: ''
  };

  const mockItemWithAmountDiscount: LineItem = {
    id: 'item-ret-2',
    index: 2,
    code: 'SP02',
    name: 'San pham giam tien',
    unit: 'cái',
    quantity: 1,
    price: 1400000,
    basePrice: 1500000,
    discountType: 'amount',
    discountValue: 100000,
    total: 1400000,
    lineKind: 'return',
    stockOnHand: 10,
    note: ''
  };

  const mockItemWithPercentDiscount: LineItem = {
    id: 'item-ret-3',
    index: 3,
    code: 'SP03',
    name: 'San pham giam phan tram',
    unit: 'cái',
    quantity: 1,
    price: 900000,
    basePrice: 1000000,
    discountType: 'percent',
    discountValue: 10,
    total: 900000,
    lineKind: 'return',
    stockOnHand: 10,
    note: ''
  };

  const mockTotals: PosDocumentTotals = {
    lineCount: 3,
    totalQuantity: 3,
    grossTotal: 3800000,
    returnValue: 3800000,
    exchangeValue: 0,
    discountTotal: 200000,
    feeTotal: 0,
    netTotal: 3800000,
    paidAmount: 0,
    remainingAmount: 0,
    returnBalance: 3800000
  };

  const baseReturnProps = {
    menuOpen: false,
    items: [mockItemWithoutDiscount, mockItemWithAmountDiscount, mockItemWithPercentDiscount],
    customer: mockCustomer,
    customers: [mockCustomer],
    products: [],
    totals: mockTotals,
    paymentMethod: 'cash' as const,
    onToggleMenu: vi.fn(),
    onOpenReturnInvoiceModal: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onSearchReturnProduct: vi.fn(),
    onSearchExchangeProduct: vi.fn(),
    onOpenCustomerModal: vi.fn(),
    onAssignCustomer: vi.fn(),
    onDiscountChange: vi.fn(),
    onFeeChange: vi.fn(),
    onPaidAmountChange: vi.fn(),
    onPaymentMethodChange: vi.fn(),
    onCompleteDocument: vi.fn(),
    onSelectTab: vi.fn(),
    onAddTab: vi.fn(),
    onCloseTab: vi.fn(),
    onQuantityChange: vi.fn(),
    onPriceChange: vi.fn(),
    onUnitChange: vi.fn(),
    onPricingChange: vi.fn(),
    onNoteChange: vi.fn(),
    onDuplicateItem: vi.fn(),
    onRemoveItem: vi.fn(),
    onOpenCustomerDetails: vi.fn(),
  };

  describe('1. Adjustment Mode in ReturnPage & Discount Types (% vs VND)', () => {
    it('unlocks controls, removes amber banner, and clearly distinguishes % and VND discounts with % sign', () => {
      const onQuantityChange = vi.fn();
      const onRemoveItem = vi.fn();
      const onCompleteDocument = vi.fn();
      const onPricingChange = vi.fn();
      const onPriceChange = vi.fn();

      render(
        <ReturnPage
          {...baseReturnProps}
          tabs={[{ id: 'update-TH0001', label: 'TH0001', kind: 'return' }]}
          activeTabId="update-TH0001"
          status="completed"
          canCompleteCompleted={true}
          isReadOnly={false}
          onQuantityChange={onQuantityChange}
          onRemoveItem={onRemoveItem}
          onCompleteDocument={onCompleteDocument}
          onPricingChange={onPricingChange}
          onPriceChange={onPriceChange}
        />
      );

      // 1. Amber guidance banner MUST be removed
      expect(screen.queryByText(/Đang ở chế độ điều chỉnh phiếu trả/i)).not.toBeInTheDocument();

      // Tab badge shows "Điều chỉnh"
      expect(screen.getByText('Điều chỉnh')).toBeInTheDocument();

      // 2. Search return input should NOT be disabled
      const searchInput = screen.getByPlaceholderText('Tìm hàng trả (F3)') as HTMLInputElement;
      expect(searchInput).not.toBeDisabled();

      // 3. Clear distinction of discount types:
      // Item 1 (0 discount): no red discount text
      // Item 2 (Amount discount 100.000): shows "-100.000" in red
      const amountDiscountText = screen.getByText('-100.000');
      expect(amountDiscountText).toBeInTheDocument();
      expect(amountDiscountText).toHaveClass('text-rose-600');

      // Item 3 (Percent discount 10%): shows "-10%" in red with % sign (NOT converted VND amount -100.000)
      const percentDiscountText = screen.getByText('-10%');
      expect(percentDiscountText).toBeInTheDocument();
      expect(percentDiscountText).toHaveClass('text-rose-600');

      // No "-0" or "0" should be rendered
      expect(screen.queryByText('-0')).not.toBeInTheDocument();

      // 4. Quantity + button should NOT be disabled and clickable
      const plusBtns = screen.getAllByRole('button', { name: '+' });
      expect(plusBtns[0]).not.toBeDisabled();
      fireEvent.click(plusBtns[0]);
      expect(onQuantityChange).toHaveBeenCalledWith('item-ret-1', 2);

      // 5. Unit price button should be clickable and open pricing popover
      const priceBtn = screen.getByRole('button', { name: /Mở giá bán San pham test/i });
      expect(priceBtn).toBeInTheDocument();
      fireEvent.click(priceBtn);
      expect(screen.getByText('Đơn giá gốc')).toBeInTheDocument();

      // 6. Enter discount in pricing popover:
      // When adding discount, onPricingChange is called, and onPriceChange is NOT called
      const discountInput = screen.getByPlaceholderText('0 ₫') as HTMLInputElement;
      fireEvent.change(discountInput, { target: { value: '200000' } });

      expect(onPricingChange).toHaveBeenCalledWith(
        'item-ret-1',
        expect.objectContaining({
          basePrice: 1500000,
          discountType: 'amount',
          discountValue: 200000,
          salePrice: 1300000
        })
      );
      // Critical check: onPriceChange must NOT be called so basePrice is not clobbered!
      expect(onPriceChange).not.toHaveBeenCalled();

      // 7. Save adjustment button should say "Lưu điều chỉnh"
      const saveBtn = screen.getByRole('button', { name: /Lưu điều chỉnh/i });
      expect(saveBtn).toBeInTheDocument();
      expect(saveBtn).not.toBeDisabled();
      fireEvent.click(saveBtn);
      expect(onCompleteDocument).toHaveBeenCalled();
    });
  });

  describe('2. Discount Types in SalesPage (POS Bán Hàng)', () => {
    it('distinguishes % discount with % sign and amount discount in SalesPage as well', () => {
      render(
        <SalesPage
          tabs={[{ id: 's1', label: 'HD 1', kind: 'sales' }]}
          activeTabId="s1"
          menuOpen={false}
          items={[mockItemWithoutDiscount, mockItemWithAmountDiscount, mockItemWithPercentDiscount]}
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          totals={mockTotals}
          status="draft"
          paymentMethod="cash"
          isReadOnly={false}
          onSearchProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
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
          onToggleMenu={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          onOpenPaymentReceiptModal={vi.fn()}
        />
      );

      // Amount discount shows -100.000 in red
      const amountDiscountText = screen.getByText('-100.000');
      expect(amountDiscountText).toBeInTheDocument();
      expect(amountDiscountText).toHaveClass('text-rose-600');

      // Percent discount shows -10% with % sign in red
      const percentDiscountText = screen.getByText('-10%');
      expect(percentDiscountText).toBeInTheDocument();
      expect(percentDiscountText).toHaveClass('text-rose-600');
    });
  });

  describe('3. Read-Only Mode (isReadOnly=true or status="completed" with canCompleteCompleted=false)', () => {
    it('locks inputs, displays "Chỉ xem" banner, and provides "Chuyển sang Điều chỉnh" action', () => {
      const onOpenEditReturnModal = vi.fn();

      render(
        <ReturnPage
          {...baseReturnProps}
          tabs={[{ id: 'view-TH0001', label: 'TH0001', kind: 'return' }]}
          activeTabId="view-TH0001"
          status="completed"
          canCompleteCompleted={false}
          isReadOnly={true}
          onOpenEditReturnModal={onOpenEditReturnModal}
        />
      );

      // 1. Slate Banner should be visible indicating read-only mode
      expect(screen.getByText(/Phiếu trả hàng đang ở chế độ xem chi tiết, dữ liệu được khóa an toàn/i)).toBeInTheDocument();

      // 2. Search return input should be disabled with "Phiếu trả chỉ xem"
      const searchInput = screen.getByPlaceholderText('Phiếu trả chỉ xem') as HTMLInputElement;
      expect(searchInput).toBeDisabled();

      // 3. Price should NOT be an editable button, but static text
      expect(screen.queryByRole('button', { name: /Mở giá bán San pham test/i })).not.toBeInTheDocument();

      // 4. Action button says "Phiếu trả chỉ xem"
      expect(screen.getByText('Phiếu trả chỉ xem')).toBeInTheDocument();

      // 5. Clicking "Chuyển sang Điều chỉnh" button in the banner calls onOpenEditReturnModal
      const switchBtn = screen.getByRole('button', { name: /Chuyển sang Điều chỉnh/i });
      expect(switchBtn).toBeInTheDocument();
      fireEvent.click(switchBtn);
      expect(onOpenEditReturnModal).toHaveBeenCalledWith({ id: 'TH0001' });
    });
  });

  describe('4. ReturnDetailSheetModal Distinction (No "Xem phiếu" button, header has "Chi tiết")', () => {
    it('does NOT contain "Xem phiếu" button, has functioning "Chi tiết" header button and "Điều chỉnh" footer button', () => {
      const sampleReturn: OrderReturnRow = {
        id: 'return-001',
        code: 'TH000001',
        createdAt: '2026-11-11T10:00:00Z',
        customerName: 'A ĐỨC',
        total: 1500000,
        paidAmount: 0,
        staff: 'Thu ngân',
        status: 'completed',
        items: [
          {
            id: 'it-1',
            index: 1,
            code: 'SP01',
            name: 'San pham test',
            quantity: 1,
            unit: 'cái',
            price: 1500000,
            total: 1500000,
            lineKind: 'return'
          }
        ]
      };

      const onClose = vi.fn();
      const onOpenViewTab = vi.fn();
      const onOpenEdit = vi.fn();

      render(
        <ReturnDetailSheetModal
          returnDoc={sampleReturn}
          onClose={onClose}
          onOpenViewTab={onOpenViewTab}
          onOpenEdit={onOpenEdit}
        />
      );

      // Requirement 1: "Xem phiếu" button must NOT exist
      expect(screen.queryByRole('button', { name: /Xem phiếu/i })).not.toBeInTheDocument();

      // "Chi tiết" button in header exists and triggers onOpenViewTab
      const chiTietBtn = screen.getByRole('button', { name: /Chi tiết/i });
      expect(chiTietBtn).toBeInTheDocument();
      fireEvent.click(chiTietBtn);
      expect(onClose).toHaveBeenCalled();
      expect(onOpenViewTab).toHaveBeenCalledWith(sampleReturn);

      // "Điều chỉnh" button in footer exists and triggers onOpenEdit
      const editBtn = screen.getByRole('button', { name: /Điều chỉnh/i });
      expect(editBtn).toBeInTheDocument();
      fireEvent.click(editBtn);
      expect(onOpenEdit).toHaveBeenCalledWith(sampleReturn);
    });
  });
});
