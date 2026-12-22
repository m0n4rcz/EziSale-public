import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { DashboardPage, type DashboardSummary } from '../pages/DashboardPage';
import {
  calculatePaymentBreakdown,
  calculateMonthlyTrend,
  calculateDailyTrend,
  calculateHourlyTrend,
  formatLocalDate
} from '../lib/dashboardMetrics';
import type { PosDocumentState } from '../types/sales';

describe('Dashboard Metrics Group 1 Regression Tests (Phép thử số liệu)', () => {
  const dummyCustomer = {
    id: 'cust-1',
    code: 'KH01',
    name: 'Công ty XD Minh Phát',
    phone: '0901234567',
    debt: 1895588040,
    credit: 0,
    creator: 'Admin',
    createdAt: '2026-10-01'
  };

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

  // Tạo mock dataset thực tế: 36 đơn hàng trong tháng 10 với tổng doanh thu 643.000.000 ₫
  // Trong đó có cả đơn trả tiền mặt, chuyển khoản, thẻ, và ghi nợ
  const mockSalesDocs: PosDocumentState[] = [
    // Đơn 1: Ngày 05/10 - 150 triệu, nợ 100% (paymentMethod='debt', paidAmount=0)
    {
      id: 'doc-01',
      code: 'HD-01',
      kind: 'sales',
      status: 'completed',
      invoiceDate: '2026-10-05 10:00:00',
      customer: dummyCustomer,
      items: [{ id: 'i1', index: 1, code: 'SP1', name: 'Sắt thép', unit: 'Cây', quantity: 15, price: 10000000, total: 150000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      paymentMethod: 'debt'
    },
    // Đơn 2: Ngày 10/10 - 100 triệu, khách trả 40tr tiền mặt, còn lại nợ 60tr
    {
      id: 'doc-02',
      code: 'HD-02',
      kind: 'sales',
      status: 'completed',
      invoiceDate: '2026-10-10 14:00:00',
      customer: dummyCustomer,
      items: [{ id: 'i2', index: 1, code: 'SP2', name: 'Xi măng', unit: 'Bao', quantity: 100, price: 1000000, total: 100000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 40000000,
      paymentMethod: 'cash'
    },
    // Đơn 3: Ngày 15/10 - 200 triệu, khách chuyển khoản toàn bộ
    {
      id: 'doc-03',
      code: 'HD-03',
      kind: 'sales',
      status: 'completed',
      invoiceDate: '2026-10-15 16:00:00',
      customer: dummyCustomer,
      items: [{ id: 'i3', index: 1, code: 'SP3', name: 'Gạch ốp', unit: 'Hộp', quantity: 200, price: 1000000, total: 200000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 200000000,
      paymentMethod: 'bank'
    },
    // Đơn 4: Ngày 20/10 - 193 triệu, quẹt thẻ POS toàn bộ
    {
      id: 'doc-04',
      code: 'HD-04',
      kind: 'sales',
      status: 'completed',
      invoiceDate: '2026-10-20 18:00:00',
      customer: dummyCustomer,
      items: [{ id: 'i4', index: 1, code: 'SP4', name: 'Sơn tường', unit: 'Thùng', quantity: 193, price: 1000000, total: 193000000 }],
      discount: 0,
      fee: 0,
      paidAmount: 193000000,
      paymentMethod: 'card'
    }
  ];
  // Tổng doanh thu 4 đơn: 150 + 100 + 200 + 193 = 643.000.000 ₫
  // Tổng nợ phát sinh: 150 (đơn 1) + 60 (đơn 2) = 210.000.000 ₫
  // Tiền mặt: 40.000.000 ₫
  // Chuyển khoản: 200.000.000 ₫
  // Thẻ POS: 193.000.000 ₫
  // Tổng 4 mục: 40 + 200 + 193 + 210 = 643.000.000 ₫ = 100% Tổng bán!

  it('1. Phép thử: calculateMonthlyTrend có tổng các cột bằng đúng 100% Doanh thu trong tháng và không có cột tháng trước', () => {
    const refDate = new Date('2026-10-25T12:00:00');
    const trend = calculateMonthlyTrend(mockSalesDocs, refDate);

    // Bắt đầu từ ngày 01 đến ngày 25 (25 điểm)
    expect(trend.length).toBe(25);
    expect(trend[0].date).toBe('2026-10-01');
    expect(trend[0].label).toBe('01/10');
    expect(trend[trend.length - 1].date).toBe('2026-10-25');
    expect(trend[trend.length - 1].label).toBe('25/10');

    // Tuyệt đối không chứa ngày 26/09 của tháng trước
    expect(trend.some((pt) => pt.date.includes('2026-09'))).toBe(false);

    // PHÉP THỬ BẮT BUỘC: Tổng các cột phải bằng đúng 643 triệu ₫
    const totalBarsRevenue = trend.reduce((sum, pt) => sum + pt.revenue, 0);
    expect(totalBarsRevenue).toBe(643000000);
  });

  it('2. Cơ cấu thanh toán: bóc tách chính xác Ghi nợ và tổng 4 phần bằng đúng Tổng bán', () => {
    const breakdown = calculatePaymentBreakdown(mockSalesDocs);
    const debtItem = breakdown.find((b) => b.method === 'debt');
    const cashItem = breakdown.find((b) => b.method === 'cash');
    const bankItem = breakdown.find((b) => b.method === 'bank');
    const cardItem = breakdown.find((b) => b.method === 'card');

    expect(debtItem).toBeDefined();
    expect(debtItem?.total).toBe(210000000); // 150tr (HD1) + 60tr nợ còn lại (HD2)

    expect(cashItem).toBeDefined();
    expect(cashItem?.total).toBe(40000000); // 40tr tiền mặt của HD2

    expect(bankItem).toBeDefined();
    expect(bankItem?.total).toBe(200000000); // 200tr chuyển khoản

    expect(cardItem).toBeDefined();
    expect(cardItem?.total).toBe(193000000); // 193tr thẻ POS

    // Tổng 4 phần phải cộng đúng bằng Tổng bán (643 triệu)
    const grandTotal = breakdown.reduce((sum, b) => sum + b.total, 0);
    expect(grandTotal).toBe(643000000);
  });

  it('3. Giá trị TB/đơn: hiển thị đúng Doanh thu ÷ Số hóa đơn (không bị = 0đ) và hiển thị — khi chưa có đơn', () => {
    const baseSummary: DashboardSummary = {
      revenue: 643000000,
      invoiceCount: 36,
      newCustomerCount: 5,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    // Khi có 36 đơn và 643 triệu -> TB ≈ 17.861.111 ₫
    const { rerender } = render(
      <DashboardPage
        summary={baseSummary}
        staffName="Admin"
        {...navHandlers}
      />
    );

    expect(screen.getByText(/17\.861\.111 ₫/)).toBeInTheDocument();

    // Khi 0 đơn -> hiển thị —
    rerender(
      <DashboardPage
        summary={{
          ...baseSummary,
          revenue: 0,
          invoiceCount: 0
        }}
        staffName="Admin"
        {...navHandlers}
      />
    );

    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('4. Bỏ thẻ Lợi nhuận gộp: hàng KPI chỉ còn đúng 5 thẻ cân đối', () => {
    const baseSummary: DashboardSummary = {
      revenue: 643000000,
      invoiceCount: 36,
      newCustomerCount: 5,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={baseSummary}
        customers={[dummyCustomer]}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Thẻ Lợi nhuận gộp KHÔNG còn xuất hiện
    expect(screen.queryByText('Lợi nhuận gộp')).not.toBeInTheDocument();
    expect(screen.queryByText(/Biên lãi:/i)).not.toBeInTheDocument();

    // 5 thẻ KPI chính còn lại
    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Tổng nợ hiện tại')).toBeInTheDocument();
    expect(screen.getByText('Hóa đơn')).toBeInTheDocument();
    expect(screen.getByText('Khách hàng mới')).toBeInTheDocument();
    expect(screen.getAllByText('Trả hàng')[0]).toBeInTheDocument();
  });

  it('5. Vòng Donut Cơ cấu thanh toán có dòng riêng Thu nợ cũ trong kỳ', () => {
    const baseSummary: DashboardSummary = {
      revenue: 643000000,
      invoiceCount: 36,
      newCustomerCount: 5,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={baseSummary}
        salesDocuments={mockSalesDocs}
        customers={[dummyCustomer]}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Có dòng riêng biệt "Thu nợ cũ trong kỳ"
    expect(screen.getByText('Thu nợ cũ trong kỳ')).toBeInTheDocument();
  });
});
