import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LoginPage } from '../pages/LoginPage';
import { SalesPage } from '../pages/SalesPage';
import type { Customer, PosDocumentTotals } from '../types/sales';

describe('PosCustomerSearchAndTabRegression Suite', () => {
  const dummyCustomer: Customer = {
    id: 'cust-101',
    code: 'KH00101',
    name: 'Công ty Nam Hải',
    phone: '0901234567',
    debt: 500000,
    credit: 0,
    creator: 'Admin',
    createdAt: '2026-10-02'
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 1,
    grossTotal: 1000000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 1000000,
    paidAmount: 1000000,
    remainingAmount: 0
  };

  it('1. LoginPage renders updated contact phone number 0845128288', () => {
    render(<LoginPage />);
    expect(screen.getByText('0845128288')).toBeInTheDocument();
  });

  it('2. SalesPage tab renders "×" close button even when there is only 1 sole tab "Hóa đơn 1"', () => {
    const onCloseTab = vi.fn();
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onCloseTab,
          onAssignCustomer: vi.fn(),
          onSelectTab: vi.fn(),
          onAddTab: vi.fn()
        } as any)}
      />
    );

    // Tab label is rendered
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();

    // Close button "×" is rendered on the single tab
    const closeTabBtn = screen.getByRole('button', { name: 'Đóng tab' });
    expect(closeTabBtn).toBeInTheDocument();

    // Clicking close button calls onCloseTab('tab-1')
    fireEvent.click(closeTabBtn);
    expect(onCloseTab).toHaveBeenCalledWith('tab-1');
  });

  it('3. POS Customer Area - When unselected: renders empty search input, "+" button, and no "Đổi khách" button', () => {
    const onOpenCustomerModal = vi.fn();
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [dummyCustomer],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onOpenCustomerModal,
          onAssignCustomer: vi.fn(),
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Old "Đổi khách" button is completely removed
    expect(screen.queryByRole('button', { name: 'Đổi khách' })).not.toBeInTheDocument();
    expect(screen.queryByText('Đổi khách')).not.toBeInTheDocument();

    // Search input is rendered and empty by default
    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)...') as HTMLInputElement;
    expect(searchInput).toBeInTheDocument();
    expect(searchInput.value).toBe('');

    // "+" button is rendered to open customer creation modal
    const addCustBtn = screen.getByRole('button', { name: 'Tạo khách hàng' });
    expect(addCustBtn).toBeInTheDocument();

    fireEvent.click(addCustBtn);
    expect(onOpenCustomerModal).toHaveBeenCalled();
  });

  it('4. POS Customer Area - Real-time dropdown suggestion and selection', () => {
    const onAssignCustomer = vi.fn();
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [dummyCustomer],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onAssignCustomer,
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)...');
    fireEvent.change(searchInput, { target: { value: 'Nam Hải' } });

    // Dropdown suggestion appears
    const option = screen.getAllByText('Công ty Nam Hải')[0];
    expect(option).toBeInTheDocument();
    expect(screen.getByText(/KH00101/)).toBeInTheDocument();

    // Clicking dropdown option assigns customer
    fireEvent.click(option);
    expect(onAssignCustomer).toHaveBeenCalledWith('KH00101');
  });

  it('5. POS Customer Area - When customer is selected: locks name in box, clicking name opens details, clicking "X" clears customer', () => {
    const onOpenCustomerDetails = vi.fn();
    const onLoadCustomerLedger = vi.fn();
    const onAssignCustomer = vi.fn();

    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: dummyCustomer,
          customers: [dummyCustomer, { id: 'guest-new', name: 'Khách lẻ', code: 'KH_MOI' }],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onOpenCustomerDetails,
          onLoadCustomerLedger,
          onAssignCustomer,
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Customer name is locked into the box
    expect(screen.getByText('Công ty Nam Hải')).toBeInTheDocument();

    // Search input is NOT rendered when customer is selected
    expect(screen.queryByPlaceholderText('Tìm khách hàng (F4)...')).not.toBeInTheDocument();

    // Clicking on customer name opens customer details modal
    fireEvent.click(screen.getByText('Công ty Nam Hải'));
    expect(onLoadCustomerLedger).toHaveBeenCalledWith('cust-101');
    expect(onOpenCustomerDetails).toHaveBeenCalled();

    // "X" button is rendered
    const clearCustomerBtn = screen.getByRole('button', { name: 'Xóa khách hàng' });
    expect(clearCustomerBtn).toBeInTheDocument();

    // Clicking "X" clears customer
    fireEvent.click(clearCustomerBtn);
    expect(onAssignCustomer).toHaveBeenCalledWith('guest-new');
  });

  it('6. POS Unit Price cell hitbox: clicking unit price cell opens pricing popover', () => {
    const dummyItem = {
      id: 'item-1',
      code: 'SP001',
      name: 'Áo sơ mi Oxford',
      unit: 'Cái',
      price: 250000,
      basePrice: 250000,
      quantity: 2,
      discountType: 'amount' as const,
      discountValue: 0
    };

    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [dummyItem],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onPricingChange: vi.fn(),
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Unit price button is present
    const priceBtn = screen.getByRole('button', { name: `Mở giá bán ${dummyItem.name}` });
    expect(priceBtn).toBeInTheDocument();

    // Clicking price button opens pricing popover
    fireEvent.click(priceBtn);
    expect(screen.getByText('Đơn giá gốc')).toBeInTheDocument();
  });

  it('7. Payment Methods: "Ghi nợ" is removed, only "Tiền mặt" and "Chuyển khoản" are available', () => {
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onPaymentMethodChange: vi.fn(),
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // "Tiền mặt" and "Chuyển khoản" exist
    expect(screen.getByRole('button', { name: 'Tiền mặt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chuyển khoản' })).toBeInTheDocument();

    // "Ghi nợ" option is NOT in the payment methods
    expect(screen.queryByRole('button', { name: 'Ghi nợ' })).not.toBeInTheDocument();
  });

  it('8. Payment Summary: "KHÁCH CẦN TRẢ" is reverted to default, and "Khách trả" is clean with slightly enlarged font', () => {
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: {
            ...dummyTotals,
            netTotal: 1250000
          },
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // "KHÁCH CẦN TRẢ" reverted to default (text-[12px] font-extrabold)
    const titleEl = screen.getByText('KHÁCH CẦN TRẢ');
    expect(titleEl).toBeInTheDocument();
    expect(titleEl.className).toContain('font-extrabold');
    expect(screen.getByText('1.250.000')).toBeInTheDocument();

    // "Khách trả" label is clean font-bold
    const paidLabel = screen.getByText('Khách trả');
    expect(paidLabel).toBeInTheDocument();
    expect(paidLabel.className).toContain('font-bold');

    // "Khách trả" input is clean font-extrabold and text-[17px]
    const paidInput = screen.getByLabelText('Khách trả');
    expect(paidInput).toBeInTheDocument();
    expect(paidInput.className).toContain('text-[17px]');
    expect(paidInput.className).toContain('font-extrabold');
  });

  it('9. Order discount flow: trigger is only on the value portion, not wrapping "Giảm giá đơn" label', () => {
    const onDiscountChange = vi.fn();
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: {
            ...dummyTotals,
            grossTotal: 1000000,
            discountTotal: 50000,
            netTotal: 950000
          },
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onDiscountChange,
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Requirement 4a: "Chiết khấu dòng" is completely removed
    expect(screen.queryByText('Chiết khấu dòng')).not.toBeInTheDocument();

    // Label "Giảm giá đơn" is plain text and NOT a button
    const labelEl = screen.getByText('Giảm giá đơn');
    expect(labelEl.tagName).toBe('SPAN');
    expect(labelEl.closest('button')).toBeNull();

    // The trigger button is ONLY on the discount value portion
    const discountTrigger = screen.getByTestId('order-discount-trigger');
    expect(discountTrigger).toBeInTheDocument();
    expect(discountTrigger.tagName).toBe('BUTTON');

    // Clicking value trigger opens Popover
    fireEvent.click(discountTrigger);
    expect(screen.getByText('Giảm giá hóa đơn')).toBeInTheDocument();

    // Segmented control buttons for amount (VND) and percent (%)
    const amountTypeBtn = screen.getByTestId('discount-type-amount');
    const percentTypeBtn = screen.getByTestId('discount-type-percent');
    expect(amountTypeBtn).toBeInTheDocument();
    expect(percentTypeBtn).toBeInTheDocument();

    // Input is available
    const discountInput = screen.getByTestId('order-discount-input') as HTMLInputElement;
    expect(discountInput).toBeInTheDocument();

    // Type a new amount: 100,000
    fireEvent.change(discountInput, { target: { value: '100000' } });
    expect(onDiscountChange).toHaveBeenCalledWith(100000);

    // Switch to % discount
    fireEvent.click(percentTypeBtn);
    fireEvent.change(discountInput, { target: { value: '10' } });
    expect(onDiscountChange).toHaveBeenCalled();

    // No VND conversion preview in popover
    expect(screen.queryByText(/tương đương giảm/i)).not.toBeInTheDocument();

    // The order discount trigger displays % and does not display converted VND
    expect(discountTrigger).toHaveTextContent(/10\s*%/);
    expect(discountTrigger).not.toHaveTextContent(/₫/);

    // Reset discount
    const resetBtn = screen.getByTestId('reset-discount-button');
    fireEvent.click(resetBtn);
    expect(onDiscountChange).toHaveBeenCalledWith(0);

    // Done button closes popover
    const closeBtn = screen.getByTestId('close-discount-popover-button');
    fireEvent.click(closeBtn);
    expect(screen.queryByText('Giảm giá hóa đơn')).not.toBeInTheDocument();
  });

  it('10. Cart Items: only displays item name; SKU, unit, and stock on hand are hidden', () => {
    const item1 = {
      id: 'item-1',
      code: 'SP-SKU-999',
      name: 'Nước Giặt OMO 3.8kg',
      unit: 'Can',
      stockOnHand: 42,
      price: 180000,
      quantity: 1,
      discountType: 'amount' as const,
      discountValue: 0
    };

    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [item1],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Item name is displayed
    expect(screen.getByText('Nước Giặt OMO 3.8kg')).toBeInTheDocument();

    // SKU (SP-SKU-999), Unit (Can), and Stock (Tồn: 42) are removed from the line
    expect(screen.queryByText('SP-SKU-999')).not.toBeInTheDocument();
    expect(screen.queryByText('Can')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tồn:/i)).not.toBeInTheDocument();
  });

  it('11. Cart Items: item note input logic (hidden when empty, permanently visible when has text)', () => {
    const itemWithoutNote = {
      id: 'item-1',
      code: 'SP01',
      name: 'Bánh Quy Bơ',
      price: 50000,
      quantity: 1,
      note: ''
    };
    const itemWithNote = {
      id: 'item-2',
      code: 'SP02',
      name: 'Sữa Tươi Tiệt Trùng',
      price: 35000,
      quantity: 2,
      note: 'Giao buổi chiều'
    };

    const onNoteChange = vi.fn();

    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [itemWithoutNote, itemWithNote],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onNoteChange,
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Note inputs are rendered
    const noteInputs = screen.getAllByPlaceholderText('Ghi chú mặt hàng...') as HTMLInputElement[];
    expect(noteInputs).toHaveLength(2);

    // Item 1 (empty note): wrapper contains 'hidden' class by default
    const item1NoteWrapper = noteInputs[0].parentElement;
    expect(item1NoteWrapper?.className).toContain('hidden');

    // Item 2 (has note): wrapper contains 'flex' class and value 'Giao buổi chiều'
    const item2NoteWrapper = noteInputs[1].parentElement;
    expect(item2NoteWrapper?.className).not.toContain('hidden');
    expect(noteInputs[1].value).toBe('Giao buổi chiều');
  });

  it('12. Cart Items: cloned item leaves "Tên mặt hàng" blank (↳)', () => {
    const originalItem = {
      id: 'item-orig',
      code: 'SP01',
      name: 'Khăn Ướt Bobby',
      price: 40000,
      quantity: 1,
      index: 1
    };
    const clonedItem = {
      id: 'item-clone',
      code: 'SP01',
      name: 'Khăn Ướt Bobby',
      price: 40000,
      quantity: 1,
      index: 1,
      baseLineId: 'item-orig'
    };

    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [originalItem, clonedItem],
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Original item name is rendered
    expect(screen.getByText('Khăn Ướt Bobby')).toBeInTheDocument();

    // The cloned row has blank name with sub-item indicator ↳
    expect(screen.getByText('↳')).toBeInTheDocument();
  });

  it('13. Cart Items: automatically renumbers STT sequentially from 1 based on current position when items are deleted', () => {
    const items = [
      { id: 'item-1', code: 'SP01', name: 'Món 1', price: 10000, quantity: 1, index: 1 },
      { id: 'item-2', code: 'SP02', name: 'Món 2', price: 20000, quantity: 1, index: 2 },
      { id: 'item-3', code: 'SP03', name: 'Món 3', price: 30000, quantity: 1, index: 3 },
      { id: 'item-4', code: 'SP04', name: 'Món 4', price: 40000, quantity: 1, index: 4 },
      { id: 'item-5', code: 'SP05', name: 'Món 5', price: 50000, quantity: 1, index: 5 },
      { id: 'item-6', code: 'SP06', name: 'Món 6', price: 60000, quantity: 1, index: 6 }
    ];

    const { rerender } = render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items,
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Initial STT: 1, 2, 3, 4, 5, 6
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();

    // Simulate deleting the first 5 items, leaving only Item 6
    const remainingItems = [items[5]];
    rerender(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: remainingItems,
          customer: { id: 'guest-new', name: 'Khách lẻ', debt: 0 },
          customers: [],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn()
        } as any)}
      />
    );

    // Item 6 is now at position 0, so its STT must automatically be 1
    expect(screen.getByText('1')).toBeInTheDocument();
    // Old STT 6 is no longer present
    expect(screen.queryByText('6')).not.toBeInTheDocument();
  });
});
