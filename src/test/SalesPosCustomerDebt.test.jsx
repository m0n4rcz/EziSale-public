import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { selectedCustomer } from '../data/salesMock';

const defaultTotals = {
  lineCount: 1,
  totalQuantity: 1,
  grossTotal: 200000,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 200000,
  paidAmount: 0,
  remainingAmount: 200000
};

describe('Sales POS Customer Debt Display (Requirement 2)', () => {
  it('displays red badge "Công nợ: 1.500.000" in Sales mode when customer.debt > 0', () => {
    const customerWithDebt = {
      ...selectedCustomer,
      name: 'KHÁCH HÀNG ABC',
      debt: 1500000
    };

    render(
      <PaymentSidebar
        mode="sales"
        customer={customerWithDebt}
        totals={defaultTotals}
        paymentMethod="cash"
      />
    );

    const debtBadge = screen.getByText(/^Công nợ:\s*1\.500\.000/i);
    expect(debtBadge).toBeInTheDocument();
    expect(debtBadge.className).toContain('text-red-500');
    expect(debtBadge.className).toContain('bg-red-50');
    expect(debtBadge.className).toContain('border-red-100');
  });

  it('does NOT display debt badge in Sales mode when customer.debt === 0', () => {
    const customerNoDebt = {
      ...selectedCustomer,
      name: 'KHÁCH HÀNG KHÔNG NỢ',
      debt: 0
    };

    render(
      <PaymentSidebar
        mode="sales"
        customer={customerNoDebt}
        totals={defaultTotals}
        paymentMethod="cash"
      />
    );

    expect(screen.queryByText(/^Công nợ:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Nợ:/i)).not.toBeInTheDocument();
  });

  it('does NOT display debt badge in Sales mode when customer.debt < 0', () => {
    const customerNegativeDebt = {
      ...selectedCustomer,
      name: 'KHÁCH HÀNG DƯ TIỀN',
      debt: -500000
    };

    render(
      <PaymentSidebar
        mode="sales"
        customer={customerNegativeDebt}
        totals={defaultTotals}
        paymentMethod="cash"
      />
    );

    expect(screen.queryByText(/^Công nợ:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Nợ:/i)).not.toBeInTheDocument();
  });

  it('preserves existing Return mode debt display ("Nợ: ...") without regression', () => {
    const customerReturnDebt = {
      ...selectedCustomer,
      name: 'KHÁCH HÀNG TRẢ',
      debt: 850000
    };

    render(
      <PaymentSidebar
        mode="return"
        customer={customerReturnDebt}
        totals={{
          ...defaultTotals,
          returnValue: 200000,
          exchangeValue: 0,
          returnBalance: 200000
        }}
        paymentMethod="cash"
      />
    );

    const returnDebtBadge = screen.getByText(/^Nợ:\s*850\.000/i);
    expect(returnDebtBadge).toBeInTheDocument();
    expect(returnDebtBadge.className).toContain('text-red-500');
    expect(returnDebtBadge.className).toContain('bg-red-50');
    expect(screen.queryByText(/^Công nợ:/i)).not.toBeInTheDocument();
  });

  it('updates debt badge dynamically when customer prop updates', () => {
    const { rerender } = render(
      <PaymentSidebar
        mode="sales"
        customer={{
          ...selectedCustomer,
          name: 'KHÁCH A',
          debt: 0
        }}
        totals={defaultTotals}
        paymentMethod="cash"
      />
    );

    expect(screen.queryByText(/^Công nợ:/i)).not.toBeInTheDocument();

    rerender(
      <PaymentSidebar
        mode="sales"
        customer={{
          ...selectedCustomer,
          name: 'KHÁCH B',
          debt: 3000000
        }}
        totals={defaultTotals}
        paymentMethod="cash"
      />
    );

    expect(screen.getByText(/^Công nợ:\s*3\.000\.000/i)).toBeInTheDocument();
  });
});
