import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrderNote } from '../components/sales/OrderNote';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { OrdersPage } from '../pages/OrdersPage';
import { SuppliersPage } from '../pages/SuppliersPage';
import { InventoryAuditPage } from '../pages/InventoryAuditPage';
import { InventoryCheckSheetPage } from '../pages/InventoryCheckSheetPage';

const navigation = {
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

const customer = { id: 'customer-p2', code: 'KH-P2', name: 'Khách P2', debt: 0, creator: 'Test', createdAt: '2026-09-17' };
const product = { id: 'product-p2', code: 'SP-P2', name: 'Hàng P2', unit: 'cái', basePrice: 100000, category: 'Test', stockOnHand: 10 };

function order(status, id) {
  return {
    id,
    code: `DH-${id}`,
    status,
    customer,
    items: [{ id: `line-${id}`, index: 1, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }],
    paidAmount: 0,
    paymentMethod: 'cash',
    createdAt: '2026-09-17T00:00:00.000Z'
  };
}

describe('P2 workflow and UI regressions', () => {
  it('makes the POS order note controlled and persistable by its parent', () => {
    const onChange = vi.fn();
    render(<OrderNote value="Giao buổi sáng" onChange={onChange} />);
    const input = screen.getByPlaceholderText('Ghi chú đơn hàng');
    expect(input).toHaveValue('Giao buổi sáng');
    fireEvent.change(input, { target: { value: 'Gọi trước khi giao' } });
    expect(onChange).toHaveBeenCalledWith('Gọi trước khi giao');
  });

  it('saves editable customer invoice information', async () => {
    const onUpdateCustomer = vi.fn().mockResolvedValue(undefined);
    render(<CustomerDetailsModal customer={customer} onClose={vi.fn()} onUpdateCustomer={onUpdateCustomer} />);

    fireEvent.click(screen.getByRole('button', { name: 'Thông tin xuất hóa đơn' }));
    fireEvent.change(screen.getByLabelText('Mã số thuế'), { target: { value: '0311111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(onUpdateCustomer).toHaveBeenCalledWith(customer.id, expect.objectContaining({ taxCode: '0311111111' })));
  });

  it('shows explicit draft order actions and hides mutations for completed orders', () => {
    render(<OrdersPage
      {...navigation}
      orders={[order('draft', 'draft'), order('completed', 'completed')]}
      customers={[customer]}
      products={[product]}
      onCreateOrder={vi.fn()}
      onPatchOrder={vi.fn()}
      onCompleteOrder={vi.fn()}
      onCancelOrder={vi.fn()}
      onConvertToInvoice={vi.fn()}
      onPrintOrder={vi.fn()}
    />);

    fireEvent.click(screen.getByText('DH-draft'));
    expect(screen.getByRole('button', { name: 'Hoàn thành & trừ tồn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo hóa đơn nháp' })).toBeInTheDocument();

    fireEvent.click(screen.getByText('DH-completed'));
    expect(screen.queryByRole('button', { name: 'Hoàn thành & trừ tồn' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo hóa đơn nháp' })).not.toBeInTheDocument();
    expect(screen.getByText(/đã hoàn thành và tác động tồn kho/i)).toBeInTheDocument();
  });

  it('blocks direct completion for an underpaid guest order and directs the user to a draft invoice', () => {
    const guestOrder = {
      ...order('draft', 'guest-underpaid'),
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách lẻ', debt: 0 },
      paidAmount: 20000
    };
    render(<OrdersPage
      {...navigation}
      orders={[guestOrder]}
      customers={[guestOrder.customer]}
      products={[product]}
      onCreateOrder={vi.fn()}
      onPatchOrder={vi.fn()}
      onCompleteOrder={vi.fn()}
      onCancelOrder={vi.fn()}
      onConvertToInvoice={vi.fn()}
      onPrintOrder={vi.fn()}
    />);

    fireEvent.click(screen.getByText('DH-guest-underpaid'));
    expect(screen.getByRole('button', { name: 'Hoàn thành & trừ tồn' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo hóa đơn nháp' })).toBeEnabled();
    expect(screen.getByText(/khách lẻ còn thiếu 80\.000/i)).toBeInTheDocument();
  });

  it('renders supplier purchase totals and toggles a real active state', async () => {
    const supplier = { id: 'supplier-p2', code: 'NCC-P2', name: 'NCC P2', debt: 50000, totalPurchases: 300000, active: true };
    const onUpdateSupplier = vi.fn().mockResolvedValue(undefined);
    render(<SuppliersPage
      {...navigation}
      suppliers={[supplier]}
      onCreateSupplier={vi.fn()}
      onUpdateSupplier={onUpdateSupplier}
      onDeleteSupplier={vi.fn()}
      onCreateSupplierPayment={vi.fn()}
    />);

    expect(screen.getAllByText(/300\.000/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('NCC-P2'));
    fireEvent.click(screen.getByRole('button', { name: 'Ngừng hoạt động' }));
    await waitFor(() => expect(onUpdateSupplier).toHaveBeenCalledWith('supplier-p2', { active: false }));
  });

  it('connects inventory-check export and note editing to real actions', async () => {
    const check = { id: 'check-p2', code: 'KHO_CHUNG', warehouseCode: 'KHO_CHUNG', status: 'draft', items: [], note: 'Ghi chú cũ' };
    const onPatchInventoryCheck = vi.fn().mockImplementation(async (_id, patch) => ({ ...check, ...patch }));
    const { unmount } = render(<InventoryAuditPage
      {...navigation}
      checks={[check]}
      warehouses={[]}
      onOpenInventoryCheckSheetPage={vi.fn()}
    />);
    const exportLink = screen.getByRole('link', { name: 'Xuất file' });
    expect(exportLink.getAttribute('href')).toContain('/api/export/table/inventory-checks');
    unmount();

    render(<InventoryCheckSheetPage
      {...navigation}
      products={[]}
      warehouses={[]}
      activeCheck={check}
      onCreateInventoryCheck={vi.fn()}
      onPatchInventoryCheck={onPatchInventoryCheck}
      onCompleteInventoryCheck={vi.fn()}
      onBackToInventoryAuditPage={vi.fn()}
    />);
    const note = screen.getByPlaceholderText('Ghi chú');
    fireEvent.change(note, { target: { value: 'Đã kiểm khu A' } });
    fireEvent.blur(note);
    await waitFor(() => expect(onPatchInventoryCheck).toHaveBeenCalledWith('check-p2', { note: 'Đã kiểm khu A' }));
  });
});
