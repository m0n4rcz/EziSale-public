import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CustomerSearchSelector } from '../components/common/CustomerSearchSelector';

const mockCustomers = [
  {
    id: 'kh-000135',
    code: 'KH000135',
    name: 'ANH TEST',
    phone: '0901234567',
    address: '123 Test St',
    debt: 4889000
  },
  {
    id: 'kh-000200',
    code: 'KH000200',
    name: 'Nguyễn Văn Bình',
    phone: '0918765432',
    address: '456 Bến Lức',
    debt: 0
  },
  {
    id: 'kh-000300',
    code: 'KH000300',
    name: 'Trần Thị Diệu Hoa',
    phone: '0988 333 444',
    address: '789 Long An',
    debt: 1200000
  }
];

describe('CustomerSearchSelector UI Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with placeholder and does not show dropdown initially', () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    expect(input).toBeDefined();
    expect(screen.queryByText('ANH TEST')).toBeNull();
    expect(screen.queryByText('Không tìm thấy khách hàng')).toBeNull();
  });

  it('displays selected customer name and inline code badge', () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        selectedCustomerId="kh-000135"
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByDisplayValue('ANH TEST');
    expect(input).toBeDefined();
    expect(screen.getByText('KH000135')).toBeDefined();
  });

  it('opens suggestions when typing and searches case & accent-insensitively by name', async () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    // Type lowercase unaccented name "nguyen van" for "Nguyễn Văn Bình"
    fireEvent.change(input, { target: { value: 'nguyen van' } });

    await waitFor(() => {
      expect(screen.getByText('Nguyễn Văn Bình')).toBeDefined();
    });
    expect(screen.queryByText('ANH TEST')).toBeNull();
  });

  it('searches by customer code', async () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    fireEvent.change(input, { target: { value: 'kh000135' } });

    await waitFor(() => {
      expect(screen.getByText('ANH TEST')).toBeDefined();
    });
  });

  it('searches by phone number with or without spaces', async () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    fireEvent.change(input, { target: { value: '0988333' } });

    await waitFor(() => {
      expect(screen.getByText('Trần Thị Diệu Hoa')).toBeDefined();
    });
  });

  it('selects a customer on click and calls onSelectCustomer', async () => {
    const handleSelect = vi.fn();
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={handleSelect}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    fireEvent.change(input, { target: { value: 'anh test' } });

    await waitFor(() => {
      expect(screen.getByText('ANH TEST')).toBeDefined();
    });

    const item = screen.getByText('ANH TEST');
    fireEvent.mouseDown(item);

    expect(handleSelect).toHaveBeenCalledWith(mockCustomers[0]);
    expect(screen.getByDisplayValue('ANH TEST')).toBeDefined();
  });

  it('shows empty state when no customers match', async () => {
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={vi.fn()}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    fireEvent.change(input, { target: { value: 'nguoi khong ton tai 999' } });

    await waitFor(() => {
      expect(screen.getByText('Không tìm thấy khách hàng')).toBeDefined();
    });
  });

  it('clears selection when clear button is clicked', async () => {
    const handleClear = vi.fn();
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        selectedCustomerId="kh-000135"
        onSelectCustomer={vi.fn()}
        onClear={handleClear}
      />
    );

    const clearButton = screen.getByTitle('Xóa tìm kiếm / Chọn khách khác');
    expect(clearButton).toBeDefined();

    fireEvent.click(clearButton);

    expect(handleClear).toHaveBeenCalled();
    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    expect(input.value).toBe('');
  });

  it('navigates with keyboard and selects with Enter', async () => {
    const handleSelect = vi.fn();
    render(
      <CustomerSearchSelector
        customers={mockCustomers}
        onSelectCustomer={handleSelect}
      />
    );

    const input = screen.getByPlaceholderText('Tìm khách hàng...');
    fireEvent.change(input, { target: { value: 'kh' } });

    await waitFor(() => {
      expect(screen.getAllByText(/kh-000|KH000/).length).toBeGreaterThan(0);
    });

    // Press Enter to select the first highlighted match
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(handleSelect).toHaveBeenCalledWith(mockCustomers[0]);
  });

  it('verifies that ReportsPage debt tab button does not contain (Mẫu LA-BEN LUC)', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const reportsPageContent = fs.readFileSync(path.resolve(__dirname, '../pages/ReportsPage.tsx'), 'utf-8');
    expect(reportsPageContent).not.toContain('(Mẫu LA-BEN LUC)');
    expect(reportsPageContent).toContain('Bảng kê chi tiết công nợ');
  });

  it('verifies that CustomersPage statement button does not contain (mẫu LA-BEN LUC)', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const customersPageContent = fs.readFileSync(path.resolve(__dirname, '../pages/CustomersPage.tsx'), 'utf-8');
    expect(customersPageContent).not.toContain('(mẫu LA-BEN LUC)');
    expect(customersPageContent).not.toContain('(Mẫu LA-BEN LUC)');
  });
});
