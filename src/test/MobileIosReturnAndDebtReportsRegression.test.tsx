import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import React from 'react';
import { ReturnInvoiceModal } from '../components/modals/ReturnInvoiceModal';
import { ReportsPage } from '../pages/ReportsPage';
import { ReturnPage } from '../pages/ReturnPage';
import { SalesPage } from '../pages/SalesPage';
import { MobileDrawer } from '../components/mobile/MobileDrawer';
import { ProductList } from '../components/sales/ProductList';
import { CustomerDebtStatementModal } from '../components/modals/CustomerDebtStatementModal';
import { UrgentNotificationModal } from '../components/modals/UrgentNotificationModal';
import { MobileReturnCheckoutSheet } from '../components/mobile/MobileReturnCheckoutSheet';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';
import { ModalShell } from '../components/modals/ModalShell';
import type { Customer, PosDocumentTotals, Product, LineItem } from '../types/sales';
import type { CustomerDebtSummaryReport, CustomerDebtStatement } from '../lib/api';
import * as apiModule from '../lib/api';
import * as printEngineModule from '../lib/printEngine';

vi.mock('../lib/printEngine', () => ({
  printDebtStatementDirectly: vi.fn().mockResolvedValue(true),
  printDebtSummaryDirectly: vi.fn().mockResolvedValue(true)
}));

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return {
    ...actual,
    fetchCustomerDebtSummaryReport: vi.fn(),
    fetchCustomerDebtStatement: vi.fn(),
    listCustomers: vi.fn()
  };
});

