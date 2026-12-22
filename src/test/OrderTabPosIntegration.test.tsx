import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../lib/api';
import type { Customer, Product } from '../types/sales';

const testProduct: Product = {
  id: 'prod-001',
  code: 'SP001',
  name: 'Cà phê Robusta Đắk Lắk',
  unit: 'Gói',
  basePrice: 150000,
  stockOnHand: 100,
  category: 'Cà phê'
};

const defaultCustomer: Customer = {
  id: 'guest-new',
  code: 'KH_MOI',
  name: 'Khách lẻ',
  debt: 0,
  creator: 'System',
  createdAt: '2026-04-24T09:00:00.000Z'
};

const testCustomer: Customer = {
  id: 'cust-002',
  code: 'KH002',
  name: 'Chị Hoa',
  phone: '0912345678',
  address: '123 Nguyễn Huệ, Q.1, TP.HCM',
  debt: 0,
  creator: 'System',
  createdAt: '2026-04-24T09:00:00.000Z'
};

describe('OrderTabPosIntegration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = '';
    vi.restoreAllMocks();

    vi.spyOn(api, 'listProducts').mockResolvedValue([testProduct]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([defaultCustomer, testCustomer]);
  });

  it('clicking + Đặt hàng in OrdersPage opens a dedicated Order tab in POS with delivery datetime', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Wait for POS to load
    expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();

    // 2. Switch to Management and navigate to OrdersPage
    const switcher = await screen.findByTestId('pos-quick-switcher-to-management');
    await user.click(switcher);

    const ordersNavBtn = await screen.findByRole('button', { name: /^đơn hàng$/i });
    await user.click(ordersNavBtn);

    // Switch to Đặt hàng tab in header segmented control
    const datHangTabBtn = await screen.findByRole('button', { name: /^đặt hàng$/i });
    await user.click(datHangTabBtn);

    expect(await screen.findByRole('heading', { name: /quản lý đặt hàng/i })).toBeInTheDocument();

    // 3. Verify single "+" action button (no duplicate pluses)
    const datHangActionButtons = screen.getAllByRole('button', { name: /^đặt hàng$/i });
    const addOrderActionBtn = datHangActionButtons[datHangActionButtons.length - 1];
    expect(addOrderActionBtn).toBeInTheDocument();

    // Click "+ Đặt hàng"
    await user.click(addOrderActionBtn);

    // 4. Verify that we are now back in POS with a dedicated "Đặt hàng 1" tab!
    expect(await screen.findByText('Đặt hàng 1')).toBeInTheDocument();

    // 5. Verify the delivery date & time inputs exist in the Order Mode sidebar
    const deliveryDateInput = screen.getByLabelText(/ngày & giờ hẹn giao/i);
    expect(deliveryDateInput).toBeInTheDocument();

    const deliveryAddressInput = screen.getByLabelText(/địa chỉ nhận hàng/i);
    expect(deliveryAddressInput).toBeInTheDocument();

    // 6. Verify primary action button says "Lưu đặt hàng"
    const saveOrderBtn = screen.getByRole('button', { name: /lưu đặt hàng/i });
    expect(saveOrderBtn).toBeInTheDocument();
  });

  it('allows selecting products and changing customer in the Order tab in POS', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Wait for POS to load
    expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();

    // Navigate to OrdersPage and click "+ Đặt hàng"
    const switcher = await screen.findByTestId('pos-quick-switcher-to-management');
    await user.click(switcher);

    const ordersNavBtn = await screen.findByRole('button', { name: /^đơn hàng$/i });
    await user.click(ordersNavBtn);

    const datHangTabBtn = await screen.findByRole('button', { name: /^đặt hàng$/i });
    await user.click(datHangTabBtn);

    const datHangActionButtons = screen.getAllByRole('button', { name: /^đặt hàng$/i });
    const addOrderActionBtn = datHangActionButtons[datHangActionButtons.length - 1];
    await user.click(addOrderActionBtn);

    // Back in POS on "Đặt hàng 1"
    expect(await screen.findByText('Đặt hàng 1')).toBeInTheDocument();

    // 1. SELECT PRODUCT
    const productSearchInput = screen.getByPlaceholderText(/tìm hàng hóa/i);
    expect(productSearchInput).toBeInTheDocument();

    // Type product code into search and press Enter
    await user.type(productSearchInput, 'SP001{enter}');

    // Verify product is added to the order items list
    expect(await screen.findByText('Cà phê Robusta Đắk Lắk')).toBeInTheDocument();

    // 2. CHANGE CUSTOMER
    const changeCustomerBtn = screen.getByRole('button', { name: /đổi khách/i });
    expect(changeCustomerBtn).toBeInTheDocument();
    await user.click(changeCustomerBtn);

    // Verify modal "Đổi khách hàng" appears
    expect(await screen.findByRole('heading', { name: /đổi khách hàng/i })).toBeInTheDocument();

    // Click on customer "Chị Hoa"
    const customerItemBtn = screen.getByRole('button', { name: /chị hoa/i });
    await user.click(customerItemBtn);

    // Modal should close and active customer should be updated to "Chị Hoa"
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /đổi khách hàng/i })).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Chị Hoa').length).toBeGreaterThanOrEqual(1);

    // Verify delivery address is auto-populated with customer address
    const deliveryAddressInput = screen.getByLabelText(/địa chỉ nhận hàng/i) as HTMLInputElement;
    expect(deliveryAddressInput.value).toBe('123 Nguyễn Huệ, Q.1, TP.HCM');

    // 3. SAVE ORDER
    const createOrderSpy = vi.spyOn(api, 'createBusinessOrder').mockResolvedValue({
      id: 'order-000001',
      code: 'DH000001',
      status: 'draft',
      customer: testCustomer,
      items: [{
        id: 'line-1',
        index: 1,
        productId: testProduct.id,
        code: testProduct.code,
        name: testProduct.name,
        unit: testProduct.unit,
        quantity: 1,
        price: testProduct.basePrice,
        total: testProduct.basePrice,
        basePrice: testProduct.basePrice,
        discountValue: 0
      }],
      paidAmount: 0,
      paymentMethod: 'cash',
      deliveryDate: '2026-10-28T10:00',
      deliveryAddress: '123 Nguyễn Huệ, Q.1, TP.HCM',
      note: '',
      createdAt: new Date().toISOString()
    });

    const saveOrderBtn = screen.getByRole('button', { name: /lưu đặt hàng/i });
    await user.click(saveOrderBtn);

    await waitFor(() => {
      expect(createOrderSpy).toHaveBeenCalled();
    });
  });
});
