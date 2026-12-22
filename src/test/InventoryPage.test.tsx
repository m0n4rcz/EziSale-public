import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { InventoryPage } from '../pages/InventoryPage';
import type { Product } from '../types/sales';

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

function buildProduct(id: string, name: string, category: string): Product {
  return {
    id,
    code: id.toUpperCase(),
    name,
    productType: 'goods',
    category,
    unit: 'cai',
    basePrice: 100000,
    stockOnHand: 10,
    averageCost: 50000,
    active: true
  };
}

const openGroupModal = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /mở bộ lọc/i }));
  await user.click(screen.getByRole('button', { name: /tất cả các nhóm|đã chọn.*nhóm/i }));
};

test('opens product group modal and filters inventory by selected groups', async () => {
  const user = userEvent.setup();

  render(
    <InventoryPage
      products={[buildProduct('gach-1', 'Gach lat nen', 'Gạch'), buildProduct('keo-1', 'Keo cha ron', 'Keo')]}
      onCreateProduct={noop}
      onUpdateProduct={noop}
      {...navigationHandlers}
    />
  );

  await openGroupModal(user);

  expect(screen.getByText('Lọc theo nhóm hàng')).toBeInTheDocument();
  expect(screen.getByText(/Gạch \(1\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Keo \(1\)/i)).toBeInTheDocument();

  const keoCheckbox = screen.getByLabelText(/Keo \(1\)/i);
  await user.click(keoCheckbox);
  expect(keoCheckbox).toBeChecked();

  await user.click(keoCheckbox);
  expect(keoCheckbox).not.toBeChecked();

  await user.click(screen.getByLabelText(/Gạch \(1\)/i));
  await user.click(screen.getByRole('button', { name: '×' }));

  expect(screen.getByText('Gach lat nen')).toBeInTheDocument();
  expect(screen.queryByText('Keo cha ron')).not.toBeInTheDocument();
  expect(screen.getByText('Gạch')).toBeInTheDocument();
});

test('supports all groups, outside close, and creating a group option', async () => {
  const user = userEvent.setup();

  render(
    <InventoryPage
      products={[buildProduct('gach-1', 'Gach lat nen', 'Gạch'), buildProduct('keo-1', 'Keo cha ron', 'Keo')]}
      onCreateProduct={noop}
      onUpdateProduct={noop}
      {...navigationHandlers}
    />
  );

  await openGroupModal(user);
  await user.click(screen.getByLabelText(/Tất cả \(2\)/i));

  await user.click(screen.getByRole('button', { name: '×' }));
  expect(screen.getByText('Gach lat nen')).toBeInTheDocument();
  expect(screen.getByText('Keo cha ron')).toBeInTheDocument();

  await openGroupModal(user);
  const backdrop = screen.getByText('Lọc theo nhóm hàng').closest('.fixed');
  await user.click(backdrop!);
  expect(screen.queryByText('Lọc theo nhóm hàng')).not.toBeInTheDocument();

  await openGroupModal(user);
  await user.click(screen.getByRole('button', { name: /\+ Thêm nhóm mới/i }));
  await user.type(screen.getByPlaceholderText('Nhập tên nhóm...'), 'Kho chậu chiến');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));

  expect(screen.getByLabelText(/Kho chậu chiến \(0\)/i)).toBeChecked();
});

test('searches group list and deletes selected group', async () => {
  const user = userEvent.setup();
  const onUpdateProduct = vi.fn().mockResolvedValue(undefined);
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

  render(
    <InventoryPage
      products={[buildProduct('gach-1', 'Gach lat nen', 'Gạch'), buildProduct('keo-1', 'Keo cha ron', 'Keo')]}
      onCreateProduct={noop}
      onUpdateProduct={onUpdateProduct}
      {...navigationHandlers}
    />
  );

  await openGroupModal(user);
  const searchInput = screen.getByPlaceholderText('Tìm nhóm hàng...');
  await user.type(searchInput, 'Gạch');

  expect(screen.getByLabelText(/Gạch \(1\)/i)).toBeInTheDocument();
  expect(screen.queryByLabelText(/Keo \(1\)/i)).not.toBeInTheDocument();

  // Clear search
  await user.click(screen.getByRole('button', { name: 'Xóa tìm nhóm hàng' }));
  expect(screen.getByLabelText(/Keo \(1\)/i)).toBeInTheDocument();

  // Select Gạch to delete
  await user.click(screen.getByLabelText(/Gạch \(1\)/i));
  const deleteBtn = screen.getByTitle('Xóa nhóm hàng đang chọn');
  expect(deleteBtn).not.toHaveClass('pointer-events-none');

  await user.click(deleteBtn);
  expect(confirmSpy).toHaveBeenCalled();
  expect(onUpdateProduct).toHaveBeenCalledWith('gach-1', { category: 'Chưa phân loại' });

  confirmSpy.mockRestore();
});
