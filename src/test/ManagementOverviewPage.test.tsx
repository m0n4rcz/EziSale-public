import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { DashboardPage, type DashboardSummary } from '../pages/DashboardPage';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { formatLocalDate } from '../lib/dashboardMetrics';

describe('Management Overview Page & Left Sidebar Tests', () => {
  const mockSummary: DashboardSummary = {
    revenue: 12500000,
    invoiceCount: 42,
    newCustomerCount: 8,
    returnTotal: 750000,
    recentRevenue: [
      { label: 'HD0001', value: 1200000 },
      { label: 'HD0002', value: 3500000 },
      { label: 'HD0003', value: 7800000 }
    ],
    topProducts: [
      { code: 'SP001', name: 'Xi măng Hà Tiên PCB40', quantity: 150 },
      { code: 'SP002', name: 'Thép Pomina D10', quantity: 95 },
      { code: 'SP003', name: 'Sơn nước Dulux 5L', quantity: 40 }
    ]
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

  it('1. Renders Overview page with unified PosSidebar layout (single persistent left panel)', () => {
    const { container } = render(
      <DashboardPage
        summary={mockSummary}
        staffName="Nguyễn Văn A"
        {...navHandlers}
      />
    );

    // Root layout has sales-shell and left-sidebar
    expect(container.firstChild).toHaveClass('sales-shell', 'flex', 'h-screen');

    // Aside sidebar element is rendered with dark background
    const aside = container.querySelector('aside');
    expect(aside).toBeInTheDocument();
    expect(aside).toHaveClass('w-64', 'bg-[#222b3a]');

    // Store name rendered in sidebar, staffName line removed per design
    expect(screen.getByText('EziSALE Store')).toBeInTheDocument();
    expect(screen.queryByText('Nguyễn Văn A')).toBeNull();

    // Bán hàng and Tổng quan exist in the same sidebar
    expect(screen.getByText('Bán hàng')).toBeInTheDocument();
    expect(screen.getByText('Tổng quan')).toBeInTheDocument();

    // Online status rendered
    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('2. Renders all 4 KPI cards with formatted Vietnamese currency and trends', () => {
    render(
      <DashboardPage
        summary={mockSummary}
        {...navHandlers}
      />
    );

    // Revenue card
    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
    expect(screen.getByText('12.500.000')).toBeInTheDocument();
    expect(screen.getAllByText('Hôm nay').length).toBeGreaterThan(0);

    // Invoice count card
    expect(screen.getByText('Hóa đơn')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText(/Giá trị TB:/i)).toBeInTheDocument();

    // New customers card
    expect(screen.getByText('Khách hàng mới')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('Thực tế trong kỳ')).toBeInTheDocument();

    // Returns card (using getAllByText since Trả hàng is also in the sidebar)
    expect(screen.getAllByText('Trả hàng')[0]).toBeInTheDocument();
    expect(screen.getByText('750.000')).toBeInTheDocument();
    expect(screen.getByText(/Tỷ lệ trả:/i)).toBeInTheDocument();
  });

  it('3. Renders core business dashboard widgets and verifies removed sections', () => {
    render(
      <DashboardPage
        summary={mockSummary}
        {...navHandlers}
      />
    );

    // Core business charts & widgets from tongquan.html
    expect(screen.getByText('Biểu đồ Doanh thu bán hàng')).toBeInTheDocument();
    expect(screen.getByText('Cơ cấu thanh toán')).toBeInTheDocument();
    expect(screen.getByText('Tình trạng tồn kho')).toBeInTheDocument();
    expect(screen.getByText('Đơn hàng vừa phát sinh')).toBeInTheDocument();

    // "Doanh thu gần đây" and "Top hàng hóa bán chạy" have been removed per specification
    expect(screen.queryByText('Doanh thu gần đây')).not.toBeInTheDocument();
    expect(screen.queryByText('Top hàng hóa bán chạy')).not.toBeInTheDocument();
  });

  it('4. Handles empty states cleanly without crash or NaN', () => {
    const emptySummary: DashboardSummary = {
      revenue: 0,
      invoiceCount: 0,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={emptySummary}
        {...navHandlers}
      />
    );

    expect(screen.getAllByText('0')[0]).toBeInTheDocument();
    expect(screen.getByText('Chưa có đơn hàng phát sinh')).toBeInTheDocument();
  });

  it('5. Handles loading state when isLoading is true', () => {
    const { container } = render(
      <DashboardPage
        summary={mockSummary}
        isLoading={true}
        {...navHandlers}
      />
    );

    const pulseEl = container.querySelector('.animate-pulse');
    expect(pulseEl).toBeInTheDocument();
  });

  it('6. Handles error state when error is provided and allows retry', async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();

    render(
      <DashboardPage
        summary={mockSummary}
        error="Không thể tải dữ liệu máy chủ"
        onRefresh={onRefresh}
        {...navHandlers}
      />
    );

    expect(screen.getByText('Không thể tải dữ liệu máy chủ')).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'Thử lại' });
    await user.click(retryBtn);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('7. Sidebar navigation callbacks fire correctly when buttons are clicked from Overview', async () => {
    const user = userEvent.setup();
    const handlers = {
      ...navHandlers,
      onBackToPos: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenOrdersPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenReportsPage: vi.fn()
    };

    render(
      <DashboardPage
        summary={mockSummary}
        staffName="Admin"
        {...handlers}
      />
    );

    // Return to POS by clicking Bán hàng in the same sidebar
    const posBtn = screen.getByText('Bán hàng');
    await user.click(posBtn);
    expect(handlers.onBackToPos).toHaveBeenCalledTimes(1);

    // Navigate to Inventory
    const invBtn = screen.getByRole('button', { name: /^Hàng hóa$/i });
    await user.click(invBtn);
    expect(handlers.onOpenInventoryPage).toHaveBeenCalledTimes(1);

    // Navigate to Orders (defaults to Order Invoices tab)
    const ordersBtn = screen.getByRole('button', { name: /^Đơn hàng$/i });
    await user.click(ordersBtn);
    expect(handlers.onOpenOrderInvoicesPage).toHaveBeenCalledTimes(1);

    // Reports tab has been removed per specification (unified into Dashboard / Tổng quan)
    expect(screen.queryByText('Báo cáo ngày')).not.toBeInTheDocument();
  });

  it('8. PosIosSidebar highlights active page correctly between POS and Dashboard', async () => {
    const user = userEvent.setup();
    const onOpenDashboard = vi.fn();
    const onBackToPos = vi.fn();

    // In POS mode (activePage="pos")
    const { rerender } = render(
      <PosIosSidebar
        tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="tab-1"
        activePage="pos"
        onOpenDashboard={onOpenDashboard}
        onBackToPos={onBackToPos}
      />
    );

    const banHangBtn = screen.getByTestId('sidebar-ban-hang');
    const tongQuanBtn = screen.getByRole('button', { name: /^tổng quan$/i });

    expect(banHangBtn).toHaveClass('bg-[#007AFF]', 'text-white', 'font-semibold');
    expect(tongQuanBtn).not.toHaveClass('bg-[#007AFF]');

    // Click Tổng quan triggers callback
    await user.click(tongQuanBtn);
    expect(onOpenDashboard).toHaveBeenCalledTimes(1);

    // Switch to Dashboard mode (activePage="dashboard")
    rerender(
      <PosIosSidebar
        tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="tab-1"
        activePage="dashboard"
        onOpenDashboard={onOpenDashboard}
        onBackToPos={onBackToPos}
      />
    );

    // In Dashboard mode, Tổng quan is highlighted and Bán hàng is inactive
    expect(tongQuanBtn).toHaveClass('bg-[#007AFF]', 'text-white', 'font-semibold');
    expect(banHangBtn).not.toHaveClass('bg-[#007AFF]');

    // Clicking Bán hàng in Dashboard mode triggers onBackToPos
    await user.click(banHangBtn);
    expect(onBackToPos).toHaveBeenCalledTimes(1);
  });

  it('9. Period filter buttons dynamically filter sales documents by period', async () => {
    const user = userEvent.setup();
    const today = new Date();
    const todayStr = formatLocalDate(today);
    const twoDaysAgo = new Date(today);
    twoDaysAgo.setDate(today.getDate() - 2);
    const twoDaysAgoStr = formatLocalDate(twoDaysAgo);

    const docToday: any = {
      id: 'doc-today',
      kind: 'sales',
      status: 'completed',
      invoiceDate: todayStr,
      customer: { id: 'c1', name: 'Khách A', phone: '', debt: 0, credit: 0, creator: 'Admin', createdAt: '2026-01-01' },
      items: [
        { id: 'i1', code: 'SP01', index: 1, name: 'Sản phẩm 1', unit: 'Cái', quantity: 2, price: 2500000, total: 5000000 }
      ],
      paidAmount: 5000000,
      paymentMethod: 'cash'
    };

    const docPast: any = {
      id: 'doc-past',
      kind: 'sales',
      status: 'completed',
      invoiceDate: twoDaysAgoStr,
      customer: { id: 'c2', name: 'Khách B', phone: '', debt: 0, credit: 0, creator: 'Admin', createdAt: '2026-01-01' },
      items: [
        { id: 'i2', code: 'SP02', index: 1, name: 'Sản phẩm 2', unit: 'Cái', quantity: 1, price: 3000000, total: 3000000 }
      ],
      paidAmount: 3000000,
      paymentMethod: 'bank'
    };

    render(
      <DashboardPage
        summary={mockSummary}
        salesDocuments={[docToday, docPast]}
        returnDocuments={[]}
        {...navHandlers}
      />
    );

    // Initial state is 'today' -> only docToday included
    expect(screen.getAllByText('5.000.000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1').length).toBeGreaterThan(0); // 1 invoice
    expect(screen.getByText('Kết quả kinh doanh hôm nay')).toBeInTheDocument();

    // Click '7 ngày qua' button
    const sevenDaysBtn = screen.getAllByRole('button', { name: '7 ngày qua' })[0];
    await user.click(sevenDaysBtn);

    // Now both docToday and docPast are included (5M + 3M = 8M, 2 invoices)
    expect(screen.getAllByText('8.000.000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2').length).toBeGreaterThan(0); // 2 invoices
    expect(screen.getByText('Kết quả kinh doanh 7 ngày qua')).toBeInTheDocument();

    // Click back to 'Trong ngày'
    const todayBtn = screen.getAllByRole('button', { name: 'Trong ngày' })[0];
    await user.click(todayBtn);

    // Reverts back to today only
    expect(screen.getAllByText('5.000.000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
    expect(screen.getByText('Kết quả kinh doanh hôm nay')).toBeInTheDocument();
  });
});
