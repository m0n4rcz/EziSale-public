/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReturnPage } from '../pages/ReturnPage';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

describe('PosReturnConsistencyRegression Tests', () => {
  const defaultCustomer: Customer = {
    id: 'default-customer',
    code: 'KL',
    name: 'Khách lẻ',
    debt: 0,
    creator: 'system',
    createdAt: new Date().toISOString()
  };

  const selectedCustomer: Customer = {
    id: 'c-100',
    code: 'KH001',
    name: 'Nguyễn Văn Minh',
    phone: '0909123456',
    debt: 1250000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 0,
    totalQuantity: 0,
    grossTotal: 0,
    returnValue: 0,
    exchangeValue: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 0,
    paidAmount: 0,
    remainingAmount: 0,
    returnBalance: 0
  };

  const defaultProps = {
    tabs: [{ id: 'tab-ret-1', label: 'Trả hàng 1', kind: 'return' as const }],
    activeTabId: 'tab-ret-1',
    menuOpen: false,
    items: [] as LineItem[],
    products: [],
    totals: dummyTotals,
    status: 'draft' as const,
    paymentMethod: 'cash' as const,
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
    onPricingChange: vi.fn(),
    onNoteChange: vi.fn(),
    onDuplicateItem: vi.fn(),
    onRemoveItem: vi.fn(),
    onOpenCustomerDetails: vi.fn(),
    onOpenReturnInvoiceModal: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onToggleMenu: vi.fn()
  };

  it('renders store name accurately from currentStore prop instead of falling back to EziSALE Store', () => {
    const { rerender } = render(
      <ReturnPage
        {...defaultProps}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        currentStore={{ code: 'CS_NM', name: 'Chi nhánh Trung tâm' }}
      />
    );

    // Should display 'Chi nhánh Trung tâm'
    expect(screen.getByText('Chi nhánh Trung tâm')).toBeInTheDocument();
    expect(screen.queryByText('EziSALE Store')).not.toBeInTheDocument();

    // When ADMIN store code, should show ADMIN
    rerender(
      <ReturnPage
        {...defaultProps}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        currentStore={{ code: 'ADMIN', name: 'Tổng công ty' }}
      />
    );
    expect(screen.getByText('ADMIN')).toBeInTheDocument();
  });

  it('renders NotificationBell on ReturnPage and connects store notifications', () => {
    render(
      <ReturnPage
        {...defaultProps}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        currentStore={{ code: 'CS_NM', name: 'Chi nhánh Trung tâm' }}
      />
    );

    // NotificationBell button should be rendered in the header
    const bellBtn = screen.getByRole('button', { name: /thông báo/i });
    expect(bellBtn).toBeInTheDocument();
  });

  it('renders customer search input and "+" button when default customer (Khách lẻ) is active', () => {
    const onOpenCustomerModal = vi.fn();
    const onAssignCustomer = vi.fn();

    render(
      <ReturnPage
        {...defaultProps}
        customer={defaultCustomer}
        customers={[defaultCustomer, selectedCustomer]}
        onOpenCustomerModal={onOpenCustomerModal}
        onAssignCustomer={onAssignCustomer}
      />
    );

    // Right panel should have customer search input
    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)...');
    expect(searchInput).toBeInTheDocument();

    // Right panel should have "+" quick-add customer button
    const addCustBtn = screen.getByRole('button', { name: 'Tạo khách hàng' });
    expect(addCustBtn).toBeInTheDocument();

    fireEvent.click(addCustBtn);
    expect(onOpenCustomerModal).toHaveBeenCalledTimes(1);

    // Type into search input
    fireEvent.change(searchInput, { target: { value: 'Minh' } });
    expect(searchInput).toHaveValue('Minh');

    // Suggestions dropdown appears with 'Nguyễn Văn Minh'
    const custOption = screen.getByText('Nguyễn Văn Minh');
    expect(custOption).toBeInTheDocument();

    fireEvent.click(custOption);
    expect(onAssignCustomer).toHaveBeenCalledWith('KH001');
  });

  it('renders selected customer card, clear button, and "Đổi khách" button when non-default customer is selected', () => {
    const onAssignCustomer = vi.fn();

    render(
      <ReturnPage
        {...defaultProps}
        customer={selectedCustomer}
        customers={[defaultCustomer, selectedCustomer]}
        onAssignCustomer={onAssignCustomer}
      />
    );

    // Should display selected customer name and phone
    expect(screen.getByText('Nguyễn Văn Minh')).toBeInTheDocument();
    expect(screen.getByText('0909123456')).toBeInTheDocument();
    expect(screen.getByText('1.250.000')).toBeInTheDocument(); // Debt display

    // Should NOT show the search input placeholder while a customer is selected
    expect(screen.queryByPlaceholderText('Tìm khách hàng (F4)...')).not.toBeInTheDocument();

    // Should show 'Đổi khách' button
    const changeBtn = screen.getByRole('button', { name: 'Đổi khách' });
    expect(changeBtn).toBeInTheDocument();

    // Should show 'Xóa khách hàng' button (FiX)
    const clearBtn = screen.getByRole('button', { name: 'Xóa khách hàng' });
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(onAssignCustomer).toHaveBeenCalledWith('default-customer');
  });

  it('allows changing invoice date via date input in right panel', () => {
    const onInvoiceDateChange = vi.fn();

    render(
      <ReturnPage
        {...defaultProps}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        invoiceDate="2026-11-10T10:00:00.000Z"
        onInvoiceDateChange={onInvoiceDateChange}
      />
    );

    const dateInput = screen.getByTitle('Ngày lập phiếu (Backdate)');
    expect(dateInput).toBeInTheDocument();
    expect(dateInput).toHaveValue('2026-11-10');

    // Change date
    fireEvent.change(dateInput, { target: { value: '2026-11-05' } });
    expect(onInvoiceDateChange).toHaveBeenCalledWith('2026-11-05');
  });

  it('clicking unit price opens pricing popover allowing price & discount edits', () => {
    const onPriceChange = vi.fn();
    const onPricingChange = vi.fn();
    const mockLineItem: LineItem = {
      id: 'item-ret-1',
      index: 1,
      productId: 'p-1',
      code: 'SP001',
      name: 'Xi măng Hà Tiên PCB40',
      unit: 'Bao',
      quantity: 5,
      price: 90000,
      basePrice: 90000,
      discountType: 'amount',
      discountValue: 0,
      total: 450000,
      lineKind: 'return',
      note: ''
    };

    render(
      <ReturnPage
        {...defaultProps}
        items={[mockLineItem]}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        onPriceChange={onPriceChange}
        onPricingChange={onPricingChange}
      />
    );

    // Find price button and click it
    const priceButton = screen.getByRole('button', { name: /Mở giá bán Xi măng Hà Tiên PCB40/i });
    expect(priceButton).toBeInTheDocument();
    expect(priceButton).toHaveTextContent('90.000');

    // Popover is not open initially
    expect(screen.queryByText('Đơn giá gốc')).not.toBeInTheDocument();

    // Click to open popover
    fireEvent.click(priceButton);
    expect(screen.getByText('Đơn giá gốc')).toBeInTheDocument();

    // Verify Base Price input exists
    const basePriceInput = screen.getByDisplayValue('90.000');
    expect(basePriceInput).toBeInTheDocument();

    // Change Base Price to 95.000 (ReturnPage updates pricing atomically via onPricingChange)
    fireEvent.change(basePriceInput, { target: { value: '95000' } });
    expect(onPricingChange).toHaveBeenCalledWith(
      'item-ret-1',
      expect.objectContaining({
        basePrice: 95000,
        salePrice: 95000
      })
    );
  });

  it('provides select-all on click and focus for fee input and paid/refund amount input', () => {
    const mockLineItem: LineItem = {
      id: 'item-ret-1',
      index: 1,
      productId: 'p-1',
      code: 'SP001',
      name: 'Xi măng Hà Tiên PCB40',
      unit: 'Bao',
      quantity: 2,
      price: 100000,
      total: 200000,
      lineKind: 'return'
    };

    render(
      <ReturnPage
        {...defaultProps}
        items={[mockLineItem]}
        customer={defaultCustomer}
        customers={[defaultCustomer]}
        totals={{
          ...dummyTotals,
          feeTotal: 0,
          paidAmount: 0,
          lineCount: 1,
          totalQuantity: 2,
          returnValue: 200000,
          returnBalance: 200000,
          remainingAmount: 200000
        }}
      />
    );

    const feeInput = screen.getByLabelText('Phí trả hàng') as HTMLInputElement;
    const paidInput = screen.getByLabelText('Thực hoàn khách') as HTMLInputElement;

    expect(feeInput).toBeInTheDocument();
    expect(paidInput).toBeInTheDocument();

    const selectSpyFee = vi.spyOn(feeInput, 'select');
    fireEvent.focus(feeInput);
    expect(selectSpyFee).toHaveBeenCalled();

    fireEvent.click(feeInput);
    expect(selectSpyFee).toHaveBeenCalledTimes(2);

    const selectSpyPaid = vi.spyOn(paidInput, 'select');
    fireEvent.focus(paidInput);
    expect(selectSpyPaid).toHaveBeenCalled();

    fireEvent.click(paidInput);
    expect(selectSpyPaid).toHaveBeenCalledTimes(2);
  });

  it('removes toggle switch, removes Zalo button, and moves document note below "+ Đổi hàng mới"', () => {
    const onDocumentNoteChange = vi.fn();
    const mockLineItem: LineItem = {
      id: 'item-ret-1',
      index: 1,
      productId: 'p-1',
      code: 'SP001',
      name: 'Sản phẩm trả lại',
      unit: 'Cái',
      quantity: 1,
      price: 500000,
      total: 500000,
      lineKind: 'return'
    };

    render(
      <ReturnPage
        {...defaultProps}
        items={[mockLineItem]}
        customer={selectedCustomer}
        customers={[defaultCustomer, selectedCustomer]}
        documentNote="Hàng lỗi bao bì"
        onDocumentNoteChange={onDocumentNoteChange}
        onShareZaloDocument={vi.fn()}
        totals={{
          ...dummyTotals,
          lineCount: 1,
          totalQuantity: 1,
          returnValue: 500000,
          returnBalance: 500000,
          remainingAmount: 500000
        }}
      />
    );

    // 1. Toggle switch is completely removed
    expect(screen.queryByTestId('return-allocation-toggle')).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /Cấn trừ nợ/i })).not.toBeInTheDocument();

    // 2. Zalo button in right panel footer is removed
    expect(screen.queryByTitle('Gửi Zalo')).not.toBeInTheDocument();
    expect(screen.queryByText('Zalo')).not.toBeInTheDocument();

    // 3. Document note input is placed below "+ Đổi hàng mới"
    const exchangeLabel = screen.getByText('+ Đổi hàng mới:');
    const noteLabel = screen.getByText('Ghi chú phiếu:');
    expect(exchangeLabel).toBeInTheDocument();
    expect(noteLabel).toBeInTheDocument();
    // Compare DOM order
    expect(exchangeLabel.compareDocumentPosition(noteLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('automatically calculates debt offset and credit deposit when paidAmount is less than return balance', () => {
    const mockLineItem: LineItem = {
      id: 'item-ret-1',
      index: 1,
      productId: 'p-1',
      code: 'SP001',
      name: 'Sản phẩm trả lại',
      unit: 'Cái',
      quantity: 1,
      price: 1000000,
      total: 1000000,
      lineKind: 'return'
    };

    // selectedCustomer has debt = 1,250,000
    // Return order = 1,000,000. Customer has debt 1,250,000 >= 1,000,000
    // Default suggestion is 0 (all 1tr goes to debt offset)
    const { rerender } = render(
      <ReturnPage
        {...defaultProps}
        items={[mockLineItem]}
        customer={selectedCustomer}
        customers={[defaultCustomer, selectedCustomer]}
        totals={{
          ...dummyTotals,
          lineCount: 1,
          totalQuantity: 1,
          returnValue: 1000000,
          returnBalance: 1000000,
          remainingAmount: 1000000
        }}
      />
    );

    // Paid draft defaults to 0 because customer debt (1.250.000) > return balance (1.000.000)
    const paidInput = screen.getByLabelText('Thực hoàn khách') as HTMLInputElement;
    expect(paidInput.value).toBe('0');

    // Auto-allocation summary displays: • Tự động trừ nợ cũ: -1.000.000 ₫
    const summary = screen.getByTestId('return-auto-allocation-summary');
    expect(summary).toBeInTheDocument();
    expect(summary).toHaveTextContent('• Tự động trừ nợ cũ:');
    expect(summary).toHaveTextContent('-1.000.000');

    // Now test with a customer having debt of only 300,000:
    // If paidAmount is 200,000 (retained 800,000):
    // 300,000 goes to debt, remaining 500,000 goes to credit deposit!
    const smallDebtCustomer: Customer = {
      ...selectedCustomer,
      id: 'c-small-debt',
      name: 'Khách nợ ít',
      debt: 300000
    };

    rerender(
      <ReturnPage
        {...defaultProps}
        items={[mockLineItem]}
        customer={smallDebtCustomer}
        customers={[defaultCustomer, smallDebtCustomer]}
        totals={{
          ...dummyTotals,
          lineCount: 1,
          totalQuantity: 1,
          returnValue: 1000000,
          returnBalance: 1000000,
          remainingAmount: 1000000,
          paidAmount: 200000
        }}
      />
    );

    // Paid input value is 200.000
    expect(paidInput.value).toBe('200.000');

    // Auto-allocation summary displays both debt offset (300k) and credit deposit (500k)
    const summarySmall = screen.getByTestId('return-auto-allocation-summary');
    expect(summarySmall).toHaveTextContent('• Tự động trừ nợ cũ:');
    expect(summarySmall).toHaveTextContent('-300.000');
    expect(summarySmall).toHaveTextContent('• Tự động nạp vào dư có:');
    expect(summarySmall).toHaveTextContent('+500.000');
  });
});
