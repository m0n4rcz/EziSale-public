import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuppliersPage } from '../pages/SuppliersPage';
import { PurchaseOrdersPage } from '../pages/PurchaseOrdersPage';
import { PurchaseReturnsPage } from '../pages/PurchaseReturnsPage';
import type { Supplier, PurchaseDocumentState, PurchaseReturnState } from '../types/sales';

const mockSuppliers: Supplier[] = [
  {
    id: 'sup-000008',
    code: 'NCC008',
    name: 'Xưởng Phụ Kiện Sắt Thép & Sơn Chống Rỉ An Phát',
    phone: '028 3765 9999',
    taxCode: '8023456711',
    email: 'satthepanphat@gmail.com',
    address: 'Ấp 3, Xã Vĩnh Lộc A, Huyện Bình Chánh, TP. Hồ Chí Minh',
    companyName: 'Hộ Kinh Doanh Xưởng Cơ Khí An Phát',
    note: 'Ngừng giao dịch chuyển sang đơn vị mới từ T9/2026',
    debt: 0,
    totalPurchases: 0,
    active: false,
    createdAt: '2026-10-15T08:00:00Z'
  },
  {
    id: 'sup-000006',
    code: 'NCC006',
    name: 'Công ty TNHH Điện Máy & Quạt Trần Panasonic',
    phone: '028 3822 9900',
    taxCode: '0301428590',
    email: 'cskh@panasonic-lighting.vn',
    address: 'KCN Tân Bình, Tân Phú, TP. HCM',
    companyName: 'Công ty TNHH Panasonic Lighting VN',
    note: '',
    debt: 23000000,
    totalPurchases: 11520000,
    active: true,
    createdAt: '2026-10-20T08:00:00Z'
  }
];

const mockPurchases: PurchaseDocumentState[] = [
  {
    id: 'doc-pn-006',
    code: 'PN000006',
    kind: 'purchase',
    status: 'completed',
    supplier: mockSuppliers[1],
    createdAt: '2026-10-23T01:33:00Z',
    items: [
      {
        id: 'item-1',
        index: 1,
        code: 'SP000193',
        name: 'BỒN NHỰA SH 1000L N',
        unit: 'cái',
        quantity: 1,
        price: 11520000,
        total: 11520000
      }
    ],
    total: 11520000,
    paidAmount: 0
  }
];

const mockReturns: PurchaseReturnState[] = [
  {
    id: 'return-001',
    code: 'THN000001',
    kind: 'purchase-return',
    status: 'completed',
    supplier: mockSuppliers[1],
    purchaseDocumentId: 'PN000006',
    createdAt: '2026-10-23T01:33:00Z',
    items: [
      {
        id: 'return-item-1',
        index: 1,
        code: 'SP000193',
        name: 'BỒN NHỰA SH 1000L N (Đổi trả lỗi)',
        unit: 'cái',
        quantity: 1,
        price: 1450000,
        total: 1450000
      }
    ],
    total: 1450000
  }
];

const mockNav = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn()
};

