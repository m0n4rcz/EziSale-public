import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { calculateDocumentTotals } from '../lib/pos';

describe('Checkpoint 3.5 — Customer Credit UI Verification', () => {
  const customer50M = {
    id: 'cust-50m',
    code: 'KH_50M',
    name: 'Khách Hàng Credit 50M',
    debt: 0,
    credit: 50000000,
    netBalance: -50000000,
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const customer30M = {
    id: 'cust-30m',
    code: 'KH_30M',
    name: 'Khách Hàng Credit 30M',
    debt: 0,
    credit: 30000000,
    netBalance: -30000000,
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const guestCustomer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách Lẻ',
    debt: 0,
    credit: 50000000, // even if corruptly set, guest must be guarded
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const customerZeroCredit = {
    id: 'cust-zero',
    code: 'KH_ZERO',
    name: 'Khách Hàng Không Credit',
    debt: 0,
    credit: 0,
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const createTotals = (grossTotal, options = {}) => {
    return {
      lineCount: 1,
      totalQuantity: 1,
      grossTotal,
      discountTotal: options.discountTotal ?? 0,
      feeTotal: 0,
      netTotal: grossTotal - (options.discountTotal ?? 0),
      creditUsed: options.creditUsed,
      amountDueAfterCredit: options.amountDueAfterCredit,
      paidAmount: options.paidAmount ?? 0,
      remainingAmount: options.remainingAmount ?? grossTotal
    };
  };

  it('1. Renders canonical credit badge "Dư có / Credit: 50.000.000 đ"', () => {
    const totals = createTotals(20000000);
    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={totals}
      />
    );

    const badge = screen.getByTestId('customer-credit-badge');
    expect(badge).toBeInTheDocument();
    expect(badge.textContent).toMatch(/Dư có \/ Credit:\s*50\.000\.000/);
  });

  it('2. Case 1: Credit 50M + Invoice 20M -> default checked, uses 20M, remaining credit 30M, remaining due 0', () => {
    const docTotals = calculateDocumentTotals({
      kind: 'sales',
      items: [{ id: '1', name: 'Item', quantity: 1, price: 20000000, total: 20000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      customer: customer50M
    });

    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={docTotals}
      />
    );

    // Checkbox is checked by default
    const checkbox = screen.getByTestId('use-credit-checkbox');
    expect(checkbox).toBeChecked();
    expect(checkbox.parentElement?.textContent).toContain('Trừ vào số dư có');

    // Credit used shows 20M
    const creditInput = screen.getByTestId('credit-used-input');
    expect(creditInput).toHaveValue('20.000.000');

    // Remaining credit after doc shows 30M
    const remainingCredit = screen.getByTestId('remaining-credit-text');
    expect(remainingCredit.textContent).toContain('30.000.000');

    // Breakdown
    expect(screen.getByText('Khách cần trả')).toBeInTheDocument();
    expect(screen.getByTestId('invoice-net-total').textContent).toBe('20.000.000');

    const creditOffset = screen.getByTestId('credit-offset-amount');
    expect(creditOffset.textContent).toBe('-20.000.000');

    const remainingDue = screen.getByTestId('remaining-amount');
    expect(remainingDue.textContent).toBe('0');
  });

  it('3. Case 2: Credit 30M + Invoice 40M -> uses 30M, remaining credit 0, remaining due 10M', () => {
    const docTotals = calculateDocumentTotals({
      kind: 'sales',
      items: [{ id: '1', name: 'Item', quantity: 1, price: 40000000, total: 40000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      customer: customer30M
    });

    render(
      <PaymentSidebar
        mode="sales"
        customer={customer30M}
        totals={docTotals}
      />
    );

    const creditInput = screen.getByTestId('credit-used-input');
    expect(creditInput).toHaveValue('30.000.000');

    const remainingCredit = screen.getByTestId('remaining-credit-text');
    expect(remainingCredit.textContent).toBe('0');

    const creditOffset = screen.getByTestId('credit-offset-amount');
    expect(creditOffset.textContent).toBe('-30.000.000');

    const remainingDue = screen.getByTestId('remaining-amount');
    expect(remainingDue.textContent).toBe('10.000.000');
  });

  it('4. Case 3 (Opt out): Unchecking "Trừ vào số dư có" sets creditUsed 0, remaining credit 50M, remaining due 20M', () => {
    const onUseCreditChange = vi.fn();
    const onCreditUsedChange = vi.fn();

    const totals = createTotals(20000000);
    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={totals}
        onUseCreditChange={onUseCreditChange}
        onCreditUsedChange={onCreditUsedChange}
      />
    );

    const checkbox = screen.getByTestId('use-credit-checkbox');
    expect(checkbox).toBeChecked();

    // Click to uncheck
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(onUseCreditChange).toHaveBeenCalledWith(false);
    expect(onCreditUsedChange).toHaveBeenCalledWith(0);

    // When unchecked: credit used = 0, remaining credit = 50M, remaining due = 20M
    expect(screen.getByTestId('remaining-credit-text').textContent).toContain('50.000.000');
    expect(screen.queryByTestId('credit-offset-amount')).not.toBeInTheDocument();
    expect(screen.getByTestId('remaining-amount').textContent).toBe('20.000.000');
  });

  it('5. Case 4 (Custom credit used): User types 10M -> credit used 10M, remaining credit 40M, remaining due 10M', () => {
    const onCreditUsedChange = vi.fn();
    const totals = createTotals(20000000);

    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={totals}
        onCreditUsedChange={onCreditUsedChange}
      />
    );

    const creditInput = screen.getByTestId('credit-used-input');
    fireEvent.change(creditInput, { target: { value: '10.000.000' } });

    expect(creditInput).toHaveValue('10.000.000');
    expect(onCreditUsedChange).toHaveBeenCalledWith(10000000);

    // Remaining credit = 50M - 10M = 40M
    expect(screen.getByTestId('remaining-credit-text').textContent).toContain('40.000.000');
    // Trừ credit = -10M
    expect(screen.getByTestId('credit-offset-amount').textContent).toBe('-10.000.000');
    // Còn phải thu = 20M - 10M = 10M
    expect(screen.getByTestId('remaining-amount').textContent).toBe('10.000.000');
  });

  it('6. Clamp: Cannot enter creditUsed exceeding customer available credit', () => {
    const onCreditUsedChange = vi.fn();
    // Invoice 80M, customer credit 50M
    const totals = createTotals(80000000);

    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={totals}
        onCreditUsedChange={onCreditUsedChange}
      />
    );

    const creditInput = screen.getByTestId('credit-used-input');
    // Attempt to enter 70M (> 50M available)
    fireEvent.change(creditInput, { target: { value: '70.000.000' } });

    // Must be clamped to 50M
    expect(creditInput).toHaveValue('50.000.000');
    expect(onCreditUsedChange).toHaveBeenCalledWith(50000000);
  });

  it('7. Clamp: Cannot enter creditUsed exceeding invoice total due', () => {
    const onCreditUsedChange = vi.fn();
    // Invoice 20M, customer credit 50M
    const totals = createTotals(20000000);

    render(
      <PaymentSidebar
        mode="sales"
        customer={customer50M}
        totals={totals}
        onCreditUsedChange={onCreditUsedChange}
      />
    );

    const creditInput = screen.getByTestId('credit-used-input');
    // Attempt to enter 30M (> 20M invoice due)
    fireEvent.change(creditInput, { target: { value: '30.000.000' } });

    // Must be clamped to 20M
    expect(creditInput).toHaveValue('20.000.000');
    expect(onCreditUsedChange).toHaveBeenCalledWith(20000000);
  });

  it('8. Guard: guest-new / KH_MOI must NEVER display credit badge or credit controls', () => {
    const totals = createTotals(20000000);

    render(
      <PaymentSidebar
        mode="sales"
        customer={guestCustomer}
        totals={totals}
      />
    );

    expect(screen.queryByTestId('customer-credit-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('customer-credit-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('use-credit-checkbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('credit-used-input')).not.toBeInTheDocument();
  });

  it('9. Guard: Customer with 0 credit does NOT display credit badge or credit controls', () => {
    const totals = createTotals(20000000);

    render(
      <PaymentSidebar
        mode="sales"
        customer={customerZeroCredit}
        totals={totals}
      />
    );

    expect(screen.queryByTestId('customer-credit-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('customer-credit-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('use-credit-checkbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('credit-used-input')).not.toBeInTheDocument();
  });
});
