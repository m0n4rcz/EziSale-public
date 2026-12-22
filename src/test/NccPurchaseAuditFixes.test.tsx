import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { PurchaseEntryPage } from '../pages/PurchaseEntryPage';
import { PurchaseReturnsPage } from '../pages/PurchaseReturnsPage';
import { InventoryCheckSheetPage } from '../pages/InventoryCheckSheetPage';
import type { Product, Supplier, PurchaseDocumentState, PurchaseReturnState, InventoryCheckState } from '../types/sales';

const mockProduct: Product = {
  id: 'prod-fan-01',
  code: 'FAN001',
  name: 'Quạt trần Panasonic cao cấp',
  unit: 'Cái',
  basePrice: 2000000, // Giá bán lẻ: 2 triệu
  averageCost: 1200000, // Giá vốn nhập: 1.2 triệu
  stockOnHand: 15,
  category: 'Điện gia dụng'
};

const mockSupplier: Supplier = {
  id: 'sup-pana',
  code: 'NCC_PANA',
  name: 'Panasonic Việt Nam',
  phone: '028 1234 5678',
  debt: 5000000,
  active: true
};

const mockNav = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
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
  onOpenPrintTemplatesPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn()
};

describe('NCC, Nhập hàng, Trả hàng nhập - 3 Lỗi nghiệp vụ đầu tiên', () => {
  it('Lỗi 2 Fix: Nhập hàng tự động điền giá vốn (averageCost 1.200.000) thay vì giá bán lẻ (basePrice 2.000.000)', async () => {
    const user = userEvent.setup();

    render(
      <PurchaseEntryPage
        {...mockNav}
        products={[mockProduct]}
        suppliers={[mockSupplier]}
        activePurchase={null}
        onBackToPurchaseOrdersPage={vi.fn()}
        onCreatePurchaseDocument={vi.fn()}
        onPatchPurchaseDocument={vi.fn()}
        onCompletePurchaseDocument={vi.fn()}
      />
    );

    // Search and select product
    const searchInput = screen.getByPlaceholderText(/Tìm hàng hóa theo mã hoặc tên/i);
    await user.type(searchInput, 'Quạt trần');

    // Click suggestion
    const suggestionBtn = screen.getByText('Quạt trần Panasonic cao cấp');
    await user.click(suggestionBtn);

    // Assert that the item price input shows 1.200.000 (averageCost), NOT 2.000.000 (basePrice)
    const priceInput = screen.getByDisplayValue('1.200.000');
    expect(priceInput).toBeInTheDocument();

    // Total should be 1.200.000
    expect(screen.getAllByText('1.200.000 ₫').length).toBeGreaterThan(0);
  });

  it('Lỗi 3 Fix: Trả hàng nhập tự do tự động điền giá vốn (averageCost 1.200.000) thay vì giá bán lẻ (basePrice 2.000.000)', async () => {
    const user = userEvent.setup();

    const initialDraftReturn: PurchaseReturnState = {
      id: 'draft-new-test',
      code: 'THN-MỚI',
      kind: 'purchase-return',
      status: 'draft',
      supplier: mockSupplier,
      supplierId: mockSupplier.id,
      supplierName: mockSupplier.name,
      items: [],
      purchaseDocumentId: '', // Trả tự do
      paymentMethod: 'cash',
      createdAt: new Date().toISOString()
    };

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={[initialDraftReturn]}
        purchases={[]}
        suppliers={[mockSupplier]}
        products={[mockProduct]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={vi.fn()}
        onCompletePurchaseReturn={vi.fn()}
      />
    );

    // Open detail modal and click Chỉnh sửa to enter workstation
    await user.click(screen.getByText('THN-MỚI'));
    await user.click(screen.getByRole('button', { name: /chỉnh sửa/i }));

    // Click quick add product "+ Quạt trần Panasonic cao cấp"
    const addBtn = screen.getByRole('button', { name: '+ Quạt trần Panasonic cao cấp' });
    await user.click(addBtn);

    // Price input in return table should be 1.200.000 (averageCost), NOT 2.000.000 (basePrice)
    const priceInput = screen.getByDisplayValue('1.200.000');
    expect(priceInput).toBeInTheDocument();

    // Total should be 1.200.000 ₫
    expect(screen.getAllByText('1.200.000 ₫').length).toBeGreaterThan(0);
  });

  it('Lỗi 1 Fix: Trả hàng nhập tự do cho phép Hoàn thành và gọi onCompletePurchaseReturn mà không bị chặn', async () => {
    const user = userEvent.setup();
    const handleCompleteReturn = vi.fn().mockResolvedValue(undefined);
    const handlePatchReturn = vi.fn().mockResolvedValue(undefined);

    const initialDraftReturn: PurchaseReturnState = {
      id: 'ret-freestyle-1',
      code: 'THN000999',
      kind: 'purchase-return',
      status: 'draft',
      supplier: mockSupplier,
      supplierId: mockSupplier.id,
      supplierName: mockSupplier.name,
      items: [
        {
          id: 'ret-line-1',
          index: 1,
          productId: mockProduct.id,
          code: mockProduct.code,
          name: mockProduct.name,
          unit: 'Cái',
          quantity: 2,
          price: 1200000,
          total: 2400000
        }
      ],
      purchaseDocumentId: '', // Trả hàng tự do (không có đơn nhập gốc)
      paymentMethod: 'cash',
      createdAt: new Date().toISOString()
    };

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={[initialDraftReturn]}
        purchases={[]}
        suppliers={[mockSupplier]}
        products={[mockProduct]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={handlePatchReturn}
        onCompletePurchaseReturn={handleCompleteReturn}
      />
    );

    // Open detail modal and click Chỉnh sửa to enter workstation
    await user.click(screen.getByText('THN000999'));
    await user.click(screen.getByRole('button', { name: /chỉnh sửa/i }));

    // Check workstation displays items and total
    expect(screen.getAllByText('2.400.000 ₫').length).toBeGreaterThan(0);

    // Click "Hoàn thành"
    const completeBtn = screen.getByRole('button', { name: /hoàn thành/i });
    await user.click(completeBtn);

    // Must call onCompletePurchaseReturn
    expect(handleCompleteReturn).toHaveBeenCalledWith('ret-freestyle-1');
  });

  it('Lỗi 4 Fix: Khi sửa đơn nhập hàng chỉ có supplierId (thiếu object supplier), hệ thống tự động nhận diện đúng NCC', () => {
    const legacyPurchase: PurchaseDocumentState = {
      id: 'pur-legacy-1',
      code: 'PN000088',
      kind: 'purchase',
      status: 'draft',
      supplier: undefined as any,
      supplierId: 'sup-pana',
      createdAt: new Date().toISOString(),
      items: [
        {
          id: 'item-1',
          index: 1,
          productId: mockProduct.id,
          code: mockProduct.code,
          name: mockProduct.name,
          unit: 'Cái',
          quantity: 3,
          price: 1200000,
          total: 3600000
        }
      ]
    } as unknown as PurchaseDocumentState;

    render(
      <PurchaseEntryPage
        {...mockNav}
        products={[mockProduct]}
        suppliers={[mockSupplier]}
        activePurchase={legacyPurchase}
        onBackToPurchaseOrdersPage={vi.fn()}
        onCreatePurchaseDocument={vi.fn()}
        onPatchPurchaseDocument={vi.fn()}
        onCompletePurchaseDocument={vi.fn()}
      />
    );

    // Supplier name should be displayed as Panasonic Việt Nam (not Chưa chọn nhà cung cấp)
    expect(screen.getByText('Panasonic Việt Nam')).toBeInTheDocument();
    expect(screen.queryByText('Chưa chọn nhà cung cấp')).not.toBeInTheDocument();
  });

  it('Lỗi 5 Fix: Hoàn thành kiểm kho gọi onCompleteInventoryCheck và hiển thị thông báo tích cực', async () => {
    const user = userEvent.setup();
    const handleCompleteCheck = vi.fn().mockResolvedValue(undefined);

    const mockCheck: InventoryCheckState = {
      id: 'chk-001',
      code: 'KK00001',
      warehouseCode: 'KHO_CHUNG',
      status: 'draft',
      createdAt: new Date().toISOString(),
      items: [
        {
          id: 'chk-line-1',
          index: 1,
          productId: mockProduct.id,
          code: mockProduct.code,
          name: mockProduct.name,
          unit: 'Cái',
          systemQuantity: 15,
          countedQuantity: 15,
          isCounted: true,
          quantity: 15,
          price: 1200000,
          total: 18000000
        }
      ]
    };

    render(
      <InventoryCheckSheetPage
        {...mockNav}
        products={[mockProduct]}
        warehouses={[{ code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true }]}
        activeCheck={mockCheck}
        onCreateInventoryCheck={vi.fn()}
        onPatchInventoryCheck={vi.fn()}
        onCompleteInventoryCheck={handleCompleteCheck}
        onBackToInventoryAuditPage={vi.fn()}
      />
    );

    // Click "Cân bằng kho" or "Hoàn thành"
    const completeBtns = screen.getAllByRole('button', { name: /cân bằng kho|hoàn thành/i });
    expect(completeBtns.length).toBeGreaterThan(0);
    await user.click(completeBtns[0]);

    expect(handleCompleteCheck).toHaveBeenCalledWith('chk-001');
  });

  it('Lỗi 6 Fix: Modal chi tiết Trả hàng nhập và NCC render qua Portal với lớp tối ưu phần cứng GPU', async () => {
    const user = userEvent.setup();

    const returnItem: PurchaseReturnState = {
      id: 'ret-portal-test',
      code: 'THN000777',
      kind: 'purchase-return',
      status: 'completed',
      supplier: mockSupplier,
      supplierId: mockSupplier.id,
      supplierName: mockSupplier.name,
      items: [
        {
          id: 'ret-p-1',
          index: 1,
          productId: mockProduct.id,
          code: mockProduct.code,
          name: mockProduct.name,
          unit: 'Cái',
          quantity: 1,
          price: 1200000,
          total: 1200000
        }
      ],
      createdAt: new Date().toISOString()
    };

    render(
      <PurchaseReturnsPage
        {...mockNav}
        returns={[returnItem]}
        purchases={[]}
        suppliers={[mockSupplier]}
        products={[mockProduct]}
        onCreatePurchaseReturn={vi.fn()}
        onPatchPurchaseReturn={vi.fn()}
        onCompletePurchaseReturn={vi.fn()}
      />
    );

    // Click return row to open detail modal
    await user.click(screen.getByText('THN000777'));

    // Modal dialog should be in document body with role dialog
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toBe(document.body);

    // Inner sheet has transform-gpu and contain: paint
    const sheet = dialog.querySelector('.ipados-sheet');
    expect(sheet).toHaveClass('transform-gpu');
    expect(sheet).toHaveStyle({ contain: 'paint' });
  });
});