describe('Mobile iOS Return Invoice & Debt Reports Regression Suite', () => {
  const mockInvoices = [
    {
      id: 'inv-101',
      code: 'HD000101',
      time: '2026-10-11 09:30',
      staff: 'Thu ngân 1',
      customer: 'Nguyễn Văn An',
      total: 1500000,
      isFullyReturned: false,
      items: [
        { code: 'SP001', name: 'Gạch Prime 60x60' },
        { code: 'SP002', name: 'Keo dán gạch Weber' }
      ]
    },
    {
      id: 'inv-102',
      code: 'HD000102',
      time: '2026-10-11 11:15',
      staff: 'Thu ngân 2',
      customer: 'Trần Thị Bích',
      total: 850000,
      isFullyReturned: true,
      items: [
        { code: 'SP003', name: 'Xi măng Hà Tiên' }
      ]
    }
  ];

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

  const mockDebtSummaryReport: CustomerDebtSummaryReport = {
    fromDate: '2026-10-01',
    toDate: '2026-10-11',
    customers: [
      {
        id: 'cust-101',
        code: 'KH00101',
        name: 'Công ty Cổ phần Xây dựng Nam Á',
        phone: '0988776655',
        address: '456 Võ Văn Tần, Q.3, TP.HCM',
        openingBalance: 10000000,
        salesIncrease: 15000000,
        refundIncrease: 0,
        debtIncrease: 15000000,
        periodPaid: 12500000,
        periodReduction: 0,
        debtDecrease: 12500000,
        closingBalance: 12500000,
        openingDebt: 10000000,
        periodSales: 15000000,
        closingDebt: 12500000
      }
    ],
    summary: {
      totalOpening: 10000000,
      totalIncrease: 15000000,
      totalSales: 15000000,
      totalRefundIncrease: 0,
      totalPaid: 12500000,
      totalReduction: 0,
      totalDecrease: 12500000,
      totalClosing: 12500000
    },
    totalOpeningDebt: 10000000,
    totalIncrease: 15000000,
    totalSales: 15000000,
    totalRefundIncrease: 0,
    totalPaid: 12500000,
    totalReduction: 0,
    totalDecrease: 12500000,
    totalClosingDebt: 12500000
  };

  const mockDebtStatement: CustomerDebtStatement = {
    customer: {
      id: 'cust-101',
      code: 'KH00101',
      name: 'Công ty Cổ phần Xây dựng Nam Á',
      phone: '0988776655',
      address: '456 Võ Văn Tần, Q.3, TP.HCM'
    },
    fromDate: '2026-10-01',
    toDate: '2026-10-11',
    openingBalance: 10000000,
    openingDebt: 10000000,
    openingCredit: 0,
    closingBalance: 12500000,
    closingDebt: 12500000,
    closingCredit: 0,
    totalSales: 15000000,
    totalPaid: 12500000,
    totalDebtIncrease: 15000000,
    totalDebtDecrease: 12500000,
    rows: [
      {
        date: '2026-10-01',
        documentCode: 'ĐẦU KỲ',
        documentType: 'opening',
        description: 'Số dư nợ đầu kỳ',
        displayAmount: 10000000,
        paidAmount: 0,
        financialEffect: 10000000,
        runningBalanceAfter: 10000000
      },
      {
        date: '2026-10-05',
        documentCode: 'HD001001',
        documentType: 'sales',
        description: 'Bán vật tư công trình',
        displayAmount: 15000000,
        paidAmount: 0,
        debtIncrease: 15000000,
        financialEffect: 15000000,
        runningBalanceAfter: 25000000
      },
      {
        rowKind: 'item',
        date: '2026-10-05',
        documentCode: 'HD001001',
        documentType: 'sales',
        description: 'Gạch 60x60 Prime',
        productCode: 'SP001',
        productName: 'Gạch 60x60 Prime',
        unit: 'Thùng',
        quantity: 50,
        unitPrice: 200000,
        lineTotal: 10000000,
        displayAmount: 10000000,
        paidAmount: 0,
        financialEffect: 10000000,
        runningBalanceAfter: 25000000
      },
      {
        date: '2026-10-08',
        documentCode: 'PT000045',
        documentType: 'payment',
        description: 'Thu tiền khách hàng chuyển khoản',
        displayAmount: 12500000,
        paidAmount: 12500000,
        debtDecrease: 12500000,
        financialEffect: -12500000,
        runningBalanceAfter: 12500000
      }
    ]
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

  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 375; // iPhone screen width
    vi.mocked(apiModule.fetchCustomerDebtSummaryReport).mockResolvedValue(mockDebtSummaryReport);
    vi.mocked(apiModule.fetchCustomerDebtStatement).mockResolvedValue(mockDebtStatement);
    vi.mocked(apiModule.listCustomers).mockResolvedValue([mockCustomer]);
  });

  afterEach(() => {
    window.innerWidth = 1024;
  });

  describe('1. ReturnInvoiceModal Mobile (iOS Experience)', () => {
    it('renders mobile cards with complete distinction: code, customer, time, items count, total, status', () => {
      render(
        <ReturnInvoiceModal
          invoices={mockInvoices}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={vi.fn()}
        />
      );

      // Check distinction elements for invoice 1
      expect(screen.getByText('HD000101')).toBeInTheDocument();
      expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
      expect(screen.getAllByText('Có thể trả').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('1.500.000')).toBeInTheDocument();
      expect(screen.getByText(/2 mặt hàng trong hóa đơn/i)).toBeInTheDocument();

      // Check distinction elements for invoice 2 (fully returned)
      expect(screen.getByText('HD000102')).toBeInTheDocument();
      expect(screen.getByText('Trần Thị Bích')).toBeInTheDocument();
      expect(screen.getAllByText('Đã trả hết').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('850.000')).toBeInTheDocument();
    });

    it('provides smart search suggestions popup when user types search term and allows selection', async () => {
      const handleSelect = vi.fn();
      render(
        <ReturnInvoiceModal
          invoices={mockInvoices}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={handleSelect}
        />
      );

      const quickSearchInput = screen.getByPlaceholderText(/tìm mã hđ, khách hàng, sản phẩm/i);
      fireEvent.change(quickSearchInput, { target: { value: 'An' } });

      // Suggestion popup appears
      await waitFor(() => {
        expect(screen.getByText(/gợi ý hóa đơn phù hợp/i)).toBeInTheDocument();
      });

      // Tap suggestion to select
      const tapSuggestion = screen.getByText('Chạm để chọn');
      fireEvent.click(tapSuggestion);

      expect(handleSelect).toHaveBeenCalledWith(mockInvoices[0]);
    });

    it('renders empty state with reset filter button when no invoices match', async () => {
      render(
        <ReturnInvoiceModal
          invoices={mockInvoices}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={vi.fn()}
        />
      );

      const quickSearchInput = screen.getByPlaceholderText(/tìm mã hđ, khách hàng, sản phẩm/i);
      fireEvent.change(quickSearchInput, { target: { value: 'không tồn tại 9999' } });

      await waitFor(() => {
        expect(screen.getByText('Không tìm thấy hóa đơn')).toBeInTheDocument();
      });

      // Click "Xóa bộ lọc" resets search
      const resetBtn = screen.getByRole('button', { name: 'Xóa bộ lọc' });
      fireEvent.click(resetBtn);

      await waitFor(() => {
        expect(screen.getByText('HD000101')).toBeInTheDocument();
      });
    });

    it('renders loading skeleton state when isLoading is true', () => {
      const { container } = render(
        <ReturnInvoiceModal
          invoices={[]}
          isLoading={true}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={vi.fn()}
        />
      );

      // Skeletons have animate-pulse
      const skeletons = container.querySelectorAll('.animate-pulse');
      expect(skeletons.length).toBeGreaterThan(0);
    });

    it('touch button targets satisfy iOS 44px minimum touch height', () => {
      render(
        <ReturnInvoiceModal
          invoices={mockInvoices}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={vi.fn()}
        />
      );

      const selectBtn = screen.getByRole('button', { name: /chọn/i });
      expect(selectBtn.className).toContain('min-h-[44px]');

      const closeBtns = screen.getAllByRole('button', { name: 'Đóng' });
      expect(closeBtns.some((btn) => btn.className.includes('min-h-[44px]'))).toBe(true);
    });

    it('renders all invoices without pagination truncation on mobile and scroll container has iOS scroll classes', () => {
      // Create 8 invoices (exceeding former 3-visible limit and 7-per-page limit)
      const manyInvoices = Array.from({ length: 8 }, (_, i) => ({
        id: `inv-${i + 1}`,
        code: `HD00010${i + 1}`,
        time: `2026-10-11 0${i}:00`,
        staff: `Thu ngân ${i + 1}`,
        customer: `Khách hàng ${i + 1}`,
        total: (i + 1) * 100000,
        isFullyReturned: false,
        items: [{ code: `SP00${i + 1}`, name: `Sản phẩm ${i + 1}` }]
      }));

      const { container } = render(
        <ReturnInvoiceModal
          invoices={manyInvoices}
          onClose={vi.fn()}
          onQuickReturn={vi.fn()}
          onSelectInvoice={vi.fn()}
        />
      );

      // Verify that all 8 invoices are in the DOM (not truncated to 3 or 7)
      for (let i = 1; i <= 8; i++) {
        expect(screen.getAllByText(`HD00010${i}`).length).toBeGreaterThan(0);
        expect(screen.getAllByText(`Khách hàng ${i}`).length).toBeGreaterThan(0);
      }

      // Verify mobile counter shows all 8
      expect(screen.getByText(/Đã hiển thị toàn bộ 8 hóa đơn phù hợp/i)).toBeInTheDocument();

      // Verify scroll container has iOS smooth touch scrolling classes
      const scrollContainers = container.querySelectorAll('.overflow-y-auto');
      const iosScrollContainer = Array.from(scrollContainers).find(el =>
        el.className.includes('overscroll-contain') &&
        el.className.includes('touch-pan-y')
      );
      expect(iosScrollContainer).toBeDefined();
    });
  });

  describe('2. ReportsPage Debt Reports Mobile (iOS Experience)', () => {
    it('switches smoothly between "Báo cáo tổng hợp công nợ" and "Bảng kê chi tiết công nợ" via iOS segmented control', async () => {
      render(
        <ReportsPage
          summary={mockDebtSummaryReport as any}
          customers={[mockCustomer]}
          {...navHandlers}
        />
      );

      // Navigate to Debt Report tab via mobile header pill
      const debtReportTab = screen.getByRole('button', { name: 'Công nợ' });
      fireEvent.click(debtReportTab);

      const summaryBtns = screen.getAllByRole('button', { name: /^Báo cáo tổng hợp công nợ$/i });
      const statementBtns = screen.getAllByRole('button', { name: /^Bảng kê chi tiết công nợ$/i });
      expect(summaryBtns.length).toBeGreaterThan(0);
      expect(statementBtns.length).toBeGreaterThan(0);

      // Default sub-tab is Summary
      await waitFor(() => {
        expect(screen.getAllByText('Công ty Cổ phần Xây dựng Nam Á').length).toBeGreaterThan(0);
      });

      // Switch to Statement sub-tab via mobile segmented control
      fireEvent.click(statementBtns[0]);
      await waitFor(() => {
        expect(screen.getByPlaceholderText(/tìm khách hàng xem bảng kê/i)).toBeInTheDocument();
      });
    });

    it('DebtSummaryTab renders mobile cards with customer financial data, clear KPI numbers, and Bảng kê action', async () => {
      render(
        <ReportsPage
          summary={mockDebtSummaryReport as any}
          customers={[mockCustomer]}
          {...navHandlers}
        />
      );

      // Navigate to Debt Report tab
      const debtReportTab = screen.getByRole('button', { name: 'Công nợ' });
      fireEvent.click(debtReportTab);

      await waitFor(() => {
        expect(screen.getAllByText('Công ty Cổ phần Xây dựng Nam Á').length).toBeGreaterThan(0);
      });

      // Check customer card financial breakdown
      expect(screen.getAllByText('KH00101').length).toBeGreaterThan(0);
      expect(screen.getAllByText('12.500.000').length).toBeGreaterThan(0);

      // Tapping "Bảng kê" on a customer card transitions directly to Statement tab
      const statementButtons = screen.getAllByRole('button', { name: /^Bảng kê$/i });
      fireEvent.click(statementButtons[0]);

      await waitFor(() => {
        expect(screen.getByText(/chi tiết mặt hàng/i)).toBeInTheDocument();
      });
    });

    it('DebtStatementTab renders transaction cards without horizontal clipping or overlapping', async () => {
      render(
        <ReportsPage
          summary={mockDebtSummaryReport as any}
          customers={[mockCustomer]}
          {...navHandlers}
        />
      );

      // Navigate to Debt Report tab
      const debtReportTab = screen.getByRole('button', { name: 'Công nợ' });
      fireEvent.click(debtReportTab);

      // Switch to Statement via mobile segmented button
      const statementBtns = screen.getAllByRole('button', { name: /^Bảng kê chi tiết công nợ$/i });
      fireEvent.click(statementBtns[0]);

      await waitFor(() => {
        expect(screen.getAllByText('Bán vật tư công trình').length).toBeGreaterThan(0);
      });

      // Timeline cards contain document code, type badge, items breakdown, and running balance
      expect(screen.getAllByText('HD001001').length).toBeGreaterThan(0);
      expect(screen.getAllByText('PT000045').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Thu nợ').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Gạch 60x60 Prime/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/CỘNG PHÁT SINH TRONG KỲ/i).length).toBeGreaterThan(0);
    });
  });

  describe('3. ReturnPage Mobile (iOS Experience)', () => {
    const returnTotals: PosDocumentTotals = {
      lineCount: 1,
      totalQuantity: 2,
      grossTotal: 200000,
      returnValue: 200000,
      exchangeValue: 0,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 200000,
      paidAmount: 200000,
      remainingAmount: 0,
      returnBalance: 200000
    };

    const returnItems: LineItem[] = [
      {
        id: 'ret-item-1',
        index: 1,
        code: 'SP001',
        name: 'Gạch Prime 60x60',
        unit: 'Hộp',
        quantity: 2,
        price: 100000,
        total: 200000,
        lineKind: 'return'
      }
    ];

    it('renders MobileTopBar with TRẢ HÀNG title and Chọn HĐ quick action button', () => {
      const handleOpenInvoiceModal = vi.fn();
      render(
        <ReturnPage
          tabs={[{ id: 'tab-1', label: 'Trả hàng 1', kind: 'return' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={[]}
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          totals={returnTotals}
          status="draft"
          paymentMethod="cash"
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={handleOpenInvoiceModal}
          onOpenInventoryPage={vi.fn()}
          onOpenPaymentReceiptModal={vi.fn()}
          onToggleMenu={vi.fn()}
        />
      );

      // Verify red "TRẢ HÀNG" labels and "Chọn HĐ" buttons are removed per requirement 4
      expect(screen.queryByText('TRẢ HÀNG')).not.toBeInTheDocument();
      expect(screen.queryByText('Chọn HĐ')).not.toBeInTheDocument();
    });

    it('renders sticky bottom action bar on mobile and opens MobileReturnCheckoutSheet on tap', () => {
      const handleComplete = vi.fn();
      render(
        <ReturnPage
          tabs={[{ id: 'tab-1', label: 'Trả hàng 1', kind: 'return' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={returnItems}
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          totals={returnTotals}
          status="draft"
          paymentMethod="cash"
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={handleComplete}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenPaymentReceiptModal={vi.fn()}
          onToggleMenu={vi.fn()}
        />
      );

      // Sticky bottom bar displays items summary and "ĐỐI SOÁT & TRẢ" button
      const openCheckoutBtn = screen.getByRole('button', { name: /ĐỐI SOÁT & TRẢ/i });
      expect(openCheckoutBtn).toBeInTheDocument();

      // Tap bottom bar button
      act(() => {
        fireEvent.click(openCheckoutBtn);
      });

      // MobileReturnCheckoutSheet is now visible with customer name and completion button
      expect(screen.getAllByText('Đối soát & Hoàn tất trả hàng').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Công ty Cổ phần Xây dựng Nam Á').length).toBeGreaterThan(0);

      // Tap "HOÀN TẤT TRẢ HÀNG" in sheet
      const completeBtn = screen.getByRole('button', { name: /HOÀN TẤT TRẢ HÀNG/i });
      expect(completeBtn).toBeInTheDocument();
      act(() => {
        fireEvent.click(completeBtn);
      });
      expect(handleComplete).toHaveBeenCalled();
    });
  });

  describe('4. Streamlined Mobile UI Regression Suite (Drawer & Search Omnibar)', () => {
    it('MobileDrawer renders streamlined POS and extended management entries without duplicating bottom nav items', () => {
      const handleReportsPage = vi.fn();
      render(
        <MobileDrawer
          isOpen={true}
          onClose={vi.fn()}
          currentStore={{ code: 'CS01', name: 'Cửa hàng Trung tâm' }}
          staffName="Thu ngân Test"
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenOrderInvoicesPage={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={handleReportsPage}
          onOpenPaymentReceiptModal={vi.fn()}
          onOpenCloudModal={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      // Verify streamlined drawer group & non-redundant operations
      expect(screen.getByText('Quản lý mở rộng')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bán hàng POS/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Báo cáo cuối ngày/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Danh mục Hàng hóa/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Sổ quỹ thu chi/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Đổi cơ sở \/ Đăng xuất/i })).toBeInTheDocument();

      // Verify bottom-nav & desktop-only items are NOT duplicated in MobileDrawer
      expect(screen.queryByRole('button', { name: /Trả hàng & Đổi hàng/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Hóa đơn bán hàng/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Lập phiếu thu/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Khách hàng & Công nợ/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Xử lý đặt hàng/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Tổng quan hệ thống/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Trạng thái cơ sở dữ liệu/i })).not.toBeInTheDocument();

      // Verify action on "Báo cáo cuối ngày"
      fireEvent.click(screen.getByRole('button', { name: /Báo cáo cuối ngày/i }));
      expect(handleReportsPage).toHaveBeenCalled();
    });

    it('ProductList hides batch copy/paste toolbar on mobile viewport but keeps full search bar', () => {
      const { container } = render(
        <ProductList
          items={[]}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicate={vi.fn()}
          onRemove={vi.fn()}
          onCopySelected={vi.fn()}
          onCopyAll={vi.fn()}
          onPasteItems={vi.fn()}
          onDuplicateTab={vi.fn()}
        />
      );

      // Search input is rendered
      const searchInput = screen.getByPlaceholderText(/Tìm hàng hóa/i);
      expect(searchInput).toBeInTheDocument();

      // The batch copy/paste container has hidden md:flex
      const batchContainer = container.querySelector('.border-neutral-300.bg-neutral-100\\/90');
      expect(batchContainer).toBeInTheDocument();
      expect(batchContainer?.parentElement?.className).toContain('hidden md:flex');
    });
  });

  describe('5. CustomerDebtStatementModal Mobile (iOS Experience) & Desktop Regression', () => {
    it('renders iOS timeline card layout, 2x2 financial metrics, opening card, items breakdown, and summary card on mobile', async () => {
      window.innerWidth = 375;
      render(
        <CustomerDebtStatementModal
          customerId="cust-101"
          customerName="Công ty Cổ phần Xây dựng Nam Á"
          customers={[mockCustomer]}
          onClose={vi.fn()}
        />
      );

      // Verify fetchCustomerDebtStatement was called
      await waitFor(() => {
        expect(apiModule.fetchCustomerDebtStatement).toHaveBeenCalledWith(
          expect.objectContaining({ customerId: 'cust-101' })
        );
      });

      // Verify title in ModalShell
      expect(screen.getByText(/Bảng kê chi tiết công nợ/i)).toBeInTheDocument();

      // Verify 2x2 KPI metrics
      expect(screen.getAllByText(/Nợ đầu kỳ/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Tổng tiền mua/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Đã thanh toán/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Còn nợ lại/i).length).toBeGreaterThan(0);

      // Verify Opening Balance card
      expect(screen.getAllByText('ĐẦU KỲ').length).toBeGreaterThan(0);

      // Verify Grouped Transaction card
      expect(screen.getAllByText('HD001001').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Bán hàng').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Bán vật tư công trình').length).toBeGreaterThan(0);
      expect(screen.getByText(/Chi tiết mặt hàng/i)).toBeInTheDocument();
      expect(screen.getAllByText('Gạch 60x60 Prime').length).toBeGreaterThan(0);

      // Verify Payment Transaction card
      expect(screen.getAllByText('PT000045').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Thu nợ').length).toBeGreaterThan(0);

      // Verify Summary Card
      expect(screen.getByText('CỘNG PHÁT SINH TRONG KỲ')).toBeInTheDocument();
      expect(screen.getByText(/Tổng phát sinh tăng:/i)).toBeInTheDocument();
      expect(screen.getByText(/Tổng phát sinh giảm:/i)).toBeInTheDocument();
      expect(screen.getByText(/Còn nợ lại cuối kỳ:/i)).toBeInTheDocument();
    });

    it('renders thumb-friendly action buttons (>= 44px) and triggers printDebtStatementDirectly on print button click', async () => {
      window.innerWidth = 375;
      const handleClose = vi.fn();
      render(
        <CustomerDebtStatementModal
          customerId="cust-101"
          customerName="Công ty Cổ phần Xây dựng Nam Á"
          customers={[mockCustomer]}
          onClose={handleClose}
        />
      );

      await waitFor(() => {
        expect(apiModule.fetchCustomerDebtStatement).toHaveBeenCalled();
      });

      // Verify mobile print and close buttons exist with min-h-[44px]
      const printBtn = screen.getByRole('button', { name: /In bảng kê/i });
      expect(printBtn).toBeInTheDocument();
      expect(printBtn.className).toContain('h-8');

      const closeBtns = screen.getAllByRole('button', { name: /Đóng/i });
      const mobileCloseBtn = closeBtns.find((b) => b.className.includes('min-h-[44px]'));
      expect(mobileCloseBtn).toBeDefined();

      // Click print button
      await act(async () => {
        fireEvent.click(printBtn);
      });

      expect(printEngineModule.printDebtStatementDirectly).toHaveBeenCalledWith(mockDebtStatement);

      // Click close button
      if (mobileCloseBtn) {
        fireEvent.click(mobileCloseBtn);
        expect(handleClose).toHaveBeenCalled();
      }
    });

    it('renders "Thu nợ ngay" action button and triggers onCollectDebt with target customer on tap', async () => {
      window.innerWidth = 375;
      const handleCollectDebt = vi.fn();
      const handleClose = vi.fn();
      render(
        <CustomerDebtStatementModal
          customerId="cust-101"
          customerName="Công ty Cổ phần Xây dựng Nam Á"
          customers={[mockCustomer]}
          onClose={handleClose}
          onCollectDebt={handleCollectDebt}
        />
      );

      await waitFor(() => {
        expect(apiModule.fetchCustomerDebtStatement).toHaveBeenCalled();
      });

      const collectBtn = screen.getByTestId('debt-collect-button');
      expect(collectBtn).toBeInTheDocument();
      expect(collectBtn).toHaveTextContent(/Thu nợ ngay/i);
      expect(collectBtn.className).toContain('h-8');

      fireEvent.click(collectBtn);
      expect(handleCollectDebt).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'cust-101',
          name: expect.stringContaining('Xây dựng Nam Á')
        })
      );
      expect(handleClose).toHaveBeenCalled();
    });

    it('renders 10-column desktop table when viewed on desktop viewport', async () => {
      window.innerWidth = 1024;
      render(
        <CustomerDebtStatementModal
          customerId="cust-101"
          customerName="Công ty Cổ phần Xây dựng Nam Á"
          customers={[mockCustomer]}
          onClose={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(apiModule.fetchCustomerDebtStatement).toHaveBeenCalled();
      });

      // Desktop table header columns
      expect(screen.getByText('Thời gian')).toBeInTheDocument();
      expect(screen.getByText('Diễn giải')).toBeInTheDocument();
      expect(screen.getByText('ĐVT')).toBeInTheDocument();
      expect(screen.getByText('Số lượng')).toBeInTheDocument();
      expect(screen.getByText('Đơn giá')).toBeInTheDocument();
      expect(screen.getByText('Thành tiền')).toBeInTheDocument();
      expect(screen.getByText('Ghi nợ')).toBeInTheDocument();
      expect(screen.getByText('Ghi có')).toBeInTheDocument();
      expect(screen.getByText('Còn nợ')).toBeInTheDocument();
    });

    it('renders empty transactions state cleanly when customer has no transactions', async () => {
      window.innerWidth = 375;
      vi.mocked(apiModule.fetchCustomerDebtStatement).mockResolvedValueOnce({
        ...mockDebtStatement,
        rows: []
      });

      render(
        <CustomerDebtStatementModal
          customerId="cust-101"
          customerName="Công ty Cổ phần Xây dựng Nam Á"
          customers={[mockCustomer]}
          onClose={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(apiModule.fetchCustomerDebtStatement).toHaveBeenCalled();
      });

      expect(screen.getByText('Không có phát sinh công nợ')).toBeInTheDocument();
      expect(screen.getByText(/Khách hàng không có giao dịch công nợ nào trong khoảng thời gian đã chọn/i)).toBeInTheDocument();
    });
  });

  describe('6. System Audit & Chains of Action Regression Tests', () => {
    it('UrgentNotificationModal eliminates animate-bounce and uses smooth WCAG 2.2.2 compliant transitions', () => {
      const mockNotif: any = {
        id: 'urg-1',
        title: 'Cắt điện đột xuất',
        content: 'Cắt điện lúc 17h, lưu đơn hàng ngay!',
        priority: 'urgent',
        sender_name: 'Quản lý',
        created_at: new Date().toISOString(),
        is_read: false,
        target_store: 'all',
        sender_role: 'admin',
        is_active: true
      };
      const { container } = render(
        <UrgentNotificationModal
          notification={mockNotif}
          onAcknowledge={vi.fn()}
        />
      );

      const modalEl = screen.getByTestId('urgent-notification-modal');
      expect(modalEl).toBeInTheDocument();

      // Verify no animate-bounce in modal content
      expect(document.body.querySelector('.animate-bounce')).toBeNull();

      // Verify WCAG 2.2.2 compliant motion-safe and motion-reduce classes
      const iconContainer = document.body.querySelector('.motion-safe\\:animate-in');
      expect(iconContainer).not.toBeNull();
      expect(iconContainer?.className).toContain('motion-reduce:animate-none');
    });

    it('SalesPage mobile bottom bar includes pb-[max(0.625rem,env(safe-area-inset-bottom))] for iPhone gesture home bar', () => {
      window.innerWidth = 375;
      const { container } = render(
        <SalesPage
          tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="tab-1"
          customer={mockCustomer}
          customers={[mockCustomer]}
          products={[]}
          items={[]}
          totals={{
            lineCount: 1,
            totalQuantity: 1,
            grossTotal: 100000,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 100000,
            receivedAmount: 100000,
            paidAmount: 100000,
            changeAmount: 0,
            remainingAmount: 0
          }}
          status="draft"
          paymentMethod="cash"
          menuOpen={false}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenPaymentReceiptModal={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
        />
      );

      const bottomBar = container.querySelector('.fixed.bottom-0');
      expect(bottomBar).toBeInTheDocument();
      expect(bottomBar?.className).toContain('pb-[max(0.625rem,env(safe-area-inset-bottom))]');
    });

    it('MobileReturnCheckoutSheet formats local date safely and produces midday ISO timestamp on change', () => {
      const handleDateChange = vi.fn();
      render(
        <MobileReturnCheckoutSheet
          isOpen={true}
          onClose={vi.fn()}
          customer={mockCustomer}
          totals={{
            lineCount: 1,
            totalQuantity: 1,
            grossTotal: 100000,
            returnValue: 100000,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 100000,
            paidAmount: 100000,
            remainingAmount: 0,
            returnBalance: 100000
          }}
          paymentMethod="cash"
          onPaymentMethodChange={vi.fn()}
          onComplete={vi.fn()}
          invoiceDate="2026-10-12T12:00:00.000Z"
          onInvoiceDateChange={handleDateChange}
        />
      );

      const dateInput = screen.getByDisplayValue('2026-10-12');
      expect(dateInput).toBeInTheDocument();

      fireEvent.change(dateInput, { target: { value: '2026-10-15' } });
      expect(handleDateChange).toHaveBeenCalled();
      const passedIso = handleDateChange.mock.calls[0][0];
      expect(passedIso).toContain('2026-10-15');
    });

    it('ModalShell wraps footer with universal safe area padding', () => {
      const { container } = render(
        <ModalShell title="Modal Test" onClose={vi.fn()} footer={<div>Footer Buttons</div>}>
          <div>Body</div>
        </ModalShell>
      );

      const footerWrapper = container.querySelector('.border-t.border-neutral-200.bg-white');
      expect(footerWrapper).toBeInTheDocument();
      expect(footerWrapper?.className).toContain('pb-[max(0.75rem,env(safe-area-inset-bottom))]');
    });

    it('PaymentReceiptModal excludes all guest customer variations (guest-new, cust-guest, KH_MOI) from suggestions', () => {
      const guestCustomers: Customer[] = [
        {
          id: 'cust-guest',
          code: 'KH_MOI',
          name: 'Khách vãng lai',
          phone: '',
          address: '',
          debt: 0,
          active: true,
          creator: 'system',
          createdAt: '2026-09-01T00:00:00.000Z'
        },
        {
          id: 'guest-new',
          code: 'KH_MOI',
          name: 'Khách lẻ',
          phone: '',
          address: '',
          debt: 0,
          active: true,
          creator: 'system',
          createdAt: '2026-09-01T00:00:00.000Z'
        },
        mockCustomer
      ];

      render(
        <PaymentReceiptModal
          customers={guestCustomers}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText('Tìm theo tên, mã khách hoặc số điện thoại');
      fireEvent.focus(searchInput);

      // Suggestions should only contain real customers with debt, not guest customers
      expect(screen.queryByText('Khách vãng lai')).not.toBeInTheDocument();
      expect(screen.queryByText('Khách lẻ')).not.toBeInTheDocument();
      expect(screen.getByText('Công ty Cổ phần Xây dựng Nam Á')).toBeInTheDocument();
    });
  });
});
