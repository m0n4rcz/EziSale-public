import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { selectedCustomer } from '../data/salesMock';
import type { Customer, PosDocumentTotals } from '../types/sales';

const mockCustomerWithDebt: Customer = {
  ...selectedCustomer,
  id: 'cust-vlxd-1',
  code: 'NT_NAMTHANH',
  name: 'Nhà thầu Nam Thành (Công trình KDC)',
  phone: '0903123456',
  debt: 45000000
};

const mockTotalsUnpaid: PosDocumentTotals = {
  lineCount: 2,
  totalQuantity: 50,
  grossTotal: 15000000,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 15000000,
  paidAmount: 5000000,
  receivedAmount: 5000000,
  remainingAmount: 10000000
};

const mockTotalsPaid: PosDocumentTotals = {
  lineCount: 1,
  totalQuantity: 10,
  grossTotal: 5000000,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 5000000,
  paidAmount: 5000000,
  receivedAmount: 5000000,
  remainingAmount: 0
};

describe('PosFinancialLedgerHierarchyRegression (P1 Financial Card)', () => {
  it('displays prominent "Còn phải thu (Ghi nợ)" card with existing and projected total debt', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomerWithDebt}
        totals={mockTotalsUnpaid}
        paymentMethod="cash"
      />
    );

    // Remaining amount testid must have exact numeric content
    const remainingEl = screen.getByTestId('remaining-amount');
    expect(remainingEl).toBeInTheDocument();
    expect(remainingEl.textContent).toBe('10.000.000');

    // Prominent card header
    expect(screen.getByText(/Còn phải thu \(Ghi nợ\)/i)).toBeInTheDocument();

    // Projected Ledger: Nợ cũ and Tổng nợ sau đơn
    expect(screen.getByTestId('old-debt-summary').textContent).toContain('45.000.000');
    expect(screen.getByTestId('new-debt-summary').textContent).toContain('55.000.000');
  });

  it('displays "Đã thanh toán đủ" when remaining amount is 0', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomerWithDebt}
        totals={mockTotalsPaid}
        paymentMethod="cash"
      />
    );

    const remainingEl = screen.getByTestId('remaining-amount');
    expect(remainingEl.textContent).toBe('0');
    expect(screen.getByText(/Đã thanh toán đủ/i)).toBeInTheDocument();
  });

  it('removes quick payment action buttons (Đúng giá, Ghi nợ 100%, Xóa) and cluttered denomination buttons to simplify payment', () => {
    const handlePaidAmountChange = vi.fn();
    render(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomerWithDebt}
        totals={mockTotalsUnpaid}
        paymentMethod="cash"
        onPaidAmountChange={handlePaidAmountChange}
      />
    );

    // Verify removed quick action buttons
    expect(screen.queryByRole('button', { name: 'Đúng giá' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nợ 100%' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('reset-payment-button')).not.toBeInTheDocument();

    // Verify absence of cluttered denomination buttons (+500k, +1 Tr, +5 Tr, +10 Tr)
    expect(screen.queryByRole('button', { name: '+500k' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+1 Tr' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+5 Tr' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+10 Tr' })).not.toBeInTheDocument();

    // Verify direct input into Số tiền khách đưa still triggers onPaidAmountChange
    const paymentInput = screen.getByDisplayValue('5.000.000');
    expect(paymentInput).toBeInTheDocument();
    fireEvent.change(paymentInput, { target: { value: '15000000' } });
    expect(handlePaidAmountChange).toHaveBeenCalledWith(15000000);
  });
});
