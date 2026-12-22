import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { CashbookPage } from '../pages/CashbookPage';
import type { Customer } from '../types/sales';

describe('CashbookPage — "+ Lập phiếu thu chi" Real-time Customer Search & Autocomplete', () => {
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

  const sampleCustomers: Customer[] = [
    {
      id: 'cust-101',
      code: 'KH00101',
      name: 'Nguyễn Văn Minh',
      phone: '0909112233',
      address: '123 Quận 1',
      debt: 1500000,
      creator: 'Admin',
      createdAt: '2026-01-01'
    },
    {
      id: 'cust-102',
      code: 'KH00102',
      name: 'Trần Thị Thảo',
      phone: '0918445566',
      address: '456 Bình Thạnh',
      debt: 800000,
      creator: 'Admin',
      createdAt: '2026-01-01'
    },
    {
      id: 'cust-103',
      code: 'KH00103',
      name: 'Lê Hoàng Nam',
      phone: '0988776655',
      address: '789 Gò Vấp',
      debt: 0,
      creator: 'Admin',
      createdAt: '2026-01-01'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Opens the "+ Lập phiếu thu chi" modal and renders customer search input instead of static select', () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    // Open voucher form
    const openFormBtn = screen.getByRole('button', { name: /Lập phiếu thu\/chi/i });
    fireEvent.click(openFormBtn);

    expect(screen.getByText('Lập phiếu thu / chi tiền')).toBeInTheDocument();

    // Verify search input is present and empty by default
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveValue('');
    expect(screen.queryByText('Khách hàng đang chọn')).not.toBeInTheDocument();
  });

  it('2. Shows real-time dropdown suggestions when typing customer name (accent & case insensitive)', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));

    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');
    
    // Type unaccented lowercase "thao" for "Trần Thị Thảo"
    fireEvent.change(searchInput, { target: { value: 'thao' } });

    await waitFor(() => {
      // Suggestion button for Trần Thị Thảo should be visible
      const suggestionBtn = screen.getByRole('button', { name: /Trần Thị Thảo/ });
      expect(suggestionBtn).toBeInTheDocument();
    });

    // Other non-matching customer should not have a suggestion button
    expect(screen.queryByRole('button', { name: /Nguyễn Văn Minh/ })).not.toBeInTheDocument();
  });

  it('3. Searches customer in real-time by customer code and phone number', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');

    // Search by code "KH00103"
    fireEvent.change(searchInput, { target: { value: 'KH00103' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Lê Hoàng Nam/ })).toBeInTheDocument();
    });

    // Search by phone "090911"
    fireEvent.change(searchInput, { target: { value: '090911' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Nguyễn Văn Minh/ })).toBeInTheDocument();
    });
  });

  it('4. Displays "Không tìm thấy khách hàng" when query matches no customers', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');

    fireEvent.change(searchInput, { target: { value: 'Khách Không Có' } });

    await waitFor(() => {
      expect(screen.getByText('Không tìm thấy khách hàng')).toBeInTheDocument();
    });
  });

  it('5. Selecting a customer from suggestions updates selection and shows debt info without "Thu hết nợ" button', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');

    // Type "thao" and click the suggestion
    fireEvent.change(searchInput, { target: { value: 'thao' } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Trần Thị Thảo/ })).toBeInTheDocument();
    });

    // Click on suggestion
    fireEvent.mouseDown(screen.getByRole('button', { name: /Trần Thị Thảo/ }));

    // Check customer info card
    expect(screen.getByText('Khách hàng đang chọn')).toBeInTheDocument();
    expect(screen.getByText('800.000 ₫')).toBeInTheDocument();

    // Verify "Thu hết nợ" button is NOT rendered
    expect(screen.queryByRole('button', { name: /Thu hết nợ/i })).not.toBeInTheDocument();
  });

  it('6. Allows clearing selected customer with the X button to search for another customer', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');

    // Select "thao"
    fireEvent.change(searchInput, { target: { value: 'thao' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /Trần Thị Thảo/ })).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByRole('button', { name: /Trần Thị Thảo/ }));

    // Clear with X button
    const clearBtn = screen.getByTitle('Xóa tìm kiếm / Chọn khách khác');
    fireEvent.click(clearBtn);

    // After clear, customer info card is gone and input is blank
    expect(screen.queryByText('Khách hàng đang chọn')).not.toBeInTheDocument();
    expect(searchInput).toHaveValue('');
  });

  it('7. Submitting receipt for selected customer calls onReceivePayment with correct parameters', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));
    const searchInput = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');

    // Search and select Thảo
    fireEvent.change(searchInput, { target: { value: 'thao' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /Trần Thị Thảo/ })).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByRole('button', { name: /Trần Thị Thảo/ }));

    // Enter amount 500.000
    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: '500000' } });

    // Click Lưu phiếu
    const submitBtn = screen.getByRole('button', { name: 'Lưu phiếu' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(baseNavProps.onReceivePayment).toHaveBeenCalledTimes(1);
      expect(baseNavProps.onReceivePayment).toHaveBeenCalledWith(
        'cust-102',
        500000,
        'Tiền mặt',
        ''
      );
    });
  });

  it('8. Switching purpose to "Thu/chi thủ công" shows partner text input instead of customer search', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        customers={sampleCustomers}
        entries={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lập phiếu thu\/chi/i }));

    // Change purpose select from "customer-debt" to "manual"
    const purposeSelect = screen.getByDisplayValue('Thu nợ khách');
    fireEvent.change(purposeSelect, { target: { value: 'manual' } });

    // "Người nộp/nhận" text input should now be displayed
    expect(screen.getByPlaceholderText('Người nộp/nhận')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...')).not.toBeInTheDocument();
  });
});