describe('NCC & Nhập hàng - Modal Transitions & iPadOS Date Filter Popover', () => {
  it('opens SupplierDetailModal when clicking a supplier row and allows debt repayment', async () => {
    const user = userEvent.setup();
    const handleUpdate = vi.fn();
    const handleDelete = vi.fn();
    const handlePayment = vi.fn();

    render(
      <SuppliersPage
        {...mockNav}
        suppliers={mockSuppliers}
        onCreateSupplier={vi.fn()}
        onUpdateSupplier={handleUpdate}
        onDeleteSupplier={handleDelete}
        onCreateSupplierPayment={handlePayment}
      />
    );

    // Verify row rendered
    expect(screen.getByText('NCC006')).toBeInTheDocument();
    expect(screen.getByText('Công ty TNHH Điện Máy & Quạt Trần Panasonic')).toBeInTheDocument();

    // Click row -> opens Modal 1
    await user.click(screen.getByText('NCC006'));

    // Check modal header and content matching ncc+modal.html
    expect(screen.getByText(/hồ sơ nhà cung cấp: công ty tnhh điện máy & quạt trần panasonic/i)).toBeInTheDocument();
    expect(screen.getByText(/thông tin liên hệ & đăng ký kinh doanh/i)).toBeInTheDocument();
    expect(screen.getByText(/thanh toán công nợ/i)).toBeInTheDocument();
    expect(screen.getAllByText(/028 3822 9900/i).length).toBeGreaterThan(0);

    // Fill debt payment
    const paymentInput = screen.getByPlaceholderText('0');
    await user.type(paymentInput, '5000000');
    const payButton = screen.getByRole('button', { name: /xác nhận thanh toán nợ/i });
    await user.click(payButton);

    expect(handlePayment).toHaveBeenCalledWith('sup-000006', 5000000, 'cash', '');

    // Close modal
    const closeBtn = screen.getByRole('button', { name: '✕' });
    await user.click(closeBtn);
    expect(screen.queryByText(/hồ sơ nhà cung cấp: công ty tnhh điện máy & quạt trần panasonic/i)).not.toBeInTheDocument();
  });

  it('opens date filter popover in SuppliersPage with bo loc.html presets', async () => {
    const user = userEvent.setup();

    render(
      <SuppliersPage
        {...mockNav}
        suppliers={mockSuppliers}
        onCreateSupplier={vi.fn()}
        onUpdateSupplier={vi.fn()}
        onDeleteSupplier={vi.fn()}
        onCreateSupplierPayment={vi.fn()}
      />
    );

    const filterBtn = screen.getByRole('button', { name: /mở bộ lọc/i });
    await user.click(filterBtn);

    // Popover content according to bo loc.html
    expect(screen.getByText('Lọc theo thời gian')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hôm nay' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hôm qua' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '7 ngày qua' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tháng này' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tháng trước' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tất cả' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Áp dụng' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thiết lập lại' })).toBeInTheDocument();

    // Select preset and apply
    await user.click(screen.getByRole('button', { name: '7 ngày qua' }));
    await user.click(screen.getByRole('button', { name: 'Áp dụng' }));

    // Popover closed
    expect(screen.queryByText('Lọc theo thời gian')).not.toBeInTheDocument();
  });

  it('opens PurchaseOrderDetailModal when clicking a purchase order row', async () => {
    const user = userEvent.setup();

    render(
      <PurchaseOrdersPage
        {...mockNav}
        purchases={mockPurchases}
        suppliers={mockSuppliers}
        onOpenPurchaseEntryPage={vi.fn()}
      />
    );

    expect(screen.getByText('PN000006')).toBeInTheDocument();

    // Click order row
    await user.click(screen.getByText('PN000006'));

    // Check modal 2 content matching ncc+modal.html
    expect(screen.getByText('BỒN NHỰA SH 1000L N')).toBeInTheDocument();
    expect(screen.getAllByText('CẦN TRẢ NCC').length).toBeGreaterThan(0);
    expect(screen.getAllByText('11.520.000 ₫').length).toBeGreaterThan(0);
    expect(screen.getByText('Kênh giao dịch:')).toBeInTheDocument();

    // Close modal
    const closeBtn = screen.getByRole('button', { name: '✕' });
    await user.click(closeBtn);
    expect(screen.queryByText('Kênh giao dịch:')).not.toBeInTheDocument();
  });

  it('opens PurchaseReturnDetailModal when clicking a purchase return row', async () => {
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

    expect(screen.getByText('THN000001')).toBeInTheDocument();

    // Click return row
    await user.click(screen.getByText('THN000001'));

    // Check modal content matching ncc+modal.html type RETURN
    expect(screen.getByText('ĐỐI TÁC TRẢ HÀNG')).toBeInTheDocument();
    expect(screen.getByText('BỒN NHỰA SH 1000L N (Đổi trả lỗi)')).toBeInTheDocument();
    expect(screen.getAllByText('GIÁ TRỊ HOÀN TRẢ').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1.450.000 ₫').length).toBeGreaterThan(0);

    // Close modal using Đóng button
    const closeBtn = screen.getByRole('button', { name: 'Đóng' });
    await user.click(closeBtn);
    expect(screen.queryByText('ĐỐI TÁC TRẢ HÀNG')).not.toBeInTheDocument();
  });
});
