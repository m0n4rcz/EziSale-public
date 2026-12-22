import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuppliersPage } from '../pages/SuppliersPage';
import { PurchaseOrdersPage } from '../pages/PurchaseOrdersPage';
import { PurchaseReturnsPage } from '../pages/PurchaseReturnsPage';
import type { PurchaseDocumentState, PurchaseReturnState, Supplier } from '../types/sales';

const mockNav = {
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
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn()
};

const mockSuppliers: Supplier[] = [
  {
    id: 'sup-1',
    code: 'NCC001',
    name: 'Công ty Panasonic',
    phone: '0901234567',
    debt: 1000000,
    totalPurchases: 5000000,
    active: true
  }
];

const mockPurchases: PurchaseDocumentState[] = [
  {
    id: 'pur-draft-1',
    code: 'NH000001',
    kind: 'purchase',
    supplier: mockSuppliers[0],
    items: [],
    status: 'draft',
    total: 0,
    paidAmount: 0,
    createdAt: new Date().toISOString()
  }
];

const mockReturns: PurchaseReturnState[] = [
  {
    id: 'ret-draft-1',
    code: 'THN000001',
    kind: 'purchase-return',
    supplier: mockSuppliers[0],
    supplierName: mockSuppliers[0].name,
    items: [],
    status: 'draft',
    total: 0,
    createdAt: new Date().toISOString()
  }
];

describe('Delete Drafts and Clean UI Tests', () => {
  it('1. No select checkboxes present in SuppliersPage, PurchaseOrdersPage, or PurchaseReturnsPage tables', () => {
    const { unmount: u1 } = render(
      <SuppliersPage
        {...mockNav}
        suppliers={mockSuppliers}
        onCreateSupplier={vi.fn()}
        onUpdateSupplier={vi.fn()}
        onDeleteSupplier={vi.fn()}
        onCreateSupplierPayment={vi.fn()}
      />
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    u1();

    const { unmount: u2 } = render(
      <PurchaseOrdersPage
        {...mockNav}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        onOpenPurchaseEntryPage={vi.fn()}
      />
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    u2();

    const { unmount: u3 } = render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={mockReturns}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        products={[]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={vi.fn()}
        onCompletePurchaseReturn={vi.fn()}
      />
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    u3();
  });

  it('2. PurchaseOrdersPage renders delete button for draft row and calls onDeletePurchaseDocument', async () => {
    const user = userEvent.setup();
    const handleDeletePurchase = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <PurchaseOrdersPage
        {...mockNav}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        onOpenPurchaseEntryPage={vi.fn()}
        onDeletePurchaseDocument={handleDeletePurchase}
      />
    );

    const deleteBtn = screen.getByTitle('Xóa phiếu tạm');
    expect(deleteBtn).toBeInTheDocument();
    await user.click(deleteBtn);

    expect(handleDeletePurchase).toHaveBeenCalledWith('pur-draft-1');
  });

  it('3. PurchaseReturnsPage renders delete button for draft row and calls onDeletePurchaseReturn', async () => {
    const user = userEvent.setup();
    const handleDeleteReturn = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={mockReturns}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        products={[]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={vi.fn()}
        onCompletePurchaseReturn={vi.fn()}
        onDeletePurchaseReturn={handleDeleteReturn}
      />
    );

    const deleteBtn = screen.getByTitle('Xóa phiếu tạm');
    expect(deleteBtn).toBeInTheDocument();
    await user.click(deleteBtn);

    expect(handleDeleteReturn).toHaveBeenCalledWith('ret-draft-1');
  });

  it('4. PurchaseReturnsPage workstation has only one back button (no redundant ✕ button next to Quay lại)', async () => {
    const user = userEvent.setup();

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={mockReturns}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        products={[]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={vi.fn()}
        onCompletePurchaseReturn={vi.fn()}
      />
    );

    // Open detail modal by clicking the draft row
    await user.click(screen.getByText('THN000001'));

    // In detail modal, click Chỉnh sửa to enter return workstation
    const editBtn = screen.getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();
    await user.click(editBtn);

    // Check header buttons: should have Quay lại button
    const backBtn = screen.getByRole('button', { name: 'Quay lại' });
    expect(backBtn).toBeInTheDocument();

    // Should NOT have a standalone ✕ button in the header
    expect(screen.queryByRole('button', { name: '✕' })).not.toBeInTheDocument();
  });
});
