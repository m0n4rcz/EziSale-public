import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StaffPage } from '../pages/StaffPage';
import { PrintTemplatesPage } from '../pages/PrintTemplatesPage';
import { InventoryCheckSheetPage } from '../pages/InventoryCheckSheetPage';
import type { StaffMember, Product } from '../types/sales';

const baseNavHandlers = {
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

const mockStaff: StaffMember[] = [
  { id: 'st-1', code: 'NV001', name: 'Nguyễn Văn An', phone: '0901234567', department: 'Bán hàng', status: 'active' },
  { id: 'st-2', code: 'NV002', name: 'Trần Thị Bình', phone: '0907654321', department: 'Kho', status: 'active' },
  { id: 'st-3', code: 'NV003', name: 'Lê Hoàng Cường', phone: '0912345678', department: 'Kế toán', status: 'inactive' }
];

const mockProducts: Product[] = [
  { id: 'p-1', code: 'SP001', name: 'Sơn Dulux Trong Nhà', unit: 'Thùng', basePrice: 550000, stockOnHand: 25, active: true, productType: 'goods', category: 'Sơn' },
  { id: 'p-2', code: 'SP002', name: 'Xi măng Hà Tiên', unit: 'Bao', basePrice: 95000, stockOnHand: 120, active: true, productType: 'goods', category: 'Xi măng' }
];

describe('Management Remaining Pages Layout & POS Language Unification', () => {
  it('StaffPage renders single PosSidebar and staff management table', () => {
    const { container } = render(
      <StaffPage
        staff={mockStaff}
        onCreateStaff={vi.fn()}
        onUpdateStaff={vi.fn()}
        {...baseNavHandlers}
      />
    );

    // Verify root sales shell
    expect(container.querySelector('.sales-shell')).toBeInTheDocument();

    // Verify single PosSidebar with Bán hàng item
    expect(screen.getByRole('button', { name: /bán hàng/i })).toBeInTheDocument();

    // Verify page title
    expect(screen.getByText('Quản lý Nhân viên')).toBeInTheDocument();

    // Verify staff data rendered
    expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();
    expect(screen.getByText('Trần Thị Bình')).toBeInTheDocument();

    // Verify no legacy AdminTopNav is rendered
    expect(container.querySelector('.admin-top-nav')).not.toBeInTheDocument();
  });

  it('PrintTemplatesPage renders PosSidebar, preview viewport and zoom controls', () => {
    const { container } = render(
      <PrintTemplatesPage
        {...baseNavHandlers}
      />
    );

    expect(container.querySelector('.sales-shell')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^bán hàng$/i })).toBeInTheDocument();
    expect(screen.getByText('Thiết lập mẫu in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /lưu mẫu in/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /in thử/i })).toBeInTheDocument();
    expect(screen.getByTitle('Khổ ngang tối ưu (65%)')).toBeInTheDocument();
  });

  it('InventoryCheckSheetPage renders PosSidebar and check sheet controls', () => {
    const { container } = render(
      <InventoryCheckSheetPage
        products={mockProducts}
        activeCheck={null}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={vi.fn()}
        onCompleteInventoryCheck={vi.fn()}
        onBackToInventoryAuditPage={vi.fn()}
        {...baseNavHandlers}
      />
    );

    expect(container.querySelector('.sales-shell')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /bán hàng/i })).toBeInTheDocument();

    expect(screen.getByPlaceholderText(/tìm hàng hóa theo mã hoặc tên/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /bắt đầu kiểm kho/i })).toBeInTheDocument();
  });
});
