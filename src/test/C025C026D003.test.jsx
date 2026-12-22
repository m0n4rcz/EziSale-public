import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { CashbookPage } from '../pages/CashbookPage';

describe('C025 — CustomerInlinePanel unified receipt shortcut', () => {
  const baseCustomer = {
    id: 'cust-001',
    code: 'KH001',
    name: 'Khách Hàng Test',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-09-01'
  };

  test('when currentDebt = 0, the shared receipt flow remains available without a legacy form', () => {
    const customer = { ...baseCustomer, debt: 0 };
    const onOpenPaymentReceipt = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
      />
    );

    // Switch to debt tab
    const debtTab = screen.getByRole('button', { name: 'Nợ cần thu từ khách' });
    fireEvent.click(debtTab);

    expect(screen.queryByText('Tạo phiếu thu nợ')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
  });

  test('when currentDebt < 0 (legacy credit balance), the shortcut does not resurrect the capped legacy form', () => {
    const customer = { ...baseCustomer, debt: -50000 };
    const onOpenPaymentReceipt = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
      />
    );

    const debtTab = screen.getByRole('button', { name: 'Nợ cần thu từ khách' });
    fireEvent.click(debtTab);

    expect(screen.queryByText('Tạo phiếu thu nợ')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
  });

  test('when currentDebt > 0, the shortcut opens the shared receipt flow', () => {
    const customer = { ...baseCustomer, debt: 500000 };
    const onOpenPaymentReceipt = vi.fn();
    const onReceivePayment = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
        onReceivePayment={onReceivePayment}
      />
    );

    const debtTab = screen.getByRole('button', { name: 'Nợ cần thu từ khách' });
    fireEvent.click(debtTab);

    expect(screen.queryByText('Tạo phiếu thu nợ')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
    expect(onReceivePayment).not.toHaveBeenCalled();
  });

  test('does not cap receipt input in this panel because validation belongs to the shared modal', () => {
    const customer = { ...baseCustomer, debt: 200000 };
    const onOpenPaymentReceipt = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
      />
    );

    const debtTab = screen.getByRole('button', { name: 'Nợ cần thu từ khách' });
    fireEvent.click(debtTab);

    expect(screen.queryByDisplayValue('200000')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
  });
});

describe('C026 — CustomerDetailsModal unsupported fields disabled and clear UI', () => {
  const dummyCustomer = {
    id: 'cust-c026',
    code: 'KH026',
    name: 'Nguyễn Văn C026',
    phone: '0987654321',
    email: 'test@example.com',
    address: 'Hà Nội',
    note: 'Ghi chú ban đầu',
    debt: 100000,
    creator: 'Admin',
    createdAt: '2026-09-01'
  };

  test('unsupported fields are disabled with "(Chưa hỗ trợ)" label and appropriate placeholder', () => {
    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        onClose={vi.fn()}
        onUpdateCustomer={vi.fn()}
      />
    );

    // Unsupported fields (Birthday, Facebook, Area, Ward)
    const unsupportedInputs = screen.getAllByPlaceholderText('Chưa hỗ trợ');
    expect(unsupportedInputs.length).toBe(4);
    unsupportedInputs.forEach((input) => expect(input).toBeDisabled());

    expect(screen.getByText('Ngày sinh (Chưa hỗ trợ)')).toBeInTheDocument();
    expect(screen.getByText('Facebook (Chưa hỗ trợ)')).toBeInTheDocument();
    expect(screen.getByText('Khu vực (Chưa hỗ trợ)')).toBeInTheDocument();
    expect(screen.getByText('Phường xã (Chưa hỗ trợ)')).toBeInTheDocument();

    // Gender radios
    expect(screen.getByText('Giới tính (Chưa hỗ trợ)')).toBeInTheDocument();
    const radios = screen.getAllByRole('radio', { name: /Nam|Nữ/ });
    expect(radios.length).toBe(2);
    radios.forEach((r) => expect(r).toBeDisabled());
  });

  test('saving submits only supported fields without fake model properties', async () => {
    const handleUpdate = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        onClose={handleClose}
        onUpdateCustomer={handleUpdate}
      />
    );

    // Modify supported field
    const nameInput = screen.getByDisplayValue('Nguyễn Văn C026');
    fireEvent.change(nameInput, { target: { value: 'Nguyễn Văn Đã Sửa' } });

    const saveButton = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(handleUpdate).toHaveBeenCalledTimes(1);
    });

    const passedPayload = handleUpdate.mock.calls[0][1];
    expect(passedPayload).toEqual({
      name: 'Nguyễn Văn Đã Sửa',
      code: 'KH026',
      phone: '0987654321',
      email: 'test@example.com',
      address: 'Hà Nội',
      note: 'Ghi chú ban đầu',
      group: ''
    });

    // Verify unsupported fields are NOT in the payload
    expect(passedPayload).not.toHaveProperty('birthday');
    expect(passedPayload).not.toHaveProperty('gender');
    expect(passedPayload).not.toHaveProperty('facebook');
    expect(passedPayload).not.toHaveProperty('area');
    expect(passedPayload).not.toHaveProperty('ward');
  });
});

describe('D003 — CashbookPage customerId async load synchronization', () => {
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

  const customerList = [
    {
      id: 'cust-1',
      code: 'KH001',
      name: 'Khách A',
      debt: 500000,
      creator: 'Admin',
      createdAt: '2026-09-01'
    },
    {
      id: 'cust-2',
      code: 'KH002',
      name: 'Khách B',
      debt: 300000,
      creator: 'Admin',
      createdAt: '2026-09-01'
    }
  ];

  test('synchronizes customerId when customers list arrives after initial mount', async () => {
    // 1. Initial render with empty customers
    const { rerender } = render(
      <CashbookPage
        {...baseNavProps}
        customers={[]}
        entries={[]}
      />
    );

    // Open voucher form
    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    // Initial placeholder when no customers exist
    expect(screen.getByText('-- Chọn khách hàng --')).toBeInTheDocument();

    // 2. Re-render with loaded customers
    rerender(
      <CashbookPage
        {...baseNavProps}
        customers={customerList}
        entries={[]}
      />
    );

    // customerId starts empty by default per user specification
    const selects = screen.getAllByRole('combobox');
    const customerSelect = selects.find((s) => s.querySelector('option[value="cust-1"]'));
    expect(customerSelect).toBeDefined();

    // Select customer cust-1
    fireEvent.change(customerSelect, { target: { value: 'cust-1' } });
    expect(customerSelect.value).toBe('cust-1');

    // 3. Enter valid amount and submit voucher
    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: '200000' } });

    const submitBtn = screen.getByRole('button', { name: 'Lưu phiếu' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(baseNavProps.onReceivePayment).toHaveBeenCalledTimes(1);
      expect(baseNavProps.onReceivePayment).toHaveBeenCalledWith(
        'cust-1',
        200000,
        'Tiền mặt',
        ''
      );
    });
  });

  test('resets customerId if current selection is removed from customers list', () => {
    const { rerender } = render(
      <CashbookPage
        {...baseNavProps}
        customers={customerList}
        entries={[]}
      />
    );

    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    const selects = screen.getAllByRole('combobox');
    const customerSelect = selects.find((s) => s.querySelector('option[value="cust-1"]'));
    fireEvent.change(customerSelect, { target: { value: 'cust-1' } });
    expect(customerSelect.value).toBe('cust-1');

    // Re-render with only cust-2
    rerender(
      <CashbookPage
        {...baseNavProps}
        customers={[customerList[1]]}
        entries={[]}
      />
    );

    expect(customerSelect.value).toBe('');
  });
});
