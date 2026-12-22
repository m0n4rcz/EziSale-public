import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { completePosDocument, createCustomer, createPosDocument, patchPosDocument } from '../lib/api';

async function seedSalesDraftItem() {
  await patchPosDocument('draft-1', {
    items: [
      {
        id: 'line-weber-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 115000,
        basePrice: 115000,
        total: 115000,
        note: '',
        productId: 'prod-001'
      }
    ]
  }, 1);
}

async function seedCompletedReturnableInvoice() {
  const customer = await createCustomer({
    code: 'KH001135',
    name: 'A Bình Thủ Thừa - A Tuấn',
    phone: '0901234567'
  });
  const doc = await createPosDocument({ kind: 'sales', customerId: customer.id });
  const patched = await patchPosDocument(doc.id, {
    code: 'HD009446',
    items: [
      {
        id: 'line-ret-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'kg',
        quantity: 2,
        price: 115000,
        basePrice: 115000,
        total: 230000,
        productId: 'prod-001'
      }
    ],
    paidAmount: 230000
  }, doc.version ?? 1);
  await completePosDocument(doc.id, patched.version ?? 1);
  return { customer, doc };
}

test('renders the sales screen title', () => {
  render(<App />);
  expect(screen.getByPlaceholderText('Tìm hàng hóa (F3)')).toBeInTheDocument();
});

test.skip('opens supplier inline details from the suppliers page row', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.hover(screen.getByRole('button', { name: /^đối tác$/i }));
  await user.click(screen.getByRole('button', { name: 'Nhà cung cấp' }));

  expect(screen.queryByRole('button', { name: /nợ cần trả nhà cung cấp/i })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /griston griston 0902000203 0/i }));

  expect(screen.getByRole('button', { name: /thông tin/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /nợ cần trả nhà cung cấp/i })).toBeInTheDocument();
  expect(screen.getByText('Thêm thông tin xuất hóa đơn')).toBeInTheDocument();
});

test('renders the sales invoice tab and payment action', async () => {
  render(<App />);
  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /thanh toán/i })).toBeInTheDocument();
});

test('opens and closes the top-right menu', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByLabelText('Mở menu'));
  expect(screen.getByText('Xem báo cáo cuối ngày')).toBeInTheDocument();
  await user.click(document.body);
  expect(screen.queryByText('Xem báo cáo cuối ngày')).not.toBeInTheDocument();
});

test('opens the create customer modal', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByLabelText('Tạo khách hàng'));
  expect(screen.getByRole('heading', { name: 'Tạo khách hàng' })).toBeInTheDocument();
});

test('closes the customer modal with the cancel action', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByLabelText('Tạo khách hàng'));
  await user.click(screen.getByRole('button', { name: /bỏ qua/i }));
  expect(screen.queryByRole('heading', { name: 'Tạo khách hàng' })).not.toBeInTheDocument();
});

test('opens the return invoice modal from the top-right return icon', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: /chọn hóa đơn trả hàng/i }));
  expect(screen.getByRole('dialog', { name: 'Chọn hóa đơn trả hàng' })).toBeInTheDocument();
  expect(screen.queryByText('Trả hàng 1')).not.toBeInTheDocument();
});

test('creates a return tab after selecting an invoice in the return modal', async () => {
  await seedCompletedReturnableInvoice();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole('button', { name: /chọn hóa đơn trả hàng/i }));
  await user.click((await screen.findAllByRole('button', { name: /^chọn$/i }))[0]);
  expect(await screen.findByText('Trả hàng 1')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Tìm hàng trả (F3)')).toBeInTheDocument();
});

test('keeps the sales invoice tab when creating a return tab', async () => {
  await seedCompletedReturnableInvoice();
  const user = userEvent.setup();
  render(<App />);
  // Ensure the initial sales invoice tab is loaded first:
  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();

  await user.click(await screen.findByRole('button', { name: /chọn hóa đơn trả hàng/i }));
  await user.click((await screen.findAllByRole('button', { name: /^chọn$/i }))[0]);
  expect(await screen.findByText('Trả hàng 1')).toBeInTheDocument();
  // Both tabs are preserved:
  expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
});

test('opens the customer details modal from the return sidebar', async () => {
  await seedCompletedReturnableInvoice();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole('button', { name: /chọn hóa đơn trả hàng/i }));
  await user.click((await screen.findAllByRole('button', { name: /^chọn$/i }))[0]);
  await user.click(await screen.findByRole('button', { name: /a bình thủ thừa - a tuấn/i }));
  expect(await screen.findByRole('heading', { name: /a bình thủ thừa - a tuấn kh001135/i })).toBeInTheDocument();
});

test('keeps the payment sidebar accessible on small screens', () => {
  render(<App />);
  expect(screen.getByRole('button', { name: /thanh toán/i })).toBeVisible();
});

