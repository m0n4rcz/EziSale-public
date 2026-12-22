import { beforeEach, test, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { CustomersPage } from '../pages/CustomersPage';
import type { Customer } from '../types/sales';
import { completePosDocument, createCustomer, createPosDocument, patchPosDocument } from '../lib/api';

const noop = () => {};
const navigationHandlers = {
  onBackToPos: noop,
  onOpenDashboard: noop,
  onOpenInventoryPage: noop,
  onOpenInventoryAuditPage: noop,
  onOpenCustomersPage: noop,
  onOpenSuppliersPage: noop,
  onOpenPurchaseOrdersPage: noop
};

function buildCustomer(id: string, name: string, group: string): Customer {
  return {
    id,
    code: id.toUpperCase(),
    name,
    phone: '0901234567',
    group,
    debt: 0,
    credit: 0,
    creator: 'Admin',
    active: true,
    createdAt: new Date().toISOString()
  };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.location.hash = '';
});

async function seedTestCustomerAndInvoice() {
  const customer = await createCustomer({
    code: 'KH001135',
    name: 'Chi nhánh Thủ Đức Ceramics',
    phone: '0901234567'
  });
  const doc = await createPosDocument({ kind: 'sales', customerId: customer.id });
  const patched = await patchPosDocument(doc.id, {
    code: 'HD009446',
    items: [
      {
        id: 'line-1',
        index: 1,
        code: 'SP_KEO',
        name: 'Keo dán gạch Griston 25kg',
        unit: 'bao',
        quantity: 2,
        price: 100000,
        basePrice: 100000,
        total: 200000,
        productId: 'prod-keo'
      },
      {
        id: 'line-2',
        index: 2,
        code: 'SP_GACH',
        name: 'Gạch 30x60 Prime',
        unit: 'hop',
        quantity: 5,
        price: 150000,
        basePrice: 150000,
        total: 750000,
        productId: 'prod-gach'
      }
    ],
    paidAmount: 0
  }, doc.version ?? 1);
  await completePosDocument(doc.id, patched.version ?? 1);
  return customer;
}

test('opens customer inline details and shows the debt tab with runtime debt data', async () => {
  await seedTestCustomerAndInvoice();
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole('button', { name: /menu/i }));
  await user.click(await screen.findByRole('button', { name: /qu.*l/i }));
  await user.click(await screen.findByRole('button', { name: /kh.*ch h.ng/i }));

  expect(screen.queryByRole('button', { name: /n.*c.*n thu t.* kh.*ch/i })).not.toBeInTheDocument();

  await user.click(await screen.findByText('KH001135'));

  expect(screen.getByRole('button', { name: /n.*c.*n thu t.* kh.*ch/i })).toBeInTheDocument();
  expect(screen.getAllByText(/ezisale showroom/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/thông tin xuất hóa đơn/i).length).toBeGreaterThan(0);

  await user.click(screen.getByRole('button', { name: /n.*c.*n thu t.* kh.*ch/i }));

  expect(screen.getAllByText(/nợ phải thu/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/^credit$/i).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/số dư ròng/i).length).toBeGreaterThan(0);
  expect(screen.getByText(/mã chứng từ/i)).toBeInTheDocument();
});

test('opens a populated POS return tab from customer invoice history', async () => {
  await seedTestCustomerAndInvoice();
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole('button', { name: /menu/i }));
  await user.click(await screen.findByRole('button', { name: /qu.*l/i }));
  await user.click(await screen.findByRole('button', { name: /kh.*ch h.ng/i }));
  await user.click(await screen.findByText('KH001135'));
  await user.click(screen.getByRole('button', { name: /lịch sử bán\/trả hàng/i }));
  const invoiceRow = (await screen.findByText('HD009446')).closest('tr');
  expect(invoiceRow).not.toBeNull();
  await user.click(within(invoiceRow as HTMLTableRowElement).getByRole('button', { name: /trả hàng/i }));

  expect(await screen.findByText('Trả hàng 1')).toBeInTheDocument();
  expect(screen.getByText(/keo dán gạch griston 25kg/i)).toBeInTheDocument();
  expect(screen.getByText(/gạch 30x60 prime/i)).toBeInTheDocument();
});

