import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { reindexTabs, buildTabLabel } from '../App';
import { ReturnPage } from '../pages/ReturnPage';
import type { InvoiceTab, SalesInvoiceState, PosDocumentTotals, Customer } from '../types/sales';

describe('POS Tab Management & Reindexing Logic', () => {
  // TEST A: Xóa tab giữa
  // 1, 2, 3 -> xóa 2 -> 1, 2 -> thêm mới -> 1, 2, 3
  it('TEST A: Deleting middle tab reindexes remaining tabs and next tab gets correct number', () => {
    let tabs: InvoiceTab[] = [
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 3', kind: 'sales' }
    ];

    // Xóa tab 2 (doc-s2)
    const afterDelete = reindexTabs(tabs.filter((t) => t.id !== 'doc-s2'));
    expect(afterDelete).toEqual([
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 2', kind: 'sales' }
    ]);

    // Bấm + thêm tab sales mới
    const newSalesLabel = buildTabLabel('sales', afterDelete);
    expect(newSalesLabel).toBe('Hóa đơn 3');

    const afterAdd = reindexTabs([...afterDelete, { id: 'doc-s4', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-s4', label: 'Hóa đơn 3', kind: 'sales' }
    ]);
  });

  // TEST B: Xóa tab đầu
  // 1, 2, 3 -> xóa 1 -> 1, 2 -> thêm mới -> 1, 2, 3
  it('TEST B: Deleting first tab reindexes remaining tabs and next tab gets correct number', () => {
    let tabs: InvoiceTab[] = [
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 3', kind: 'sales' }
    ];

    // Xóa tab 1 (doc-s1)
    const afterDelete = reindexTabs(tabs.filter((t) => t.id !== 'doc-s1'));
    expect(afterDelete).toEqual([
      { id: 'doc-s2', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 2', kind: 'sales' }
    ]);

    // Bấm + thêm tab sales mới
    const newSalesLabel = buildTabLabel('sales', afterDelete);
    expect(newSalesLabel).toBe('Hóa đơn 3');

    const afterAdd = reindexTabs([...afterDelete, { id: 'doc-s4', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-s2', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-s4', label: 'Hóa đơn 3', kind: 'sales' }
    ]);
  });

  // TEST C: Lỗi 2 - Dấu + ở tab Trả hàng tạo ra tab Bán hàng
  // Chỉ có 1 tab Trả hàng 1 -> Bấm "+" -> Tab 1: Trả hàng 1, Tab 2: Hóa đơn 1
  it('TEST C: Clicking + when only 1 Return tab exists creates Sales tab Hóa đơn 1', () => {
    const tabs: InvoiceTab[] = [
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' }
    ];

    // Dấu + luôn gọi tạo tab sales
    const newSalesLabel = buildTabLabel('sales', tabs);
    expect(newSalesLabel).toBe('Hóa đơn 1');

    const afterAdd = reindexTabs([...tabs, { id: 'doc-s1', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' }
    ]);
  });

  // TEST D: Kết hợp sales + return
  // Tab 1: Hóa đơn 1, Tab 2: Trả hàng 1 -> Đang ở Tab 2, bấm "+" -> Thêm Hóa đơn 2
  it('TEST D: Clicking + while active on Return tab creates next Sales tab (Hóa đơn 2)', () => {
    const tabs: InvoiceTab[] = [
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' }
    ];

    // Dấu + luôn gọi tạo tab sales
    const newSalesLabel = buildTabLabel('sales', tabs);
    expect(newSalesLabel).toBe('Hóa đơn 2');

    const afterAdd = reindexTabs([...tabs, { id: 'doc-s2', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-s2', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
  });

  // TEST E: Nhiều tab trả hàng
  // Tab 1: Trả hàng 1, Tab 2: Trả hàng 2 -> Bấm "+" -> Thêm Hóa đơn 1
  it('TEST E: Clicking + when only multiple Return tabs exist creates Hóa đơn 1', () => {
    const tabs: InvoiceTab[] = [
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-r2', label: 'Trả hàng 2', kind: 'return' }
    ];

    const newSalesLabel = buildTabLabel('sales', tabs);
    expect(newSalesLabel).toBe('Hóa đơn 1');

    const afterAdd = reindexTabs([...tabs, { id: 'doc-s1', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-r2', label: 'Trả hàng 2', kind: 'return' },
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' }
    ]);
  });

  // TEST F: Xóa tab khi có cả sales và return
  // Tab 1: Hóa đơn 1, Tab 2: Trả hàng 1, Tab 3: Trả hàng 2 -> Xóa Tab 2 (Trả hàng 1)
  // -> Tab 1: Hóa đơn 1, Tab 2: Trả hàng 1 (reindexed từ Trả hàng 2) -> Bấm "+" -> thêm Hóa đơn 2
  it('TEST F: Deleting Return 1 reindexes Return 2 to Return 1, and + adds Hóa đơn 2', () => {
    const tabs: InvoiceTab[] = [
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-r1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-r2', label: 'Trả hàng 2', kind: 'return' }
    ];

    // Xóa Tab 2 (doc-r1)
    const afterDelete = reindexTabs(tabs.filter((t) => t.id !== 'doc-r1'));
    expect(afterDelete).toEqual([
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-r2', label: 'Trả hàng 1', kind: 'return' }
    ]);

    // Bấm "+" -> tạo tab sales mới
    const newSalesLabel = buildTabLabel('sales', afterDelete);
    expect(newSalesLabel).toBe('Hóa đơn 2');

    const afterAdd = reindexTabs([...afterDelete, { id: 'doc-s2', label: newSalesLabel, kind: 'sales' }]);
    expect(afterAdd).toEqual([
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-r2', label: 'Trả hàng 1', kind: 'return' },
      { id: 'doc-s2', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
  });

  // TEST G: CRITICAL DATA ISOLATION
  // Document data (items, customer, etc.) is keyed by document id and MUST NOT be swapped or altered
  it('TEST G: Data isolation is preserved when tabs are reindexed', () => {
    const documentsById: Record<string, Partial<SalesInvoiceState>> = {
      'doc-1': {
        id: 'doc-1',
        customer: { id: 'c1', name: 'Khách A', code: 'KA', debt: 0, creator: 'Admin', createdAt: '2026-01-01' },
        items: [{ id: 'item-1', name: 'Gạch 60x60', quantity: 10, price: 200000, total: 2000000, index: 1, code: 'G60', unit: 'Thùng' }]
      },
      'doc-2': {
        id: 'doc-2',
        customer: { id: 'c2', name: 'Khách B', code: 'KB', debt: 500000, creator: 'Admin', createdAt: '2026-01-01' },
        items: [{ id: 'item-2', name: 'Keo dán gạch', quantity: 5, price: 150000, total: 750000, index: 1, code: 'KEO', unit: 'Bao' }]
      },
      'doc-3': {
        id: 'doc-3',
        customer: { id: 'c3', name: 'Khách C', code: 'KC', debt: 0, creator: 'Admin', createdAt: '2026-01-01' },
        items: [{ id: 'item-3', name: 'Xi măng', quantity: 20, price: 90000, total: 1800000, index: 1, code: 'XM', unit: 'Bao' }]
      }
    };

    let tabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
    ];

    // Xóa tab 2
    const remainingTabs = reindexTabs(tabs.filter((t) => t.id !== 'doc-2'));

    // Tab 3 được đổi label thành "Hóa đơn 2", nhưng id vẫn là "doc-3"
    expect(remainingTabs[1].id).toBe('doc-3');
    expect(remainingTabs[1].label).toBe('Hóa đơn 2');

    // Truy xuất document của tab thứ 2 (hiện có label "Hóa đơn 2")
    const docForTab2 = documentsById[remainingTabs[1].id];
    expect(docForTab2.customer?.name).toBe('Khách C');
    expect(docForTab2.items?.[0].name).toBe('Xi măng');

    // Document của tab 1 vẫn nguyên vẹn
    const docForTab1 = documentsById[remainingTabs[0].id];
    expect(docForTab1.customer?.name).toBe('Khách A');
    expect(docForTab1.items?.[0].name).toBe('Gạch 60x60');
  });

  // TEST H: Preserves custom labels on update tabs
  it('TEST H: Update tabs retain their custom labels and do not conflict with reindexing', () => {
    const tabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-inv-100', label: 'Update HD-100', kind: 'sales', documentId: 'inv-100' },
      { id: 'doc-3', label: 'Hóa đơn 2', kind: 'sales' }
    ];

    // Xóa tab doc-1
    const reindexed = reindexTabs(tabs.filter((t) => t.id !== 'doc-1'));
    expect(reindexed).toEqual([
      { id: 'update-inv-100', label: 'Update HD-100', kind: 'sales', documentId: 'inv-100' },
      { id: 'doc-3', label: 'Hóa đơn 1', kind: 'sales' }
    ]);
  });
});

describe('POS Tab UI Component Tests', () => {
  const dummyCustomer: Customer = {
    id: 'cust-1',
    code: 'KH01',
    name: 'Khách Lẻ',
    phone: '',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-01-01'
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 0,
    totalQuantity: 0,
    grossTotal: 0,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 0,
    paidAmount: 0,
    remainingAmount: 0
  };

  it('ReturnPage: renders tabs and clicking + triggers onAddTab', async () => {
    const user = userEvent.setup();
    const onAddTab = vi.fn();
    const onCloseTab = vi.fn();
    const onSelectTab = vi.fn();

    const tabs: InvoiceTab[] = [
      { id: 'ret-1', label: 'Trả hàng 1', kind: 'return' }
    ];

    render(
      <ReturnPage
        tabs={tabs}
        activeTabId="ret-1"
        menuOpen={false}
        items={[]}
        customer={dummyCustomer}
        products={[]}
        customers={[dummyCustomer]}
        totals={dummyTotals}
        status="draft"
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenOrdersPage={vi.fn()}
        onOpenReportsPage={vi.fn()}
        onOpenPaymentReceiptModal={vi.fn()}
        onSearchReturnProduct={vi.fn()}
        onSearchExchangeProduct={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onAssignCustomer={vi.fn()}
        onDiscountChange={vi.fn()}
        onFeeChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onCompleteDocument={vi.fn()}
        onSelectTab={onSelectTab}
        onAddTab={onAddTab}
        onCloseTab={onCloseTab}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onUnitChange={vi.fn()}
        onPriceBookChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
      />
    );

    // Tab label is rendered
    expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();

    // Plus button exists with aria-label="Thêm tab sales"
    const plusButton = screen.getByRole('button', { name: 'Thêm tab sales' });
    expect(plusButton).toBeInTheDocument();

    await user.click(plusButton);
    expect(onAddTab).toHaveBeenCalledTimes(1);
  });

  // Interactive full simulation in React
  it('Simulated POS UI Tab Workflow: 1, 2, 3 -> delete 2 -> 1, 2 -> click + -> 1, 2, 3', async () => {
    const user = userEvent.setup();

    function PosTabsWrapper() {
      const [tabs, setTabs] = useState<InvoiceTab[]>([
        { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
        { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
      ]);
      const [activeTabId, setActiveTabId] = useState('doc-2');

      const handleClose = (id: string) => {
        if (tabs.length <= 1) return;
        const closedIndex = tabs.findIndex((tab) => tab.id === id);
        const filtered = tabs.filter((tab) => tab.id !== id);
        if (activeTabId === id) {
          const nextIndex = Math.min(closedIndex >= 0 ? closedIndex : 0, filtered.length - 1);
          setActiveTabId(filtered[nextIndex].id);
        }
        setTabs((current) => {
          if (current.length <= 1) return current;
          return reindexTabs(current.filter((tab) => tab.id !== id));
        });
      };

      const handleAddSales = () => {
        setTabs((current) => {
          const nextTab = {
            id: `doc-${Date.now()}`,
            label: buildTabLabel('sales', current),
            kind: 'sales' as const
          };
          return reindexTabs([...current, nextTab]);
        });
      };

      return (
        <div>
          <div data-testid="tab-container">
            {tabs.map((tab) => (
              <div key={tab.id} data-testid={`tab-${tab.id}`}>
                <span data-testid={`label-${tab.id}`}>{tab.label}</span>
                <button
                  type="button"
                  data-testid={`close-${tab.id}`}
                  onClick={() => handleClose(tab.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button type="button" data-testid="add-btn" onClick={handleAddSales}>
            ＋
          </button>
          <span data-testid="active-id">{activeTabId}</span>
        </div>
      );
    }

    render(<PosTabsWrapper />);

    // Initial state: 3 tabs
    expect(screen.getByTestId('label-doc-1').textContent).toBe('Hóa đơn 1');
    expect(screen.getByTestId('label-doc-2').textContent).toBe('Hóa đơn 2');
    expect(screen.getByTestId('label-doc-3').textContent).toBe('Hóa đơn 3');
    expect(screen.getByTestId('active-id').textContent).toBe('doc-2');

    // Delete Tab 2
    await user.click(screen.getByTestId('close-doc-2'));

    // Remaining: doc-1 (Hóa đơn 1) and doc-3 (reindexed to Hóa đơn 2)
    expect(screen.queryByTestId('tab-doc-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('label-doc-1').textContent).toBe('Hóa đơn 1');
    expect(screen.getByTestId('label-doc-3').textContent).toBe('Hóa đơn 2');
    // Active tab correctly shifted to adjacent tab doc-3
    expect(screen.getByTestId('active-id').textContent).toBe('doc-3');

    // Click +
    await user.click(screen.getByTestId('add-btn'));

    // Now 3 tabs: Hóa đơn 1, Hóa đơn 2, Hóa đơn 3
    const allLabels = screen.getAllByTestId(/label-/).map((el) => el.textContent);
    expect(allLabels).toEqual(['Hóa đơn 1', 'Hóa đơn 2', 'Hóa đơn 3']);
  });
});
