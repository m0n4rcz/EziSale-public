import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { CustomersPage } from '../pages/CustomersPage';
import type { Customer, CustomerLedger } from '../types/sales';

const mockCustomers = [
  {
    id: 'cust-no-txn',
    code: 'KH001',
    name: 'Khách Không Giao Dịch',
    phone: '0901000001',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  },
  {
    id: 'cust-sales-only',
    code: 'KH002',
    name: 'Khách Chỉ Có Bán Hàng',
    phone: '0901000002',
    debt: 500000,
    creator: 'Admin',
    createdAt: '2026-01-01'
  },
  {
    id: 'cust-returns-only',
    code: 'KH003',
    name: 'Khách Chỉ Có Trả Hàng',
    phone: '0901000003',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  },
  {
    id: 'cust-both',
    code: 'KH004',
    name: 'Khách Có Cả Bán Và Trả',
    phone: '0901000004',
    debt: 1200000,
    creator: 'Admin',
    createdAt: '2026-01-01'
  }
] as Customer[];

const mockNetRevenueByCustomerId: Record<string, number> = {
  'cust-no-txn': 0,
  'cust-sales-only': 1500000,
  'cust-returns-only': 0,
  'cust-both': 800000
};

const mockLedgers: Record<string, CustomerLedger> = {
  'cust-both': {
    customer: mockCustomers[3],
    summary: {
      totalSales: 1000000,
      totalReturns: 200000,
      outstandingDebt: 1200000,
      netRevenue: 800000
    },
    debtSummary: {
      customerId: 'cust-both',
      receivableDebt: 1200000,
      refundableCredit: 0,
      netBalance: 1200000
    },
    debtLedger: [],
    history: []
  }
};

const baseNavProps = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn()
};

describe('CustomersPage: Tổng bán trừ trả hàng (Net Revenue) Rendering', () => {
  it('displays correct net revenue immediately on initial load/F5 refresh without opening inline details', () => {
    render(
      <CustomersPage
        {...baseNavProps}
        customers={mockCustomers}
        ledgerByCustomerId={{}}
        netRevenueByCustomerId={mockNetRevenueByCustomerId}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
      />
    );

    // 1. Customer with sales only (1,500,000 đ): 1.500.000
    expect(screen.getByText('1.500.000')).toBeInTheDocument();

    // 2. Customer with both sales & returns (800,000 đ): 800.000
    expect(screen.getByText('800.000')).toBeInTheDocument();

    // Debts must display independently and correctly
    expect(screen.getByTestId('customer-financial-cust-sales-only')).toHaveTextContent(/^500.000$/);
    expect(screen.getByTestId('customer-financial-cust-both')).toHaveTextContent(/^1.200.000$/);
  });

  it('preserves exact consistency between list row and inline details when opening/closing inline', async () => {
    const user = userEvent.setup();
    const onLoadCustomerLedger = vi.fn();

    const { rerender } = render(
      <CustomersPage
        {...baseNavProps}
        customers={mockCustomers}
        ledgerByCustomerId={{}}
        netRevenueByCustomerId={mockNetRevenueByCustomerId}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={onLoadCustomerLedger}
      />
    );

    expect(screen.getByText('800.000')).toBeInTheDocument();

    await user.click(screen.getByText('Khách Có Cả Bán Và Trả'));
    expect(onLoadCustomerLedger).toHaveBeenCalledWith('cust-both');

    rerender(
      <CustomersPage
        {...baseNavProps}
        customers={mockCustomers}
        ledgerByCustomerId={mockLedgers}
        netRevenueByCustomerId={mockNetRevenueByCustomerId}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={onLoadCustomerLedger}
      />
    );

    expect(screen.getByText('Tổng bán: 1.000.000')).toBeInTheDocument();
    expect(screen.getByText('Tổng trả: 200.000')).toBeInTheDocument();
    expect(screen.getByText('800.000')).toBeInTheDocument();

    await user.click(screen.getAllByText('Khách Có Cả Bán Và Trả')[0]);
    await waitFor(() => {
      expect(screen.queryByText('Tổng bán: 1.000.000')).not.toBeInTheDocument();
    });

    expect(screen.getByText('800.000')).toBeInTheDocument();
  });
});
