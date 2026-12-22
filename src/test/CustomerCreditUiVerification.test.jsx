import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';

describe('Customer Credit UI POS Verification Fixture', () => {
  const customerWith50MCredit = {
    id: 'cust-credit-50m',
    code: 'KH_CREDIT_50M',
    name: 'Công ty TNHH Thử Nghiệm Credit',
    debt: 0,
    credit: 50000000,
    netBalance: -50000000,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const invoice20MTotals = {
    lineCount: 1,
    totalQuantity: 1,
    grossTotal: 20000000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 20000000,
    creditUsed: 20000000,
    amountDueAfterCredit: 0,
    paidAmount: 0,
    remainingAmount: 0
  };

  it('audits whether PaymentSidebar renders "Dư có / Credit: 50.000.000đ"', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={customerWith50MCredit}
        totals={invoice20MTotals}
        paymentMethod="cash"
      />
    );

    const creditBadge = screen.getByText(/Dư có \/ Credit:\s*50\.000\.000/i);
    expect(creditBadge).toBeInTheDocument();
  });

  it('audits whether PaymentSidebar has a useCredit checkbox control', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={customerWith50MCredit}
        totals={invoice20MTotals}
        paymentMethod="cash"
      />
    );

    const creditCheckbox = screen.getByLabelText(/Trừ vào số dư có/i);
    expect(creditCheckbox).toBeInTheDocument();
    expect(creditCheckbox).toBeChecked();
  });

  it('audits whether PaymentSidebar has a creditUsed input/customization control', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={customerWith50MCredit}
        totals={invoice20MTotals}
        paymentMethod="cash"
      />
    );

    const creditUsedInput = screen.getByLabelText(/Credit sử dụng/i);
    expect(creditUsedInput).toBeInTheDocument();
    expect(creditUsedInput).toHaveValue('20.000.000');
  });

  it('audits whether PaymentSidebar displays remaining credit after invoice (credit còn)', () => {
    render(
      <PaymentSidebar
        mode="sales"
        customer={customerWith50MCredit}
        totals={invoice20MTotals}
        paymentMethod="cash"
      />
    );

    const remainingCreditDisplay = screen.getByText(/Credit còn lại sau đơn/i);
    expect(remainingCreditDisplay).toBeInTheDocument();
    expect(screen.getByTestId('remaining-credit-text').textContent).toContain('30.000.000');
  });
});
