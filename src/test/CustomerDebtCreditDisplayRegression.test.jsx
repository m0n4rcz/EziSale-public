import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CustomersPage } from '../pages/CustomersPage';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { getCustomerFinancialDisplay } from '../lib/customerFinancialDisplay';
import { calculateDebtSummaryFromEntries, PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const baseCustomer = {
  id: 'customer-display', code: 'KH-DISPLAY', name: 'Khách hiển thị',
  debt: 0, credit: 0, netBalance: 0, creator: 'Admin', createdAt: '2026-09-15'
};

function ledger(customer, summary) {
  return {
    customer: { ...customer, debt: summary.receivableDebt, credit: summary.availableCredit, netBalance: summary.netBalance },
    summary: { totalSales: 0, totalReturns: 0, outstandingDebt: summary.receivableDebt, netRevenue: 0 },
    debtSummary: { customerId: customer.id, ...summary },
    debtLedger: [], history: []
  };
}

function summary(entries) {
  return calculateDebtSummaryFromEntries(entries);
}

const navProps = {
  onBackToPos: vi.fn(), onOpenDashboard: vi.fn(), onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(), onOpenCustomersPage: vi.fn(), onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn()
};

function renderCustomers(customers, ledgers = {}) {
  return render(
    <CustomersPage
      {...navProps}
      customers={customers}
      ledgerByCustomerId={ledgers}
      netRevenueByCustomerId={{}}
      onCreateCustomer={vi.fn()}
      onLoadCustomerLedger={vi.fn()}
    />
  );
}

describe('QOL-008 — customer debt, credit and net balance display', () => {
  it('debt only displays receivable debt without inventing credit', () => {
    const customer = { ...baseCustomer, debt: 1_000_000, credit: 0, netBalance: 1_000_000 };
    expect(getCustomerFinancialDisplay(customer)).toEqual({
      receivableDebt: 1_000_000, availableCredit: 0, netBalance: 1_000_000
    });
  });

  it('credit only keeps debt at zero and displays a negative net balance', () => {
    const customer = { ...baseCustomer, debt: 0, credit: 500_000, netBalance: -500_000 };
    const financial = getCustomerFinancialDisplay(customer);
    expect(financial).toEqual({ receivableDebt: 0, availableCredit: 500_000, netBalance: -500_000 });
    expect(financial.receivableDebt).toBeGreaterThanOrEqual(0);
  });

  it('debt plus credit remains three separate values', () => {
    const customer = { ...baseCustomer, debt: 1_000_000, credit: 300_000, netBalance: 700_000 };
    expect(getCustomerFinancialDisplay(customer)).toEqual({
      receivableDebt: 1_000_000, availableCredit: 300_000, netBalance: 700_000
    });
  });

  it('zero debt and zero credit displays an all-zero financial state', () => {
    expect(getCustomerFinancialDisplay(baseCustomer)).toEqual({
      receivableDebt: 0, availableCredit: 0, netBalance: 0
    });
  });

  it('overpayment credit, credit offset, and credit restore use exact backend summary semantics', () => {
    const deposit = { id: 'deposit', entryType: 'credit_deposit', amount: 500_000, direction: 'increase' };
    const offset = { id: 'offset', entryType: 'credit_offset', amount: 200_000, direction: 'decrease' };
    const restore = { id: 'restore', entryType: 'credit_restore', amount: 200_000, direction: 'increase' };

    expect(getCustomerFinancialDisplay(baseCustomer, ledger(baseCustomer, summary([deposit])))).toMatchObject({
      receivableDebt: 0, availableCredit: 500_000, netBalance: -500_000
    });
    expect(getCustomerFinancialDisplay(baseCustomer, ledger(baseCustomer, summary([deposit, offset])))).toMatchObject({
      receivableDebt: 0, availableCredit: 300_000, netBalance: -300_000
    });
    expect(getCustomerFinancialDisplay(baseCustomer, ledger(baseCustomer, summary([deposit, offset, restore])))).toMatchObject({
      receivableDebt: 0, availableCredit: 500_000, netBalance: -500_000
    });
  });

  it('CustomersPage list prioritizes one compact debt value while inline details retain all three values', async () => {
    const user = userEvent.setup();
    const customer = { ...baseCustomer, debt: 1_000_000, credit: 300_000, netBalance: 700_000 };
    const debtSummary = summary([
      { id: 'debt', entryType: 'sales_debt', amount: 1_000_000, direction: 'increase' },
      { id: 'credit', entryType: 'credit_deposit', amount: 300_000, direction: 'increase' }
    ]);
    const customerLedger = ledger(customer, debtSummary);
    renderCustomers([customer], { [customer.id]: customerLedger });

    const listSummary = screen.getByTestId(`customer-financial-${customer.id}`);
    expect(listSummary).toHaveTextContent(/^1.000.000$/);
    expect(listSummary).not.toHaveTextContent('Nợ:');
    expect(listSummary).not.toHaveTextContent('Credit');
    expect(listSummary).not.toHaveTextContent('Số dư ròng');

    await user.click(screen.getByText(customer.name));
    await user.click(screen.getByRole('button', { name: 'Nợ cần thu từ khách' }));
    expect(screen.getAllByText('Nợ phải thu').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Credit').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Số dư ròng').length).toBeGreaterThan(0);
  });

  it('CustomersPage compact list renders debt red, credit green, zero, and isolates customers', () => {
    const debtOnly = { ...baseCustomer, id: 'debt-only', code: 'KH-DEBT', name: 'Debt only', debt: 1_000_000 };
    const creditOnly = { ...baseCustomer, id: 'credit-only', code: 'KH-CREDIT', name: 'Credit only', credit: 500_000, netBalance: -500_000 };
    const zero = { ...baseCustomer, id: 'zero', code: 'KH-ZERO', name: 'Zero' };
    const mixed = { ...baseCustomer, id: 'mixed', code: 'KH-MIXED', name: 'Mixed', debt: 1_000_000, credit: 300_000, netBalance: 700_000 };
    renderCustomers([debtOnly, creditOnly, zero, mixed]);

    const debtDisplay = screen.getByTestId('customer-financial-debt-only');
    expect(debtDisplay).toHaveTextContent(/^1.000.000$/);
    expect(debtDisplay.querySelector('.text-red-600')).not.toBeNull();

    const creditDisplay = screen.getByTestId('customer-financial-credit-only');
    expect(creditDisplay).toHaveTextContent(/^500.000$/);
    expect(creditDisplay.querySelector('.text-emerald-600')).not.toBeNull();

    expect(screen.getByTestId('customer-financial-zero')).toHaveTextContent(/^0$/);
    const mixedDisplay = screen.getByTestId('customer-financial-mixed');
    expect(mixedDisplay).toHaveTextContent(/^1.000.000$/);
    expect(mixedDisplay).not.toHaveTextContent('Credit');
    expect(mixedDisplay).not.toHaveTextContent('700.000');
  });

  it('CustomerInlinePanel never renders legacy negative debt as receivable debt', () => {
    const customer = { ...baseCustomer, debt: -500_000, credit: 500_000, netBalance: -500_000 };
    render(<CustomerInlinePanel customer={customer} />);
    const display = screen.getByTestId('customer-inline-financial-summary');
    expect(display).toHaveTextContent('Nợ phải thu: 0');
    expect(display).toHaveTextContent('Credit: 500.000');
    expect(display).toHaveTextContent('Số dư ròng: -500.000');
    expect(display).not.toHaveTextContent('Nợ phải thu: -500.000');
  });

  it('CustomerDetailsModal uses the same three-value semantics in its existing header summary', () => {
    const customer = { ...baseCustomer, debt: 0, credit: 500_000, netBalance: -500_000 };
    render(<CustomerDetailsModal customer={customer} onClose={vi.fn()} />);
    const display = screen.getByTestId('customer-modal-financial-summary');
    expect(display).toHaveTextContent('Nợ phải thu: 0');
    expect(display).toHaveTextContent('Credit: 500.000');
    expect(display).toHaveTextContent('Số dư ròng: -500.000');
  });

  it('refresh replaces all three values from the latest backend ledger without stale or negative debt', () => {
    const customer = { ...baseCustomer, debt: 1_000_000, credit: 0, netBalance: 1_000_000 };
    const firstLedger = ledger(customer, summary([{ id: 'debt', entryType: 'sales_debt', amount: 1_000_000, direction: 'increase' }]));
    const { rerender } = render(
      <CustomerInlinePanel customer={customer} ledger={firstLedger} />
    );
    expect(screen.getByTestId('customer-inline-financial-summary')).toHaveTextContent('Nợ phải thu: 1.000.000');

    const refreshedSummary = summary([{ id: 'credit', entryType: 'credit_deposit', amount: 500_000, direction: 'increase' }]);
    rerender(<CustomerInlinePanel customer={customer} ledger={ledger(customer, refreshedSummary)} />);
    const refreshed = screen.getByTestId('customer-inline-financial-summary');
    expect(refreshed).toHaveTextContent('Nợ phải thu: 0');
    expect(refreshed).toHaveTextContent('Credit: 500.000');
    expect(refreshed).toHaveTextContent('Số dư ròng: -500.000');
  });

  it('TEMP DB reload preserves exact values and keeps customers isolated', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-customer-display-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'banhang.sqlite');
    const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const creditCustomer = store.createCustomer({ code: 'KH-CREDIT-DISPLAY', name: 'Khách Credit' });
    const mixedCustomer = store.createCustomer({ code: 'KH-MIXED-DISPLAY', name: 'Khách Nợ Credit' });
    store.customerDebtEntries.push(
      { id: 'credit-only', customerId: creditCustomer.id, documentId: 'pay-credit', documentCode: 'PT-CREDIT', entryType: 'credit_deposit', amount: 500_000, direction: 'increase' },
      { id: 'mixed-debt', customerId: mixedCustomer.id, documentId: 'sale-mixed', documentCode: 'HD-MIXED', entryType: 'sales_debt', amount: 1_000_000, direction: 'increase' },
      { id: 'mixed-credit', customerId: mixedCustomer.id, documentId: 'pay-mixed', documentCode: 'PT-MIXED', entryType: 'credit_deposit', amount: 300_000, direction: 'increase' }
    );
    store.syncCustomerDebtProjection();
    store.persist();

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const creditDisplay = getCustomerFinancialDisplay(
      reloaded.getCustomerById(creditCustomer.id), reloaded.getCustomerLedger(creditCustomer.id)
    );
    const mixedDisplay = getCustomerFinancialDisplay(
      reloaded.getCustomerById(mixedCustomer.id), reloaded.getCustomerLedger(mixedCustomer.id)
    );
    expect(creditDisplay).toEqual({ receivableDebt: 0, availableCredit: 500_000, netBalance: -500_000 });
    expect(mixedDisplay).toEqual({ receivableDebt: 1_000_000, availableCredit: 300_000, netBalance: 700_000 });

    renderCustomers(
      [reloaded.getCustomerById(creditCustomer.id), reloaded.getCustomerById(mixedCustomer.id)],
      {
        [creditCustomer.id]: reloaded.getCustomerLedger(creditCustomer.id),
        [mixedCustomer.id]: reloaded.getCustomerLedger(mixedCustomer.id)
      }
    );
    expect(screen.getByTestId(`customer-financial-${creditCustomer.id}`)).toHaveTextContent(/^500.000$/);
    const reloadedMixed = screen.getByTestId(`customer-financial-${mixedCustomer.id}`);
    expect(reloadedMixed).toHaveTextContent(/^1.000.000$/);
    expect(reloadedMixed).not.toHaveTextContent('Credit');
  });
});
