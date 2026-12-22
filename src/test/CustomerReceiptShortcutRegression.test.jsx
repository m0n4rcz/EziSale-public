import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomersPage } from '../pages/CustomersPage';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';

const customer = {
  id: 'customer-qol-007',
  code: 'KH007',
  name: 'Khách QOL 007',
  phone: '0907000007',
  debt: 125000,
  active: true,
  createdAt: '2026-09-15T00:00:00.000Z',
  creator: 'Quản trị viên'
};

const ledger = {
  summary: {
    totalSales: 250000,
    totalReturns: 0,
    netRevenue: 250000,
    outstandingDebt: 125000,
    availableCredit: 0,
    netBalance: 125000
  },
  history: [],
  debtLedger: []
};

const navigation = {
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenSalesPage: vi.fn()
};

function renderCustomersPage(overrides = {}) {
  return render(
    <CustomersPage
      customers={[customer]}
      ledgerByCustomerId={{ [customer.id]: ledger }}
      onCreateCustomer={vi.fn()}
      onLoadCustomerLedger={vi.fn()}
      {...navigation}
      {...overrides}
    />
  );
}

function ShortcutHarness({ onSubmit, onOpen }) {
  const [receiptCustomer, setReceiptCustomer] = useState();
  return (
    <>
      <CustomersPage
        customers={[customer]}
        ledgerByCustomerId={{ [customer.id]: ledger }}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        onOpenPaymentReceipt={(selected) => {
          onOpen(selected);
          setReceiptCustomer(selected);
        }}
        {...navigation}
      />
      {receiptCustomer ? (
        <PaymentReceiptModal
          customers={[customer]}
          initialCustomer={receiptCustomer}
          onClose={() => setReceiptCustomer(undefined)}
          onSubmit={onSubmit}
        />
      ) : null}
    </>
  );
}

describe('QOL-007 — customer payment receipt shortcut', () => {
  it('CustomersPage opens the existing receipt flow for the expanded customer', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    renderCustomersPage({ onOpenPaymentReceipt });

    await user.click(screen.getByText(customer.name));
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));

    expect(onOpenPaymentReceipt).toHaveBeenCalledTimes(1);
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
  });

  it('CustomerInlinePanel exposes the same shortcut from its information actions', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        ledger={ledger}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
  });

  it('CustomerDetailsModal exposes the same shortcut without submitting a payment', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    const onReceivePayment = vi.fn();
    render(
      <CustomerDetailsModal
        customer={customer}
        ledger={ledger}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
        onReceivePayment={onReceivePayment}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
    expect(onReceivePayment).not.toHaveBeenCalled();
  });

  it('preselects the exact customer in the existing PaymentReceiptModal', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ShortcutHarness onOpen={onOpen} onSubmit={onSubmit} />);

    await user.click(screen.getByText(customer.name));
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));

    expect(screen.getByDisplayValue(`${customer.code} - ${customer.name}`)).toBeInTheDocument();
    expect(screen.getByDisplayValue('125.000')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('opening and closing the shortcut has no save, print, ledger, cashbook, debt, or credit side effect', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const originalCustomer = structuredClone(customer);
    const originalLedger = structuredClone(ledger);
    render(<ShortcutHarness onOpen={onOpen} onSubmit={onSubmit} />);

    await user.click(screen.getByText(customer.name));
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    await user.click(screen.getByRole('button', { name: 'Hủy' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(customer).toEqual(originalCustomer);
    expect(ledger).toEqual(originalLedger);
  });

  it('saving continues through the existing receipt submit and print flag contract exactly once', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ShortcutHarness onOpen={onOpen} onSubmit={onSubmit} />);

    await user.click(screen.getByText(customer.name));
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    await user.click(screen.getByRole('button', { name: 'Lưu phiếu thu' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(customer.id, 125000, 'Tiền mặt', '', true, expect.any(String));
  });

  it('does not offer the shortcut for guest/KH_MOI', () => {
    render(
      <CustomerDetailsModal
        customer={{ ...customer, id: 'guest-new', code: 'KH_MOI', name: 'Khách mới', debt: 0 }}
        onClose={vi.fn()}
        onOpenPaymentReceipt={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: 'Lập phiếu thu' })).not.toBeInTheDocument();
  });

  it('reopening the customer screen preserves data and does not create a receipt', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    const first = renderCustomersPage({ onOpenPaymentReceipt });

    await user.click(screen.getByText(customer.name));
    expect(screen.getByTestId(`customer-financial-${customer.id}`)).toHaveTextContent('125.000');
    first.unmount();

    renderCustomersPage({ onOpenPaymentReceipt });
    expect(screen.getByTestId(`customer-financial-${customer.id}`)).toHaveTextContent('125.000');
    expect(onOpenPaymentReceipt).not.toHaveBeenCalled();
  });
});
