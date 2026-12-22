import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { CashbookPage } from '../pages/CashbookPage';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import { OrderReturnsPage, getReturnRawStatus } from '../pages/OrderReturnsPage';

describe('D005 — CashbookPage NaN & non-finite amount validation', () => {
  const baseNavProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onReceivePayment: vi.fn().mockResolvedValue(undefined),
    onCreateManualEntry: vi.fn().mockResolvedValue(undefined)
  };

  const customers = [
    {
      id: 'cust-1',
      code: 'KH001',
      name: 'Khách A',
      debt: 500000,
      creator: 'Admin',
      createdAt: '2026-09-01'
    }
  ];

  test('rejects empty or zero amount with error message', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={customers}
        entries={[]}
      />
    );

    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    const submitBtn = screen.getByRole('button', { name: 'Lưu phiếu' });
    fireEvent.click(submitBtn);

    expect(screen.getByText('Số tiền phải lớn hơn 0.')).toBeInTheDocument();
    expect(baseNavProps.onReceivePayment).not.toHaveBeenCalled();
    expect(baseNavProps.onCreateManualEntry).not.toHaveBeenCalled();
  });

  test('rejects invalid or non-numeric amount that would result in NaN or <= 0', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={customers}
        entries={[]}
      />
    );

    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: 'abc' } });

    const submitBtn = screen.getByRole('button', { name: 'Lưu phiếu' });
    fireEvent.click(submitBtn);

    expect(screen.getByText('Số tiền phải lớn hơn 0.')).toBeInTheDocument();
    expect(baseNavProps.onReceivePayment).not.toHaveBeenCalled();
    expect(baseNavProps.onCreateManualEntry).not.toHaveBeenCalled();
  });

  test('accepts valid finite positive amount and submits successfully', async () => {
    const handleReceive = vi.fn().mockResolvedValue(undefined);
    render(
      <CashbookPage
        {...baseNavProps}
        onReceivePayment={handleReceive}
        customers={customers}
        entries={[]}
      />
    );

    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: '150000' } });

    const submitBtn = screen.getByRole('button', { name: 'Lưu phiếu' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(handleReceive).toHaveBeenCalledTimes(1);
      expect(handleReceive).toHaveBeenCalledWith('cust-1', 150000, 'Tiền mặt', '');
    });
  });
});

describe('D009 — OrderInvoicesPage invoice note fallback', () => {
  const baseInvoicesProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onOpenOrdersPage: vi.fn(),
    onOpenOrderReturnsPage: vi.fn(),
    onSaveInvoiceNote: vi.fn().mockResolvedValue(undefined)
  };

  const invoiceWithoutNote = {
    id: 'inv-no-note',
    code: 'HD0001',
    createdAt: '2026-09-01 10:00:00',
    customerCode: 'KH001',
    customerName: 'Nguyễn Văn Test',
    staff: 'Thu ngân 1',
    total: 200000,
    paidAmount: 200000,
    debt: 0,
    status: 'Hoàn thành',
    rawStatus: 'completed',
    note: undefined,
    items: []
  };

  const invoiceWithNote = {
    id: 'inv-has-note',
    code: 'HD0002',
    createdAt: '2026-09-01 11:00:00',
    customerCode: 'KH002',
    customerName: 'Trần Thị B',
    staff: 'Thu ngân 1',
    total: 350000,
    paidAmount: 350000,
    debt: 0,
    status: 'Hoàn thành',
    rawStatus: 'completed',
    note: 'Giao hàng sau 17h',
    items: []
  };

  test('does NOT fallback to uppercase customerName when note is undefined or null', () => {
    render(
      <OrderInvoicesPage
        {...baseInvoicesProps}
        invoices={[invoiceWithoutNote]}
      />
    );

    const invoiceRow = screen.getByText('HD0001');
    fireEvent.click(invoiceRow);

    const textarea = screen.getByPlaceholderText('Ghi chú hóa đơn...');
    expect(textarea).toBeInTheDocument();
    expect(textarea.value).toBe('');
    expect(textarea.value).not.toBe('NGUYỄN VĂN TEST');
  });

  test('renders existing invoice note correctly when present', () => {
    render(
      <OrderInvoicesPage
        {...baseInvoicesProps}
        invoices={[invoiceWithNote]}
      />
    );

    const invoiceRow = screen.getByText('HD0002');
    fireEvent.click(invoiceRow);

    const textarea = screen.getByPlaceholderText('Ghi chú hóa đơn...');
    expect(textarea).toBeInTheDocument();
    expect(textarea.value).toBe('Giao hàng sau 17h');
  });

  test('allows editing and saving note', async () => {
    const handleSaveNote = vi.fn().mockResolvedValue(undefined);
    render(
      <OrderInvoicesPage
        {...baseInvoicesProps}
        onSaveInvoiceNote={handleSaveNote}
        invoices={[invoiceWithoutNote]}
      />
    );

    const invoiceRow = screen.getByText('HD0001');
    fireEvent.click(invoiceRow);

    const textarea = screen.getByPlaceholderText('Ghi chú hóa đơn...');
    fireEvent.change(textarea, { target: { value: 'Khách yêu cầu hóa đơn đỏ' } });

    const saveBtn = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(handleSaveNote).toHaveBeenCalledTimes(1);
      expect(handleSaveNote).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'inv-no-note' }),
        'Khách yêu cầu hóa đơn đỏ'
      );
    });
  });
});