test('allows entering a note for a hovered line item', async () => {
  await seedSalesDraftItem();
  const user = userEvent.setup();
  render(<App />);
  const lineName = await screen.findByText('Keo chà ron Weber 1kg');
  const row = lineName.closest('div.bg-white');
  expect(row).not.toBeNull();
  if (!row) {
    throw new Error('Line item row not found');
  }
  await user.hover(row);
  const noteInput = screen.getByPlaceholderText('Nhập ghi chú cho dòng hàng');
  await user.type(noteInput, 'Giao riêng từng bao');
  expect(noteInput).toHaveValue('Giao riêng từng bao');
});

test('duplicates a line item into the same slot with a dotted separator', async () => {
  await seedSalesDraftItem();
  const user = userEvent.setup();
  render(<App />);
  const dupBtn = await screen.findByRole('button', { name: /nhân bản keo chà ron weber 1kg/i });
  await user.click(dupBtn);
  expect(screen.getAllByText('Keo chà ron Weber 1kg')).toHaveLength(2);
  const slotContainer = document.querySelector('[data-slot-index="1"]');
  expect(slotContainer).not.toBeNull();
  expect(slotContainer?.querySelector('.border-dashed')).not.toBeNull();
});

test('opens the line pricing popover and updates sale price in real time', async () => {
  await seedSalesDraftItem();
  const user = userEvent.setup();
  render(<App />);

  const priceBtn = await screen.findByRole('button', { name: /mở giá bán keo chà ron weber 1kg/i });
  await user.click(priceBtn);

  const popover = screen.getByText('Giá bán sau giảm:').closest('div.rounded-xl') as HTMLElement | null;
  expect(popover).not.toBeNull();
  if (!popover) {
    throw new Error('Pricing popover not found');
  }

  const discountInput = within(popover).getByLabelText(/giảm giá/i);
  await user.clear(discountInput);
  await user.type(discountInput, '15000');

  expect(screen.getByText('-15.000')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /mở giá bán keo chà ron weber 1kg/i })).toHaveTextContent('100.000');
});

test('creates a new sales invoice tab without losing the previous invoice state', async () => {
  await seedSalesDraftItem();
  const user = userEvent.setup();
  render(<App />);

  const lineName = await screen.findByText('Keo chà ron Weber 1kg');
  const row = lineName.closest('div.bg-white');
  expect(row).not.toBeNull();
  if (!row) {
    throw new Error('Line item row not found');
  }

  await user.hover(row);
  await user.type(screen.getByPlaceholderText('Nhập ghi chú cho dòng hàng'), 'Khách A');
  await user.click(screen.getByLabelText('Thêm tab sales'));

  expect(await screen.findByText('Hóa đơn 2')).toBeInTheDocument();
  expect(screen.queryByText('Keo chà ron Weber 1kg')).not.toBeInTheDocument();

  await user.click(screen.getByText('Hóa đơn 1'));
  expect(await screen.findByText('Keo chà ron Weber 1kg')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Khách A')).toBeInTheDocument();
});

test('keeps the sales tab data after creating a return tab', async () => {
  await seedSalesDraftItem();
  await seedCompletedReturnableInvoice();
  const user = userEvent.setup();
  render(<App />);

  const lineName = await screen.findByText('Keo chà ron Weber 1kg');
  const row = lineName.closest('div.bg-white');
  expect(row).not.toBeNull();
  if (!row) {
    throw new Error('Line item row not found');
  }

  await user.hover(row);
  await user.type(screen.getByPlaceholderText('Nhập ghi chú cho dòng hàng'), 'Khách mua');
  await user.click(await screen.findByRole('button', { name: /chọn hóa đơn trả hàng/i }));
  await user.click((await screen.findAllByRole('button', { name: /^chọn$/i }))[0]);
  expect(await screen.findByText('Trả hàng 1')).toBeInTheDocument();

  await user.click(screen.getByText('Hóa đơn 1'));
  expect(screen.getByDisplayValue('Khách mua')).toBeInTheDocument();
});

test('updates customer debt in the sales suggestion list after completing an unpaid invoice', async () => {
  const customer = await createCustomer({
    code: 'KH001135',
    name: 'A Bình',
    phone: '0901234567'
  });
  const prevDoc = await createPosDocument({ kind: 'sales', customerId: customer.id });
  const patchedPrevDoc = await patchPosDocument(prevDoc.id, {
    code: 'HD_PREV',
    items: [
      {
        id: 'prev-1',
        index: 1,
        code: 'SP002',
        name: 'Gạch Prime 30x60',
        unit: 'hộp',
        quantity: 2,
        price: 150000,
        basePrice: 150000,
        total: 300000,
        productId: 'prod-002'
      }
    ],
    paidAmount: 0
  }, prevDoc.version ?? 1);
  await completePosDocument(prevDoc.id, patchedPrevDoc.version ?? 1);

  await patchPosDocument('draft-1', {
    customerId: customer.id,
    customer,
    items: [
      {
        id: 'draft-line-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'kg',
        quantity: 1,
        price: 145000,
        basePrice: 145000,
        total: 145000,
        productId: 'prod-001'
      }
    ]
  }, 1);

  const user = userEvent.setup();
  render(<App />);

  await screen.findByText('Hóa đơn 1');

  const paidAmountInput = screen.getByLabelText(/khách đưa/i);
  await user.clear(paidAmountInput);
  await user.type(paidAmountInput, '15000');
  await user.click(screen.getByRole('button', { name: /thanh toán/i }));

  // Completed documents are immutable; inspect the refreshed customer balance from a new draft.
  await user.click(screen.getByRole('button', { name: 'Thêm tab sales' }));
  const customerSearch = await screen.findByPlaceholderText('Tìm khách hàng (F4)');
  await user.clear(customerSearch);
  await user.type(customerSearch, 'A Bình');

  expect(await screen.findByText('430.000')).toBeInTheDocument();
});

test('opens the inventory page from Quản lí and keeps pos state after returning', async () => {
  await seedSalesDraftItem();
  const user = userEvent.setup();
  render(<App />);

  const lineName = await screen.findByText('Keo chà ron Weber 1kg');
  const row = lineName.closest('div.bg-white');
  expect(row).not.toBeNull();
  if (!row) {
    throw new Error('Line item row not found');
  }

  await user.hover(row);
  await user.type(screen.getByPlaceholderText('Nhập ghi chú cho dòng hàng'), 'Giữ lại khi về POS');
  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));

  expect(await screen.findByRole('heading', { name: 'Hàng hóa' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /bán hàng/i })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /bán hàng/i }));

  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Giữ lại khi về POS')).toBeInTheDocument();
});

