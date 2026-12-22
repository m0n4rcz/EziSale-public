import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { calculateDocumentTotals, setPaidAmount } from '../lib/pos';

const customer = {
  id: 'customer-focus',
  code: 'KH-FOCUS',
  name: 'Khách kiểm tra focus',
  debt: 0,
  credit: 0
};

function sale(overrides = {}) {
  return {
    id: 'sale-focus',
    kind: 'sales',
    status: 'draft',
    customer,
    items: [{ id: 'sale-line', name: 'Hàng bán', unit: 'Cái', quantity: 1, price: 100_000, total: 100_000 }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    changeAmount: 0,
    ...overrides
  };
}

function returned(overrides = {}) {
  return {
    id: 'return-focus',
    kind: 'return',
    status: 'draft',
    customer,
    items: [{ id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100_000, total: 100_000, lineKind: 'return' }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 100_000,
    changeAmount: 0,
    ...overrides
  };
}

function SidebarHarness({ initialDocument = sale(), onPaidAmountChange, onComplete }) {
  const [document, setDocument] = useState(initialDocument);
  const totals = calculateDocumentTotals(document);

  return (
    <PaymentSidebar
      mode={document.kind}
      customer={document.customer}
      totals={totals}
      status={document.status}
      paymentMethod={document.paymentMethod}
      allocationMode={document.allocationMode}
      debtOffsetAmount={document.debtOffsetAmount}
      refundAmount={document.refundAmount}
      onPaidAmountChange={(value) => {
        onPaidAmountChange?.(value);
        setDocument((current) => setPaidAmount(current, value));
      }}
      onComplete={onComplete}
    />
  );
}

describe('QOL-003 — payment input auto-focus', () => {
  it('focuses Khách đưa when the sales payment UI opens without changing settlement state', () => {
    const onPaidAmountChange = vi.fn();
    render(<SidebarHarness onPaidAmountChange={onPaidAmountChange} />);

    const input = screen.getByLabelText('Khách đưa');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('0');
    expect(onPaidAmountChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('settlement-preview-Khách đưa')).toHaveTextContent('0');
  });

  it('focuses the shared Khách trả thêm input for return and exchange settlement', () => {
    const { rerender } = render(
      <PaymentSidebar mode="return" customer={customer} totals={calculateDocumentTotals(returned())} />
    );
    expect(screen.getByLabelText('Khách trả thêm')).toHaveFocus();

    const exchange = returned({
      items: [
        { id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 100_000, total: 100_000, lineKind: 'return' },
        { id: 'exchange-line', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 150_000, total: 150_000, lineKind: 'exchange' }
      ]
    });
    rerender(<PaymentSidebar mode="return" customer={customer} totals={calculateDocumentTotals(exchange)} />);
    expect(screen.getByLabelText('Khách trả thêm')).toHaveFocus();
  });

  it('moves focus to the corresponding input when the payment mode changes', () => {
    const { rerender } = render(
      <PaymentSidebar mode="sales" customer={customer} totals={calculateDocumentTotals(sale())} />
    );
    expect(screen.getByLabelText('Khách đưa')).toHaveFocus();

    rerender(<PaymentSidebar mode="return" customer={customer} totals={calculateDocumentTotals(returned())} />);
    expect(screen.getByLabelText('Khách trả thêm')).toHaveFocus();
  });

  it('does not steal focus when settlement totals and preview rerender', () => {
    const initial = sale();
    const { rerender } = render(
      <PaymentSidebar mode="sales" customer={customer} totals={calculateDocumentTotals(initial)} />
    );
    const paymentMethod = screen.getByLabelText('Phương thức thanh toán');
    paymentMethod.focus();

    const changed = setPaidAmount(initial, 75_000);
    rerender(<PaymentSidebar mode="sales" customer={customer} totals={calculateDocumentTotals(changed)} />);

    expect(paymentMethod).toHaveFocus();
    expect(screen.getByTestId('settlement-preview-Khách đưa')).toHaveTextContent('75.000');
  });

  it('waits while read-only and focuses exactly when the input becomes available', () => {
    const totals = calculateDocumentTotals(sale());
    const { rerender } = render(
      <PaymentSidebar mode="sales" customer={customer} totals={totals} isReadOnly />
    );
    const readOnlyInput = screen.getByLabelText('Khách đưa');
    expect(readOnlyInput).toBeDisabled();
    expect(readOnlyInput).not.toHaveFocus();

    rerender(<PaymentSidebar mode="sales" customer={customer} totals={totals} isReadOnly={false} />);
    expect(screen.getByLabelText('Khách đưa')).toHaveFocus();
  });

  it('does not refocus the payment input while confirmation is in flight', async () => {
    const user = userEvent.setup();
    let finish;
    const onComplete = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<SidebarHarness onComplete={onComplete} />);

    const confirm = screen.getByRole('button', { name: 'THANH TOÁN' });
    await user.click(confirm);
    expect(confirm).toHaveFocus();
    expect(screen.getByRole('button', { name: 'ĐANG XỬ LÝ' })).toBeDisabled();
    expect(screen.getByLabelText('Khách đưa')).not.toHaveFocus();

    await act(async () => {
      finish();
    });
  });

  it('preserves normal Tab navigation and does not convert focus into a transaction', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<SidebarHarness onComplete={onComplete} />);
    const input = screen.getByLabelText('Khách đưa');
    expect(input).toHaveFocus();

    await user.tab();
    expect(input).not.toHaveFocus();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('focuses again when the payment UI is closed and reopened', () => {
    const { unmount } = render(<SidebarHarness />);
    expect(screen.getByLabelText('Khách đưa')).toHaveFocus();
    unmount();

    render(<SidebarHarness />);
    expect(screen.getByLabelText('Khách đưa')).toHaveFocus();
  });
});
