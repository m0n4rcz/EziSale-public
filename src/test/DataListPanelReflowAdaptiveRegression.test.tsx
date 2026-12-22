import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { OrderInvoicesPage, type OrderInvoiceRow } from '../pages/OrderInvoicesPage';
import { OrderReturnsPage, type OrderReturnRow } from '../pages/OrderReturnsPage';
import { CustomersPage } from '../pages/CustomersPage';
import { InventoryPage } from '../pages/InventoryPage';
import type { Customer, Product } from '../types/sales';

describe('Data List Panel Reflow & Adaptive Display Regression Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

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

  const mockInvoices: OrderInvoiceRow[] = [
    {
      id: 'inv-1',
      code: 'INV-20260827150353-LONG-CODE',
      customerName: 'Công ty Cổ phần Thương mại Xây dựng Quốc tế Phương Nam',
      customerCode: 'KH000889',
      total: 12500000,
      paidAmount: 10000000,
      amountDue: 2500000,
      status: 'Phiếu tạm',
      rawStatus: 'draft',
      staff: 'Thu ngân 1',
      createdAt: '2026-10-08T10:30:00.000Z',
      items: [
        {
          id: 'item-1',
          index: 1,
          code: 'SP01',
          name: 'Xi măng Hà Tiên',
          unit: 'bao',
          quantity: 50,
          price: 250000,
          total: 12500000
        }
      ]
    }
  ];

  const mockReturns: OrderReturnRow[] = [
    {
      id: 'ret-1',
      code: 'TH000001-RETURN-LONG',
      customerName: 'Nguyễn Văn Long Khánh',
      customerCode: 'KH000123',
      total: 4500000,
      refundAmount: 4500000,
      paidAmount: 4500000,
      status: 'Hoàn thành',
      rawStatus: 'completed',
      staff: 'Thu ngân 1',
      createdAt: '2026-10-08T11:00:00.000Z'
    }
  ];

  const mockCustomers: Customer[] = [
    {
      id: 'cust-1',
      code: 'KH0001',
      name: 'Nguyễn Văn Triệu Long Điền Gia Định',
      phone: '0988776655',
      address: '123 Đường Số 7',
      debt: 1500000,
      creator: 'admin',
      createdAt: '2026-10-01T00:00:00.000Z'
    }
  ];

  const mockProducts: Product[] = [
    {
      id: 'prod-1',
      code: 'SP0001-LONG-CODE',
      name: 'Thép Pomina cuộn mạ kẽm phi 8 tiêu chuẩn công trình',
      productType: 'goods',
      category: 'Sắt thép',
      unit: 'cuộn',
      basePrice: 850000,
      stockOnHand: 45,
      averageCost: 750000,
      minStock: 10,
      maxStock: 100,
      active: true
    }
  ];

  describe('1. OrderInvoicesPage Adaptive Reflow & Popover Filter Architecture', () => {
    it('displays all essential columns and content with full table width and iPadOS filter popover', () => {
      const { container } = render(
        <OrderInvoicesPage
          invoices={mockInvoices}
          onCreateSalesTab={vi.fn()}
          {...navHandlers}
        />
      );

      // Verify PosSidebar is rendered
      expect(screen.getByTestId('pos-sidebar')).toBeInTheDocument();

      // Verify "Mở bộ lọc" button exists
      const filterBtn = screen.getByTitle('Lọc theo thời gian');
      expect(filterBtn).toBeInTheDocument();

      // Click "Mở bộ lọc" to open iPadOS popover from bo loc.html
      fireEvent.click(filterBtn);
      expect(screen.getByText('Lọc theo thời gian')).toBeInTheDocument();
      expect(screen.getByText('Hôm nay')).toBeInTheDocument();
      expect(screen.getByText('7 ngày qua')).toBeInTheDocument();
      expect(screen.getByText('Thiết lập lại')).toBeInTheDocument();
      expect(screen.getByText('Áp dụng')).toBeInTheDocument();

      // Verify all data table headers are present within the sticky table header
      const stickyHeader = container.querySelector('.sticky.top-0.z-10') as HTMLElement;
      expect(stickyHeader).toBeInTheDocument();
      expect(within(stickyHeader).getByText('MÃ HÓA ĐƠN')).toBeInTheDocument();
      expect(within(stickyHeader).getByText('THỜI GIAN')).toBeInTheDocument();
      expect(within(stickyHeader).getByText('KHÁCH HÀNG')).toBeInTheDocument();
      expect(within(stickyHeader).getByText('TỔNG TIỀN HÀNG')).toBeInTheDocument();
      expect(within(stickyHeader).getByText('KHÁCH CẦN TRẢ')).toBeInTheDocument();
      expect(within(stickyHeader).getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
      expect(within(stickyHeader).getByText(/TRẠNG.*THÁI/i)).toBeInTheDocument();

      // Verify data row renders customer name and code together cleanly
      expect(screen.getByText('Công ty Cổ phần Thương mại Xây dựng Quốc tế Phương Nam')).toBeInTheDocument();
      expect(screen.getByText('KH000889')).toBeInTheDocument();
      expect(screen.getByText('INV-20260827150353-LONG-CODE')).toBeInTheDocument();

      // Verify table container has fluid w-full min-w-full without rigid min-widths
      expect(stickyHeader).toHaveClass('w-full', 'min-w-full');
      expect(stickyHeader.className).not.toContain('min-w-[1304px]');
      expect(stickyHeader.className).not.toContain('min-w-[696px]');

      // Verify table scroll container eliminates horizontal scrollbar
      const tableScrollContainer = (stickyHeader.closest('.overflow-y-auto') || stickyHeader.parentElement) as HTMLElement;
      expect(tableScrollContainer).toHaveClass('overflow-y-auto', 'overflow-x-hidden');
      expect(tableScrollContainer.className).not.toContain('overflow-auto');
    });

    it('adapts and maintains full display when PosSidebar is collapsed', () => {
      localStorage.setItem('ezisale_pos_sidebar_collapsed', 'true');

      const { container } = render(
        <OrderInvoicesPage
          invoices={mockInvoices}
          onCreateSalesTab={vi.fn()}
          {...navHandlers}
        />
      );

      // PosSidebar is collapsed
      const aside = screen.getByTestId('pos-sidebar');
      expect(aside).toHaveClass('w-16');

      // Table is fluid and fully rendered
      expect(screen.getByText('INV-20260827150353-LONG-CODE')).toBeInTheDocument();
      expect(screen.getAllByText('12.500.000').length).toBeGreaterThanOrEqual(1);
      const stickyHeader = container.querySelector('.sticky.top-0.z-10');
      expect(stickyHeader).toHaveClass('w-full', 'min-w-full');
    });

    it('interacts with date filter popover presets and resets properly', () => {
      render(
        <OrderInvoicesPage
          invoices={mockInvoices}
          onCreateSalesTab={vi.fn()}
          {...navHandlers}
        />
      );

      const filterBtn = screen.getByTitle('Lọc theo thời gian');
      fireEvent.click(filterBtn);

      // Click "Hôm nay"
      fireEvent.click(screen.getByText('Hôm nay'));
      fireEvent.click(screen.getByText('Áp dụng'));

      // Popover closes after apply
      expect(screen.queryByText('MỐC NHANH')).toBeNull();

      // Open again and click reset
      fireEvent.click(filterBtn);
      fireEvent.click(screen.getByText('Thiết lập lại'));
      expect(screen.queryByText('MỐC NHANH')).toBeNull();
    });

    it('displays top-right status filter pills and counts', () => {
      render(
        <OrderInvoicesPage
          invoices={mockInvoices}
          onCreateSalesTab={vi.fn()}
          {...navHandlers}
        />
      );

      expect(screen.getByText(/Tất cả \(\d+\)/)).toBeInTheDocument();
      expect(screen.getAllByText(/Phiếu tạm/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Hoàn thành/).length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('2. OrderReturnsPage Adaptive Reflow Across All 4 Panel States', () => {
    it('displays all columns cleanly with fluid tracks without rigid 1285px min-width', () => {
      const { container } = render(
        <OrderReturnsPage
          returns={mockReturns}
          onOpenReturnInvoiceModal={vi.fn()}
          {...navHandlers}
        />
      );

      const tableHeader = container.querySelector('.sticky.top-0.z-10') as HTMLElement;
      expect(tableHeader).toBeInTheDocument();
      expect(within(tableHeader).getByText('Mã trả hàng')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Thời gian')).toBeInTheDocument();
      expect(within(tableHeader).queryByText('Người bán')).not.toBeInTheDocument();
      expect(within(tableHeader).getByText('Khách hàng')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Tổng tiền hàng')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Cần trả khách')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Đã trả')).toBeInTheDocument();

      // Verify row content
      expect(screen.getByText('TH000001-RETURN-LONG')).toBeInTheDocument();
      expect(screen.getByText('Nguyễn Văn Long Khánh')).toBeInTheDocument();
      expect(screen.getByText('KH000123')).toBeInTheDocument();

      // Header uses w-full min-w-full
      expect(tableHeader).toHaveClass('w-full', 'min-w-full');
      expect(tableHeader?.className).not.toContain('min-w-[1285px]');
    });

    it('adapts when filter panel is collapsed', () => {
      render(
        <OrderReturnsPage
          returns={mockReturns}
          onOpenReturnInvoiceModal={vi.fn()}
          {...navHandlers}
        />
      );

      const toggleFilterBtn = screen.getByTitle(/bộ lọc/i);
      fireEvent.click(toggleFilterBtn);

      expect(screen.getByText('TH000001-RETURN-LONG')).toBeInTheDocument();
      expect(screen.getAllByText('4.500.000').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. CustomersPage Adaptive Reflow and Long Content Truncation Safety', () => {
    it('renders customer table with w-full min-w-full and ensures cell truncation', () => {
      const { container } = render(
        <CustomersPage
          customers={mockCustomers}
          ledgerByCustomerId={{}}
          onCreateCustomer={vi.fn()}
          onUpdateCustomer={vi.fn()}
          onDeleteCustomer={vi.fn()}
          onDeactivateCustomer={vi.fn()}
          onActivateCustomer={vi.fn()}
          onLoadCustomerLedger={vi.fn()}
          {...navHandlers}
        />
      );

      // Verify headers
      expect(screen.getByText('Mã khách hàng')).toBeInTheDocument();
      expect(screen.getByText('Tên khách hàng')).toBeInTheDocument();
      expect(screen.getByText('Điện thoại')).toBeInTheDocument();
      expect(screen.getByText('Nợ / Credit')).toBeInTheDocument();
      expect(screen.getByText('Tổng bán trừ trả hàng')).toBeInTheDocument();

      // Header uses w-full min-w-full
      const stickyHeader = container.querySelector('.sticky.top-0.z-10');
      expect(stickyHeader).toHaveClass('w-full', 'min-w-full');
      expect(stickyHeader?.className).not.toContain('min-w-[710px]');

      // Customer name has truncation attribute
      const customerSpan = screen.getByText('Nguyễn Văn Triệu Long Điền Gia Định');
      expect(customerSpan).toHaveClass('truncate');
    });
  });

  describe('4. InventoryPage Adaptive Reflow and Fluid Track Safety', () => {
    it('renders products table with w-full min-w-full and fluid columns', () => {
      const { container } = render(
        <InventoryPage
          products={mockProducts}
          onCreateProduct={vi.fn()}
          onUpdateProduct={vi.fn()}
          {...navHandlers}
        />
      );

      const tableHeader = container.querySelector('.sticky.top-0.z-10') as HTMLElement;
      expect(tableHeader).toBeInTheDocument();
      expect(within(tableHeader).getByText('Mã hàng')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Tên hàng')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Nhóm')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Đơn vị')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Giá bán')).toBeInTheDocument();
      expect(within(tableHeader).getByText('Tồn kho')).toBeInTheDocument();

      // Header uses w-full min-w-full
      expect(tableHeader).toHaveClass('w-full', 'min-w-full');
      expect(tableHeader?.className).not.toContain('min-w-[815px]');

      // Product code and name have truncate classes
      expect(screen.getByText('SP0001-LONG-CODE')).toHaveClass('truncate');
      expect(screen.getByText('Thép Pomina cuộn mạ kẽm phi 8 tiêu chuẩn công trình')).toHaveClass('truncate');
    });
  });
});
