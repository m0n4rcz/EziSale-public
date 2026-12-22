import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DashboardPage, type DashboardSummary } from '../pages/DashboardPage';
import type { PosDocumentState, Customer } from '../types/sales';

const navHandlers = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn()
};

describe('Dashboard Donut/Pie Chart Payment Methods & Feed Regression Test', () => {
  const mockSummary: DashboardSummary = {
    revenue: 643000000,
    invoiceCount: 4,
    newCustomerCount: 2,
    returnTotal: 0,
    recentRevenue: [],
    topProducts: [],
    paymentBreakdown: [
      { method: 'cash', label: 'Tiền mặt', total: 40000000, count: 1, percentage: 6.2, color: '#34C759' },
      { method: 'bank', label: 'Chuyển khoản', total: 200000000, count: 1, percentage: 31.1, color: '#007AFF' },
      { method: 'card', label: 'Thẻ POS', total: 193000000, count: 1, percentage: 30.0, color: '#5856D6' },
      { method: 'debt', label: 'Ghi nợ', total: 210000000, count: 2, percentage: 32.7, color: '#FF9500' }
    ]
  };

  it('1. Đảm bảo biểu đồ tròn và danh sách cơ cấu thanh toán KHÔNG chứa phương thức "Thẻ POS"', () => {
    render(
      <DashboardPage
        summary={mockSummary}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Xác nhận tiêu đề khu vực biểu đồ tròn
    expect(screen.getByText('Cơ cấu thanh toán')).toBeInTheDocument();
    expect(screen.getByText('Phân bổ theo hình thức thanh toán')).toBeInTheDocument();

    // Các phương thức thanh toán hợp lệ phải hiển thị
    expect(screen.getByText('Tiền mặt')).toBeInTheDocument();
    expect(screen.getByText('Chuyển khoản')).toBeInTheDocument();
    expect(screen.getByText('Ghi nợ')).toBeInTheDocument();

    // Tuyệt đối KHÔNG được hiển thị "Thẻ POS" trong biểu đồ tròn hoặc chú thích
    expect(screen.queryByText('Thẻ POS')).toBeNull();
  });

  it('2. Khi có salesDocuments truyền vào, biểu đồ tròn không hiển thị Thẻ POS kể cả khi có đơn thanh toán bằng thẻ', () => {
    const dummyCustomer: Customer = {
      id: 'c1',
      code: 'KH001',
      name: 'Khách A',
      phone: '0901234567',
      debt: 0,
      creator: 'admin',
      createdAt: '2026-01-01'
    };
    const salesDocs: PosDocumentState[] = [
      {
        id: 'doc-01',
        code: 'HD-01',
        kind: 'sales',
        status: 'completed',
        invoiceDate: new Date().toISOString(),
        customer: dummyCustomer,
        items: [{ id: 'i1', index: 1, code: 'SP1', name: 'Cát', unit: 'Khối', quantity: 10, price: 1000000, total: 10000000 }],
        discount: 0,
        fee: 0,
        paidAmount: 10000000,
        paymentMethod: 'cash'
      },
      {
        id: 'doc-02',
        code: 'HD-02',
        kind: 'sales',
        status: 'completed',
        invoiceDate: new Date().toISOString(),
        customer: dummyCustomer,
        items: [{ id: 'i2', index: 1, code: 'SP2', name: 'Đá', unit: 'Khối', quantity: 20, price: 1000000, total: 20000000 }],
        discount: 0,
        fee: 0,
        paidAmount: 20000000,
        paymentMethod: 'bank'
      },
      {
        id: 'doc-03',
        code: 'HD-03',
        kind: 'sales',
        status: 'completed',
        invoiceDate: new Date().toISOString(),
        customer: dummyCustomer,
        items: [{ id: 'i3', index: 1, code: 'SP3', name: 'Thép', unit: 'Cây', quantity: 15, price: 1000000, total: 15000000 }],
        discount: 0,
        fee: 0,
        paidAmount: 15000000,
        paymentMethod: 'card'
      }
    ];

    render(
      <DashboardPage
        summary={mockSummary}
        salesDocuments={salesDocs}
        returnDocuments={[]}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Xác nhận tiêu đề
    expect(screen.getByText('Cơ cấu thanh toán')).toBeInTheDocument();

    // Hiển thị Tiền mặt và Chuyển khoản
    expect(screen.getByText('Tiền mặt')).toBeInTheDocument();
    expect(screen.getByText('Chuyển khoản')).toBeInTheDocument();

    // Tuyệt đối KHÔNG hiển thị Thẻ POS
    expect(screen.queryByText('Thẻ POS')).toBeNull();
  });

  it('3. Đảm bảo nhãn "Trực tiếp" ở phần "Đơn hàng vừa phát sinh" đã được loại bỏ hoàn toàn', () => {
    render(
      <DashboardPage
        summary={mockSummary}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Tiêu đề "Đơn hàng vừa phát sinh" vẫn tồn tại
    expect(screen.getByText('Đơn hàng vừa phát sinh')).toBeInTheDocument();

    // Nhãn "Trực tiếp" (live badge) phải không tồn tại
    expect(screen.queryByText('Trực tiếp')).toBeNull();
  });
});
