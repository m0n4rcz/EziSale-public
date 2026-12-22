import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { CustomersPage } from '../pages/CustomersPage';

describe('C015 — CustomerDetailsModal double-click prevention on Save', () => {
  const dummyCustomer = {
    id: 'cust-c015',
    code: 'KH015',
    name: 'Nguyễn Văn C015',
    phone: '0912345678',
    debt: 0,
    address: 'Hà Nội',
    note: 'Test note'
  };

  test('rapid double-clicking "Lưu" button invokes onUpdateCustomer only once and sets loading state', async () => {
    let resolveSave;
    const savePromise = new Promise((resolve) => {
      resolveSave = resolve;
    });
    const handleUpdateCustomer = vi.fn().mockReturnValue(savePromise);
    const handleClose = vi.fn();

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        onClose={handleClose}
        onUpdateCustomer={handleUpdateCustomer}
      />
    );

    const saveButton = screen.getByRole('button', { name: 'Lưu' });
    const cancelButton = screen.getByRole('button', { name: 'Hủy' });

    expect(saveButton).not.toBeDisabled();
    expect(cancelButton).not.toBeDisabled();

    // Click first time
    fireEvent.click(saveButton);
    // Click second time immediately before promise resolves
    fireEvent.click(saveButton);

    expect(handleUpdateCustomer).toHaveBeenCalledTimes(1);
    expect(saveButton).toHaveTextContent('Đang lưu...');
    expect(saveButton).toBeDisabled();
    expect(cancelButton).toBeDisabled();

    // Resolve the promise
    resolveSave();

    await waitFor(() => {
      expect(handleClose).toHaveBeenCalledTimes(1);
    });
  });

  test('re-enables buttons if onUpdateCustomer fails', async () => {
    let rejectSave;
    const savePromise = new Promise((_, reject) => {
      rejectSave = reject;
    });
    const handleUpdateCustomer = vi.fn().mockReturnValue(savePromise);
    const handleClose = vi.fn();

    // Spy on console.error to avoid polluting test logs
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <CustomerDetailsModal
        customer={dummyCustomer}
        onClose={handleClose}
        onUpdateCustomer={handleUpdateCustomer}
      />
    );

    const saveButton = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(saveButton);

    expect(saveButton).toBeDisabled();
    expect(saveButton).toHaveTextContent('Đang lưu...');

    // Reject the promise
    rejectSave(new Error('Network error'));

    await waitFor(() => {
      expect(saveButton).not.toBeDisabled();
      expect(saveButton).toHaveTextContent('Lưu');
    });
    expect(handleClose).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe('C024 — CustomersPage date filtering with parseLocalDateBoundary', () => {
  const testCustomers = [
    {
      id: 'cust-in-range-start',
      code: 'KH-START',
      name: 'Khách Đầu Ngày',
      phone: '0901000001',
      debt: 100000,
      creator: 'Admin',
      createdAt: '2026-09-05 00:00:00'
    },
    {
      id: 'cust-in-range-end',
      code: 'KH-END',
      name: 'Khách Cuối Ngày',
      phone: '0901000002',
      debt: 200000,
      creator: 'Admin',
      createdAt: '2026-09-05 23:59:59'
    },
    {
      id: 'cust-next-day',
      code: 'KH-NEXT',
      name: 'Khách Hôm Sau',
      phone: '0901000003',
      debt: 300000,
      creator: 'Admin',
      createdAt: '2026-09-06 00:00:00'
    },
    {
      id: 'cust-prev-day',
      code: 'KH-PREV',
      name: 'Khách Hôm Trước',
      phone: '0901000004',
      debt: 400000,
      creator: 'Admin',
      createdAt: '2026-09-04 23:59:59'
    },
    {
      id: 'cust-invalid-date',
      code: 'KH-INVALID',
      name: 'Khách Ngày Không Hợp Lệ',
      phone: '0901000005',
      debt: 500000,
      creator: 'Admin',
      createdAt: 'invalid-date'
    },
    {
      id: 'cust-vn-format',
      code: 'KH-VN',
      name: 'Khách Định Dạng VN',
      phone: '0901000006',
      debt: 600000,
      creator: 'Admin',
      createdAt: '05/09/2026 15:30'
    }
  ];

  const baseNavProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn()
  };

  test('shows all customers when dateFilter is "all"', () => {
    render(
      <CustomersPage
        {...baseNavProps}
        customers={testCustomers}
        ledgerByCustomerId={{}}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
      />
    );

    expect(screen.getByText('Khách Đầu Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Cuối Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Hôm Sau')).toBeInTheDocument();
    expect(screen.getByText('Khách Hôm Trước')).toBeInTheDocument();
    expect(screen.getByText('Khách Ngày Không Hợp Lệ')).toBeInTheDocument();
    expect(screen.getByText('Khách Định Dạng VN')).toBeInTheDocument();
  });

  test('filters accurately by both start and end date using parseLocalDateBoundary', async () => {
    const user = userEvent.setup();

    render(
      <CustomersPage
        {...baseNavProps}
        customers={testCustomers}
        ledgerByCustomerId={{}}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
      />
    );

    // Switch to "Tùy chỉnh"
    const customRadio = screen.getByLabelText('Tùy chỉnh');
    await user.click(customRadio);

    // Enter start date: 2026-09-05 and end date: 2026-09-05
    const inputs = document.querySelectorAll('input[type="date"]');
    const startDateInput = inputs[0];
    const endDateInput = inputs[1];

    fireEvent.change(startDateInput, { target: { value: '2026-09-05' } });
    fireEvent.change(endDateInput, { target: { value: '2026-09-05' } });

    // Should include 2026-09-05 00:00:00, 2026-09-05 23:59:59, and 05/09/2026 15:30
    expect(screen.getByText('Khách Đầu Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Cuối Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Định Dạng VN')).toBeInTheDocument();

    // Should exclude next day (2026-09-06 00:00:00) and previous day (2026-09-04 23:59:59)
    expect(screen.queryByText('Khách Hôm Sau')).not.toBeInTheDocument();
    expect(screen.queryByText('Khách Hôm Trước')).not.toBeInTheDocument();

    // Should exclude customer with invalid date
    expect(screen.queryByText('Khách Ngày Không Hợp Lệ')).not.toBeInTheDocument();
  });

  test('filters accurately when only startDate is provided', async () => {
    const user = userEvent.setup();

    render(
      <CustomersPage
        {...baseNavProps}
        customers={testCustomers}
        ledgerByCustomerId={{}}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
      />
    );

    const customRadio = screen.getByLabelText('Tùy chỉnh');
    await user.click(customRadio);

    const inputs = document.querySelectorAll('input[type="date"]');
    const startDateInput = inputs[0];

    fireEvent.change(startDateInput, { target: { value: '2026-09-05' } });

    // Should include all customers on or after 2026-09-05 00:00:00
    expect(screen.getByText('Khách Đầu Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Cuối Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Hôm Sau')).toBeInTheDocument();
    expect(screen.getByText('Khách Định Dạng VN')).toBeInTheDocument();

    // Should exclude previous day and invalid dates
    expect(screen.queryByText('Khách Hôm Trước')).not.toBeInTheDocument();
    expect(screen.queryByText('Khách Ngày Không Hợp Lệ')).not.toBeInTheDocument();
  });

  test('filters accurately when only endDate is provided', async () => {
    const user = userEvent.setup();

    render(
      <CustomersPage
        {...baseNavProps}
        customers={testCustomers}
        ledgerByCustomerId={{}}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
      />
    );

    const customRadio = screen.getByLabelText('Tùy chỉnh');
    await user.click(customRadio);

    const inputs = document.querySelectorAll('input[type="date"]');
    const endDateInput = inputs[1];

    fireEvent.change(endDateInput, { target: { value: '2026-09-05' } });

    // Should include all customers on or before 2026-09-05 23:59:59.999
    expect(screen.getByText('Khách Đầu Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Cuối Ngày')).toBeInTheDocument();
    expect(screen.getByText('Khách Hôm Trước')).toBeInTheDocument();
    expect(screen.getByText('Khách Định Dạng VN')).toBeInTheDocument();

    // Should exclude next day and invalid dates
    expect(screen.queryByText('Khách Hôm Sau')).not.toBeInTheDocument();
    expect(screen.queryByText('Khách Ngày Không Hợp Lệ')).not.toBeInTheDocument();
  });
});
