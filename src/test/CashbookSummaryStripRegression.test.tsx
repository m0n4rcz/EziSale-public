import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { CashbookPage, type CashbookEntry } from '../pages/CashbookPage';

const mockEntries: CashbookEntry[] = [
  {
    id: 'cb-1',
    code: 'PT000001',
    createdAt: '2026-10-30T00:00:00.000Z',
    partnerName: 'Nguyễn Văn A',
    type: 'receipt',
    amount: 4582384830,
    balance: 4241146344,
    paymentMethod: 'Tiền mặt'
  },
  {
    id: 'cb-2',
    code: 'PC000001',
    createdAt: '2026-10-29T23:00:00.000Z',
    partnerName: 'Công ty Điện lực',
    type: 'payment',
    amount: 341238486,
    balance: -341238486,
    paymentMethod: 'Tiền mặt'
  }
];

const baseNavHandlers = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenPosPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn(),
  onOpenReturnInvoiceModal: vi.fn(),
  onOpenPaymentReceiptModal: vi.fn()
};

describe('CashbookPage — Thin Summary Strip Regression', () => {
  it('renders thin summary strip (~40px) with Tổng thu, Tổng chi, and emphasized Tồn quỹ', () => {
    render(
      <CashbookPage
        entries={mockEntries}
        customers={[]}
        onReceivePayment={vi.fn()}
        onCreateManualEntry={vi.fn()}
        {...baseNavHandlers}
      />
    );

    // Summary strip exists
    const strip = screen.getByTestId('cashbook-summary-strip');
    expect(strip).toBeInTheDocument();
    expect(strip.className).toContain('h-[40px]');

    const utils = within(strip);

    // 1. Tổng thu with plus sign and green color
    expect(utils.getByText('Tổng thu')).toBeInTheDocument();
    expect(utils.getByText(/\+4\.582\.384\.830/)).toBeInTheDocument();

    // 2. Tổng chi with minus sign and red color
    expect(utils.getByText('Tổng chi')).toBeInTheDocument();
    expect(utils.getByText(/−341\.238\.486/)).toBeInTheDocument();

    // 3. Tồn quỹ hiện tại with bold number and black color
    expect(utils.getByText('Tồn quỹ hiện tại')).toBeInTheDocument();
    expect(utils.getByText(/4\.241\.146\.344/)).toBeInTheDocument();

    // Checkmark tooltip for 100% balanced register
    const checkmark = utils.getByLabelText('Khớp 100% két thu ngân');
    expect(checkmark).toBeInTheDocument();
    expect(checkmark.textContent).toBe('✓');

    // Clutter removed:
    expect(screen.queryByText(/Dòng tiền vào/i)).toBeNull();
    expect(screen.queryByText(/Dòng tiền ra/i)).toBeNull();
  });

  it('renders orange warning badge when cashbook has discrepancy', () => {
    render(
      <CashbookPage
        entries={mockEntries}
        customers={[]}
        onReceivePayment={vi.fn()}
        onCreateManualEntry={vi.fn()}
        cashDiscrepancy={-500000}
        {...baseNavHandlers}
      />
    );

    const strip = screen.getByTestId('cashbook-summary-strip');
    const utils = within(strip);

    // Warning badge shown when discrepancy is present
    expect(utils.getByText(/⚠️ Lệch/i)).toBeInTheDocument();
    expect(utils.getByText(/-500\.000/)).toBeInTheDocument();
    expect(utils.queryByLabelText('Khớp 100% két thu ngân')).toBeNull();
  });
});
