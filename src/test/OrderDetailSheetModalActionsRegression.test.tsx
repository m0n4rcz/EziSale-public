import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { OrderDetailSheetModal } from '../components/modals/OrderDetailSheetModal';
import { OrdersPage } from '../pages/OrdersPage';
import { ToastProvider } from '../context/ToastContext';
import type { BusinessOrderState } from '../types/sales';

const draftOrder: BusinessOrderState = {
  id: 'order-0001',
  code: 'DH0001',
  status: 'draft',
  customer: {
    id: 'cust-01',
    code: 'KH01',
    name: 'Nguyễn Văn A',
    phone: '0901234567',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  },
  items: [
    {
      index: 1,
      id: 'item-1',
      productId: 'p-1',
      name: 'Trà Oolong Đặc Biệt',
      code: 'SP001',
      unit: 'Gói',
      quantity: 2,
      price: 100000,
      total: 200000
    }
  ],
  paidAmount: 50000,
  paymentMethod: 'cash',
  deliveryDate: '2026-11-05',
  deliveryAddress: '123 Phố Huế, Hà Nội',
  note: 'Giao buổi sáng',
  createdAt: '2026-11-01T10:00:00.000Z'
};

const completedOrder: BusinessOrderState = {
  ...draftOrder,
  id: 'order-0002',
  code: 'DH0002',
  status: 'completed',
  invoiceId: 'HD0002',
  completedAt: '2026-11-01T11:00:00.000Z'
};

const convertedOrder: BusinessOrderState = {
  ...draftOrder,
  id: 'order-0003',
  code: 'DH0003',
  status: 'converted',
  invoiceId: 'HD0003'
};

const cancelledOrder: BusinessOrderState = {
  ...draftOrder,
  id: 'order-0004',
  code: 'DH0004',
  status: 'cancelled'
};

