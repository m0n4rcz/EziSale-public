import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MobileDrawer } from '../components/mobile/MobileDrawer';
import { DashboardPage } from '../pages/DashboardPage';
import { InventoryPage } from '../pages/InventoryPage';
import { CashbookPage } from '../pages/CashbookPage';
import { ReturnPage } from '../pages/ReturnPage';
import { ToastContainer } from '../components/common/ToastContainer';
import { NotificationBanner } from '../components/common/NotificationBanner';

function mockMobileViewport(isMobile: boolean) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: isMobile ? 390 : 1440
  });
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isMobile ? query.includes('max-width') : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  });
}

function createNavHandlers(onBackToPos = vi.fn()) {
  return {
    onBackToPos,
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onOpenCashbookPage: vi.fn()
  };
}

afterEach(() => {
  mockMobileViewport(false);
});

describe('Mobile Redesign Regression Suite', () => {
  it('1. MobileDrawer removes footer-duplicated items and keeps only POS + extended management + Logout', () => {
    render(
      <MobileDrawer
        isOpen={true}
        onClose={vi.fn()}
        currentStore={{ code: 'CS01', name: 'Chi nhánh Trung tâm' }}
        staffName="Quản trị viên"
        onBackToPos={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenOrderInvoicesPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenReportsPage={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenCashbookPage={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Essential non-redundant items MUST exist
    expect(screen.getByTestId('mobile-drawer-pos-btn')).toBeTruthy();
    expect(screen.getByTestId('mobile-drawer-reports-btn')).toBeTruthy();
    expect(screen.getByTestId('mobile-drawer-inventory-btn')).toBeTruthy();
    expect(screen.getByTestId('mobile-drawer-cashbook-btn')).toBeTruthy();
    expect(screen.getByTestId('mobile-drawer-logout-btn')).toBeTruthy();

    // Footer-duplicated items MUST NOT appear in drawer
    expect(screen.queryByText(/Trả hàng & Đổi hàng/i)).toBeNull();
    expect(screen.queryByText(/Hóa đơn bán hàng/i)).toBeNull();
    expect(screen.queryByText(/Lập phiếu thu/i)).toBeNull();
    expect(screen.queryByText(/Khách hàng & Công nợ/i)).toBeNull();
  });

  it('2. Mobile Báo cáo cuối ngày (DashboardPage) renders native mobile view with working back-to-POS button', () => {
    mockMobileViewport(true);
    const onBackToPos = vi.fn();

    render(
      <DashboardPage
        {...createNavHandlers(onBackToPos)}
        summary={{
          revenue: 4500000,
          invoiceCount: 12,
          newCustomerCount: 2,
          returnTotal: 200000,
          recentRevenue: [],
          topProducts: [{ code: 'SP001', name: 'Gạch lát nền 60x60', quantity: 25 }]
        }}
        products={[]}
        customers={[]}
      />
    );

    expect(screen.getByTestId('mobile-dashboard-page')).toBeTruthy();
    const backBtn = screen.getByTestId('mobile-dashboard-back-btn');
    fireEvent.click(backBtn);
    expect(onBackToPos).toHaveBeenCalledTimes(1);

    // Essential product name rendered without SKU clutter
    expect(screen.getByText('Gạch lát nền 60x60')).toBeTruthy();
    expect(screen.queryByText('SP001')).toBeNull();
  });

  it('3. Mobile Hàng hóa (InventoryPage) renders native single-column cards without SKU clutter and has back-to-POS button', () => {
    mockMobileViewport(true);
    const onBackToPos = vi.fn();

    render(
      <InventoryPage
        {...createNavHandlers(onBackToPos)}
        products={[
          {
            id: 'p1',
            code: 'SP99999',
            name: 'Xi măng Hà Tiên PCB40',
            unit: 'Bao',
            category: 'Vật liệu thô',
            basePrice: 92000,
            stockOnHand: -3
          } as any
        ]}
        onCreateProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
      />
    );

    expect(screen.getByTestId('mobile-inventory-page')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mobile-inventory-back-btn'));
    expect(onBackToPos).toHaveBeenCalledTimes(1);

    expect(screen.getByText('Xi măng Hà Tiên PCB40')).toBeTruthy();
    expect(screen.getByText('Tồn: -3')).toBeTruthy();
    expect(screen.queryByText('SP99999')).toBeNull();
  });

  it('4. Mobile Sổ quỹ (CashbookPage) renders native treasury cards with back-to-POS button and no voucher code table', () => {
    mockMobileViewport(true);
    const onBackToPos = vi.fn();

    render(
      <CashbookPage
        {...createNavHandlers(onBackToPos)}
        entries={[
          {
            id: 'cb1',
            code: 'PT000123',
            partnerName: 'Anh Tuấn Xây Dựng',
            category: 'Thu nợ khách hàng',
            type: 'receipt',
            amount: 1500000,
            balance: 1500000,
            paymentMethod: 'Chuyển khoản',
            createdAt: '2026-11-27T08:30:00.000Z'
          }
        ]}
        customers={[]}
        onReceivePayment={vi.fn()}
        onCreateManualEntry={vi.fn()}
      />
    );

    expect(screen.getByTestId('mobile-cashbook-page')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mobile-cashbook-back-btn'));
    expect(onBackToPos).toHaveBeenCalledTimes(1);

    expect(screen.getByText('Anh Tuấn Xây Dựng')).toBeTruthy();
    expect(screen.queryByText('PT000123')).toBeNull();
  });

  it('5. ToastContainer and NotificationBanner use compact mobile spacing and safe margins', () => {
    const { container } = render(
      <>
        <ToastContainer
          toasts={[{ id: 't1', type: 'success', message: 'Đã lưu hóa đơn thành công.', createdAt: Date.now() }]}
          onDismiss={vi.fn()}
        />
        <NotificationBanner
          notification={{
            id: 'n1',
            title: 'Cập nhật giá',
            content: 'Giá xi măng tăng 2.000đ từ hôm nay.',
            priority: 'important',
            target_store: 'all',
            sender_name: 'Ban Quản Trị',
            sender_role: 'owner',
            created_at: '2026-11-27T08:00:00.000Z',
            is_read: false,
            is_acknowledged: false
          } as any}
          onDismiss={vi.fn()}
        />
      </>
    );

    const toastWrapper = screen.getByLabelText('Thông báo');
    expect(toastWrapper.className).toContain('max-w-[340px]');
    expect(toastWrapper.className).toContain('inset-x-4');

    const banner = screen.getByTestId('important-notification-banner');
    expect(banner.className).toContain('mx-3.5');
    expect(banner.className).toContain('rounded-[14px]');
    expect(container.querySelector('.border-l-\\[4\\.5px\\]')).toBeNull();
  });

  it('6. Mobile ReturnPage inherits POS Sales card UX (no SKU, click price -> pricing menu, click pencil -> note) and separates Return vs Exchange zones', () => {
    mockMobileViewport(true);
    const onNoteChange = vi.fn();

    render(
      <ReturnPage
        tabs={[{ id: 'ret-1', label: 'Trả hàng 1', kind: 'return' }]}
        activeTabId="ret-1"
        menuOpen={false}
        customer={{
          id: 'c1',
          code: 'KH01',
          name: 'Anh Minh',
          phone: '0909123456',
          debt: 0,
          creator: 'admin',
          createdAt: '2026-11-27T08:00:00.000Z'
        }}
        customers={[]}
        products={[]}
        items={[
          {
            id: 'ret-item-1',
            index: 1,
            code: 'SP_RET_999',
            name: 'Gạch ốp tường 30x60',
            unit: 'Hộp',
            quantity: 2,
            originQuantity: 5,
            price: 150000,
            basePrice: 150000,
            total: 300000,
            lineKind: 'return'
          },
          {
            id: 'ex-item-2',
            index: 2,
            code: 'SP_EX_888',
            name: 'Keo dán gạch Weber',
            unit: 'Bao',
            quantity: 1,
            price: 210000,
            basePrice: 210000,
            total: 210000,
            lineKind: 'exchange'
          }
        ]}
        totals={{
          lineCount: 2,
          totalQuantity: 3,
          grossTotal: 300000,
          returnValue: 300000,
          exchangeValue: 210000,
          discountTotal: 0,
          feeTotal: 0,
          netTotal: 90000,
          paidAmount: 90000,
          remainingAmount: 0,
          returnBalance: 90000
        }}
        status="draft"
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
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
        onNoteChange={onNoteChange}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
      />
    );

    // Distinct visual zones
    const returnZone = screen.getByTestId('mobile-return-zone');
    const exchangeZone = screen.getByTestId('mobile-exchange-zone');
    expect(returnZone.className).toContain('bg-[#FFF5F5]');
    expect(exchangeZone.className).toContain('bg-[#F2F7FF]');
    expect(screen.getByText('Hàng khách trả')).toBeTruthy();
    expect(screen.getByText('Hàng khách đổi')).toBeTruthy();

    // No SKU clutter and no literal "Sửa giá" or "Ghi chú" action buttons on cards
    expect(screen.queryByText('SP_RET_999')).toBeNull();
    expect(screen.queryByText('SP_EX_888')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sửa giá$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ghi chú$/i })).toBeNull();

    // Purchased quantity hint still shown under return stepper
    expect(screen.getByTestId('return-purchased-quantity').textContent).toContain('/5');

    // Click price -> opens inline pricing & discount accordion
    fireEvent.click(screen.getByTestId('mobile-return-price-trigger-ret-item-1'));
    expect(screen.getByTestId('mobile-return-pricing-panel-ret-item-1')).toBeTruthy();

    // Click pencil icon -> opens inline note input
    fireEvent.click(screen.getByTestId('mobile-return-note-trigger-ex-item-2'));
    const noteInput = screen.getByTestId('mobile-return-note-input-ex-item-2');
    fireEvent.change(noteInput, { target: { value: 'Đổi sang loại màu trắng' } });
    expect(onNoteChange).toHaveBeenCalledWith('ex-item-2', 'Đổi sang loại màu trắng');
  });
});