test('opens customer filter popover and navigates to group modal matching Inventory style', async () => {
  const user = userEvent.setup();
  const customers = [
    buildCustomer('c-1', 'Đại lý An Phát', 'Đại lý'),
    buildCustomer('c-2', 'Khách Lẻ Nam', 'Khách quen')
  ];

  render(
    <CustomersPage
      customers={customers}
      ledgerByCustomerId={{}}
      onCreateCustomer={noop}
      onLoadCustomerLedger={noop}
      {...navigationHandlers}
    />
  );

  // 1. Click "Mở bộ lọc" opens Popover Modal (not a side panel)
  const filterBtn = screen.getByRole('button', { name: /mở bộ lọc/i });
  await user.click(filterBtn);

  expect(screen.getByText('Bộ lọc khách hàng')).toBeInTheDocument();
  expect(screen.getByText('TRẠNG THÁI HOẠT ĐỘNG')).toBeInTheDocument();
  expect(screen.getByText('NỢ PHẢI THU (₫)')).toBeInTheDocument();

  // 2. Click "NHÓM KHÁCH" button inside popover closes popover and opens centered group modal
  const groupBtn = screen.getByRole('button', { name: /tất cả các nhóm/i });
  await user.click(groupBtn);

  expect(screen.queryByText('Bộ lọc khách hàng')).not.toBeInTheDocument();
  expect(screen.getByText('Lọc theo nhóm khách')).toBeInTheDocument();
  expect(screen.getByLabelText(/Đại lý \(1\)/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/Khách quen \(1\)/i)).toBeInTheDocument();

  // 3. Filter by "Đại lý"
  await user.click(screen.getByLabelText(/Đại lý \(1\)/i));
  await user.click(screen.getByRole('button', { name: '×' }));

  expect(screen.getByText('Đại lý An Phát')).toBeInTheDocument();
  expect(screen.queryByText('Khách Lẻ Nam')).not.toBeInTheDocument();
});

test('supports customer group search, creation, and deletion in centered modal', async () => {
  const user = userEvent.setup();
  const onUpdateCustomer = vi.fn().mockResolvedValue(undefined);
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const customers = [
    buildCustomer('c-1', 'Đại lý An Phát', 'Đại lý'),
    buildCustomer('c-2', 'Khách Lẻ Nam', 'Khách quen')
  ];

  render(
    <CustomersPage
      customers={customers}
      ledgerByCustomerId={{}}
      onCreateCustomer={noop}
      onUpdateCustomer={onUpdateCustomer}
      onLoadCustomerLedger={noop}
      {...navigationHandlers}
    />
  );

  // Open group modal
  await user.click(screen.getByRole('button', { name: /mở bộ lọc/i }));
  await user.click(screen.getByRole('button', { name: /tất cả các nhóm/i }));

  // Search group
  const searchInput = screen.getByPlaceholderText('Tìm nhóm khách...');
  await user.type(searchInput, 'Đại');
  expect(screen.getByLabelText(/Đại lý \(1\)/i)).toBeInTheDocument();
  expect(screen.queryByLabelText(/Khách quen \(1\)/i)).not.toBeInTheDocument();

  // Clear search
  await user.click(screen.getByRole('button', { name: 'Xóa tìm nhóm khách' }));
  expect(screen.getByLabelText(/Khách quen \(1\)/i)).toBeInTheDocument();

  // Add new group
  await user.click(screen.getByRole('button', { name: /\+ Thêm nhóm mới/i }));
  await user.type(screen.getByPlaceholderText('Nhập tên nhóm...'), 'Công trình VIP');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByLabelText(/Công trình VIP \(0\)/i)).toBeChecked();

  // Delete selected group
  const deleteBtn = screen.getByTitle('Xóa nhóm khách đang chọn');
  expect(deleteBtn).not.toHaveClass('pointer-events-none');
  await user.click(deleteBtn);
  expect(confirmSpy).toHaveBeenCalled();

  confirmSpy.mockRestore();
});
