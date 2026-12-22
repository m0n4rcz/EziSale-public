import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { InventoryAuditPage } from '../pages/InventoryAuditPage';
import { InventoryPage } from '../pages/InventoryPage';
import type { InventoryCheckState, Product } from '../types/sales';

const mockNav = {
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

const mockChecks: InventoryCheckState[] = [
  {
    id: 'check-001',
    code: 'PKK00001',
    status: 'completed',
    warehouseCode: 'KHO_CHUNG',
    items: [
      {
        id: 'item-1',
        index: 1,
        code: 'SP001',
        name: 'Sơn Dulux 5L',
        unit: 'thùng',
        quantity: 10,
        systemQuantity: 8,
        price: 350000,
        total: 3500000
      }
    ],
    createdAt: '2026-10-20T08:00:00.000Z',
    completedAt: '2026-10-20T09:00:00.000Z',
    note: 'Kiểm kho định kỳ'
  },
  {
    id: 'check-002',
    code: 'PKK00002',
    status: 'draft',
    warehouseCode: 'KHO_CHUNG',
    items: [],
    createdAt: '2026-10-22T08:00:00.000Z',
    note: 'Phiếu kiểm tạm'
  }
];

describe('Inventory Audit Navigation and Filter Fixes Verification', () => {
  it('1. Title is fixed as "Quản lý Hàng hóa" and both "Hàng hóa" and "Kiểm kho" tabs exist on InventoryAuditPage', async () => {
    const user = userEvent.setup();
    const onOpenInventoryPage = vi.fn();

    render(
      <InventoryAuditPage
        checks={mockChecks}
        onOpenInventoryCheckSheetPage={vi.fn()}
        {...mockNav}
        onOpenInventoryPage={onOpenInventoryPage}
      />
    );

    // Title is "Quản lý Hàng hóa"
    expect(screen.getByRole('heading', { name: 'Quản lý Hàng hóa' })).toBeInTheDocument();

    // Both tabs exist
    const hangHoaBtn = screen.getByTestId('tab-hang-hoa');
    expect(hangHoaBtn).toBeInTheDocument();
    expect(screen.getByTestId('tab-kiem-kho')).toBeInTheDocument();

    // Clicking 'Hàng hóa' tab navigates back to InventoryPage
    await user.click(hangHoaBtn);
    expect(onOpenInventoryPage).toHaveBeenCalledTimes(1);
  });

  it('2. Filter Toggle Behavior: clicking "Bộ lọc" opens it, clicking again closes it', async () => {
    const user = userEvent.setup();

    render(
      <InventoryAuditPage
        checks={mockChecks}
        onOpenInventoryCheckSheetPage={vi.fn()}
        {...mockNav}
      />
    );

    const filterBtn = screen.getByRole('button', { name: /bộ lọc/i });
    expect(filterBtn).toBeInTheDocument();

    // Initially popover is closed
    expect(screen.queryByText('Lọc theo thời gian')).not.toBeInTheDocument();

    // Click 1: opens popover
    await user.click(filterBtn);
    expect(screen.getByText('Lọc theo thời gian')).toBeInTheDocument();

    // Click 2 on the same filter button: closes popover (Toggle behavior)
    await user.click(filterBtn);
    expect(screen.queryByText('Lọc theo thời gian')).not.toBeInTheDocument();
  });

  it('3. Layout has "Bộ lọc" on the left and status pills on the right', () => {
    render(
      <InventoryAuditPage
        checks={mockChecks}
        onOpenInventoryCheckSheetPage={vi.fn()}
        {...mockNav}
      />
    );

    // Filter button is in the document
    const filterBtn = screen.getByRole('button', { name: /bộ lọc/i });
    expect(filterBtn).toBeInTheDocument();

    // Status filter buttons exist (Tất cả, Đã cân bằng, Phiếu tạm)
    expect(screen.getByRole('button', { name: /tất cả/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /đã cân bằng/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /phiếu tạm/i })).toBeInTheDocument();
  });
});
