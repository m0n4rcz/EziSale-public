import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { InventoryAuditPage } from '../pages/InventoryAuditPage';
import { InventoryCheckSheetPage } from '../pages/InventoryCheckSheetPage';
import type { InventoryCheckState, Product } from '../types/sales';

const navHandlers = {
  onBackToPos: () => {},
  onOpenDashboard: () => {},
  onOpenInventoryPage: () => {},
  onOpenInventoryAuditPage: () => {},
  onOpenCustomersPage: () => {},
  onOpenSuppliersPage: () => {},
  onOpenPurchaseOrdersPage: () => {}
};

test('opens the inventory check sheet page from the inventory audit action button', async () => {
  const user = userEvent.setup();
  render(<App />);

  const switchBtn = screen.getByRole('button', { name: /quản trị|quản lý/i });
  await user.click(switchBtn);

  const hangHoaBtn = await screen.findByRole('button', { name: 'Hàng hóa' });
  await user.click(hangHoaBtn);

  const kiemKhoTab = await screen.findByRole('button', { name: 'Kiểm kho' });
  await user.click(kiemKhoTab);

  expect(await screen.findByRole('heading', { name: /phi.*u ki.*m kho/i })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /ki.*m kho/i }));

  expect(await screen.findByRole('heading', { name: /bắt đầu kiểm kho/i })).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/t.m h.ng h.a theo m. ho.c t.n/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /nạp toàn bộ hàng hóa/i })).toBeInTheDocument();
});

test('expands inline details for persisted inventory check rows', async () => {
  const user = userEvent.setup();
  const checks: InventoryCheckState[] = [
    {
      id: 'check-test-1',
      code: 'KK_TEST_001',
      status: 'draft',
      items: [
        {
          id: 'check-line-1',
          index: 1,
          code: 'SP_TEST',
          name: 'Gạch test',
          unit: 'cái',
          quantity: 12,
          price: 0,
          total: 0,
          productId: 'prod-test'
        }
      ],
      createdAt: '2026-04-28T08:00:00.000Z',
      note: 'Kiểm kho test'
    }
  ];

  render(
    <InventoryAuditPage
      checks={checks}
      onOpenInventoryCheckSheetPage={() => {}}
      {...navHandlers}
    />
  );

  await user.click(screen.getByRole('button', { name: /kk_test_001/i }));

  expect(screen.getByText('Gạch test')).toBeInTheDocument();
  expect(screen.getAllByText('Phiếu tạm').length).toBeGreaterThanOrEqual(1);
});

test('shows realtime product suggestions when typing in inventory check search', async () => {
  const user = userEvent.setup();
  const products: Product[] = [
    {
      id: 'prod-gach-men',
      code: 'SP_GACH',
      name: 'Gach men xanh',
      productType: 'goods',
      barcode: '893000001',
      unit: 'cai',
      basePrice: 120000,
      category: 'Vat lieu',
      stockOnHand: 8
    }
  ];

  render(
    <InventoryCheckSheetPage
      products={products}
      activeCheck={null}
      onCreateInventoryCheck={async () => ({
        id: 'check-test',
        code: 'KK_TEST',
        status: 'draft',
        items: [],
        createdAt: '2026-04-28T08:00:00.000Z'
      })}
      onPatchInventoryCheck={async (_id, payload) => ({
        id: 'check-test',
        code: 'KK_TEST',
        status: 'draft',
        items: payload.items ?? [],
        createdAt: '2026-04-28T08:00:00.000Z'
      })}
      onCompleteInventoryCheck={async () => ({
        id: 'check-test',
        code: 'KK_TEST',
        status: 'completed',
        items: [],
        createdAt: '2026-04-28T08:00:00.000Z',
        completedAt: '2026-04-28T08:10:00.000Z'
      })}
      onBackToInventoryAuditPage={() => {}}
      {...navHandlers}
    />
  );

  await user.type(screen.getByPlaceholderText(/t.m h.ng h.a theo m. ho.c t.n/i), 'gach');

  expect(screen.getByRole('button', { name: /gach men xanh/i })).toBeInTheDocument();
  expect(screen.getByText('SP_GACH')).toBeInTheDocument();
});
