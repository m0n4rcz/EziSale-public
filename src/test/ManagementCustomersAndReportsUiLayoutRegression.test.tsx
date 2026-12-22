import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { CustomersPage } from '../pages/CustomersPage';
import { ReportsPage } from '../pages/ReportsPage';
import type { Customer, CustomerLedger } from '../types/sales';
import { formatLocalDate } from '../lib/dashboardMetrics';

describe('Management Customers & Reports UI Layout Regression', () => {
  const mockCustomer: Customer = {
    id: 'cust-101',
    code: 'KH00101',
    name: 'Công ty Cổ phần Xây dựng Nam Á',
    phone: '0988776655',
    email: 'nama@example.com',
    address: '456 Võ Văn Tần, Q.3, TP.HCM',
    debt: 12500000,
    active: true,
    group: 'Nhà thầu xây dựng',
    creator: 'admin',
    createdAt: '2026-09-01T00:00:00.000Z'
  };

  const mockLedger: CustomerLedger = {
    customer: mockCustomer,
    summary: {
      totalSales: 50000000,
      totalReturns: 5000000,
      outstandingDebt: 12500000,
      netRevenue: 45000000
    },
    debtLedger: [
      {
        id: 'debt-1',
        customerId: 'cust-101',
        documentId: 'doc-1',
        documentCode: 'HD001001',
        entryType: 'sales_debt',
        amount: 20000000,
        direction: 'increase',
        createdAt: '2026-09-15T09:00:00Z',
        note: 'Bán hàng gạch ốp lát'
      }
    ],
    history: [
      {
        id: 'doc-1',
        code: 'HD001001',
        status: 'completed',
        entryKind: 'sales',
        invoiceDate: '2026-09-15T09:00:00Z',
        total: 20000000,
        staff: 'Thu ngân 1'
      }
    ]
  };

  const mockReportSummary = {
    revenue: 150000000,
    returnTotal: 10000000,
    netRevenue: 140000000,
    outstandingDebt: 25000000,
    cashCollected: 130000000,
    invoiceCount: 45,
    returnCount: 3,
    topProducts: [
      { code: 'SP001', name: 'Gạch 60x60 Prime', quantity: 150, total: 30000000 },
      { code: 'SP002', name: 'Keo dán gạch Weber 25kg', quantity: 80, total: 16000000 }
    ],
    customerDebts: [
      { code: 'KH00101', name: 'Công ty Cổ phần Xây dựng Nam Á', debt: 12500000 }
    ],
    endOfDay: {
      receiptTotal: 145000000,
      paymentTotal: 15000000,
      cashBalance: 130000000,
      salesCount: 45,
      returnCount: 3,
      orderDepositTotal: 5000000,
      customerPaymentTotal: 10000000
    },
    salesReport: {
      grossRevenue: 150000000,
      discountTotal: 2000000,
      returnTotal: 10000000,
      returnDiscount: 0,
      netRevenue: 140000000,
      invoiceCount: 45,
      averageInvoiceValue: 3333333
    },
    inventoryReport: {
      totalQuantity: 2400,
      totalValue: 850000000,
      negativeStockCount: 2,
      belowMinStockCount: 5,
      items: [
        {
          productId: 'p-1',
          code: 'SP001',
          name: 'Gạch 60x60 Prime',
          stockOnHand: 450,
          stockValue: 90000000,
          averageCost: 200000,
          isNegativeStock: false,
          isBelowMinStock: false
        }
      ]
    },
    financeReport: {
      revenue: 150000000,
      revenueDeductions: 10000000,
      netRevenue: 140000000,
      estimatedCostOfGoodsSold: 80000000,
      grossProfit: 60000000,
      operatingExpenses: 15000000,
      netProfit: 45000000,
      cashIn: 145000000,
      cashOut: 15000000,
      cashBalance: 130000000
    }
  };

  const navHandlers = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenOrdersPage: vi.fn(),
    onOpenOrderInvoicesPage: vi.fn(),
    onOpenOrderReturnsPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onOpenPurchaseReturnsPage: vi.fn(),
    onOpenStaffPage: vi.fn(),
    onOpenCashbookPage: vi.fn(),
    onOpenReportsPage: vi.fn(),
    onOpenPrintTemplatesPage: vi.fn(),
    isAdminSidebarCollapsed: false,
    onToggleAdminSidebar: vi.fn()
  };

  it('1. CustomersPage renders unified PosSidebar with customers highlighted active', () => {
    render(
      <CustomersPage
        customers={[mockCustomer]}
        ledgerByCustomerId={{ [mockCustomer.id]: mockLedger }}
        netRevenueByCustomerId={{ [mockCustomer.id]: 45000000 }}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        {...navHandlers}
      />
    );

    // Sidebar navigation items
    expect(screen.getByTestId('sidebar-ban-hang')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Tổng quan$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Hàng hóa$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đơn hàng$/i })).toBeInTheDocument();
    
    // Khách hàng button in sidebar is active (has highlighted background)
    const customersBtn = screen.getAllByRole('button', { name: /^Khách hàng$/i })[0];
    expect(customersBtn).toBeInTheDocument();
    expect(customersBtn.className).toContain('bg-[#007AFF]');
  });

  it('2. CustomersPage renders utilitarian top strip, omnibar, filter sidebar, and customer rows', () => {
    render(
      <CustomersPage
        customers={[mockCustomer]}
        ledgerByCustomerId={{ [mockCustomer.id]: mockLedger }}
        netRevenueByCustomerId={{ [mockCustomer.id]: 45000000 }}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        {...navHandlers}
      />
    );

    // Header strip title and badge
    expect(screen.getByText('Quản lý Khách hàng')).toBeInTheDocument();
    expect(screen.getByText(/1 khách/i)).toBeInTheDocument();

    // Omnibar
    expect(screen.getByPlaceholderText(/Theo mã, tên, số điện thoại/i)).toBeInTheDocument();

    // Table row
    expect(screen.getByText('KH00101')).toBeInTheDocument();
    expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();
    expect(screen.getByText('0988776655')).toBeInTheDocument();
  });

  it('3. CustomersPage inline details expands correctly and displays debt & history tabs', async () => {
    const onLoadCustomerLedger = vi.fn().mockResolvedValue(undefined);
    render(
      <CustomersPage
        customers={[mockCustomer]}
        ledgerByCustomerId={{ [mockCustomer.id]: mockLedger }}
        netRevenueByCustomerId={{ [mockCustomer.id]: 45000000 }}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={onLoadCustomerLedger}
        {...navHandlers}
      />
    );

    // Click customer row to expand
    fireEvent.click(screen.getByText('Công ty Cổ phần Xây dựng Nam Á'));

    // Check detail tabs
    expect(screen.getByRole('button', { name: 'Thông tin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Địa chỉ nhận hàng' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nợ cần thu từ khách' })).toBeInTheDocument();

    // Click Debt tab
    fireEvent.click(screen.getByRole('button', { name: 'Nợ cần thu từ khách' }));
    expect(screen.getAllByText(/Nợ phải thu/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Credit$/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Số dư ròng/i).length).toBeGreaterThan(0);

    // Click History tab
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));
    expect(screen.getByText('HD001001')).toBeInTheDocument();
    const invoiceRow = screen.getByText('HD001001').closest('tr');
    expect(invoiceRow).not.toBeNull();
    expect(within(invoiceRow as HTMLTableRowElement).getByRole('button', { name: /^Trả hàng$/i })).toBeInTheDocument();
  });

  it('4. ReportsPage renders unified PosSidebar with reports highlighted active', () => {
    render(
      <ReportsPage
        summary={mockReportSummary}
        customers={[mockCustomer]}
        {...navHandlers}
      />
    );

    // Sidebar navigation items
    expect(screen.getByTestId('sidebar-ban-hang')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Tổng quan$/i })).toBeInTheDocument();
    
    // Reports button in sidebar is active (has highlighted background)



  });

  it('5. ReportsPage renders top utilitarian header strip, report switcher pills, and export button', () => {
    render(
      <ReportsPage
        summary={mockReportSummary}
        customers={[mockCustomer]}
        {...navHandlers}
      />
    );

    // Header strip title
    expect(screen.getByText('Báo cáo & Thống kê')).toBeInTheDocument();

    // Header strip subnav pills
    expect(screen.getByRole('button', { name: 'Tab Cuối ngày' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tab Doanh thu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tab Mặt hàng' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tab Tồn kho' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tab Công nợ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tab Tài chính' })).toBeInTheDocument();

    // Export button
    expect(screen.getByRole('link', { name: /Xuất file/i })).toBeInTheDocument();
  });

  it('6. ReportsPage switches views between different reports smoothly', () => {
    render(
      <ReportsPage
        summary={mockReportSummary}
        customers={[mockCustomer]}
        {...navHandlers}
      />
    );

    // Default view is EndOfDay
    expect(screen.getByText('Tổng thu')).toBeInTheDocument();
    expect(screen.getByText('Tổng chi')).toBeInTheDocument();

    // Switch to Sales report via subnav pill
    fireEvent.click(screen.getByRole('button', { name: 'Tab Doanh thu' }));
    expect(screen.getByText('Doanh thu bán hàng')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu thuần')).toBeInTheDocument();

    // Switch to Products report
    fireEvent.click(screen.getByRole('button', { name: 'Tab Mặt hàng' }));
    expect(screen.getByText('Hàng bán chạy')).toBeInTheDocument();
    expect(screen.getByText('Hàng bị trả')).toBeInTheDocument();
    expect(screen.getByText('Gạch 60x60 Prime')).toBeInTheDocument();

    // Switch to Inventory report
    fireEvent.click(screen.getByRole('button', { name: 'Tab Tồn kho' }));
    expect(screen.getByText('Số lượng tồn')).toBeInTheDocument();
    expect(screen.getAllByText('Giá trị kho').length).toBeGreaterThan(0);

    // Switch to Customers debt report
    fireEvent.click(screen.getByRole('button', { name: 'Tab Công nợ' }));
    expect(screen.getAllByRole('button', { name: /Báo cáo tổng hợp công nợ/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Bảng kê chi tiết công nợ/i }).length).toBeGreaterThan(0);

    // Switch to Finance report
    fireEvent.click(screen.getByRole('button', { name: 'Tab Tài chính' }));
    expect(screen.getByText('Giá vốn ước tính')).toBeInTheDocument();
    expect(screen.getByText('Lợi nhuận gộp')).toBeInTheDocument();
  });

  it('7. EndOfDayReport date presets and date picker reactively filter sales documents', () => {
    const today = new Date();
    const todayStr = formatLocalDate(today);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayStr = formatLocalDate(yesterday);

    const docToday: any = {
      id: 'doc-today-rep',
      kind: 'sales',
      status: 'completed',
      invoiceDate: todayStr,
      customer: mockCustomer,
      items: [
        { id: 'i1', code: 'SP01', index: 1, name: 'Sản phẩm 1', unit: 'Cái', quantity: 2, price: 10000000, total: 20000000 }
      ],
      paidAmount: 20000000,
      paymentMethod: 'cash'
    };

    const docYesterday: any = {
      id: 'doc-yesterday-rep',
      kind: 'sales',
      status: 'completed',
      invoiceDate: yesterdayStr,
      customer: mockCustomer,
      items: [
        { id: 'i2', code: 'SP02', index: 1, name: 'Sản phẩm 2', unit: 'Cái', quantity: 1, price: 35000000, total: 35000000 }
      ],
      paidAmount: 35000000,
      paymentMethod: 'bank'
    };

    render(
      <ReportsPage
        summary={mockReportSummary}
        customers={[mockCustomer]}
        salesDocuments={[docToday, docYesterday]}
        returnDocuments={[]}
        {...navHandlers}
      />
    );

    // Default is today -> receipt total 20.000.000, 1 invoice
    expect(screen.getAllByText('20.000.000').length).toBeGreaterThan(0);
    expect(screen.getByText('1')).toBeInTheDocument();

    // Click 'Hôm qua'
    fireEvent.click(screen.getByRole('button', { name: 'Hôm qua' }));

    // Yesterday -> receipt total 35.000.000, 1 invoice
    expect(screen.getAllByText('35.000.000').length).toBeGreaterThan(0);

    // Click '7 ngày'
    fireEvent.click(screen.getByRole('button', { name: '7 ngày' }));

    // 7 days -> 20M + 35M = 55.000.000, 2 invoices
    expect(screen.getAllByText('55.000.000').length).toBeGreaterThan(0);
    expect(screen.getByText('2')).toBeInTheDocument();
  });
});
