import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { SalesPage } from '../pages/SalesPage';
import { ReturnPage } from '../pages/ReturnPage';
import type { Customer, PosDocumentTotals } from '../types/sales';

describe('InvoiceCreationAndReadOnlyTabIsolationRegression', () => {
  const mockCustomer: Customer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Khách hàng A',
    debt: 0,
    active: true,
    creator: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const mockTotals: PosDocumentTotals = {
    lineCount: 0,
    totalQuantity: 0,
    grossTotal: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 0,
    receivedAmount: 0,
    paidAmount: 0,
    changeAmount: 0,
    remainingAmount: 0
  };

  const sampleNavHandlers = {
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

  it('1. Button "+" in SalesPage is a direct plus button without "Thêm tab" text or dropdown, directly calling onAddTab', () => {
    const handleAddTab = vi.fn();
    const props: any = {
      tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: 'tab-1',
      customer: mockCustomer,
      customers: [mockCustomer],
      products: [],
      items: [],
      totals: mockTotals,
      status: 'draft',
      paymentMethod: 'cash',
      onAddTab: handleAddTab,
      onCloseTab: vi.fn(),
      onSelectTab: vi.fn(),
      ...sampleNavHandlers
    };

    render(<SalesPage {...props} />);

    // There should NOT be any button with visible text "Thêm tab"
    expect(screen.queryByText('Thêm tab')).toBeNull();

    // The add button with title / aria-label "Tạo hóa đơn mới" exists and clicking it calls onAddTab
    const plusBtn = screen.getByRole('button', { name: /tạo hóa đơn mới/i });
    expect(plusBtn).toBeInTheDocument();
    fireEvent.click(plusBtn);
    expect(handleAddTab).toHaveBeenCalledTimes(1);
  });

  it('2. Button "+" in ReturnPage directly calls onAddSalesTab to create new sales invoice', () => {
    const handleAddSalesTab = vi.fn();
    const props: any = {
      tabs: [
        { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'ret-1', label: 'Trả hàng 1', kind: 'return' }
      ],
      activeTabId: 'ret-1',
      customer: mockCustomer,
      customers: [mockCustomer],
      products: [],
      items: [],
      totals: mockTotals,
      status: 'draft',
      paymentMethod: 'cash',
      onAddTab: vi.fn(),
      onAddSalesTab: handleAddSalesTab,
      onCloseTab: vi.fn(),
      onSelectTab: vi.fn(),
      onOpenReturnInvoiceModal: vi.fn(),
      ...sampleNavHandlers
    };

    render(<ReturnPage {...props} />);

    // No visible "Thêm tab" dropdown text
    expect(screen.queryByText('Thêm tab')).toBeNull();

    // Clicking "+" calls onAddSalesTab
    const plusBtn = screen.getByRole('button', { name: /tạo hóa đơn mới/i });
    expect(plusBtn).toBeInTheDocument();
    fireEvent.click(plusBtn);
    expect(handleAddSalesTab).toHaveBeenCalledTimes(1);
  });

  it('3. Read-Only status is isolated strictly per tab and does not leak to other tabs', () => {
    const props: any = {
      tabs: [
        { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales', isReadOnly: false },
        { id: 'view-inv-101', label: 'Xem HD000101', kind: 'sales', isReadOnly: true },
        { id: 'tab-2', label: 'Hóa đơn 2', kind: 'sales', isReadOnly: false }
      ],
      activeTabId: 'view-inv-101',
      isReadOnly: true,
      customer: mockCustomer,
      customers: [mockCustomer],
      products: [],
      items: [],
      totals: mockTotals,
      status: 'completed',
      paymentMethod: 'cash',
      onAddTab: vi.fn(),
      onCloseTab: vi.fn(),
      onSelectTab: vi.fn(),
      ...sampleNavHandlers
    };

    render(<SalesPage {...props} />);

    // "Chỉ xem" badge should appear ONLY ONCE (for view-inv-101), NOT 3 times
    const readOnlyBadges = screen.getAllByText('Chỉ xem');
    expect(readOnlyBadges).toHaveLength(1);

    // The active document in view mode is read-only
    expect(screen.getByPlaceholderText('Hóa đơn chỉ xem')).toBeInTheDocument();
  });

  it('4. Switching active tab back to an editable draft tab keeps it editable with no "Chỉ xem" badge', () => {
    const props: any = {
      tabs: [
        { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales', isReadOnly: false },
        { id: 'view-inv-101', label: 'Xem HD000101', kind: 'sales', isReadOnly: true }
      ],
      activeTabId: 'tab-1',
      isReadOnly: false,
      customer: mockCustomer,
      customers: [mockCustomer],
      products: [],
      items: [],
      totals: mockTotals,
      status: 'draft',
      paymentMethod: 'cash',
      onAddTab: vi.fn(),
      onCloseTab: vi.fn(),
      onSelectTab: vi.fn(),
      ...sampleNavHandlers
    };

    render(<SalesPage {...props} />);

    // Exactly 1 "Chỉ xem" badge for the inactive view-inv-101 tab
    expect(screen.getAllByText('Chỉ xem')).toHaveLength(1);

    // The active tab is editable: placeholder is 'Tìm hàng hóa (F3)', NOT 'Hóa đơn chỉ xem'
    expect(screen.getByPlaceholderText('Tìm hàng hóa (F3)')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Hóa đơn chỉ xem')).toBeNull();
  });
});
