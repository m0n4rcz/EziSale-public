import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrdersPage } from '../pages/OrdersPage';

const navigation = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn()
};

const customer = {
  id: 'customer-1',
  code: 'KH001',
  name: 'Khách thử',
  debt: 0,
  creator: 'Test',
  createdAt: '2026-09-17T00:00:00.000Z'
};

const product = {
  id: 'product-1',
  code: 'SP001',
  name: 'Sản phẩm thử',
  unit: 'cái',
  basePrice: 100000,
  category: 'Test',
  stockOnHand: 10
};

function renderOrders(overrides = {}) {
  const props = {
    ...navigation,
    orders: [],
    customers: [customer],
    products: [product],
    onCreateOrder: vi.fn(() => new Promise(() => {})),
    onPatchOrder: vi.fn(),
    onCompleteOrder: vi.fn(),
    onCancelOrder: vi.fn(),
    onConvertToInvoice: vi.fn(),
    ...overrides
  };
  render(<OrdersPage {...props} />);
  return props;
}

describe('P1 order UI regression', () => {
  it('guards order creation synchronously against repeated clicks', () => {
    const props = renderOrders();
    const createButton = screen.getByRole('button', { name: 'Tạo đơn đặt hàng' });

    fireEvent.click(createButton);
    fireEvent.click(createButton);

    expect(props.onCreateOrder).toHaveBeenCalledTimes(1);
    expect(createButton).toBeDisabled();
  });

  it('requires an explicit refund or retain decision when cancelling an order with a deposit', async () => {
    const order = {
      id: 'order-1',
      code: 'DH000001',
      status: 'draft',
      customer,
      items: [{ id: 'line-1', index: 1, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }],
      paidAmount: 50000,
      paymentMethod: 'bank',
      createdAt: '2026-09-17T00:00:00.000Z'
    };
    const onCancelOrder = vi.fn().mockResolvedValue({ ...order, status: 'cancelled', depositHandling: 'refund' });
    renderOrders({ orders: [order], onCancelOrder });

    fireEvent.click(screen.getByText('DH000001'));
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.getByRole('dialog', { name: 'Xử lý tiền cọc khi hủy đơn' })).toBeInTheDocument();
    expect(onCancelOrder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy và hoàn cọc' }));
    await waitFor(() => expect(onCancelOrder).toHaveBeenCalledWith('order-1', { depositHandling: 'refund' }));
  });
});
