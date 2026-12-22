import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { PurchaseReturnsPage } from '../pages/PurchaseReturnsPage';
import type { Supplier, PurchaseDocumentState, PurchaseReturnState } from '../types/sales';

const mockSuppliers: Supplier[] = [
  {
    id: 'NCC_PANA',
    code: 'NCC014',
    name: 'Công ty TNHH Điện Máy & Quạt Trần Panasonic',
    phone: '028 3999 8888',
    debt: 10000000,
    active: true
  },
  {
    id: 'NCC_SONHA',
    code: 'NCC002',
    name: 'Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà',
    phone: '028 3754 8888',
    debt: 5000000,
    active: true
  }
];

const mockPurchases: PurchaseDocumentState[] = [
  {
    id: 'pn-000014',
    code: 'PN00014',
    kind: 'purchase',
    status: 'completed',
    supplier: mockSuppliers[0],
    createdAt: '2026-10-26T14:00:00.000Z',
    items: [
      {
        id: 'item-fan-01',
        index: 1,
        code: 'SP000014',
        name: 'Quạt trần Panasonic F-60MZ2 5 cánh',
        unit: 'Cái',
        quantity: 10,
        price: 1200000,
        total: 12000000
      }
    ]
  }
];

const mockReturns: PurchaseReturnState[] = [
  {
    id: 'return-fan-01',
    code: 'THN000010',
    kind: 'purchase-return',
    status: 'draft',
    purchaseDocumentId: 'pn-000014',
    supplier: mockSuppliers[0],
    supplierId: 'NCC_PANA',
    supplierName: mockSuppliers[0].name,
    createdAt: '2026-10-26T14:34:00.000Z',
    items: [
      {
        id: 'ret-item-01',
        index: 1,
        code: 'SP000014',
        name: 'Quạt trần Panasonic F-60MZ2 5 cánh',
        unit: 'Cái',
        quantity: 0,
        originQuantity: 10,
        price: 1200000,
        total: 0
      }
    ]
  }
];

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
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn()
};

describe('Purchase Returns - 5 Quạt trần Panasonic Flow & Change Supplier Modal', () => {
  it('allows user to enter 5 ceiling fans and see real-time return value update', async () => {
    const user = userEvent.setup();
    const handlePatchReturn = vi.fn();
    const handleCompleteReturn = vi.fn();

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={mockReturns}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        products={[]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={handlePatchReturn}
        onCompletePurchaseReturn={handleCompleteReturn}
      />
    );

    // Click THN000010 row to open detail modal
    await user.click(screen.getByText('THN000010'));

    // Click "Chỉnh sửa" in modal to enter workstation
    await user.click(screen.getByRole('button', { name: /chỉnh sửa/i }));

    // Workstation opens with Panasonic and Quạt trần
    expect(screen.getByText('ĐỐI TÁC TRẢ HÀNG')).toBeInTheDocument();
    expect(screen.getAllByText(/Quạt trần Panasonic/i).length).toBeGreaterThan(0);
    expect(screen.getByText('/ 10 đã nhập')).toBeInTheDocument();

    // The quantity input starts at 0
    const qtyInput = screen.getByRole('spinbutton');
    expect(qtyInput).toHaveValue(0);

    // User types 5
    await user.clear(qtyInput);
    await user.type(qtyInput, '5');
    expect(qtyInput).toHaveValue(5);

    // Line total and GIÁ TRỊ HOÀN TRẢ should now show 6.000.000 ₫ (5 * 1.200.000)
    expect(screen.getAllByText('6.000.000 ₫').length).toBeGreaterThan(0);

    // User clicks "Hoàn thành" in the workstation
    const completeBtn = screen.getByRole('button', { name: /hoàn thành/i });
    await user.click(completeBtn);

    // handlePatchReturn should be called with items having quantity: 5
    expect(handlePatchReturn).toHaveBeenCalledWith(
      'return-fan-01',
      expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({ quantity: 5, total: 6000000 })
        ])
      })
    );
  });

  it('allows user to click Đổi NCC and opens SupplierSelectModal with supplier list', async () => {
    const user = userEvent.setup();
    const handlePatchReturn = vi.fn();

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={mockReturns}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        products={[]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={handlePatchReturn}
        onCompletePurchaseReturn={vi.fn()}
      />
    );

    // Open detail modal and click Chỉnh sửa to enter workstation
    await user.click(screen.getByText('THN000010'));
    await user.click(screen.getByRole('button', { name: /chỉnh sửa/i }));

    // Click "Đổi" button in supplier card
    const changeSupplierBtn = screen.getByRole('button', { name: 'Đổi' });
    await user.click(changeSupplierBtn);

    // SupplierSelectModal appears
    expect(screen.getByRole('heading', { name: 'Đổi nhà cung cấp' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Tìm theo tên, số điện thoại, mã NCC/i)).toBeInTheDocument();

    // Select Sơn Hà
    await user.click(screen.getByText('Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà'));

    // handlePatchReturn called with new supplierId
    expect(handlePatchReturn).toHaveBeenCalledWith('return-fan-01', { supplierId: 'NCC_SONHA' });
  });
});
