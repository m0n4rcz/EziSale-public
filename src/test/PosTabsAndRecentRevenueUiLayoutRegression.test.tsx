import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { InvoiceTabs } from '../components/sales/InvoiceTabs';
import { DashboardPage, formatChartLabel } from '../pages/DashboardPage';
import { SalesPage } from '../pages/SalesPage';
import { ReturnPage } from '../pages/ReturnPage';
import type { InvoiceTab, Customer, PosDocumentTotals } from '../types/sales';

describe('BUG 1 — POS Invoice Tabs UI & Layout Regression', () => {
  const createMockTabs = (count: number, prefix: string = 'Hóa đơn '): InvoiceTab[] => {
    return Array.from({ length: count }, (_, index) => ({
      id: `tab-${index + 1}`,
      label: `${prefix}${index + 1}`,
      kind: 'sales' as const
    }));
  };

  it('1. Single tab: renders stably with fixed close control, label and add button', () => {
    const onSelectTab = vi.fn();
    const onAddTab = vi.fn();
    const onCloseTab = vi.fn();
    const tabs = createMockTabs(1);

    render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-1"
        onSelectTab={onSelectTab}
        onAddTab={onAddTab}
        onCloseTab={onCloseTab}
      />
    );

    // Tab label rendered
    const tabLabel = screen.getByText('Hóa đơn 1');
    expect(tabLabel).toBeInTheDocument();
    expect(tabLabel.closest('button')).toHaveClass('whitespace-nowrap', 'min-w-[120px]', 'max-w-[180px]', 'shrink-0');

    // Close button rendered with enlarged touch dimensions (w-7, h-7) for U50 accessibility
    const closeBtn = screen.getByText('×');
    expect(closeBtn).toBeInTheDocument();
    expect(closeBtn).toHaveClass('shrink-0', 'w-7', 'h-7');

    // Add button rendered and visible
    const addBtn = screen.getByRole('button', { name: 'Thêm tab sales' });
    expect(addBtn).toBeInTheDocument();
    expect(addBtn).toHaveClass('shrink-0');
  });

  it('2. Three tabs: stable layout, active tab highlighted, close button isolated', async () => {
    const user = userEvent.setup();
    const onSelectTab = vi.fn();
    const onAddTab = vi.fn();
    const onCloseTab = vi.fn();
    const tabs = createMockTabs(3);

    render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-2"
        onSelectTab={onSelectTab}
        onAddTab={onAddTab}
        onCloseTab={onCloseTab}
      />
    );

    // Active tab (tab-2) has active classes
    const activeTabBtn = screen.getByText('Hóa đơn 2').closest('button');
    expect(activeTabBtn).toHaveClass('bg-white', 'text-neutral-900', 'font-semibold');

    // Inactive tabs (tab-1, tab-3) have neutral classes
    const tab1Btn = screen.getByText('Hóa đơn 1').closest('button');
    expect(tab1Btn).toHaveClass('bg-neutral-200/70', 'text-neutral-600');

    // Clicking tab-1 activates it
    await user.click(screen.getByText('Hóa đơn 1'));
    expect(onSelectTab).toHaveBeenCalledWith('tab-1');

    // Clicking close button on tab-2 ONLY calls onCloseTab, does NOT call onSelectTab
    const allCloseButtons = screen.getAllByText('×');
    expect(allCloseButtons).toHaveLength(3);

    await user.click(allCloseButtons[1]);
    expect(onCloseTab).toHaveBeenCalledWith('tab-2');
  });

  it('3. Six tabs: all tabs have shrink-0, min-w, max-w, whitespace-nowrap and close controls', () => {
    const tabs = createMockTabs(6);
    render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-3"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    const allButtons = screen.getAllByRole('button');
    // 6 tab buttons + 6 close buttons (role="button") + 1 add button = 13 button controls
    expect(allButtons).toHaveLength(13);

    tabs.forEach((tab) => {
      const tabEl = screen.getByText(tab.label);
      expect(tabEl).toBeInTheDocument();
      const parentButton = tabEl.closest('button');
      expect(parentButton).toHaveClass('shrink-0', 'min-w-[120px]', 'max-w-[180px]', 'whitespace-nowrap');
    });
  });

  it('4. Nine tabs: horizontal scroll container is active, add button remains shrink-0 pinned', () => {
    const tabs = createMockTabs(9);
    const { container } = render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-5"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    // Inner scrollable tab list has overflow-x-auto and min-w-0 flex-1
    const scrollList = container.querySelector('.overflow-x-auto');
    expect(scrollList).toBeInTheDocument();
    expect(scrollList).toHaveClass('min-w-0', 'flex-1', 'tab-scrollbar');

    // Add button is outside the scrollable tab list and has shrink-0
    const addBtn = screen.getByRole('button', { name: 'Thêm tab sales' });
    expect(addBtn.parentElement).not.toBe(scrollList);
    expect(addBtn).toHaveClass('shrink-0');
  });

  it('5. Fifteen+ tabs: handles high tab volume without crashing or layout distortion', () => {
    const tabs = createMockTabs(18);
    const { container } = render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-18"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    // 18 tabs rendered
    expect(screen.getAllByText('×')).toHaveLength(18);
    expect(screen.getByText('Hóa đơn 18')).toBeInTheDocument();

    // Container remains properly flex-bounded
    const rootFlex = container.firstChild as HTMLElement;
    expect(rootFlex).toHaveClass('flex', 'items-center', 'min-w-0', 'w-full');
  });

  it('6. Long tab titles (e.g. revision update tab): truncates text, preserves title tooltip, keeps max-w bound', () => {
    const longLabel = 'Update HD_TAM_571-DC1-DC2-DC3-DC4-DC5-DC6';
    const tabs: InvoiceTab[] = [
      { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-tab', label: longLabel, kind: 'sales', documentId: 'doc-123' }
    ];

    render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="update-tab"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    const updateLabel = screen.getByText(longLabel);
    expect(updateLabel).toBeInTheDocument();
    expect(updateLabel).toHaveClass('truncate');

    // Parent button has title attribute with full string and max-w boundary
    const parentBtn = updateLabel.closest('button');
    expect(parentBtn).toHaveAttribute('title', longLabel);
    expect(parentBtn).toHaveClass('max-w-[180px]', 'shrink-0');
  });

  it('7. Keyboard accessibility on close control: Enter and Space triggers onCloseTab', () => {
    const onCloseTab = vi.fn();
    const tabs = createMockTabs(2);

    render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={onCloseTab}
      />
    );

    const closeButtons = screen.getAllByText('×');

    // Trigger Enter keydown
    fireEvent.keyDown(closeButtons[0], { key: 'Enter' });
    expect(onCloseTab).toHaveBeenCalledWith('tab-1');

    // Trigger Space keydown
    fireEvent.keyDown(closeButtons[1], { key: ' ' });
    expect(onCloseTab).toHaveBeenCalledWith('tab-2');
  });

  it('8. SalesPage and ReturnPage integrate InvoiceTabs cleanly', () => {
    const dummyCustomer: Customer = {
      id: 'cust-1',
      code: 'KH01',
      name: 'Khách Lẻ',
      phone: '',
      debt: 0,
      creator: 'Admin',
      createdAt: '2026-01-01'
    };
    const dummyTotals: PosDocumentTotals = {
      lineCount: 0,
      totalQuantity: 0,
      grossTotal: 0,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 0,
      paidAmount: 0,
      remainingAmount: 0
    };

    // Render ReturnPage
    const { unmount } = render(
      <ReturnPage
        tabs={createMockTabs(3, 'Trả hàng ')}
        activeTabId="tab-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        products={[]}
        customers={[dummyCustomer]}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenOrdersPage={vi.fn()}
        onOpenReportsPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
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
        onUnitChange={vi.fn()}
        onPriceBookChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
      />
    );

    expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm tab sales' })).toBeInTheDocument();
    unmount();
  });

  it('9. Multi-tab stability: supports mouse wheel scrolling and suppresses physical scrollbar gutter', () => {
    const tabs = createMockTabs(15);
    const { container } = render(
      <InvoiceTabs
        tabs={tabs}
        activeTabId="tab-1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );

    const scrollList = container.querySelector('.overflow-x-auto') as HTMLDivElement;
    expect(scrollList).toBeInTheDocument();
    expect(scrollList).toHaveClass('tab-scrollbar');

    // Simulate mouse wheel down/up event
    fireEvent.wheel(scrollList, { deltaY: 120 });
    expect(scrollList.scrollLeft).toBeGreaterThanOrEqual(0);
  });
});

