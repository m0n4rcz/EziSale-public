import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomersPage } from '../pages/CustomersPage';
import * as customerHistoryPrinter from '../lib/printEngine/customerHistoryPrinter';

vi.mock('../lib/printEngine/customerHistoryPrinter', () => {
  return {
    printCustomerHistoryDirectly: vi.fn().mockResolvedValue(undefined)
  };
});

const sampleCustomer = {
  id: 'cust-123',
  code: 'KH001',
  name: 'Nguyễn Văn A',
  phone: '0901234567',
  address: '123 Đường ABC',
  debt: 500000,
  creator: 'Admin',
  createdAt: '2026-09-01'
};

const sampleLedger = {
  summary: {
    totalSales: 1500000,
    totalReturns: 200000,
    netRevenue: 1300000,
    outstandingDebt: 500000
  },
  debtSummary: {
    receivableDebt: 500000,
    refundableCredit: 0,
    netBalance: 500000
  },
  history: [
    {
      id: 'doc-1',
      code: 'HD000001',
      createdAt: '2026-09-02T10:00:00.000Z',
      invoiceDate: '2026-09-02T10:00:00.000Z',
      entryKind: 'sales',
      total: 1500000,
      status: 'completed'
    }
  ],
  debtLedger: []
};

const dummyNavigationHandlers = {
  onOpenSalesPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryChecksPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchasesPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn()
};

