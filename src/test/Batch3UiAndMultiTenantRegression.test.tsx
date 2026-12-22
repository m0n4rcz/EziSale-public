import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { MobileTopBar } from '../components/mobile/MobileTopBar';
import { ReturnInvoiceModal } from '../components/modals/ReturnInvoiceModal';
import { DraftCloseConfirmModal } from '../components/modals/DraftCloseConfirmModal';
import { SalesPage } from '../pages/SalesPage';
import { calculateDocumentTotals, createSalesDraft } from '../lib/pos';
import { getDefaultTemplate, normalizeStoreCode } from '../lib/printEngine/templateStorage';
// @ts-expect-error JS store module without .d.ts
import { buildTenantConfigsFromEnv } from '../server/store/tenantStoreManager.js';
// @ts-expect-error JS auth module without .d.ts
import { verifyStoreCredentials } from '../server/services/authService.js';
// @ts-expect-error JS template module without .d.ts
import { getTenantCustomerHistoryTemplate } from '../server/services/printEngine/customerHistoryTemplate.js';
// @ts-expect-error JS pdf service without .d.ts
import { getPdfRenderConcurrencyLimit, runWithPdfRenderSlot } from '../server/services/htmlPdfService.js';
import type { Customer } from '../types/sales';

describe('Batch 3 — UI/UX Navigation, Safety, Tailwind v3 & CS03 Multi-Tenant Scalability', () => {
  it('1. PosIosSidebar is visible at lg (1024px+ / 1366x768) and labels Cashbook as Sổ quỹ', () => {
    render(
      <PosIosSidebar
        activePage="dashboard"
        isCashier={false}
        onOpenCashbookPage={vi.fn()}
        onOpenDashboard={vi.fn()}
      />
    );
    const sidebar = screen.getByTestId('pos-sidebar');
    expect(sidebar.className).toContain('lg:flex');
    expect(sidebar.className).not.toContain('xl:flex');
    expect(screen.getByRole('button', { name: 'Sổ quỹ' })).toBeTruthy();
  });

  it('2. MobileTopBar exposes drawer menu button and active store code badge', () => {
    const onToggleMenu = vi.fn();
    render(
      <MobileTopBar
        currentStore={{ code: 'CS03', name: 'Cơ sở Thủ Đức' }}
        tabs={[{ id: 't1', documentId: 'd1', label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="t1"
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onToggleMenu={onToggleMenu}
      />
    );

    const menuBtn = screen.getByTestId('mobile-topbar-menu-btn');
    fireEvent.click(menuBtn);
    expect(onToggleMenu).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('mobile-topbar-store-badge').textContent).toBe('CS03');
  });

  it('3. SalesPage blocks F9 completion hotkey when any modal dialog is open', () => {
    const onCompleteDocument = vi.fn();
    const guest: Customer = {
      id: 'guest-new',
      code: 'KH_MOI',
      name: 'Khách lẻ',
      phone: '',
      address: '',
      debt: 0,
      credit: 0,
      creator: 'admin',
      createdAt: '2026-11-27T00:00:00.000Z'
    };
    const doc = createSalesDraft({
      id: 'sale-f9',
      customer: guest,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Gach', unit: 'Hop', quantity: 1, price: 100000, total: 100000 }]
    });
    const totals = calculateDocumentTotals(doc);

    const salesProps = {
      tabs: [{ id: 't1', documentId: doc.id, label: 'Hóa đơn 1', kind: 'sales' as const }],
      activeTabId: 't1',
      menuOpen: false,
      status: 'draft' as const,
      customer: guest,
      customers: [guest],
      products: [],
      items: doc.items,
      totals,
      paymentMethod: 'cash' as const,
      onToggleMenu: vi.fn(),
      onOpenCustomerModal: vi.fn(),
      onOpenCustomerDetails: vi.fn(),
      onOpenReturnInvoiceModal: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onDiscountChange: vi.fn(),
      onPaidAmountChange: vi.fn(),
      onPaymentMethodChange: vi.fn(),
      onCompleteDocument,
      onAssignCustomer: vi.fn(),
      onSelectTab: vi.fn(),
      onAddTab: vi.fn(),
      onCloseTab: vi.fn(),
      onQuantityChange: vi.fn(),
      onPriceChange: vi.fn(),
      onPricingChange: vi.fn(),
      onNoteChange: vi.fn(),
      onDuplicateItem: vi.fn(),
      onRemoveItem: vi.fn(),
      onSearchProduct: vi.fn()
    };

    const { rerender } = render(
      <>
        <div role="dialog" aria-modal="true" data-testid="blocking-modal">Modal Open</div>
        <SalesPage {...salesProps} />
      </>
    );

    fireEvent.keyDown(window, { key: 'F9' });
    expect(onCompleteDocument).not.toHaveBeenCalled();

    // Unmount blocking modal via React rerender -> F9 now fires cleanly
    rerender(<SalesPage {...salesProps} />);
    fireEvent.keyDown(window, { key: 'F9' });
    expect(onCompleteDocument).toHaveBeenCalledTimes(1);
  });

  it('4. ReturnInvoiceModal recovers isSubmitting state when quick return rejects', async () => {
    const onQuickReturn = vi.fn().mockRejectedValueOnce(new Error('Network error'));
    render(
      <ReturnInvoiceModal
        invoices={[]}
        onClose={vi.fn()}
        onSelectInvoice={vi.fn()}
        onQuickReturn={onQuickReturn}
      />
    );

    const quickBtn = screen.getByRole('button', { name: /Trả nhanh/i });
    fireEvent.click(quickBtn);
    await waitFor(() => {
      expect((quickBtn as HTMLButtonElement).disabled).toBe(false);
    });
    expect(onQuickReturn).toHaveBeenCalledTimes(1);
  });

  it('5. DraftCloseConfirmModal places safe button before destructive button', () => {
    render(
      <DraftCloseConfirmModal
        invoiceCode="HD001"
        customerName="Khách lẻ"
        documentKind="sales"
        onClose={vi.fn()}
        onConfirmDiscard={vi.fn()}
      />
    );

    const buttons = screen.getAllByRole('button');
    const safeIdx = buttons.findIndex((b) => b.textContent?.includes('Quay lại làm tiếp'));
    const destructiveIdx = buttons.findIndex((b) => b.textContent?.includes('Hủy phiếu bán'));
    expect(safeIdx).toBeGreaterThanOrEqual(0);
    expect(destructiveIdx).toBeGreaterThan(safeIdx);
  });

  it('6. Dynamic multi-tenant registry supports CS03 from env without leaking CS01/CS02 branding', () => {
    const configs = buildTenantConfigsFromEnv({
      TENANT_CS03_DB: '.runtime-data/tenants/CS03.sqlite',
      TENANT_CS03_NAME: 'Cơ sở Thủ Đức'
    });
    expect(configs.CS03).toMatchObject({
      code: 'CS03',
      name: 'Cơ sở Thủ Đức',
      dbPath: '.runtime-data/tenants/CS03.sqlite'
    });

    expect(normalizeStoreCode('CS03')).toBe('CS03');
    const tpl = getDefaultTemplate('sales', 'CS03');
    expect(tpl.company?.name || '').not.toContain('THỦ ĐỨC');
    expect(tpl.company?.name || '').not.toContain('TRUNG TÂM');

    const historyTpl = getTenantCustomerHistoryTemplate('CS03', 'Cơ sở Thủ Đức');
    expect(historyTpl.company.name).toBe('CƠ SỞ THỦ ĐỨC');
  });

  it('7. verifyStoreCredentials authenticates CS03 staff stored in targetStore.staff', () => {
    const cs03Store = {
      staff: [
        {
          id: 'cs03-admin',
          code: 'admin_cs03',
          username: 'admin_cs03',
          name: 'Quản trị viên (Thủ Đức)',
          role: 'admin',
          password: 'Cs03Password!',
          status: 'active'
        }
      ]
    };

    const user = verifyStoreCredentials('CS03', 'admin_cs03', 'Cs03Password!', cs03Store);
    expect(user).toMatchObject({
      username: 'admin_cs03',
      role: 'admin',
      storeCode: 'CS03'
    });
  });

  it('8. Playwright PDF concurrency gate serializes concurrent renders (default limit = 1)', async () => {
    expect(getPdfRenderConcurrencyLimit()).toBe(1);
    let current = 0;
    let maxSeen = 0;
    const job = () =>
      runWithPdfRenderSlot(async () => {
        current += 1;
        maxSeen = Math.max(maxSeen, current);
        await new Promise((r) => setTimeout(r, 15));
        current -= 1;
        return true;
      });

    const results = await Promise.all([job(), job(), job()]);
    expect(results).toEqual([true, true, true]);
    expect(maxSeen).toBe(1);
  });

  it('9. Zero dead Tailwind v4 utility classes remain in src/pages and src/components', () => {
    const deadPattern = /\b(shadow-2xs|shadow-xs|backdrop-blur-xs|outline-hidden|border-3)\b/;
    const offenders: string[] = [];

    const scan = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scan(full);
        } else if (/\.(tsx|ts|jsx|js)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (deadPattern.test(text)) {
            offenders.push(full);
          }
        }
      }
    };

    scan(path.resolve(process.cwd(), 'src', 'pages'));
    scan(path.resolve(process.cwd(), 'src', 'components'));
    expect(offenders).toEqual([]);
  });
});
