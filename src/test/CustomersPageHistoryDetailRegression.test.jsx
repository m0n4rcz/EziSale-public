import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { CustomersPage } from '../pages/CustomersPage';
import * as api from '../lib/api';

describe('CustomersPage History Document Inspection & Action Routing (QOL-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockCustomer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Nguyen Van A',
    phone: '0901234567',
    debt: 500000,
    creator: 'Admin',
    createdAt: '2026-09-08',
    group: 'VIP'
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

  function setupCustomersPage(customProps = {}) {
    const props = {
      customers: [mockCustomer],
      ledgerByCustomerId: { 'cust-1': mockLedger },
      netRevenueByCustomerId: { 'cust-1': 1800000 },
      onLoadCustomerLedger: vi.fn().mockResolvedValue(undefined),
      onCreateCustomer: vi.fn(),
      onSelectReturnInvoice: vi.fn(),
      onOpenEditInvoice: vi.fn(),
      onOpenEditReturn: vi.fn(),
      onPrintInvoice: vi.fn().mockResolvedValue(undefined),
      onOpenCashbookPage: vi.fn(),
      onOpenOrderInvoicesPage: vi.fn(),
      onOpenOrderReturnsPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenSuppliersPage: vi.fn(),
      onOpenReportsPage: vi.fn(),
      onOpenInventoryAuditPage: vi.fn(),
      onOpenPriceSettingsPage: vi.fn(),
      onOpenInventoryReceiptsPage: vi.fn(),
      onOpenInventoryChecksPage: vi.fn(),
      onOpenSupplierReturnsPage: vi.fn(),
      ...customProps
    };

    render(<CustomersPage {...props} />);

    // Expand customer row
    fireEvent.click(screen.getByText('Nguyen Van A'));

    // Switch to history tab
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    return props;
  }

  it('1. Click sales invoice code opens full document detail view', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
    setupCustomersPage();

    // Click sales invoice code HD009446
    fireEvent.click(screen.getByText('HD009446'));

    // Full detail modal should open with header and items table
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).getByText('Danh sách hàng hóa')).toBeInTheDocument();
    expect(within(modal).getByText('Keo cha ron Weber')).toBeInTheDocument();
    expect(within(modal).getByText('SP001')).toBeInTheDocument();
    expect(within(modal).getByText('Giao sau 10h')).toBeInTheDocument();
    expect(within(modal).getByText('Tổng tiền hàng:')).toBeInTheDocument();
  });

  it('2. Detail view is read-only by default (no inputs for quantity/price)', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
    setupCustomersPage();

    fireEvent.click(screen.getByText('HD009446'));

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    const inputs = within(modal).queryAllByRole('spinbutton');
    expect(inputs).toHaveLength(0);
  });

  it('3. Sales detail modal renders In, Tạo trả hàng, and shows Chỉnh sửa for eligible completed invoice', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
    const onOpenEditInvoice = vi.fn();
    setupCustomersPage({ onOpenEditInvoice });

    fireEvent.click(screen.getByText('HD009446'));

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).getByRole('button', { name: /^In$/i })).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /tạo trả hàng/i })).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
  });

  it('4. Clicking "Chỉnh sửa" on draft sales invoice calls onOpenEditInvoice with document', async () => {
    const draftSalesDoc = { ...fullSalesDoc, status: 'draft' };
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftSalesDoc);
    const onOpenEditInvoice = vi.fn();
    setupCustomersPage({ onOpenEditInvoice });

    fireEvent.click(screen.getByText('HD009446'));

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    fireEvent.click(within(modal).getByRole('button', { name: /chỉnh sửa/i }));

    expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-sales-1' }));

    // Modal closes
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('5. Clicking "Tạo trả hàng" calls onSelectReturnInvoice with invoice ID', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
    const onSelectReturnInvoice = vi.fn();
    setupCustomersPage({ onSelectReturnInvoice });

    fireEvent.click(screen.getByText('HD009446'));

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    fireEvent.click(within(modal).getByRole('button', { name: /tạo trả hàng/i }));

    expect(onSelectReturnInvoice).toHaveBeenCalledWith('doc-sales-1');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('6. Click return document opens full return detail view', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullReturnDoc);
    setupCustomersPage();

    // Click TH000123
    fireEvent.click(screen.getByText('TH000123'));

    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).getByText('Khách trả hàng thừa')).toBeInTheDocument();
    expect(within(modal).getByText('Keo cha ron Weber')).toBeInTheDocument();
  });

  it('7. Return detail has In and Đóng for completed, and Chỉnh sửa for draft return', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullReturnDoc);
    const onOpenEditReturn = vi.fn();
    const onOpenEditInvoice = vi.fn();
    setupCustomersPage({ onOpenEditReturn, onOpenEditInvoice });

    fireEvent.click(screen.getByText('TH000123'));

    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).getByRole('button', { name: /^In$/i })).toBeInTheDocument();
    expect(within(modal).queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
    const closeButtons = within(modal).getAllByRole('button', { name: /đóng/i });
    expect(closeButtons.length).toBeGreaterThan(0);

    // Draft return has Chỉnh sửa button
    const draftReturnDoc = { ...fullReturnDoc, status: 'draft' };
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftReturnDoc);
    fireEvent.click(closeButtons[closeButtons.length - 1]); // close modal

    // Re-open with draft doc
    fireEvent.click(screen.getByText('TH000123'));
    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
    });
    const draftModal = screen.getByRole('dialog');
    const editBtn = within(draftModal).getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();
    fireEvent.click(editBtn);

    expect(onOpenEditReturn).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc-return-1' }));
    expect(onOpenEditInvoice).not.toHaveBeenCalled();
  });

  it('8. Return detail modal does NOT have "Tạo trả hàng" button', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullReturnDoc);
    setupCustomersPage();

    fireEvent.click(screen.getByText('TH000123'));

    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng TH000123')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).queryByRole('button', { name: /tạo trả hàng/i })).not.toBeInTheDocument();
  });

  it('9. Clicking document to view only fetches document without triggering create/update tab handlers', async () => {
    const getPosDocSpy = vi.spyOn(api, 'getPosDocument').mockResolvedValue(fullSalesDoc);
    const onOpenEditInvoice = vi.fn();
    const onOpenEditReturn = vi.fn();
    const onSelectReturnInvoice = vi.fn();

    setupCustomersPage({ onOpenEditInvoice, onOpenEditReturn, onSelectReturnInvoice });

    fireEvent.click(screen.getByText('HD009446'));

    await waitFor(() => {
      expect(getPosDocSpy).toHaveBeenCalledWith('doc-sales-1');
      expect(screen.getByText('Hóa đơn HD009446')).toBeInTheDocument();
    });

    // None of the action handlers should have been triggered by viewing
    expect(onOpenEditInvoice).not.toHaveBeenCalled();
    expect(onOpenEditReturn).not.toHaveBeenCalled();
    expect(onSelectReturnInvoice).not.toHaveBeenCalled();
  });

  it('10. Existing customer history behavior (print history modal, separate table action) remains intact', async () => {
    const onSelectReturnInvoice = vi.fn();
    setupCustomersPage({ onSelectReturnInvoice });

    // Table has direct "Trả hàng" button on the sales row (distinguished from nav by its class or being inside table)
    const returnButtons = screen.getAllByRole('button', { name: /^Trả hàng$/i });
    const rowReturnBtn = returnButtons.find(btn => btn.className.includes('text-brand'));
    expect(rowReturnBtn).toBeDefined();

    fireEvent.click(rowReturnBtn);
    expect(onSelectReturnInvoice).toHaveBeenCalledWith('doc-sales-1');

    // Print history button exists
    const printHistoryBtn = screen.getByRole('button', { name: /in lịch sử/i });
    expect(printHistoryBtn).toBeInTheDocument();
  });
});
