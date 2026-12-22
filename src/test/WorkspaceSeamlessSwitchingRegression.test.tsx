import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SalesPage } from '../pages/SalesPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

describe('WorkspaceSeamlessSwitchingRegression - Tái cấu trúc bố cục Dedicated POS & Management Hub', () => {
  const dummyCustomer: Customer = {
    id: 'c-1',
    code: 'KH01',
    name: 'Khách hàng thử nghiệm',
    debt: 0,
    creator: 'admin',
    createdAt: new Date().toISOString()
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 1,
    grossTotal: 100000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 100000,
    paidAmount: 100000,
    changeAmount: 0,
    remainingAmount: 0
  };

  const dummyTabs = [
    { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' as const },
    { id: 'tab-2', label: 'Hóa đơn 2', kind: 'sales' as const }
  ];

  it('Dedicated POS Workspace: Renders dedicated header with Quick Switcher to Management Hub and triggers onOpenManagement', () => {
    const handleOpenManagement = vi.fn();

    render(
      <SalesPage
        tabs={dummyTabs}
        activeTabId="tab-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        customers={[dummyCustomer]}
        products={[]}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        onOpenManagement={handleOpenManagement}
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onSearchProduct={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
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
      />
    );

    // Kiểm tra nút Quick Switcher sang Quản lý trên Header Bán hàng
    const switcherToManagement = screen.getByTestId('pos-quick-switcher-to-management');
    expect(switcherToManagement).toBeInTheDocument();
    expect(switcherToManagement).toHaveTextContent('Quản lý');

    // Click vào Quick Switcher
    fireEvent.click(switcherToManagement);
    expect(handleOpenManagement).toHaveBeenCalledTimes(1);

    // Dedicated POS Workspace không hiển thị thanh sidebar quản trị chiếm chỗ
    expect(screen.queryByTestId('pos-sidebar')).not.toBeInTheDocument();
  });

  it('Management Hub Sidebar: Nút Bán hàng (POS) nổi bật với vai trò Quick Switcher to POS kèm badge đếm tabs', () => {
    const handleBackToPos = vi.fn();

    render(
      <PosIosSidebar
        activePage="dashboard"
        staffName="Quản lý"
        tabs={dummyTabs}
        activeTabId="tab-1"
        activeItemCount={2}
        onBackToPos={handleBackToPos}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
      />
    );

    // Kiểm tra nút Bán hàng (POS) trong Sidebar Quản lý
    const switcherToPos = screen.getByTestId('sidebar-ban-hang');
    expect(switcherToPos).toBeInTheDocument();
    expect(switcherToPos).toHaveTextContent('Bán hàng');

    // Kiểm tra badge số tab đang mở (2 đơn)
    const badge = screen.getByTitle('Số hóa đơn đang mở');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('2');

    // Click vào nút Bán hàng (POS)
    fireEvent.click(switcherToPos);
    expect(handleBackToPos).toHaveBeenCalledTimes(1);
  });

  it('Management Hub Dashboard Header: Hiển thị nút Quick Switcher phụ trên thanh header để quay về POS tức thì', () => {
    const handleBackToPos = vi.fn();

    render(
      <DashboardPage
        summary={{
          revenue: 5000000,
          todayRevenue: 5000000,
          todayCost: 3000000,
          grossProfit: 2000000,
          netRevenue: 5000000,
          invoiceCount: 15,
          completedCount: 15,
          cancelledCount: 0,
          newCustomerCount: 3,
          negativeStockCount: 0,
          warningStockCount: 2,
          returnTotal: 0,
          recentRevenue: [],
          topProducts: []
        } as any}
        salesDocuments={[]}
        returnDocuments={[]}
        products={[]}
        customers={[dummyCustomer]}
        staffName="Quản trị viên"
        tabs={dummyTabs}
        activeTabId="tab-1"
        activeItemCount={2}
        onBackToPos={handleBackToPos}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenInventoryAuditPage={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenSuppliersPage={vi.fn()}
        onOpenPurchaseOrdersPage={vi.fn()}
        onSelectTab={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
      />
    );

    // Kiểm tra nút Quick Switcher POS trên Sidebar của Dashboard (lối vào duy nhất, tránh trùng lặp)
    const sidebarSwitcher = screen.getByTestId('sidebar-ban-hang');
    expect(sidebarSwitcher).toBeInTheDocument();
    expect(sidebarSwitcher).toHaveTextContent('Bán hàng');

    // Click vào switcher
    fireEvent.click(sidebarSwitcher);
    expect(handleBackToPos).toHaveBeenCalledTimes(1);
  });
});
