import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { CashbookPage } from '../pages/CashbookPage';
import type { Customer } from '../types/sales';

describe('CashbookPage — "Chi khách hàng" in "+ Lập phiếu thu chi" Modal', () => {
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
      debt: 1500000,
      creator: 'Admin',
      createdAt: '2026-01-01'
    },
    {
      id: 'cust-102',
      code: 'KH00102',
      name: 'Trần Thị Thảo',
      phone: '0918445566',
      debt: 800000,
      creator: 'Admin',
      createdAt: '2026-01-01'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows switching to "Phiếu chi" with "Chi khách hàng" purpose, searching customer real-time, and submitting payment', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        entries={[]}
        customers={sampleCustomers}
      />
    );

    // Open modal
    fireEvent.click(screen.getByText('Lập phiếu thu/chi'));

    // Switch to Phiếu chi
    const voucherSelect = screen.getByDisplayValue('Phiếu thu');
    fireEvent.change(voucherSelect, { target: { value: 'payment' } });

    // Purpose should now show "Chi khách hàng"
    expect(screen.getByDisplayValue('Chi khách hàng')).toBeInTheDocument();

    // Type in customer search input for payment
    const input = screen.getByPlaceholderText('Nhập tên, SĐT hoặc mã khách hàng...');
    fireEvent.change(input, { target: { value: 'Minh' } });

    // Dropdown should show suggestion
    await waitFor(() => {
      expect(screen.getByText('Nguyễn Văn Minh')).toBeInTheDocument();
      expect(screen.getByText('KH00101')).toBeInTheDocument();
    });

    // Click to select
    fireEvent.click(screen.getByText('Nguyễn Văn Minh'));

    // Input should be updated
    expect(input).toHaveValue('Nguyễn Văn Minh');

    // Enter amount
    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: '250000' } });

    // Save voucher
    fireEvent.click(screen.getByText('Lưu phiếu'));

    await waitFor(() => {
      expect(baseNavProps.onCreateManualEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'payment',
          amount: 250000,
          category: 'Chi trả khách hàng',
          partnerId: 'cust-101',
          partnerName: 'Nguyễn Văn Minh'
        })
      );
    });
  });

  it('allows switching to "Thu chi thủ công" in Phiếu chi mode and entering free text', async () => {
    render(
      <CashbookPage
        {...baseNavProps}
        entries={[]}
        customers={sampleCustomers}
      />
    );

    // Open modal
    fireEvent.click(screen.getByText('Lập phiếu thu/chi'));

    // Switch to Phiếu chi
    const voucherSelect = screen.getByDisplayValue('Phiếu thu');
    fireEvent.change(voucherSelect, { target: { value: 'payment' } });

    // Switch purpose to "Thu chi thủ công"
    const purposeSelect = screen.getByDisplayValue('Chi khách hàng');
    fireEvent.change(purposeSelect, { target: { value: 'manual' } });

    // Input should now be manual "Người nộp/nhận"
    const manualInput = screen.getByPlaceholderText('Người nộp/nhận');
    fireEvent.change(manualInput, { target: { value: 'Công ty vận chuyển' } });

    // Enter amount
    const amountInput = screen.getByPlaceholderText('Số tiền');
    fireEvent.change(amountInput, { target: { value: '100000' } });

    // Save voucher
    fireEvent.click(screen.getByText('Lưu phiếu'));

    await waitFor(() => {
      expect(baseNavProps.onCreateManualEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'payment',
          amount: 100000,
          partnerName: 'Công ty vận chuyển'
        })
      );
    });
  });
});
