import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { CustomersPage } from '../pages/CustomersPage';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import * as api from '../lib/api';

describe('Customer Completed Return UI/UX Regression (BUG B)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockCustomer = {
    id: 'kh-000135',
    code: 'KH000135',
    name: 'ANH TEST',
    phone: '0901234567',
    debt: 150000,
    creator: 'Admin',
    createdAt: '2026-09-08'
  };

  const completedReturnEntry = {
    id: 'return-609',
    code: 'TH_TAM_609',
    status: 'completed',
    entryKind: 'return',
    invoiceDate: '2026-09-08 14:00',
    total: 150000,
    staff: 'Thu ngân 1'
  };

  const draftReturnEntry = {
    id: 'return-draft-1',
    code: 'TH_DRAFT_001',
    status: 'draft',
    entryKind: 'return',
    invoiceDate: '2026-09-08 15:00',
    total: 100000,
    staff: 'Thu ngân 1'
  };

  const completedLedger = {
    customer: mockCustomer,
    summary: {
      totalSales: 0,
      totalReturns: 150000,
      outstandingDebt: 150000,
      netRevenue: -150000
    },
    debtLedger: [],
    history: [completedReturnEntry]
  };

  const draftLedger = {
    customer: mockCustomer,
    summary: {
      totalSales: 0,
      totalReturns: 100000,
      outstandingDebt: 0,
      netRevenue: 0
    },
    debtLedger: [],
    history: [draftReturnEntry]
  };

  const completedReturnDoc = {
    id: 'return-609',
    code: 'TH_TAM_609',
    kind: 'return',
    status: 'completed',
    customer: mockCustomer,
    staff: 'Thu ngân 1',
    discount: 0,
    fee: 0,
    paidAmount: 150000,
    paymentMethod: 'cash',
    invoiceDate: '2026-09-08 14:00',
    note: 'Phiếu trả hàng test',
    items: [
      {
        id: 'line-1',
        index: 1,
        code: 'SP001',
        name: 'Sản phẩm A',
        unit: 'Cái',
        quantity: 1,
        price: 150000,
        basePrice: 150000,
        total: 150000,
        lineKind: 'return'
      }
    ]
  };

  const draftReturnDoc = {
    id: 'return-draft-1',
    code: 'TH_DRAFT_001',
    kind: 'return',
    status: 'draft',
    customer: mockCustomer,
    staff: 'Thu ngân 1',
    discount: 0,
    fee: 0,
    paidAmount: 100000,
    paymentMethod: 'cash',
    invoiceDate: '2026-09-08 15:00',
    note: 'Phiếu trả hàng nháp',
    items: [
      {
        id: 'line-draft-1',
        index: 1,
        code: 'SP002',
        name: 'Sản phẩm B',
        unit: 'Cái',
        quantity: 1,
        price: 100000,
        basePrice: 100000,
        total: 100000,
        lineKind: 'return'
      }
    ]
  };

  // -------------------------------------------------------------------------
  // Case 1: kind = return, status = completed -> KHÔNG render "Chỉnh sửa"
  // -------------------------------------------------------------------------
  it('Case 1: kind = return, status = completed does not render "Chỉnh sửa" action', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);
    const onOpenEditReturn = vi.fn();

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={completedLedger}
        onOpenEditReturn={onOpenEditReturn}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    // In the history table row and overall panel: "Chỉnh sửa" must NOT be rendered
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Case 2: kind = return, status = completed -> render "Chi tiết" (hoặc "Xem")
  // -------------------------------------------------------------------------
  it('Case 2: kind = return, status = completed renders "Chi tiết" action', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={completedLedger}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    // In the history table row: "Chi tiết" button must be rendered
    const detailBtn = screen.getByRole('button', { name: /chi tiết/i });
    expect(detailBtn).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 3: click "Chi tiết" -> mở preview/modal read-only
  // -------------------------------------------------------------------------
  it('Case 3: clicking "Chi tiết" opens completed return detail in read-only modal', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={completedLedger}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    const detailBtn = screen.getByRole('button', { name: /chi tiết/i });
    fireEvent.click(detailBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Phiếu trả hàng TH_TAM_609')).toBeInTheDocument();
    });

    // Verify modal does not have edit button, has In / Đóng and displays real return content
    const modalDialog = screen.getByRole('dialog');
    expect(within(modalDialog).queryByRole('button', { name: /chỉnh sửa/i })).toBeNull();
    expect(within(modalDialog).getAllByRole('button', { name: /đóng/i }).length).toBeGreaterThan(0);
    expect(within(modalDialog).getByText('Hàng khách trả')).toBeInTheDocument();
    expect(within(modalDialog).getByText('Sản phẩm A')).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 4: click "Chi tiết" -> không tạo draft tab sửa
  // -------------------------------------------------------------------------
  it('Case 4: clicking "Chi tiết" does NOT invoke edit callback / does not create draft tab', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);
    const onOpenEditReturn = vi.fn();

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={completedLedger}
        onOpenEditReturn={onOpenEditReturn}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    const detailBtn = screen.getByRole('button', { name: /chi tiết/i });
    fireEvent.click(detailBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    // Closing modal does not trigger onOpenEditReturn
    const modalCloseBtn = within(screen.getByRole('dialog')).getAllByRole('button', { name: /đóng/i })[0];
    fireEvent.click(modalCloseBtn);

    expect(onOpenEditReturn).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 5: click "Chi tiết" -> không call API update/edit
  // -------------------------------------------------------------------------
  it('Case 5: clicking "Chi tiết" does NOT call update/edit APIs', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);
    const patchSpy = vi.spyOn(api, 'patchPosDocument');
    const reviseSpy = vi.spyOn(api, 'revisePosDocument');

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={completedLedger}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    const detailBtn = screen.getByRole('button', { name: /chi tiết/i });
    fireEvent.click(detailBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    expect(patchSpy).not.toHaveBeenCalled();
    expect(reviseSpy).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 6: draft return (status = draft) -> vẫn render "Chỉnh sửa" và mở draft bình thường
  // -------------------------------------------------------------------------
  it('Case 6: draft return renders "Chỉnh sửa" and triggers edit callback', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftReturnDoc);
    const onOpenEditReturn = vi.fn();

    render(
      <CustomerInlinePanel
        customer={mockCustomer}
        ledger={draftLedger}
        onOpenEditReturn={onOpenEditReturn}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    await waitFor(() => {
      expect(screen.getByText('TH_DRAFT_001')).toBeInTheDocument();
    });

    // Click row to open modal
    fireEvent.click(screen.getByText('TH_DRAFT_001'));
    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng TH_DRAFT_001')).toBeInTheDocument();
    });

    // Both row and dialog render "Chỉnh sửa"
    const modalEditBtn = within(screen.getByRole('dialog')).getByRole('button', { name: /chỉnh sửa/i });
    expect(modalEditBtn).toBeInTheDocument();

    fireEvent.click(modalEditBtn);
    expect(onOpenEditReturn).toHaveBeenCalledWith(expect.objectContaining({ id: 'return-draft-1' }));
  });

  // -------------------------------------------------------------------------
  // Case 7: hóa đơn bán có phiếu trả completed -> flow hoàn trả trước khi sửa/hủy hóa đơn vẫn hoạt động đúng
  // -------------------------------------------------------------------------
  it('Case 7: completed sales invoice with completed return retains return-reversal warning before revise/cancel', async () => {
    const mockInvoiceWithReturn = {
      id: 'inv-with-ret',
      code: 'HD000100',
      customerName: 'ANH TEST',
      total: 500000,
      amountDue: 350000,
      paidAmount: 500000,
      status: 'Hoàn thành',
      rawStatus: 'completed',
      hasCompletedReturn: true
    };

    const onOpenEditInvoiceModal = vi.fn();
    const onCancelInvoice = vi.fn();

    render(
      <OrderInvoicesPage
        invoices={[mockInvoiceWithReturn]}
        onCreateSalesTab={vi.fn()}
        onCancelInvoice={onCancelInvoice}
        onOpenEditInvoiceModal={onOpenEditInvoiceModal}
      />
    );

    // Expand row
    const expandBtn = screen.getByRole('button', { name: /hd000100/i });
    fireEvent.click(expandBtn);

    const cancelBtn = screen.getByRole('button', { name: /^Hủy$/i });
    expect(cancelBtn).not.toBeDisabled();

    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => false);

    // Click Cancel -> user is prompted with confirmation
    fireEvent.click(cancelBtn);
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining('Hóa đơn đã có phiếu trả hàng')
    );
    expect(onCancelInvoice).not.toHaveBeenCalled();

    // When confirmed -> cancel is called
    confirmSpy.mockImplementation(() => true);
    fireEvent.click(cancelBtn);
    expect(onCancelInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-with-ret' }));

    confirmSpy.mockRestore();
  });

  // -------------------------------------------------------------------------
  // Case 8: fixture phiếu TH_TAM_609 (status = completed, kind = return) -> UI không còn nút "Chỉnh sửa"
  // -------------------------------------------------------------------------
  it('Case 8: fixture TH_TAM_609 (ANH TEST) specifically has NO "Chỉnh sửa" button in CustomersPage history', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(completedReturnDoc);

    render(
      <CustomersPage
        customers={[mockCustomer]}
        ledgerByCustomerId={{ 'kh-000135': completedLedger }}
        netRevenueByCustomerId={{ 'kh-000135': -150000 }}
        onLoadCustomerLedger={vi.fn().mockResolvedValue(undefined)}
        onCreateCustomer={vi.fn()}
        onSelectReturnInvoice={vi.fn()}
        onOpenEditInvoice={vi.fn()}
        onOpenEditReturn={vi.fn()}
        onPrintInvoice={vi.fn().mockResolvedValue(undefined)}
        onOpenCashbookPage={vi.fn()}
        onOpenOrderInvoicesPage={vi.fn()}
        onOpenOrderReturnsPage={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenSuppliersPage={vi.fn()}
        onOpenReportsPage={vi.fn()}
        onOpenInventoryAuditPage={vi.fn()}
        onOpenPriceSettingsPage={vi.fn()}
        onOpenInventoryReceiptsPage={vi.fn()}
      />
    );

    // Click customer row to select ANH TEST
    fireEvent.click(screen.getByText('ANH TEST'));

    // Switch to History tab
    const historyTab = screen.getByRole('button', { name: /lịch sử/i });
    fireEvent.click(historyTab);

    await waitFor(() => {
      expect(screen.getByText('TH_TAM_609')).toBeInTheDocument();
    });

    // In CustomersPage history table row: "Chi tiết" exists, "Chỉnh sửa" does NOT exist
    const historyTable = screen.getByRole('table');
    expect(within(historyTable).getByRole('button', { name: /chi tiết/i })).toBeInTheDocument();
    expect(within(historyTable).queryByRole('button', { name: /chỉnh sửa/i })).toBeNull();

    // Click "Chi tiết" to open modal for TH_TAM_609
    const rowDetailBtn = within(historyTable).getByRole('button', { name: /chi tiết/i });
    fireEvent.click(rowDetailBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Phiếu trả hàng TH_TAM_609')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).queryByRole('button', { name: /chỉnh sửa/i })).toBeNull();
    expect(within(modal).getAllByRole('button', { name: /đóng/i }).length).toBeGreaterThan(0);
    expect(within(modal).getByRole('button', { name: /in/i })).toBeInTheDocument();
    expect(within(modal).getByText('Hàng khách trả')).toBeInTheDocument();
    expect(within(modal).getByText('Sản phẩm A')).toBeInTheDocument();
  });
});