describe('OrderDetailSheetModal & OrdersPage Actions Regression', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Action buttons for draft orders, and opens cancel confirm modal on cancel click', async () => {
    const user = userEvent.setup();
    const handleClose = vi.fn();
    const handleCancelOrder = vi.fn();

    render(
      <OrderDetailSheetModal
        order={draftOrder}
        onClose={handleClose}
        onCancelOrder={handleCancelOrder}
        onCompleteOrder={vi.fn()}
        onConvertToInvoice={vi.fn()}
      />
    );

    // Verify buttons are present for draft orders
    expect(screen.getByRole('button', { name: /Hủy đơn/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hoàn thành/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Xuất bán/i })).toBeInTheDocument();

    // Click Hủy đơn -> Opens confirmation modal
    await user.click(screen.getByRole('button', { name: /Hủy đơn/i }));

    expect(screen.getByText('Xác nhận hủy đơn đặt hàng')).toBeInTheDocument();
    expect(screen.getByText(/Hoàn trả tiền cọc cho khách/i)).toBeInTheDocument();
    expect(screen.getByText(/Giữ lại tiền cọc/i)).toBeInTheDocument();

    // Confirm cancel with refund
    await user.click(screen.getByRole('button', { name: /Xác nhận hủy/i }));

    expect(handleCancelOrder).toHaveBeenCalledWith('order-0001', {
      depositHandling: 'refund',
      note: undefined
    });
  });

  it('opens Complete confirm modal when clicking Hoàn thành on draft order', async () => {
    const user = userEvent.setup();
    const handleCompleteOrder = vi.fn();

    render(
      <OrderDetailSheetModal
        order={draftOrder}
        onClose={vi.fn()}
        onCancelOrder={vi.fn()}
        onCompleteOrder={handleCompleteOrder}
        onConvertToInvoice={vi.fn()}
      />
    );

    // Click Hoàn thành -> Opens OrderCompleteConfirmModal
    await user.click(screen.getByRole('button', { name: /Hoàn thành/i }));

    expect(screen.getByText('Xác nhận hoàn thành đơn')).toBeInTheDocument();
    expect(screen.getByText(/Xuất hóa đơn bán lẻ và trừ tồn kho tự động/i)).toBeInTheDocument();

    // Click Xác nhận hoàn thành
    await user.click(screen.getByRole('button', { name: /Xác nhận hoàn thành/i }));

    expect(handleCompleteOrder).toHaveBeenCalledWith('order-0001');
  });

  it('opens Convert confirm modal when clicking Xuất bán on draft order', async () => {
    const user = userEvent.setup();
    const handleConvertToInvoice = vi.fn();

    render(
      <OrderDetailSheetModal
        order={draftOrder}
        onClose={vi.fn()}
        onCancelOrder={vi.fn()}
        onCompleteOrder={vi.fn()}
        onConvertToInvoice={handleConvertToInvoice}
      />
    );

    // Click Xuất bán -> Opens OrderConvertConfirmModal
    await user.click(screen.getByRole('button', { name: /Xuất bán/i }));

    expect(screen.getByText('Xác nhận xuất bán sang POS')).toBeInTheDocument();
    expect(screen.getByText(/Chuyển đơn đặt sang hóa đơn bán hàng để thanh toán/i)).toBeInTheDocument();

    // Click Mở tại POS
    await user.click(screen.getByRole('button', { name: /Mở tại POS/i }));

    expect(handleConvertToInvoice).toHaveBeenCalledWith('order-0001');
  });

  it('hides Hoàn thành, Xuất bán, Hủy đơn for completed order and displays Xem hóa đơn button', () => {
    const handleClose = vi.fn();
    const handleViewInvoice = vi.fn();

    render(
      <OrderDetailSheetModal
        order={completedOrder}
        onClose={handleClose}
        onCancelOrder={vi.fn()}
        onCompleteOrder={vi.fn()}
        onConvertToInvoice={vi.fn()}
        onViewInvoice={handleViewInvoice}
      />
    );

    // Should NOT show action buttons for already completed order
    expect(screen.queryByRole('button', { name: /Hủy đơn/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hoàn thành/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xuất bán/i })).not.toBeInTheDocument();

    // Should display View invoice button
    const viewInvoiceBtn = screen.getByRole('button', { name: /Xem hóa đơn/i });
    expect(viewInvoiceBtn).toBeInTheDocument();
  });

  it('hides Hoàn thành, Xuất bán, Hủy đơn for converted order', () => {
    render(
      <OrderDetailSheetModal
        order={convertedOrder}
        onClose={vi.fn()}
        onCancelOrder={vi.fn()}
        onCompleteOrder={vi.fn()}
        onConvertToInvoice={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Hủy đơn/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hoàn thành/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xuất bán/i })).not.toBeInTheDocument();
  });

  it('hides Hoàn thành, Xuất bán, Hủy đơn for cancelled order', () => {
    render(
      <OrderDetailSheetModal
        order={cancelledOrder}
        onClose={vi.fn()}
        onCancelOrder={vi.fn()}
        onCompleteOrder={vi.fn()}
        onConvertToInvoice={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Hủy đơn/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hoàn thành/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xuất bán/i })).not.toBeInTheDocument();
  });

  it('handles errors gracefully in OrdersPage with toast notification on complete failure', async () => {
    const user = userEvent.setup();
    const onCompleteOrder = vi.fn().mockRejectedValue(new Error('Khách lẻ phải thanh toán đủ trước khi hoàn tất'));

    render(
      <ToastProvider>
        <OrdersPage
          orders={[draftOrder]}
          customers={[]}
          products={[]}
          onCompleteOrder={onCompleteOrder}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
        />
      </ToastProvider>
    );

    // Click row to open modal
    await user.click(screen.getByText('DH0001'));
    expect(screen.getByText('Đơn đặt hàng: DH0001')).toBeInTheDocument();

    // Click Hoàn thành inside modal dialog -> Opens confirm modal
    const dialogs = screen.getAllByRole('dialog');
    const mainDialog = dialogs[0];
    const completeBtn = within(mainDialog).getByRole('button', { name: 'Hoàn thành' });
    await user.click(completeBtn);

    // Click Xác nhận hoàn thành in confirm modal
    await user.click(screen.getByRole('button', { name: /Xác nhận hoàn thành/i }));

    // Expect toast error message to appear
    await waitFor(() => {
      expect(screen.getByText('Khách lẻ phải thanh toán đủ trước khi hoàn tất')).toBeInTheDocument();
    });
  });
});