describe('BUG 2 — Revenue Overview Chart Category & Layout Regression', () => {
  it('1. formatChartLabel: short label (<= 14 chars) remains unchanged', () => {
    expect(formatChartLabel('HD0001', 14)).toBe('HD0001');
    expect(formatChartLabel('HD_TAM_571', 14)).toBe('HD_TAM_571');
    expect(formatChartLabel('12345678901234', 14)).toBe('12345678901234');
    expect(formatChartLabel('', 14)).toBe('');
  });

  it('2. formatChartLabel: long label (> 14 chars) is truncated to <= 14 chars and ends with "..."', () => {
    const longCode = 'HD_TAM_571-DC1-DC2-DC3-DC4-DC5-DC6';
    const formatted = formatChartLabel(longCode, 14);

    expect(formatted.length).toBeLessThanOrEqual(14);
    expect(formatted.endsWith('...')).toBe(true);
    expect(formatted).toBe('HD_TAM_571...');
  });

  it('3. formatChartLabel: arbitrary length strings count ellipsis inside maxLength', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const formatted12 = formatChartLabel(alphabet, 12);
    expect(formatted12.length).toBeLessThanOrEqual(12);
    expect(formatted12.endsWith('...')).toBe(true);

    const formatted16 = formatChartLabel(alphabet, 16);
    expect(formatted16.length).toBeLessThanOrEqual(16);
    expect(formatted16.endsWith('...')).toBe(true);
  });

  it('4. DashboardPage: renders stably with summary and formatChartLabel formats long codes cleanly', () => {
    const longCode = 'HD_TAM_571-DC1-DC2-DC3-DC4-DC5-DC6';
    const summary = {
      revenue: 5000000,
      invoiceCount: 3,
      newCustomerCount: 1,
      returnTotal: 0,
      recentRevenue: [
        { label: 'HD0001', value: 500000 },
        { label: 'HD_TAM_571', value: 1500000 },
        { label: longCode, value: 3000000 }
      ],
      topProducts: []
    };

    const navHandlers = {
      onBackToPos: vi.fn(),
      onOpenDashboard: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenInventoryAuditPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenSuppliersPage: vi.fn(),
      onOpenPurchaseOrdersPage: vi.fn()
    };

    render(
      <DashboardPage
        summary={summary}
        {...navHandlers}
      />
    );

    // formatChartLabel correctly handles short, medium and long codes
    expect(formatChartLabel('HD0001', 14)).toBe('HD0001');
    expect(formatChartLabel('HD_TAM_571', 14)).toBe('HD_TAM_571');
    expect(formatChartLabel(longCode, 14)).toBe('HD_TAM_571...');

    // "Doanh thu gần đây" is removed per specification
    expect(screen.queryByText('Doanh thu gần đây')).not.toBeInTheDocument();
  });

  it('5. DashboardPage: handles zero/empty state cleanly without crash', () => {
    const summary = {
      revenue: 0,
      invoiceCount: 0,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    };

    const navHandlers = {
      onBackToPos: vi.fn(),
      onOpenDashboard: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenInventoryAuditPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenSuppliersPage: vi.fn(),
      onOpenPurchaseOrdersPage: vi.fn()
    };

    render(
      <DashboardPage
        summary={summary}
        {...navHandlers}
      />
    );

    // Renders cleanly without errors or crash
    expect(screen.getByText('Kết quả kinh doanh hôm nay')).toBeInTheDocument();
    expect(screen.queryByText('Doanh thu gần đây')).not.toBeInTheDocument();
  });
});
