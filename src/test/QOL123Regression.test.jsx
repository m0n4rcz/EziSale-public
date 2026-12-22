import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { CashbookPage } from '../pages/CashbookPage';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import * as api from '../lib/api';

describe('QOL Workflow Regression Tests (QOL-1, QOL-2, QOL-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // QOL-1: Keep completed invoice open and read-only on current POS tab
  // =========================================================================
  describe('QOL-1: Keep completed invoice open on current tab', () => {
    const mockCustomer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Nguyen Van A',
      debt: 500000,
      creator: 'Admin',
      createdAt: '2026-09-08'
    };

    const completedTotals = {
      lineCount: 2,
      totalQuantity: 3,
      grossTotal: 450000,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 450000,
      paidAmount: 450000,
      remainingAmount: 0
    };

    it('PaymentSidebar displays "ĐÃ THANH TOÁN" and disables complete button when document is completed', () => {
      const onComplete = vi.fn();
      const onPrint = vi.fn();
      const onShareZalo = vi.fn();

      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={completedTotals}
          status="completed"
          canCompleteCompleted={false}
          onComplete={onComplete}
          onPrint={onPrint}
          onShareZalo={onShareZalo}
        />
      );

      const completeButton = screen.getByRole('button', { name: 'ĐÃ THANH TOÁN' });
      expect(completeButton).toBeInTheDocument();
      expect(completeButton).toBeDisabled();

      // Ensure print and Zalo buttons remain accessible for seller inspection / reprint
      const printBtn = screen.getByRole('button', { name: 'IN' });
      expect(printBtn).toBeInTheDocument();
      expect(printBtn).not.toBeDisabled();

      const zaloBtn = screen.getByRole('button', { name: 'ZALO' });
      expect(zaloBtn).toBeInTheDocument();
      expect(zaloBtn).not.toBeDisabled();
    });

    it('Draft document displays "THANH TOÁN" and button is enabled', () => {
      const onComplete = vi.fn();

      render(
        <PaymentSidebar
          mode="sales"
          customer={mockCustomer}
          totals={completedTotals}
          status="draft"
          onComplete={onComplete}
        />
      );

      const completeButton = screen.getByRole('button', { name: 'THANH TOÁN' });
      expect(completeButton).toBeInTheDocument();
      expect(completeButton).not.toBeDisabled();
    });
  });

  // =========================================================================
  // QOL-2: Edit customer debt payment receipt in CashbookPage
  // =========================================================================
  describe('QOL-2: Cashbook "Chỉnh sửa" action for debt receipts', () => {
    const mockCustomers = [
      {
        id: 'cust-1',
        code: 'KH001',
        name: 'Nguyen Van A',
        debt: 600000,
        creator: 'Admin',
        createdAt: '2026-09-08'
      }
    ];

    const entries = [
      {
        id: 'cb-1',
        code: 'PT000001',
        createdAt: '2026-09-08T10:00:00Z',
        partnerId: 'cust-1',
        partnerName: 'Nguyen Van A',
        type: 'receipt',
        amount: 400000,
        balance: 1000000,
        sourceType: 'customer-payment',
        sourceId: 'pay-001',
        paymentMethod: 'Tiền mặt',
        note: 'Thu nợ đợt 1'
      },
      {
        id: 'cb-2',
        code: 'HD000001',
        createdAt: '2026-09-08T10:30:00Z',
        partnerId: 'cust-1',
        partnerName: 'Nguyen Van A',
        type: 'receipt',
        amount: 500000,
        balance: 1500000,
        sourceType: 'sales',
        sourceId: 'doc-001',
        paymentMethod: 'Tiền mặt',
        note: 'Thanh toán hóa đơn'
      },
      {
        id: 'cb-3',
        code: 'PC000001',
        createdAt: '2026-09-08T11:00:00Z',
        partnerId: 'sup-1',
        partnerName: 'Nha cung cap X',
        type: 'payment',
        amount: 300000,
        balance: 1200000,
        sourceType: 'supplier-payment',
        sourceId: 'sp-001',
        paymentMethod: 'Chuyển khoản'
      },
      {
        id: 'cb-4',
        code: 'TH000001',
        createdAt: '2026-09-08T11:30:00Z',
        partnerId: 'cust-1',
        partnerName: 'Nguyen Van A',
        type: 'payment',
        amount: 150000,
        balance: 1050000,
        sourceType: 'return-refund',
        sourceId: 'ret-001',
        paymentMethod: 'Tiền mặt'
      },
      {
        id: 'cb-5',
        code: 'PT-MANUAL',
        createdAt: '2026-09-08T12:00:00Z',
        partnerName: 'Khach le',
        type: 'receipt',
        amount: 200000,
        balance: 1250000,
        sourceType: 'manual-cashbook',
        paymentMethod: 'Tiền mặt'
      }
    ];

    it('Renders "Chỉnh sửa" button ONLY for customer-payment receipt, NOT for other source types', () => {
      render(
        <CashbookPage
          entries={entries}
          customers={mockCustomers}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onPrintPaymentReceipt={vi.fn()}
          onUpdatePaymentReceipt={vi.fn()}
        />
      );

      const editButtons = screen.getAllByTitle('Chỉnh sửa phiếu thu');
      // Only cb-1 has sourceType === 'customer-payment'
      expect(editButtons).toHaveLength(1);
    });

    it('Clicking "Chỉnh sửa" opens EditPaymentReceiptModal with correct maxAmount', () => {
      render(
        <CashbookPage
          entries={entries}
          customers={mockCustomers}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onPrintPaymentReceipt={vi.fn()}
          onUpdatePaymentReceipt={vi.fn()}
        />
      );

      const editBtn = screen.getByTitle('Chỉnh sửa phiếu thu');
      fireEvent.click(editBtn);

      // Modal should be visible
      expect(screen.getByText('Chỉnh sửa phiếu thu - PT000001')).toBeInTheDocument();

      // Customer debt is 600k, payment amount was 400k -> max editable amount is 1,000,000
      expect(screen.getByText(/Số tiền tối đa có thể thu:/i)).toHaveTextContent('1.000.000');
    });

    it('Submitting valid updated amount calls onUpdatePaymentReceipt with correct parameters', async () => {
      const onUpdateSpy = vi.fn().mockResolvedValue(undefined);

      render(
        <CashbookPage
          entries={entries}
          customers={mockCustomers}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onPrintPaymentReceipt={vi.fn()}
          onUpdatePaymentReceipt={onUpdateSpy}
        />
      );

      fireEvent.click(screen.getByTitle('Chỉnh sửa phiếu thu'));

      // Change amount to 750,000
      const amountInput = screen.getByLabelText(/số tiền thu/i);
      fireEvent.change(amountInput, { target: { value: '750000' } });

      // Click "Lưu thay đổi"
      const saveBtn = screen.getByRole('button', { name: 'Lưu thay đổi' });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(onUpdateSpy).toHaveBeenCalledWith(
          'cust-1',
          'pay-001',
          expect.objectContaining({
            amount: 750000
          })
        );
      });
    });

    it('Rejects amount exceeding maximum debt limit', async () => {
      const onUpdateSpy = vi.fn();

      render(
        <CashbookPage
          entries={entries}
          customers={mockCustomers}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onPrintPaymentReceipt={vi.fn()}
          onUpdatePaymentReceipt={onUpdateSpy}
        />
      );

      fireEvent.click(screen.getByTitle('Chỉnh sửa phiếu thu'));

      // Try 1,000,001 (max is 1,000,000)
      const amountInput = screen.getByLabelText(/số tiền thu/i);
      fireEvent.change(amountInput, { target: { value: '1000001' } });

      const saveBtn = screen.getByRole('button', { name: 'Lưu thay đổi' });
      // Button is disabled when amount > maxAmount
      expect(saveBtn).toBeDisabled();
      expect(onUpdateSpy).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // QOL-3: CustomerInlinePanel document inspection view and actions
  // =========================================================================
  describe('QOL-3: CustomerInlinePanel completed document inspection & actions', () => {
    const mockCustomer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Nguyen Van A',
      debt: 500000,
      creator: 'Admin',
      createdAt: '2026-09-08'
    };

    const mockLedger = {
      customer: mockCustomer,
      summary: {
        totalSales: 2000000,
        totalReturns: 200000,
        outstandingDebt: 500000,
        netRevenue: 1800000
      },
      debtLedger: [],
      history: [
        {
          id: 'doc-sales-1',
          code: 'HD009446',
          status: 'completed',
          entryKind: 'sales',
          invoiceDate: '2026-09-08 09:30',
          total: 850000,
          staff: 'Thu ngan 1'
        },
        {
          id: 'doc-return-1',
          code: 'TH000123',
          status: 'completed',
          entryKind: 'return',
          invoiceDate: '2026-09-08 11:00',
          total: 200000,
          staff: 'Thu ngan 1'
        }
      ]
    };

    const fullSalesDoc = {
      id: 'doc-sales-1',
      code: 'HD009446',
      kind: 'sales',
      status: 'completed',
      customer: mockCustomer,
      staff: 'Thu ngan 1',
      discount: 50000,
      fee: 0,
      paidAmount: 850000,
      paymentMethod: 'cash',
      invoiceDate: '2026-09-08 09:30',
      note: 'Giao sau 10h',
      items: [
        {
          id: 'item-1',
          index: 1,
          code: 'SP001',
          name: 'Keo cha ron Weber',
          unit: 'Gói',
          quantity: 2,
          price: 450000,
          basePrice: 450000,
          total: 900000
        }
      ]
    };

    const fullReturnDoc = {
      id: 'doc-return-1',
      code: 'TH000123',
      kind: 'return',
      status: 'completed',
      customer: mockCustomer,
      staff: 'Thu ngan 1',
      discount: 0,
      fee: 0,
      paidAmount: 200000,
      paymentMethod: 'cash',
      invoiceDate: '2026-09-08 11:00',
      note: 'Khách trả hàng thừa',
      items: [
        {
          id: 'item-ret-1',
          index: 1,
          code: 'SP001',
          name: 'Keo cha ron Weber',
          unit: 'Gói',
          quantity: 1,
          price: 200000,
          basePrice: 200000,
          total: 200000,
          lineKind: 'return'
        }
      ]
    };

    it('Clicking sales invoice opens full document details with line items and financials (read-only)', async () => {
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);

      render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={mockLedger}
        />
      );

      // Switch to history tab
      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

      // Click the invoice code link
      const invoiceLink = screen.getByText('HD009446');
      fireEvent.click(invoiceLink);

      // Document modal should open
      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
      });

      // Assert line items table renders
      expect(screen.getByText('Danh sách hàng hóa')).toBeInTheDocument();
      expect(screen.getByText('Keo cha ron Weber')).toBeInTheDocument();
      expect(screen.getByText('SP001')).toBeInTheDocument();

      // Assert financial breakdown renders
      expect(screen.getByText('Tổng tiền hàng:')).toBeInTheDocument();
      expect(screen.getByText('Ghi chú')).toBeInTheDocument();
      expect(screen.getByText('Giao sau 10h')).toBeInTheDocument();

      // Assert it is read-only: no quantity/price inputs
      expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    });

    it('For draft sales invoice, displays both "Chỉnh sửa" and "Tạo trả hàng" buttons', async () => {
      const draftSalesDoc = { ...fullSalesDoc, status: 'draft' };
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftSalesDoc);
      const onOpenEditInvoice = vi.fn();
      const onSelectReturnInvoice = vi.fn();

      render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={mockLedger}
          onOpenEditInvoice={onOpenEditInvoice}
          onSelectReturnInvoice={onSelectReturnInvoice}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByText('HD009446'));

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
      });

      // Both buttons must be present
      const editBtn = screen.getByRole('button', { name: /chỉnh sửa/i });
      const returnBtn = screen.getByRole('button', { name: /tạo trả hàng/i });

      expect(editBtn).toBeInTheDocument();
      expect(returnBtn).toBeInTheDocument();

      // Clicking "Chỉnh sửa" triggers onOpenEditInvoice
      fireEvent.click(editBtn);
      expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-sales-1' }));

      // Modal closes after clicking edit
      await waitFor(() => {
        expect(screen.queryByText('Hóa đơn HD009446')).not.toBeInTheDocument();
      });
    });

    it('Clicking "Tạo trả hàng" calls onSelectReturnInvoice with the invoice ID', async () => {
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
      const onSelectReturnInvoice = vi.fn();

      render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={mockLedger}
          onSelectReturnInvoice={onSelectReturnInvoice}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByText('HD009446'));

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
      });

      const returnBtn = screen.getByRole('button', { name: /tạo trả hàng/i });
      fireEvent.click(returnBtn);

      expect(onSelectReturnInvoice).toHaveBeenCalledWith('doc-sales-1');
    });

    it('For return document, completed return displays "Chi tiết" while draft return displays "Chỉnh sửa"', async () => {
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullReturnDoc);
      const onOpenEditInvoice = vi.fn();
      const onOpenEditReturn = vi.fn();

      const { unmount } = render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={mockLedger}
          onOpenEditInvoice={onOpenEditInvoice}
          onOpenEditReturn={onOpenEditReturn}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByText('TH000123'));

      await waitFor(() => {
        expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
      });

      // Should NOT have "Tạo trả hàng" button for return document
      expect(screen.queryByRole('button', { name: /tạo trả hàng/i })).not.toBeInTheDocument();

      // Completed return: should NOT have "Chỉnh sửa"
      expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();

      // Completed return: should have "Chi tiết"
      expect(screen.getAllByRole('button', { name: /chi tiết/i }).length).toBeGreaterThan(0);

      // Now test draft return
      unmount();
      const draftReturnDoc = { ...fullReturnDoc, status: 'draft' };
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftReturnDoc);

      render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={{
            ...mockLedger,
            history: mockLedger.history.map((h) => h.id === 'doc-return-1' ? { ...h, status: 'draft' } : h)
          }}
          onOpenEditInvoice={onOpenEditInvoice}
          onOpenEditReturn={onOpenEditReturn}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByText('TH000123'));

      await waitFor(() => {
        expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
      });

      const editBtn = within(screen.getByRole('dialog')).getByRole('button', { name: /chỉnh sửa/i });
      fireEvent.click(editBtn);

      expect(onOpenEditReturn).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-return-1' }));
      expect(onOpenEditInvoice).not.toHaveBeenCalled();
    });

    it('Clicking "In" prints the document', async () => {
      vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
      const onPrintInvoice = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomerInlinePanel
          customer={mockCustomer}
          ledger={mockLedger}
          onPrintInvoice={onPrintInvoice}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
      fireEvent.click(screen.getByText('HD009446'));

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
      });

      const printBtn = screen.getByRole('button', { name: /^In$/i });
      fireEvent.click(printBtn);

      await waitFor(() => {
        expect(onPrintInvoice).toHaveBeenCalledWith('doc-sales-1');
      });
    });
  });
});