test('opens the create product modal from the inventory page', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.click(screen.getAllByRole('button', { name: /^tạo mới$/i })[1]);

  expect(screen.getByRole('dialog', { name: 'Tạo hàng hóa' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Bắt buộc')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /bỏ qua/i }));
  expect(screen.queryByRole('dialog', { name: 'Tạo hàng hóa' })).not.toBeInTheDocument();
});

test('opens the customers page from the inventory top navigation', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.click(screen.getByRole('button', { name: /khách hàng/i }));

  expect(await screen.findByRole('heading', { name: 'Khách hàng' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Theo mã, tên, số điện thoại')).toBeInTheDocument();
});

test('shows inventory submenu on hover and opens inventory audit page', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.hover(screen.getByRole('button', { name: 'Hàng hóa' }));

  expect(screen.getByRole('button', { name: 'Kiểm kho' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Kiểm kho' }));

  expect(await screen.findByRole('heading', { name: 'Phiếu kiểm kho' })).toBeInTheDocument();
  expect(screen.getByText('KHO_CHUNG - Kho chung')).toBeInTheDocument();
  expect(screen.getByText('Chưa có phiếu kiểm kho phù hợp bộ lọc.')).toBeInTheDocument();
});

test('opens order returns page from order submenu and opens the return invoice modal from there', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText(/menu/i));
  await user.click(screen.getByRole('button', { name: /qu\u1ea3n l\u00ed/i }));
  await user.hover(screen.getByRole('button', { name: /^giao dịch$/i }));

  expect(screen.getByRole('button', { name: '\u0110\u1eb7t h\u00e0ng' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'H\u00f3a \u0111\u01a1n' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tr\u1ea3 h\u00e0ng' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Tr\u1ea3 h\u00e0ng' }));

  expect(await screen.findByRole('heading', { name: 'Tr\u1ea3 h\u00e0ng' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Theo m\u00e3 phi\u1ebfu tr\u1ea3')).toBeInTheDocument();
  await user.click(screen.getAllByRole('button', { name: 'Tr\u1ea3 h\u00e0ng' })[1]);

  expect(await screen.findByRole('dialog', { name: 'Ch\u1ecdn h\u00f3a \u0111\u01a1n tr\u1ea3 h\u00e0ng' })).toBeInTheDocument();
  expect(screen.queryByText('Tr\u1ea3 h\u00e0ng 1')).not.toBeInTheDocument();
});

test('opens suppliers page from mua hàng submenu and shows supplier create modal', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.hover(screen.getByRole('button', { name: /^đối tác$/i }));

  expect(screen.getByRole('button', { name: 'Nhà cung cấp' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Nhập hàng' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Trả hàng nhập' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Nhà cung cấp' }));

  expect(await screen.findByRole('heading', { name: 'Nhà cung cấp' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Theo mã, tên, số điện thoại')).toBeInTheDocument();

  await user.click(screen.getAllByRole('button', { name: /nhà cung cấp/i })[1]);

  expect(await screen.findByRole('dialog', { name: 'Tạo nhà cung cấp' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Bắt buộc')).toBeInTheDocument();
});

test('opens the customer management modal from the customers page', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByLabelText('Mở menu'));
  await user.click(screen.getByRole('button', { name: /quản lí/i }));
  await user.click(screen.getByRole('button', { name: /khách hàng/i }));
  await user.click(screen.getAllByRole('button', { name: /^khách hàng$/i })[1]);

  expect(screen.getByRole('dialog', { name: 'Tạo khách hàng' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Bắt buộc')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /bỏ qua/i }));
  expect(screen.queryByRole('dialog', { name: 'Tạo khách hàng' })).not.toBeInTheDocument();
});
