import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import type { Customer, PosDocumentTotals } from '../types/sales';

describe('MobileCheckoutSheet Order Discount Regression Suite', () => {
  const baseCustomer: Customer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Khách lẻ Test',
    debt: 0,
    creator: 'admin',
    createdAt: '2026-01-01',
    phone: '0909123456'
  };

  const createTotals = (overrides: Partial<PosDocumentTotals> = {}): PosDocumentTotals => ({
    lineCount: 1,
    totalQuantity: 2,
    grossTotal: 200000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 200000,
    paidAmount: 200000,
    remainingAmount: 0,
    ...overrides
  });

  it('1. Renders gross total, discount input with 0 placeholder, and net total', () => {
    const onDiscountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals()}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onDiscountChange={onDiscountChange}
        onComplete={() => {}}
      />
    );

    // Tiền hàng row
    expect(screen.getByText('Tiền hàng')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-gross-total')).toHaveTextContent('200.000 ₫');

    // Giảm giá label and input
    expect(screen.getByText('Giảm giá')).toBeInTheDocument();
    const discountInput = screen.getByTestId('mobile-order-discount-input') as HTMLInputElement;
    expect(discountInput).toBeInTheDocument();
    expect(discountInput.placeholder).toBe('0');
    expect(discountInput.value).toBe('');

    // Tổng phải thu
    expect(screen.getByText('Tổng phải thu')).toBeInTheDocument();
  });

  it('2. Entering cash discount triggers onDiscountChange with parsed number', () => {
    const onDiscountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals()}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onDiscountChange={onDiscountChange}
        onComplete={() => {}}
      />
    );

    const discountInput = screen.getByTestId('mobile-order-discount-input');
    fireEvent.change(discountInput, { target: { value: '30000' } });

    expect(onDiscountChange).toHaveBeenCalledWith(30000);
  });

  it('3. Renders discount badge and "Xóa" button when discountTotal > 0, clicking Xóa calls onDiscountChange(0)', () => {
    const onDiscountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          grossTotal: 200000,
          discountTotal: 25000,
          netTotal: 175000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onDiscountChange={onDiscountChange}
        onComplete={() => {}}
      />
    );

    // Input shows formatted 25.000
    const discountInput = screen.getByTestId('mobile-order-discount-input') as HTMLInputElement;
    expect(discountInput.value).toBe('25.000');

    // Badge showing -25.000 ₫
    expect(screen.getByText('-25.000 ₫')).toBeInTheDocument();

    // Xóa button
    const clearBtn = screen.getByTestId('mobile-clear-discount-btn');
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(onDiscountChange).toHaveBeenCalledWith(0);
  });

  it('4. Quick % discount preset chips (5%, 10%, 15%) are removed per ergonomics requirements', () => {
    const onDiscountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          grossTotal: 200000,
          discountTotal: 0,
          netTotal: 200000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onDiscountChange={onDiscountChange}
        onComplete={() => {}}
      />
    );

    expect(screen.queryByTestId('mobile-discount-10-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-discount-5-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-discount-15-btn')).not.toBeInTheDocument();
  });

  it('5. ReadOnly mode disables discount input and hides quick chips & clear button', () => {
    const onDiscountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          grossTotal: 100000,
          discountTotal: 10000,
          netTotal: 90000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onDiscountChange={onDiscountChange}
        onComplete={() => {}}
        isReadOnly={true}
      />
    );

    const discountInput = screen.getByTestId('mobile-order-discount-input') as HTMLInputElement;
    expect(discountInput.disabled).toBe(true);
    expect(screen.queryByTestId('mobile-clear-discount-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-discount-10-btn')).not.toBeInTheDocument();
  });

  it('6. Gracefully handles partial totals object without crashing', () => {
    const partialTotals = { netTotal: 150000, paidAmount: 150000 } as PosDocumentTotals;
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={partialTotals}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    expect(screen.getByText('Tiền hàng')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-gross-total')).toHaveTextContent('150.000 ₫');
    expect(screen.getByTestId('mobile-net-total')).toHaveTextContent('150.000 ₫');
    expect(screen.getByTestId('mobile-order-discount-input')).toBeInTheDocument();
  });

  it('7. Displays customer old debt and credit balance badges when present', () => {
    const customerWithDebtAndCredit: Customer = {
      ...baseCustomer,
      debt: 1250000,
      credit: 500000
    };

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={customerWithDebtAndCredit}
        totals={createTotals({ netTotal: 300000 })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    const debtBadge = screen.getByTestId('mobile-customer-debt');
    expect(debtBadge).toBeInTheDocument();
    expect(debtBadge).toHaveTextContent('1.250.000 ₫');

    const creditBadge = screen.getByTestId('mobile-customer-credit');
    expect(creditBadge).toBeInTheDocument();
    expect(creditBadge).toHaveTextContent('500.000 ₫');
  });

  it('8. Supports only Tiền mặt and Chuyển khoản, removes Thẻ POS and Ghi nợ methods', () => {
    const onPaymentMethodChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({ netTotal: 500000 })}
        paymentMethod="cash"
        onPaymentMethodChange={onPaymentMethodChange}
        onComplete={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: /Tiền mặt/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chuyển khoản/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thẻ POS/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ghi nợ/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Chuyển khoản/i }));
    expect(onPaymentMethodChange).toHaveBeenCalledWith('bank');
  });

  it('9. Completing order directly triggers onComplete and closes sheet', async () => {
    const onComplete = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={onClose}
        customer={baseCustomer}
        totals={createTotals({ netTotal: 250000 })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={onComplete}
      />
    );

    const completeBtn = screen.getByRole('button', { name: /HOÀN TẤT BÁN HÀNG/i });
    await act(async () => {
      fireEvent.click(completeBtn);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('10. Pre-save print, share buttons, and auto-print checkbox are removed per user request', () => {
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({ netTotal: 150000 })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    expect(screen.queryByTestId('mobile-quick-share-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-quick-print-btn')).not.toBeInTheDocument();
    expect(screen.queryByText(/In \/ Chia sẻ hóa đơn sau lưu/i)).not.toBeInTheDocument();
  });

  it('11. When isReadOnly is true, hides Zalo button and renders print and preview invoice buttons in bottom action area', () => {
    const onPrint = vi.fn();
    const onShareZalo = vi.fn();
    const onShareInvoice = vi.fn();
    const onClose = vi.fn();

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={onClose}
        customer={baseCustomer}
        totals={createTotals({ netTotal: 150000 })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
        onPrint={onPrint}
        onShareZalo={onShareZalo}
        onShareInvoice={onShareInvoice}
        isReadOnly={true}
      />
    );

    const readonlyPrintBtn = screen.getByTestId('mobile-readonly-print-btn');
    expect(readonlyPrintBtn).toBeInTheDocument();
    fireEvent.click(readonlyPrintBtn);
    expect(onPrint).toHaveBeenCalledTimes(1);

    expect(screen.queryByTestId('mobile-readonly-zalo-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gửi Zalo/i })).not.toBeInTheDocument();

    const readonlyPreviewBtn = screen.getByTestId('mobile-readonly-preview-btn');
    expect(readonlyPreviewBtn).toBeInTheDocument();
    fireEvent.click(readonlyPreviewBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onShareInvoice).toHaveBeenCalledTimes(1);
    expect(onShareZalo).not.toHaveBeenCalled();
  });

  it('12. MobileCheckoutSheet: Allows selecting sales staff and backdating invoice date', () => {
    const onSelectStaff = vi.fn();
    const onInvoiceDateChange = vi.fn();
    const mockStaffList = [
      { id: 'staff-1', name: 'Nguyễn Văn An', role: 'sales', status: 'active' },
      { id: 'staff-2', name: 'Trần Thị Bình', role: 'sales', status: 'active' }
    ];

    const { rerender } = render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals()}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
        staffList={mockStaffList as any}
        activeStaffId="staff-1"
        onSelectStaff={onSelectStaff}
        invoiceDate="2026-10-15T12:00:00.000Z"
        onInvoiceDateChange={onInvoiceDateChange}
      />
    );

    // Verify staff select exists and has correct initial value
    const staffSelect = screen.getByTestId('mobile-staff-select') as HTMLSelectElement;
    expect(staffSelect).toBeInTheDocument();
    expect(staffSelect.value).toBe('staff-1');

    // Change staff to 'staff-2'
    fireEvent.change(staffSelect, { target: { value: 'staff-2' } });
    expect(onSelectStaff).toHaveBeenCalledWith('staff-2');

    // Verify invoice date input exists and has 2026-10-15
    const dateInput = screen.getByTestId('mobile-invoice-date-input') as HTMLInputElement;
    expect(dateInput).toBeInTheDocument();
    expect(dateInput.value).toBe('2026-10-15');

    // Change date
    fireEvent.change(dateInput, { target: { value: '2026-10-10' } });
    expect(onInvoiceDateChange).toHaveBeenCalled();
    const calledDate = onInvoiceDateChange.mock.calls[0][0];
    expect(calledDate).toContain('2026-10-10');

    // In read-only mode, staff is text display and date input is disabled
    rerender(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals()}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
        staffList={mockStaffList as any}
        activeStaffId="staff-1"
        onSelectStaff={onSelectStaff}
        invoiceDate="2026-10-15T12:00:00.000Z"
        onInvoiceDateChange={onInvoiceDateChange}
        isReadOnly={true}
      />
    );

    expect(screen.queryByTestId('mobile-staff-select')).not.toBeInTheDocument();
    expect(screen.getByTestId('mobile-staff-display')).toHaveTextContent('Nguyễn Văn An');
    const disabledDateInput = screen.getByTestId('mobile-invoice-date-input') as HTMLInputElement;
    expect(disabledDateInput).toBeDisabled();
  });

  it('13. Option 1: initialOpenCustomerPicker automatically expands customer search dropdown on open', () => {
    const onAssignCustomer = vi.fn();
    const otherCustomers = [
      { id: 'c-2', code: 'KH002', name: 'Đại lý Minh Phát', phone: '0912345678', debt: 500000 },
      { id: 'c-3', code: 'KH003', name: 'Công ty Nam Long', phone: '0987654321', debt: 0 }
    ];

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        customers={otherCustomers as any}
        totals={createTotals()}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
        onAssignCustomer={onAssignCustomer}
        initialOpenCustomerPicker={true}
      />
    );

    // Customer search input should already be visible without needing an extra click
    const searchInput = screen.getByPlaceholderText('Tìm tên hoặc SĐT khách...');
    expect(searchInput).toBeInTheDocument();

    // The other customers should be rendered in the open dropdown
    expect(screen.getByText('Đại lý Minh Phát')).toBeInTheDocument();
    expect(screen.getByText('Công ty Nam Long')).toBeInTheDocument();

    // Selecting a customer assigns them
    fireEvent.click(screen.getByText('Đại lý Minh Phát'));
    expect(onAssignCustomer).toHaveBeenCalledWith('c-2');
  });

  it('14. "Tiền thối lại", "Thối hết", and "Dư có tích lũy" are removed per user request', () => {
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          netTotal: 150000,
          receivedAmount: 200000,
          paidAmount: 200000,
          grossExcess: 50000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    expect(screen.queryByTestId('mobile-change-amount-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-change-all-button')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tiền thối lại/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Dư có tích lũy/i)).not.toBeInTheDocument();
  });

  it('15. Quick cash chips 100k, 200k, etc. are removed, keeping only 0 ₫ and Đủ tiền', () => {
    const onPaidAmountChange = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          netTotal: 120000,
          receivedAmount: 120000,
          paidAmount: 120000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onPaidAmountChange={onPaidAmountChange}
        onComplete={() => {}}
      />
    );

    expect(screen.queryByText('200k')).not.toBeInTheDocument();
    expect(screen.queryByText('500k')).not.toBeInTheDocument();
    expect(screen.queryByText('100k')).not.toBeInTheDocument();

    const duTienBtn = screen.getByText('Đủ tiền');
    expect(duTienBtn).toBeInTheDocument();
    fireEvent.click(duTienBtn);
    expect(onPaidAmountChange).toHaveBeenCalledWith(120000);
  });

  it('16. When customer pays less than netTotal, shows remaining amount (Còn nợ đơn)', () => {
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({
          netTotal: 200000,
          receivedAmount: 150000,
          paidAmount: 150000
        })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
      />
    );

    expect(screen.getByText('Còn nợ đơn:')).toBeInTheDocument();
    expect(screen.getByText('50.000 ₫')).toBeInTheDocument();
  });

  it('17. Customer selection follows desktop flow: clear ✕ button resets customer back to search', () => {
    const onAssignCustomer = vi.fn();
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={createTotals({ netTotal: 100000 })}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onAssignCustomer={onAssignCustomer}
        onComplete={() => {}}
      />
    );

    // Customer name is locked into pill with ✕ button
    expect(screen.getByText('Khách lẻ Test')).toBeInTheDocument();
    expect(screen.queryByText('Đổi khách')).not.toBeInTheDocument();

    const clearCustBtn = screen.getByRole('button', { name: 'Xóa khách hàng' });
    expect(clearCustBtn).toBeInTheDocument();

    fireEvent.click(clearCustBtn);
    expect(onAssignCustomer).toHaveBeenCalledWith('Khách lẻ');
  });
});