describe('Phase 6R — Customer History Print Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('CustomerInlinePanel', () => {
    it('renders "In lịch sử" button enabled in history tab for valid customer', async () => {
      render(
        <CustomerInlinePanel
          customer={sampleCustomer}
          ledger={sampleLedger}
        />
      );

      // Click tab 'Lịch sử bán/trả hàng'
      const historyTabBtn = screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' });
      fireEvent.click(historyTabBtn);

      // Verify "In lịch sử" button is present and enabled
      const printBtn = screen.getByRole('button', { name: /In lịch sử/i });
      expect(printBtn).toBeInTheDocument();
      expect(printBtn).not.toBeDisabled();
    });

    it('clicking "In lịch sử" opens CustomerHistoryPrintModal and dispatches print handler', async () => {
      const mockPrint = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomerInlinePanel
          customer={sampleCustomer}
          ledger={sampleLedger}
          onPrintCustomerHistory={mockPrint}
        />
      );

      // Navigate to history tab
      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

      // Click print history button
      fireEvent.click(screen.getByRole('button', { name: /In lịch sử/i }));

      // Verify CustomerHistoryPrintModal opened
      expect(screen.getByText('In lịch sử mua hàng')).toBeInTheDocument();

      // Submit modal
      const modalSubmitBtn = screen.getByRole('button', { name: 'In lịch sử' });
      fireEvent.click(modalSubmitBtn);

      await waitFor(() => {
        expect(mockPrint).toHaveBeenCalledTimes(1);
      });
      expect(mockPrint).toHaveBeenCalledWith(
        'cust-123',
        expect.any(String),
        expect.any(String)
      );
    });

    it('falls back to the native customer history printer when prop is not supplied', async () => {
      render(
        <CustomerInlinePanel
          customer={sampleCustomer}
          ledger={sampleLedger}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByRole('button', { name: /In lịch sử/i }));

      const modalSubmitBtn = screen.getByRole('button', { name: 'In lịch sử' });
      fireEvent.click(modalSubmitBtn);

      await waitFor(() => {
        expect(customerHistoryPrinter.printCustomerHistoryDirectly).toHaveBeenCalledTimes(1);
      });
      expect(customerHistoryPrinter.printCustomerHistoryDirectly).toHaveBeenCalledWith(
        'cust-123',
        expect.any(String),
        expect.any(String)
      );
    });

    it('shows error message and does not leave button stuck disabled when printing fails', async () => {
      const mockFailingPrint = vi.fn().mockRejectedValue(new Error('Máy in không phản hồi'));

      render(
        <CustomerInlinePanel
          customer={sampleCustomer}
          ledger={sampleLedger}
          onPrintCustomerHistory={mockFailingPrint}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByRole('button', { name: /In lịch sử/i }));

      const modalSubmitBtn = screen.getByRole('button', { name: 'In lịch sử' });
      fireEvent.click(modalSubmitBtn);

      // Modal should display the error message
      await waitFor(() => {
        expect(screen.getByText('Máy in không phản hồi')).toBeInTheDocument();
      });

      // Close modal
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

      // Button in history tab should not be disabled
      const printBtn = screen.getByRole('button', { name: /In lịch sử/i });
      expect(printBtn).not.toBeDisabled();
    });

    it('handles customer without transactions with clear error notification', async () => {
      const emptyCustomer = { ...sampleCustomer, id: 'cust-empty' };
      const emptyLedger = { ...sampleLedger, history: [] };
      const mockNoTransactionsPrint = vi.fn().mockRejectedValue(
        new Error('Không có giao dịch mua hàng hoặc trả hàng nào trong khoảng thời gian này.')
      );

      render(
        <CustomerInlinePanel
          customer={emptyCustomer}
          ledger={emptyLedger}
          onPrintCustomerHistory={mockNoTransactionsPrint}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

      // Table shows "Chưa có lịch sử giao dịch"
      expect(screen.getByText('Chưa có lịch sử giao dịch')).toBeInTheDocument();

      // Print button is still enabled to allow user to generate/query report
      const printBtn = screen.getByRole('button', { name: /In lịch sử/i });
      expect(printBtn).not.toBeDisabled();

      // User triggers print
      fireEvent.click(printBtn);
      const modalSubmitBtn = screen.getByRole('button', { name: 'In lịch sử' });
      fireEvent.click(modalSubmitBtn);

      // Modal displays clear business message from backend
      await waitFor(() => {
        expect(screen.getByText('Không có giao dịch mua hàng hoặc trả hàng nào trong khoảng thời gian này.')).toBeInTheDocument();
      });

      // User cancels modal cleanly
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
      expect(printBtn).not.toBeDisabled();
    });
  });

  describe('CustomersPage Inline Panel', () => {
    it('renders "In lịch sử" button enabled in expanded customer history tab', async () => {
      const mockPrint = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomersPage
          customers={[sampleCustomer]}
          ledgerByCustomerId={{ [sampleCustomer.id]: sampleLedger }}
          netRevenueByCustomerId={{ [sampleCustomer.id]: 1300000 }}
          onCreateCustomer={vi.fn()}
          onLoadCustomerLedger={vi.fn()}
          onPrintCustomerHistory={mockPrint}
          {...dummyNavigationHandlers}
        />
      );

      // Click on the customer row to expand inline panel
      const customerRowBtn = screen.getByText('Nguyễn Văn A').closest('button');
      expect(customerRowBtn).not.toBeNull();
      fireEvent.click(customerRowBtn);

      // Click 'Lịch sử bán/trả hàng' tab inside expanded panel
      const historyTabBtn = screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' });
      fireEvent.click(historyTabBtn);

      // The button "In lịch sử" must be enabled
      const printBtn = screen.getByRole('button', { name: /In lịch sử/i });
      expect(printBtn).toBeInTheDocument();
      expect(printBtn).not.toBeDisabled();

      // Click to open modal
      fireEvent.click(printBtn);
      expect(screen.getByText('In lịch sử mua hàng')).toBeInTheDocument();

      // Submit print
      const submitButtons = screen.getAllByRole('button', { name: /In lịch sử/i });
      const submitBtn = submitButtons[submitButtons.length - 1];
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(mockPrint).toHaveBeenCalledTimes(1);
      });
      expect(mockPrint).toHaveBeenCalledWith(
        'cust-123',
        expect.any(String),
        expect.any(String)
      );
    });

    it('works with fallback when onPrintCustomerHistory prop is omitted in CustomersPage', async () => {
      render(
        <CustomersPage
          customers={[sampleCustomer]}
          ledgerByCustomerId={{ [sampleCustomer.id]: sampleLedger }}
          netRevenueByCustomerId={{ [sampleCustomer.id]: 1300000 }}
          onCreateCustomer={vi.fn()}
          onLoadCustomerLedger={vi.fn()}
          {...dummyNavigationHandlers}
        />
      );

      // Expand customer row
      fireEvent.click(screen.getByText('Nguyễn Văn A').closest('button'));

      // Switch to history tab
      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

      // Button is still enabled thanks to fallback
      const printBtn = screen.getByRole('button', { name: /In lịch sử/i });
      expect(printBtn).not.toBeDisabled();

      // Click and trigger print
      fireEvent.click(printBtn);
      const submitButtons = screen.getAllByRole('button', { name: /In lịch sử/i });
      fireEvent.click(submitButtons[submitButtons.length - 1]);

      await waitFor(() => {
        expect(customerHistoryPrinter.printCustomerHistoryDirectly).toHaveBeenCalledWith(
          'cust-123',
          expect.any(String),
          expect.any(String)
        );
      });
    });
  });
});