describe('D012 — OrderReturnsPage status mapping and filtering', () => {
  const baseReturnsProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onOpenOrderInvoiceModal: vi.fn()
  };

  test('getReturnRawStatus helper maps statuses robustly', () => {
    expect(getReturnRawStatus({ rawStatus: 'completed', status: 'Phiếu tạm' })).toBe('completed');
    expect(getReturnRawStatus({ rawStatus: 'cancelled', status: 'Đã trả' })).toBe('cancelled');
    expect(getReturnRawStatus({ rawStatus: 'draft', status: 'Đã trả' })).toBe('draft');

    expect(getReturnRawStatus({ status: 'completed' })).toBe('completed');
    expect(getReturnRawStatus({ status: 'cancelled' })).toBe('cancelled');
    expect(getReturnRawStatus({ status: 'draft' })).toBe('draft');

    expect(getReturnRawStatus({ status: 'Đã trả' })).toBe('completed');
    expect(getReturnRawStatus({ status: 'Hoàn thành' })).toBe('completed');
    expect(getReturnRawStatus({ status: 'Đã hủy' })).toBe('cancelled');
    expect(getReturnRawStatus({ status: 'Phiếu tạm' })).toBe('draft');

    expect(getReturnRawStatus({ status: 'something_else' })).toBe('draft');
  });

  test('filters correctly between completed, draft, and cancelled returns', () => {
    const returnList = [
      {
        id: 'ret-1',
        code: 'TH0001',
        customerCode: 'KH01',
        customerName: 'Khách Trả A',
        staff: 'Admin',
        total: 100000,
        paidAmount: 100000,
        status: 'Đã trả',
        rawStatus: 'completed'
      },
      {
        id: 'ret-2',
        code: 'TH0002',
        customerCode: 'KH02',
        customerName: 'Khách Trả B',
        staff: 'Admin',
        total: 200000,
        paidAmount: 0,
        status: 'Phiếu tạm',
        rawStatus: 'draft'
      },
      {
        id: 'ret-3',
        code: 'TH0003',
        customerCode: 'KH03',
        customerName: 'Khách Trả C',
        staff: 'Admin',
        total: 150000,
        paidAmount: 0,
        status: 'Đã hủy',
        rawStatus: 'cancelled'
      }
    ];

    render(
      <OrderReturnsPage
        {...baseReturnsProps}
        returns={returnList}
      />
    );

    expect(screen.getByText('TH0001')).toBeInTheDocument();
    expect(screen.getByText('TH0002')).toBeInTheDocument();
    expect(screen.queryByText('TH0003')).not.toBeInTheDocument();

    const cancelledCheckbox = screen.getByRole('checkbox', { name: 'Đã hủy' });
    fireEvent.click(cancelledCheckbox);

    expect(screen.getByText('TH0003')).toBeInTheDocument();

    const completedCheckbox = screen.getByRole('checkbox', { name: 'Đã trả' });
    fireEvent.click(completedCheckbox);

    expect(screen.queryByText('TH0001')).not.toBeInTheDocument();
    expect(screen.getByText('TH0002')).toBeInTheDocument();
    expect(screen.getByText('TH0003')).toBeInTheDocument();
  });

  test('supports English status without rawStatus in returns array', () => {
    const returnsWithEnglishStatus = [
      {
        id: 'ret-en-1',
        code: 'TH_EN_1',
        customerCode: 'KH01',
        customerName: 'Khách English',
        staff: 'Admin',
        total: 120000,
        paidAmount: 120000,
        status: 'completed'
      },
      {
        id: 'ret-en-2',
        code: 'TH_EN_2',
        customerCode: 'KH02',
        customerName: 'Khách English Cancelled',
        staff: 'Admin',
        total: 80000,
        paidAmount: 0,
        status: 'cancelled'
      }
    ];

    render(
      <OrderReturnsPage
        {...baseReturnsProps}
        returns={returnsWithEnglishStatus}
      />
    );

    expect(screen.getByText('TH_EN_1')).toBeInTheDocument();
    expect(screen.queryByText('TH_EN_2')).not.toBeInTheDocument();
  });
});
