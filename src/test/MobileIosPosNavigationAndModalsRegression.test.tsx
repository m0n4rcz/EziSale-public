import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { MobileBottomNav } from '../components/mobile/MobileBottomNav';
import { MobileInvoiceSummaryModal } from '../components/mobile/MobileInvoiceSummaryModal';
import { MobileCustomerSummaryModal } from '../components/mobile/MobileCustomerSummaryModal';
import { MobileSummaryPage } from '../components/mobile/MobileSummaryPage';
import { MobileTopBar } from '../components/mobile/MobileTopBar';
import { MobileLineItemCard } from '../components/mobile/MobileLineItemCard';
import { OrderInvoicesPage, type OrderInvoiceRow } from '../pages/OrderInvoicesPage';
import * as useIsMobileHook from '../hooks/useIsMobile';
import * as api from '../lib/api';

describe('Mobile iOS POS Navigation & Modals Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
  });

  describe('1. Fixed MobileBottomNav (5 Buttons in Order)', () => {
    it('renders exactly 5 buttons in left-to-right order: Phiếu thu, Trả hàng, Hóa đơn, Khách hàng, Tổng kết', () => {
      const onOpenReceipt = vi.fn();
      const onOpenReturn = vi.fn();
      const onOpenInvoices = vi.fn();
      const onOpenCustomers = vi.fn();
      const onOpenSummary = vi.fn();

      render(
        <MobileBottomNav
          activeTab="pos"
          onOpenReceipt={onOpenReceipt}
          onOpenReturn={onOpenReturn}
          onOpenInvoices={onOpenInvoices}
          onOpenCustomers={onOpenCustomers}
          onOpenSummary={onOpenSummary}
        />
      );

      const nav = screen.getByTestId('mobile-bottom-nav');
      expect(nav).toBeInTheDocument();

      const buttons = nav.querySelectorAll('button');
      expect(buttons).toHaveLength(5);

      // Button 1: Phiếu thu ($)
      expect(buttons[0]).toHaveAttribute('data-testid', 'mobile-nav-receipt');
      expect(buttons[0]).toHaveTextContent('Phiếu thu');

      // Button 2: Trả hàng (↩)
      expect(buttons[1]).toHaveAttribute('data-testid', 'mobile-nav-return');
      expect(buttons[1]).toHaveTextContent('Trả hàng');

      // Button 3: Hóa đơn (📋)
      expect(buttons[2]).toHaveAttribute('data-testid', 'mobile-nav-invoices');
      expect(buttons[2]).toHaveTextContent('Hóa đơn');

      // Button 4: Khách hàng (👤)
      expect(buttons[3]).toHaveAttribute('data-testid', 'mobile-nav-customers');
      expect(buttons[3]).toHaveTextContent('Khách hàng');

      // Button 5: Tổng kết (📊)
      expect(buttons[4]).toHaveAttribute('data-testid', 'mobile-nav-summary');
      expect(buttons[4]).toHaveTextContent('Tổng kết');
    });

    it('triggers the corresponding handler when each bottom nav button is tapped', () => {
      const onOpenReceipt = vi.fn();
      const onOpenReturn = vi.fn();
      const onOpenInvoices = vi.fn();
      const onOpenCustomers = vi.fn();
      const onOpenSummary = vi.fn();

      render(
        <MobileBottomNav
          activeTab="pos"
          onOpenReceipt={onOpenReceipt}
          onOpenReturn={onOpenReturn}
          onOpenInvoices={onOpenInvoices}
          onOpenCustomers={onOpenCustomers}
          onOpenSummary={onOpenSummary}
        />
      );

      fireEvent.click(screen.getByTestId('mobile-nav-receipt'));
      expect(onOpenReceipt).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('mobile-nav-return'));
      expect(onOpenReturn).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('mobile-nav-invoices'));
      expect(onOpenInvoices).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('mobile-nav-customers'));
      expect(onOpenCustomers).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('mobile-nav-summary'));
      expect(onOpenSummary).toHaveBeenCalledTimes(1);
    });

    it('highlights the activeTab correctly with iOS accent color', () => {
      const { rerender } = render(
        <MobileBottomNav
          activeTab="receipt"
          onOpenReceipt={() => {}}
          onOpenReturn={() => {}}
          onOpenInvoices={() => {}}
          onOpenCustomers={() => {}}
          onOpenSummary={() => {}}
        />
      );

      expect(screen.getByTestId('mobile-nav-receipt').className).toContain('text-[#007AFF]');

      rerender(
        <MobileBottomNav
          activeTab="summary"
          onOpenReceipt={() => {}}
          onOpenReturn={() => {}}
          onOpenInvoices={() => {}}
          onOpenCustomers={() => {}}
          onOpenSummary={() => {}}
        />
      );

      expect(screen.getByTestId('mobile-nav-summary').className).toContain('text-[#007AFF]');
    });
  });

  describe('2. MobileInvoiceSummaryModal (Compact Invoice Overview & 4 Quick Actions)', () => {
    const mockInvoice = {
      id: 'inv-101',
      code: 'HD-202611-001',
      kind: 'sales' as const,
      customerName: 'Trần Thị Bích',
      customerPhone: '0988776655',
      totals: {
        netTotal: 1500000,
        paidAmount: 1000000
      },
      items: [
        { id: 'item-1', name: 'Xi măng Hà Tiên', quantity: 10, unit: 'bao', price: 90000, total: 900000 },
        { id: 'item-2', name: 'Cát xây tô', quantity: 2, unit: 'khối', price: 300000, total: 600000 }
      ],
      createdAt: new Date().toISOString()
    };

    it('renders customer name, phone, shortened item list, total amount, paid and remaining due', () => {
      render(
        <MobileInvoiceSummaryModal
          isOpen={true}
          invoice={mockInvoice as any}
          onClose={() => {}}
          onSharePdf={() => {}}
          onEdit={() => {}}
          onView={() => {}}
          onReturn={() => {}}
        />
      );

      expect(screen.getByTestId('mobile-invoice-summary-modal')).toBeInTheDocument();
      expect(screen.getByText('HD-202611-001')).toBeInTheDocument();
      expect(screen.getByText('Trần Thị Bích')).toBeInTheDocument();
      expect(screen.getByText('0988776655')).toBeInTheDocument();

      // Shortened items list
      expect(screen.getByText('Xi măng Hà Tiên')).toBeInTheDocument();
      expect(screen.getByText('Cát xây tô')).toBeInTheDocument();

      // Financials
      expect(screen.getByText('1.500.000 ₫')).toBeInTheDocument();
      expect(screen.getByText('1.000.000 ₫')).toBeInTheDocument();
      expect(screen.getByText('500.000 ₫')).toBeInTheDocument(); // remaining debt
    });

    it('renders all 4 quick action buttons and calls their callbacks on tap', () => {
      const onSharePdf = vi.fn();
      const onEdit = vi.fn();
      const onView = vi.fn();
      const onReturn = vi.fn();

      render(
        <MobileInvoiceSummaryModal
          isOpen={true}
          invoice={mockInvoice as any}
          onClose={() => {}}
          onSharePdf={onSharePdf}
          onEdit={onEdit}
          onView={onView}
          onReturn={onReturn}
        />
      );

      // Chia sẻ PDF
      fireEvent.click(screen.getByTestId('mobile-invoice-share-pdf-btn'));
      expect(onSharePdf).toHaveBeenCalledWith(mockInvoice);

      // Chỉnh sửa
      fireEvent.click(screen.getByTestId('mobile-invoice-edit-btn'));
      expect(onEdit).toHaveBeenCalledWith(mockInvoice);

      // Xem
      fireEvent.click(screen.getByTestId('mobile-invoice-view-btn'));
      expect(onView).toHaveBeenCalledWith(mockInvoice);

      // Trả hàng
      fireEvent.click(screen.getByTestId('mobile-invoice-return-btn'));
      expect(onReturn).toHaveBeenCalledWith(mockInvoice);
    });
  });

  describe('3. MobileCustomerSummaryModal (Compact Customer Overview & Debt History)', () => {
    const mockCustomer = {
      id: 'cust-99',
      code: 'KH099',
      name: 'Lê Hoàng Nam',
      phone: '0912345678',
      address: 'Số 45 Lê Duẩn, Hà Nội',
      debt: 2500000,
      totalSales: 15000000
    };

    const mockLedger = {
      openingBalance: 1000000,
      totalSales: 15000000,
      totalPaid: 13500000,
      closingBalance: 2500000,
      entries: [
        {
          documentCode: 'HD001',
          date: new Date().toISOString(),
          description: 'Hóa đơn bán hàng #HD001',
          paidAmount: 2000000,
          documentType: 'sales' as const
        },
        {
          documentCode: 'PT001',
          date: new Date().toISOString(),
          description: 'Phiếu thu tiền mặt #PT001',
          paidAmount: 500000,
          documentType: 'payment' as const
        }
      ]
    };

    it('renders customer basic info, debt badge, recent transaction history, and action buttons', () => {
      const onOpenReceipt = vi.fn();
      const onOpenDebtStatement = vi.fn();

      render(
        <MobileCustomerSummaryModal
          isOpen={true}
          customer={mockCustomer as any}
          ledger={mockLedger as any}
          onClose={() => {}}
          onOpenReceipt={onOpenReceipt}
          onOpenDebtStatement={onOpenDebtStatement}
        />
      );

      expect(screen.getByTestId('mobile-customer-summary-modal')).toBeInTheDocument();
      expect(screen.getByText('Lê Hoàng Nam')).toBeInTheDocument();
      expect(screen.getByText('0912345678')).toBeInTheDocument();
      expect(screen.getByText(/2\.500\.000 ₫/)).toBeInTheDocument(); // Debt badge

      // Recent transactions
      expect(screen.getByText('HD001')).toBeInTheDocument();
      expect(screen.getByText('PT001')).toBeInTheDocument();

      // Action buttons
      fireEvent.click(screen.getByTestId('mobile-customer-modal-receipt-btn'));
      expect(onOpenReceipt).toHaveBeenCalledWith(mockCustomer);

      fireEvent.click(screen.getByTestId('mobile-customer-modal-statement-btn'));
      expect(onOpenDebtStatement).toHaveBeenCalledWith(mockCustomer);
    });
  });

  describe('4. MobileSummaryPage (2-Tab Segmented Control & Back to POS)', () => {
    const mockCustomers = [
      { id: 'c1', name: 'Nguyễn Văn A', phone: '090111222', currentDebt: 500000 },
      { id: 'c2', name: 'Công ty TNHH Tân Á', phone: '090333444', currentDebt: 12000000 }
    ];

    const todayIso = new Date().toISOString();

    const mockCashbookEntries = [
      {
        id: 'entry-1',
        type: 'receipt' as const,
        amount: 2000000,
        paymentMethod: 'cash' as const,
        description: 'Thu tiền bán hàng',
        partnerName: 'Nguyễn Văn A',
        createdAt: todayIso
      },
      {
        id: 'entry-2',
        type: 'receipt' as const,
        amount: 5000000,
        paymentMethod: 'transfer' as const,
        description: 'Chuyển khoản thanh toán nợ',
        partnerName: 'Công ty TNHH Tân Á',
        createdAt: todayIso
      }
    ];

    it('renders top navigation with prominent "Quay lại POS" (< POS) button and 2-tab segmented control', () => {
      const onBackToPos = vi.fn();

      render(
        <MobileSummaryPage
          onBackToPos={onBackToPos}
          customers={mockCustomers as any}
          cashbookEntries={mockCashbookEntries as any}
          onOpenReceiptModal={() => {}}
          onOpenReturnModal={() => {}}
          onOpenInvoicesPage={() => {}}
          onOpenCustomersPage={() => {}}
        />
      );

      // Back to POS button
      const backBtn = screen.getByTestId('mobile-summary-back-to-pos-btn');
      expect(backBtn).toBeInTheDocument();
      fireEvent.click(backBtn);
      expect(onBackToPos).toHaveBeenCalledTimes(1);

      // 2 Tabs in header
      expect(screen.getByTestId('mobile-summary-tab-receipts')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-summary-tab-debt')).toBeInTheDocument();
    });

    it('switches between Tab 1 (Phiếu thu) and Tab 2 (Bảng kê công nợ)', async () => {
      vi.spyOn(api, 'fetchCustomerDebtStatement').mockResolvedValue({
        summary: {
          openingBalance: 1000000,
          totalSales: 5000000,
          totalPaid: 2000000,
          closingBalance: 4000000
        },
        rows: []
      } as any);

      render(
        <MobileSummaryPage
          onBackToPos={() => {}}
          customers={mockCustomers as any}
          cashbookEntries={mockCashbookEntries as any}
          onOpenReceiptModal={() => {}}
          onOpenReturnModal={() => {}}
          onOpenInvoicesPage={() => {}}
          onOpenCustomersPage={() => {}}
        />
      );

      // Tab 1 by default: Phiếu thu
      expect(screen.getByText('TỔNG TIỀN THU ĐƯỢC')).toBeInTheDocument();
      expect(screen.getAllByText('7.000.000 ₫').length).toBeGreaterThanOrEqual(1); // 2M + 5M

      // Switch to Tab 2: Bảng kê công nợ
      fireEvent.click(screen.getByTestId('mobile-summary-tab-debt'));
      
      // Verify customer input is empty by default per requirement 7
      const customerInput = screen.getByPlaceholderText('Tìm khách hàng xem bảng kê...');
      expect(customerInput).toHaveValue('');
      expect(screen.getByText('Vui lòng chọn khách hàng để xem bảng kê công nợ')).toBeInTheDocument();

      // Select a customer to view statement and PDF share button
      fireEvent.focus(customerInput);
      fireEvent.change(customerInput, { target: { value: 'Nguyễn Văn A' } });
      const customerOption = await screen.findByTestId('customer-option-c1');
      fireEvent.mouseDown(customerOption);

      const sharePdfBtn = await screen.findByTestId('mobile-debt-share-pdf-btn');
      expect(sharePdfBtn).toBeInTheDocument();
    });

    it('includes fixed MobileBottomNav with activeTab="summary"', () => {
      render(
        <MobileSummaryPage
          onBackToPos={() => {}}
          customers={mockCustomers as any}
          cashbookEntries={mockCashbookEntries as any}
          onOpenReceiptModal={() => {}}
          onOpenReturnModal={() => {}}
          onOpenInvoicesPage={() => {}}
          onOpenCustomersPage={() => {}}
        />
      );

      const nav = screen.getByTestId('mobile-bottom-nav');
      expect(nav).toBeInTheDocument();
      expect(screen.getByTestId('mobile-nav-summary').className).toContain('text-[#007AFF]');
    });
  });

  describe('5. OrderInvoicesPage Mobile Card Event Isolation (No Accordion Collision)', () => {
    const testInvoice: OrderInvoiceRow = {
      id: 'inv-clarify-001',
      code: 'HD-CLARIFY-001',
      customerCode: 'KH-001',
      customerName: 'Anh Tuấn VLXD',
      customerPhone: '0912345678',
      staff: 'Thu ngân 1',
      total: 2500000,
      paidAmount: 2000000,
      amountDue: 500000,
      status: 'Phiếu tạm',
      rawStatus: 'draft',
      createdAt: new Date().toISOString(),
      items: [
        {
          code: 'SP-CAT',
          name: 'Cát vàng xây tô',
          quantity: 5,
          price: 500000,
          total: 2500000
        } as any
      ]
    };

    it('touching mobile card opens MobileInvoiceSummaryModal directly without expanding an inline accordion', () => {
      render(
        <OrderInvoicesPage
          {...({
            invoices: [testInvoice],
            onPrintInvoice: vi.fn(),
            tabs: [],
            activeTabId: '',
            onSelectTab: vi.fn(),
            activeItemCount: 0,
            onBackToPos: vi.fn(),
            onOpenDashboard: vi.fn(),
            onOpenInventoryPage: vi.fn(),
            onOpenInventoryAuditPage: vi.fn(),
            onOpenCustomersPage: vi.fn(),
            onOpenSuppliersPage: vi.fn(),
            onOpenPurchaseOrdersPage: vi.fn(),
            onOpenPurchaseReturnsPage: vi.fn(),
            onOpenCashbookPage: vi.fn(),
            onOpenReportsPage: vi.fn(),
            onOpenStaffPage: vi.fn(),
            onOpenPrintTemplatesPage: vi.fn(),
            onToggleMenu: vi.fn()
          } as any)}
        />
      );

      // Card is displayed in mobile view
      const cardTitle = screen.getByText('HD-CLARIFY-001');
      expect(cardTitle).toBeInTheDocument();

      // Before click: modal is not open
      expect(screen.queryByTestId('mobile-invoice-summary-modal')).not.toBeInTheDocument();

      // Tap card
      fireEvent.click(cardTitle);

      // MobileInvoiceSummaryModal opens
      const modal = screen.getByTestId('mobile-invoice-summary-modal');
      expect(modal).toBeInTheDocument();
      expect(within(modal).getByText('Anh Tuấn VLXD')).toBeInTheDocument();
      expect(within(modal).getByTestId('mobile-invoice-share-pdf-btn')).toBeInTheDocument();

      // Inline card does NOT render inline accordion heading "Chi tiết món"
      expect(screen.queryByText(/Chi tiết món \(1\)/i)).not.toBeInTheDocument();
    });
  });

  describe('6. iOS Touch Targets (>= 44px) & In-Progress Tab Close Confirmation', () => {
    it('MobileLineItemCard stepper buttons and delete button have at least 44x44px touch targets', () => {
      const mockItem = {
        id: 'item-touch-1',
        name: 'Gạch men Catalan',
        code: 'SP-CATALAN',
        quantity: 2,
        price: 180000,
        unit: 'hộp'
      };

      render(
        <MobileLineItemCard
          item={mockItem as any}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onNoteChange={vi.fn()}
          onRemove={vi.fn()}
          
          onPricingChange={vi.fn()}
        />
      );

      const minusBtn = screen.getByLabelText('Giảm số lượng');
      const plusBtn = screen.getByLabelText('Tăng số lượng');
      const deleteBtn = screen.getByLabelText('Xóa món');

      expect(minusBtn.className).toContain('min-w-[44px]');
      expect(minusBtn.className).toContain('min-h-[44px]');
      expect(plusBtn.className).toContain('min-w-[44px]');
      expect(plusBtn.className).toContain('min-h-[44px]');
      expect(deleteBtn.className).toContain('min-w-[44px]');
      expect(deleteBtn.className).toContain('min-h-[44px]');
    });

    it('MobileTopBar dropdown close button has >= 44x44px touch target and prompts confirmation when tab has items', () => {
      const onCloseTab = vi.fn();
      const tabs = [
        { id: 'tab-in-progress', label: 'Hóa đơn 1', kind: 'sales' as const, hasItems: true }
      ];

      render(
        <MobileTopBar
          tabs={tabs}
          activeTabId="tab-in-progress"
          activeItemCount={3}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={onCloseTab}
        />
      );

      // Open tab dropdown
      const trigger = screen.getByText('Hóa đơn 1').closest('button')!;
      fireEvent.click(trigger);

      // Verify close button size >= 44px
      const closeBtn = screen.getByTestId('mobile-dropdown-close-tab-in-progress');
      expect(closeBtn.className).toContain('min-w-[44px]');
      expect(closeBtn.className).toContain('min-h-[44px]');

      // Click close button on in-progress tab
      fireEvent.click(closeBtn);

      // Confirmation modal should appear before closing
      expect(screen.getByTestId('mobile-confirm-close-tab-modal')).toBeInTheDocument();
      expect(screen.getByText(/Đơn hàng đang có sản phẩm chưa thanh toán/i)).toBeInTheDocument();
      expect(onCloseTab).not.toHaveBeenCalled();

      // Confirm close
      const confirmBtn = screen.getByTestId('mobile-confirm-close-tab-btn');
      fireEvent.click(confirmBtn);

      // Now onCloseTab is called
      expect(onCloseTab).toHaveBeenCalledWith('tab-in-progress');
      expect(screen.queryByTestId('mobile-confirm-close-tab-modal')).not.toBeInTheDocument();
    });
  });
});
