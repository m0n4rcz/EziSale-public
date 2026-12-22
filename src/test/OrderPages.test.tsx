import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach } from 'vitest';
import App from '../App';
import { createPosDocument, patchPosDocument } from '../lib/api';
import { OrderInvoicesPage, type OrderInvoiceRow } from '../pages/OrderInvoicesPage';

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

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

function buildInvoiceRow(id: string, status: OrderInvoiceRow['rawStatus']): OrderInvoiceRow {
  return {
    id,
    code: id.toUpperCase(),
    createdAt: '2026-04-29T10:00:00.000Z',
    customerCode: `KH-${id}`,
    customerName: `Khach ${id}`,
    staff: 'Nhan vien',
    total: 100000,
    amountDue: 100000,
    paidAmount: status === 'draft' ? 0 : 100000,
    rawStatus: status,
    status: status === 'cancelled' ? 'Đã hủy' : status === 'completed' ? 'Hoàn thành' : 'Phiếu tạm'
  };
}

test('opens invoice orders page from đơn hàng submenu and creates a new sales tab from there', async () => {
  const user = userEvent.setup();
  render(<App />);

  // Ensure initial sales tab is loaded
  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();

  // Switch to Management
  const switcher = await screen.findByTestId('pos-quick-switcher-to-management');
  await user.click(switcher);

  // Navigate to invoice orders page from sidebar "Đơn hàng"
  await user.click(await screen.findByRole('button', { name: /^đơn hàng$/i }));

  expect(await screen.findByRole('heading', { name: /hóa đơn/i })).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/theo mã hóa đơn, khách hàng, số điện thoại/i)).toBeInTheDocument();

  // Click the "+ Hóa đơn" action button (index 1, as index 0 is the subnav tab pill)
  const invoiceButtons = screen.getAllByRole('button', { name: /^hóa đơn$/i });
  await user.click(invoiceButtons[invoiceButtons.length - 1]);

  expect(await screen.findByText(/hóa đơn 2/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/tìm hàng hóa/i)).toBeInTheDocument();
});

test('expands invoice row inline on the invoices page', async () => {
  const doc = await createPosDocument({ kind: 'sales' });
  await patchPosDocument(doc.id, {
    code: 'HD_TAM_001',
    items: [
      {
        id: 'line-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'bịch',
        quantity: 1,
        price: 50000,
        basePrice: 50000,
        total: 50000,
        productId: 'prod-keo'
      }
    ]
  });
  const user = userEvent.setup();
  render(<App />);

  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();
  await user.click(await screen.findByTestId('pos-quick-switcher-to-management'));
  await user.click(await screen.findByRole('button', { name: /^đơn hàng$/i }));
  await user.click(await screen.findByRole('button', { name: /hd_tam_001/i }));

  expect(screen.getByRole('button', { name: /thông tin/i })).toBeInTheDocument();
  expect(screen.getByText(/chi nhánh trung tâm/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /tạo qr/i })).not.toBeInTheDocument();
});

test('opens inline invoice edit in a separate POS update tab', async () => {
  const doc = await createPosDocument({ kind: 'sales' });
  await patchPosDocument(doc.id, {
    code: 'HD_TAM_001',
    items: [
      {
        id: 'line-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'bịch',
        quantity: 1,
        price: 50000,
        basePrice: 50000,
        total: 50000,
        productId: 'prod-keo'
      }
    ]
  });
  const user = userEvent.setup();
  render(<App />);

  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();
  await user.click(await screen.findByTestId('pos-quick-switcher-to-management'));
  await user.click(await screen.findByRole('button', { name: /^đơn hàng$/i }));
  await user.click(await screen.findByRole('button', { name: /hd_tam_001/i }));
  await user.click(screen.getByRole('button', { name: /chỉnh sửa/i }));

  expect(screen.getByText(/update hd_tam_001/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/tìm hàng hóa/i)).toBeInTheDocument();
  expect(screen.getByText(/keo chà ron weber 1kg/i)).toBeInTheDocument();
});

test('opens return orders page from đơn hàng submenu and opens the return invoice modal from there', async () => {
  const user = userEvent.setup();
  render(<App />);

  // Ensure initial sales tab is loaded
  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();

  // Switch to Management
  await user.click(await screen.findByTestId('pos-quick-switcher-to-management'));

  // Navigate to invoices page via sidebar "Đơn hàng"
  await user.click(await screen.findByRole('button', { name: /^đơn hàng$/i }));
  expect(await screen.findByRole('heading', { name: /hóa đơn/i })).toBeInTheDocument();

  // Switch to return orders page via header subnav switcher
  await user.click(screen.getByRole('button', { name: /^trả hàng$/i }));

  expect(await screen.findByRole('heading', { name: /^trả hàng$/i })).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/theo mã phiếu trả/i)).toBeInTheDocument();

  // Click "+ Trả hàng" action button in the header (index 1 as index 0 is the subnav tab pill)
  const returnButtons = screen.getAllByRole('button', { name: /^trả hàng$/i });
  await user.click(returnButtons[returnButtons.length - 1]);

  expect(await screen.findByRole('dialog', { name: /chọn hóa đơn trả hàng/i })).toBeInTheDocument();
});

test('filters invoice statuses without showing cancelled invoices when completed is selected', async () => {
  const user = userEvent.setup();

  render(
    <OrderInvoicesPage
      invoices={[buildInvoiceRow('draft-only', 'draft'), buildInvoiceRow('done-only', 'completed'), buildInvoiceRow('cancel-only', 'cancelled')]}
      onCreateSalesTab={noop}
      {...navigationHandlers}
    />
  );

  expect(screen.getByText('DRAFT-ONLY')).toBeInTheDocument();
  expect(screen.getByText('DONE-ONLY')).toBeInTheDocument();
  expect(screen.queryByText('CANCEL-ONLY')).not.toBeInTheDocument();

  await user.click(screen.getByLabelText('Phiếu tạm'));

  expect(screen.queryByText('DRAFT-ONLY')).not.toBeInTheDocument();
  expect(screen.getByText('DONE-ONLY')).toBeInTheDocument();
  expect(screen.queryByText('CANCEL-ONLY')).not.toBeInTheDocument();
});
