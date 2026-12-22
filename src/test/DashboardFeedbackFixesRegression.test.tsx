import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DashboardPage, type DashboardSummary } from '../pages/DashboardPage';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';

import { calculateNiceYAxis, calculatePeriodComparison } from '../lib/dashboardMetrics';
import type { PosDocumentState } from '../types/sales';
import type { CashbookEntry } from '../pages/CashbookPage';

const navHandlers = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn()
};

describe('Dashboard Feedback Fixes Regression Tests (Sửa 6 mục phản hồi)', () => {
  it('Mục 1 & 2: calculatePeriodComparison tính so với tháng trước chính xác và calculateNiceYAxis tạo mốc tròn', () => {
    // Giả lập hóa đơn tháng 9 (có đơn 76tr ngày 26/09) và tháng 10 (428tr ngày 14/10)
    const salesDocs: PosDocumentState[] = [
      {
        id: 'sep-1',
        code: 'HD-SEP-01',
        invoiceDate: '2026-09-26T10:00:00.000Z',
        completedAt: '2026-09-26T10:00:00.000Z',
        status: 'completed',
        total: 76_000_000,
        paidAmount: 76_000_000,
        items: [{ id: '1', code: 'SP1', name: 'SP 1', quantity: 1, unitPrice: 76_000_000, price: 76_000_000, total: 76_000_000 }]
      } as any,
      {
        id: 'oct-1',
        code: 'HD-OCT-14',
        invoiceDate: '2026-10-14T10:00:00.000Z',
        completedAt: '2026-10-14T10:00:00.000Z',
        status: 'completed',
        total: 428_000_000,
        paidAmount: 428_000_000,
        items: [{ id: '2', code: 'SP2', name: 'SP 2', quantity: 1, unitPrice: 428_000_000, price: 428_000_000, total: 428_000_000 }]
      } as any
    ];

    const comp = calculatePeriodComparison(salesDocs, [], 'month', new Date('2026-10-25'));
    expect(comp.currentRevenue).toBe(428_000_000);
    expect(comp.previousRevenue).toBe(76_000_000);
    expect(comp.comparisonLabel).toBe('so với tháng trước');
    // Tăng từ 76M lên 428M: (428 - 76) / 76 * 100 = 463.15% -> 463.2%
    expect(comp.revenueChangePercent).toBeCloseTo(463.2, 1);

    // Mốc trục tung đẹp cho giá trị 428 tr -> mốc tròn 0, 100, 200, 300, 400, 500 tr
    const yAxis = calculateNiceYAxis(428_000_000);
    expect(yAxis.ceiling).toBe(500_000_000);
    expect(yAxis.ticks).toEqual([500_000_000, 400_000_000, 300_000_000, 200_000_000, 100_000_000, 0]);
  });

  it('Mục 1: Render chip so với tháng trước khi có dữ liệu và không hiện chip gạch "—" vô nghĩa', () => {
    const salesDocs: PosDocumentState[] = [
      {
        id: 'sep-1',
        code: 'HD-SEP-01',
        invoiceDate: '2026-09-26T10:00:00.000Z',
        status: 'completed',
        total: 76_000_000,
        paidAmount: 76_000_000,
        items: [{ id: '1', code: 'SP1', name: 'SP 1', quantity: 1, unitPrice: 76_000_000, price: 76_000_000, total: 76_000_000 }]
      } as any,
      {
        id: 'oct-1',
        code: 'HD-OCT-14',
        invoiceDate: '2026-10-14T10:00:00.000Z',
        status: 'completed',
        total: 428_000_000,
        paidAmount: 428_000_000,
        items: [{ id: '2', code: 'SP2', name: 'SP 2', quantity: 1, unitPrice: 428_000_000, price: 428_000_000, total: 428_000_000 }]
      } as any
    ];

    const summary: DashboardSummary = {
      revenue: 428_000_000,
      invoiceCount: 1,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={summary}
        salesDocuments={salesDocs}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Chuyển sang tab Tháng này
    const monthBtn = screen.getByRole('button', { name: 'Tháng này' });
    fireEvent.click(monthBtn);

    // Thống nhất các chip: chỉ cần số và ký hiệu, KHÔNG có chữ "so với tháng trước" trong text hiển thị
    expect(screen.getByText(/▲ 463,2%/)).toBeInTheDocument();
    expect(screen.queryByText(/so với tháng trước/i)).not.toBeInTheDocument();
    // Nhưng title tooltip vẫn giữ để người dùng hover xem chi tiết
    expect(screen.getByTitle(/Tăng 463,2% so với tháng trước/i)).toBeInTheDocument();

    // Không còn 4 chip "—" chiếm chỗ
    // Khách hàng mới = 0 và Trả hàng = 0 thì không hiện chip
    const dashes = screen.queryAllByText('—');
    // Chỉ có thể có '—' ở Giá trị TB nếu đơn = 0 hoặc tương tự, không có 4 chip "—"
    expect(dashes.length).toBeLessThan(2);
  });

  it('Mục 3: Nhãn "14" và "15" không đứng sát nhau - nhãn 15 bị ẩn khi 14 là ngày cao nhất', () => {
    // Tạo danh sách đơn trong tháng 10: ngày 14 là peak
    const salesDocs: PosDocumentState[] = [
      {
        id: 'oct-14',
        code: 'HD-14',
        invoiceDate: '2026-10-14T12:00:00.000Z',
        status: 'completed',
        total: 428_000_000,
        paidAmount: 428_000_000,
        items: [{ id: '1', code: 'SP1', name: 'SP', quantity: 1, unitPrice: 428_000_000, price: 428_000_000, total: 428_000_000 }]
      } as any
    ];

    const summary: DashboardSummary = {
      revenue: 428_000_000,
      invoiceCount: 1,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={summary}
        salesDocuments={salesDocs}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Chuyển sang Tháng này
    fireEvent.click(screen.getByRole('button', { name: 'Tháng này' }));

    // Nhãn 14 phải hiển thị (được tô đậm cho ngày cao nhất)
    expect(screen.getByText('14')).toBeInTheDocument();

    // Nhãn 15 không được hiển thị (đã được lược bỏ để tránh đứng sát nhau)
    expect(screen.queryByText('15')).toBeNull();
  });

  it('Mục 4: Tên gọi thống nhất "DOANH THU" ở vòng tròn và tiêu đề "Phân bổ theo hình thức thanh toán"', () => {
    const summary: DashboardSummary = {
      revenue: 643_344_900,
      invoiceCount: 12,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={summary}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Vòng tròn trung tâm ghi DOANH THU (không còn ghi TỔNG BÁN)
    expect(screen.getByText('DOANH THU')).toBeInTheDocument();
    expect(screen.queryByText('TỔNG BÁN')).toBeNull();

    // Tiêu đề phụ cơ cấu thanh toán
    expect(screen.getByText('Phân bổ theo hình thức thanh toán')).toBeInTheDocument();
    expect(screen.queryByText('Phân bổ theo hình thức thu tiền')).toBeNull();
  });

  it('Mục 5: "Thu nợ cũ trong kỳ" dùng màu trung tính và tính chính xác từ phiếu thu công nợ', () => {
    const cashbookEntries: CashbookEntry[] = [
      {
        id: 'pt-1',
        code: 'PT000001',
        createdAt: '2026-10-15T10:00:00.000Z',
        type: 'receipt',
        amount: 25_000_000,
        category: 'Thu nợ khách hàng',
        sourceType: 'customer-payment',
        partnerName: 'Công ty ABC'
      } as any
    ];

    const summary: DashboardSummary = {
      revenue: 100_000_000,
      invoiceCount: 5,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={summary}
        cashbookEntries={cashbookEntries}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Chuyển sang Tháng này
    fireEvent.click(screen.getByRole('button', { name: 'Tháng này' }));

    // Phải hiển thị số tiền thu nợ cũ thực tế: 25.000.000 ₫
    expect(screen.getByText('Thu nợ cũ trong kỳ')).toBeInTheDocument();
    expect(screen.getByText('25.000.000 ₫')).toBeInTheDocument();
  });

  it('Mục 6: Tooltip ngày cao nhất không hiện sẵn khi chưa hover', () => {
    const salesDocs: PosDocumentState[] = [
      {
        id: 'oct-14',
        code: 'HD-14',
        invoiceDate: '2026-10-14T12:00:00.000Z',
        status: 'completed',
        total: 428_000_000,
        paidAmount: 428_000_000,
        items: [{ id: '1', code: 'SP1', name: 'SP', quantity: 1, unitPrice: 428_000_000, price: 428_000_000, total: 428_000_000 }]
      } as any
    ];

    const summary: DashboardSummary = {
      revenue: 428_000_000,
      invoiceCount: 1,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    render(
      <DashboardPage
        summary={summary}
        salesDocuments={salesDocs}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Chuyển sang Tháng này
    fireEvent.click(screen.getByRole('button', { name: 'Tháng này' }));

    // Dòng "Ngày cao nhất: 14/10" vẫn hiện ở phụ đề
    expect(screen.getByText(/Ngày cao nhất:/)).toBeInTheDocument();

    // Không có tooltip popover hiển thị sẵn khi chưa hover
    expect(document.querySelector('.bg-\\[\\#1C1C1E\\]')).toBeNull();
  });

  it('Yêu cầu 2: Khi chưa có giao dịch trong kỳ, KHÔNG hiển thị nút "Vào Bán hàng (POS)"', () => {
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
        salesDocuments={[]}
        staffName="Admin"
        {...navHandlers}
      />
    );

    // Thông báo trạng thái rỗng vẫn hiện
    expect(screen.getAllByText('Chưa có giao dịch hôm nay').length).toBeGreaterThan(0);

    // Nút "Vào Bán hàng (POS)" đã bị loại bỏ hoàn toàn
    expect(screen.queryByText(/Vào Bán hàng \(POS\)/i)).not.toBeInTheDocument();
  });

  it('Yêu cầu 3: Bỏ "Chọn: 1 SP" ở PosIosSidebar', () => {
    render(
      <PosIosSidebar
        activePage="pos"
        staffName="Thu ngân"
        activeItemCount={1}
      />
    );
    expect(screen.queryByText(/Chọn:.*SP/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/1 SP/i)).not.toBeInTheDocument();
  });

  it('Yêu cầu 4: Di chuyển nút chevron toggle khi thu gọn sidebar xuống dưới logo EziSALE', () => {
    const { container } = render(
      <PosIosSidebar
        activePage="dashboard"
        staffName="Thu ngân"
        isCollapsed={true}
      />
    );

    // Ở trạng thái thu gọn, header phải có cấu trúc dọc (flex-col items-center)
    const headerContainer = container.querySelector('.sidebar-collapsed .flex-col.items-center');
    expect(headerContainer).toBeInTheDocument();

    // Trong khối dọc này, logo EZ nằm trên và nút mở rộng nằm dưới
    const ezLogo = screen.getByText('EZ');
    const toggleBtn = screen.getByLabelText('Mở rộng thanh bên');
    expect(headerContainer?.contains(ezLogo)).toBe(true);
    expect(headerContainer?.contains(toggleBtn)).toBe(true);
  });

  it('Yêu cầu 5: Ở trạng thái sidebar thu gọn, hover vào icon hiển thị tooltip từng tab', () => {
    render(
      <PosIosSidebar
        activePage="dashboard"
        staffName="Thu ngân"
        isCollapsed={true}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
      />
    );

    // Ban đầu chưa hover, không có floating tooltip
    expect(screen.queryByTestId('sidebar-hover-tooltip')).not.toBeInTheDocument();

    // Hover vào nút "Tổng quan"
    const overviewBtn = screen.getByLabelText('Tổng quan');
    fireEvent.mouseEnter(overviewBtn);

    // Floating tooltip xuất hiện với nội dung "Tổng quan"
    const tooltip = screen.getByTestId('sidebar-hover-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('Tổng quan');

    // Rời chuột khỏi nút
    fireEvent.mouseLeave(overviewBtn);
    expect(screen.queryByTestId('sidebar-hover-tooltip')).not.toBeInTheDocument();

    // Hover vào nút "Hàng hóa"
    const inventoryBtn = screen.getByLabelText('Hàng hóa');
    fireEvent.mouseEnter(inventoryBtn);
    expect(screen.getByTestId('sidebar-hover-tooltip')).toHaveTextContent('Hàng hóa');
  });
});
