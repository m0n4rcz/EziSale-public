import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';

describe('C005 — CustomerDetailsModal receipt printing', () => {
  const dummyCustomer = {
    id: 'cust-123',
    code: 'KH001',
    name: 'Nguyễn Văn A',
    debt: 1500000
  };

  const dummyLedger = {
    summary: {
      totalSales: 2000000,
      totalReturns: 0,
      totalPaid: 500000,
      outstandingDebt: 1500000,
      netRevenue: 2000000
    },
    history: [],
    debtLedger: [
      {
        id: 'entry-sales-debt',
        customerId: 'cust-123',
        documentId: 'doc-001',
        documentCode: 'HD001',
        entryType: 'sales_debt',
        direction: 'increase',
        amount: 2000000,
        createdAt: '2026-09-01 10:00:00'
      },
      {
        id: 'entry-sales-pay',
        customerId: 'cust-123',
        documentId: 'doc-001',
        documentCode: 'HD001',
        entryType: 'sales_payment',
        direction: 'decrease',
        amount: 300000,
        createdAt: '2026-09-01 10:05:00'
      },
      {
        id: 'entry-debt-pay',
        customerId: 'cust-123',
        documentId: 'pay-001',
        documentCode: 'PT000001',
        entryType: 'debt_payment',
        direction: 'decrease',
        amount: 200000,
        createdAt: '2026-09-02 14:00:00'
      }
    ]
  };

  test('debt_payment and sales_payment have "In" button, sales_debt does not', async () => {
    const user = userEvent.setup();
    const handlePrintReceipt = vi.fn();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        ledger={dummyLedger}
        onClose={vi.fn()}
        onPrintPaymentReceipt={handlePrintReceipt}
      />
    );

    // Switch to Dư nợ tab
    const debtTab = screen.getByRole('button', { name: 'Dư nợ' });
    await user.click(debtTab);

    // Table header should contain "Thao tác"
    expect(screen.getByText('Thao tác')).toBeInTheDocument();

    // Find all "In" buttons
    const printButtons = screen.getAllByRole('button', { name: 'In' });
    // Exactly 2 buttons (one for sales_payment, one for debt_payment)
    expect(printButtons).toHaveLength(2);

    // Verify row for sales_debt has documentCode HD001 with 2000000, and does not have In button in its row
    const salesDebtCell = screen.getByText('Bán hàng (Nợ)');
    expect(salesDebtCell).toBeInTheDocument();
  });

  test('Clicking "In" for sales_payment triggers onPrintPaymentReceipt with entry.id', async () => {
    const user = userEvent.setup();
    const handlePrintReceipt = vi.fn();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        ledger={dummyLedger}
        onClose={vi.fn()}
        onPrintPaymentReceipt={handlePrintReceipt}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Dư nợ' }));

    const printButtons = screen.getAllByRole('button', { name: 'In' });
    // First print button is sales_payment (HD001)
    await user.click(printButtons[0]);

    expect(handlePrintReceipt).toHaveBeenCalledWith('entry-sales-pay');
  });

  test('Clicking "In" for debt_payment triggers onPrintPaymentReceipt with entry.id', async () => {
    const user = userEvent.setup();
    const handlePrintReceipt = vi.fn();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        ledger={dummyLedger}
        onClose={vi.fn()}
        onPrintPaymentReceipt={handlePrintReceipt}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Dư nợ' }));

    const printButtons = screen.getAllByRole('button', { name: 'In' });
    // Second print button is debt_payment (PT000001)
    await user.click(printButtons[1]);

    expect(handlePrintReceipt).toHaveBeenCalledWith('entry-debt-pay');
  });

  test('Without onPrintPaymentReceipt callback, buttons are disabled and do not crash', async () => {
    const user = userEvent.setup();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        ledger={dummyLedger}
        onClose={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Dư nợ' }));

    const printButtons = screen.getAllByRole('button', { name: 'In' });
    expect(printButtons).toHaveLength(2);
    expect(printButtons[0]).toBeDisabled();
    expect(printButtons[1]).toBeDisabled();

    // Clicking disabled button should not crash
    await user.click(printButtons[0]);
  });
});

describe('C008 — CustomerInlinePanel customer group rendering', () => {
  const baseCustomer = {
    id: 'cust-456',
    code: 'KH002',
    name: 'Trần Thị B',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-09-01'
  };

  test('customer.group = "Khách VIP" renders "Khách VIP"', () => {
    const customer = { ...baseCustomer, group: 'Khách VIP' };
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
      />
    );

    const span = screen.getByText(/Nhóm khách:/).closest('span');
    expect(span).toHaveTextContent('Nhóm khách: Khách VIP');
    expect(screen.getByText('Khách VIP')).toBeInTheDocument();
  });

  test('customer.group = "Khách sỉ" renders "Khách sỉ"', () => {
    const customer = { ...baseCustomer, group: 'Khách sỉ' };
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
      />
    );

    const span = screen.getByText(/Nhóm khách:/).closest('span');
    expect(span).toHaveTextContent('Nhóm khách: Khách sỉ');
    expect(screen.getByText('Khách sỉ')).toBeInTheDocument();
  });

  test('customer.group = undefined renders "Chưa có"', () => {
    const customer = { ...baseCustomer, group: undefined };
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
      />
    );

    const span = screen.getByText(/Nhóm khách:/).closest('span');
    expect(span).toHaveTextContent('Nhóm khách: Chưa có');
    expect(span?.querySelector('em')).toHaveTextContent('Chưa có');
  });

  test('customer.group = "" renders "Chưa có"', () => {
    const customer = { ...baseCustomer, group: '' };
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
      />
    );

    const span = screen.getByText(/Nhóm khách:/).closest('span');
    expect(span).toHaveTextContent('Nhóm khách: Chưa có');
    expect(span?.querySelector('em')).toHaveTextContent('Chưa có');
  });

  test('customer.group = null renders "Chưa có"', () => {
    const customer = { ...baseCustomer, group: null };
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
      />
    );

    const span = screen.getByText(/Nhóm khách:/).closest('span');
    expect(span).toHaveTextContent('Nhóm khách: Chưa có');
    expect(span?.querySelector('em')).toHaveTextContent('Chưa có');
  });
});

