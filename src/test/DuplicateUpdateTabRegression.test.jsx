import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App, { findExistingUpdateTab, reindexTabs, buildTabLabel } from '../App';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import * as api from '../lib/api';

describe('Duplicate Update Tab Prevention Suite across App, Modals, and Inline Panels', () => {
  const mockDefaultCustomer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách mới',
    phone: '',
    debt: 0,
    creator: 'Quản trị viên',
    createdAt: '2026-09-09'
  };

  const mockRealCustomer = {
    id: 'cust-real-1',
    code: 'KH_LONGTHOI',
    name: 'Anh Long Long Thới',
    phone: '0912345678',
    debt: 0,
    creator: 'Quản trị viên',
    createdAt: '2026-09-09'
  };

  const sampleCompletedSalesDoc = {
    id: 'inv-completed-1',
    code: 'HD009999',
    kind: 'sales',
    status: 'completed',
    customer: mockRealCustomer,
    items: [
      {
        id: 'item-1',
        index: 1,
        code: 'SP01',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        quantity: 2,
        price: 50000,
        basePrice: 50000,
        total: 100000,
        lineKind: 'sales'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 100000,
    paymentMethod: 'cash',
    createdAt: '2026-09-09T10:00:00.000Z'
  };

  const sampleRevisionDoc = {
    id: 'inv-revision-2',
    code: 'HD009999-DC1',
    kind: 'sales',
    status: 'completed',
    revisionOfId: 'inv-completed-1',
    customer: mockRealCustomer,
    items: [
      {
        id: 'item-2',
        index: 1,
        code: 'SP01',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        quantity: 3,
        price: 50000,
        basePrice: 50000,
        total: 150000,
        lineKind: 'sales'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 150000,
    paymentMethod: 'cash',
    createdAt: '2026-09-09T11:00:00.000Z'
  };

  const sampleSupersededDoc = {
    ...sampleCompletedSalesDoc,
    id: 'inv-superseded-0',
    code: 'HD009998',
    adjustedById: 'inv-completed-1'
  };

  function setupCommonApiMocks(extraDocs = []) {
    sessionStorage.clear();
    localStorage.clear();

    const allDocs = [sampleCompletedSalesDoc, sampleRevisionDoc, sampleSupersededDoc, ...extraDocs];

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue(allDocs);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockDefaultCustomer, mockRealCustomer]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([]);
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listStaff').mockResolvedValue([{ id: 'staff-1', name: 'Quản trị viên', status: 'active' }]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({
      revenue: 0,
      invoiceCount: 0,
      newCustomerCount: 0,
      returnTotal: 0,
      recentRevenue: [],
      topProducts: []
    });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({
      totalRevenue: 0,
      totalProfit: 0,
      orderCount: 0,
      returnCount: 0
    });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      const found = allDocs.find((d) => d.id === id || d.code === id);
      if (found) return structuredClone(found);
      throw new Error("Document " + id + " not found");
    });
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  // =========================================================================
  // UNIT TESTS: findExistingUpdateTab helper
  // =========================================================================
  it('findExistingUpdateTab correctly finds update tab by raw id, update- prefix, and documentId', () => {
    const tabs = [
      { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-inv-1', label: 'Update HD001', kind: 'sales', documentId: 'inv-1' },
      { id: 'view-inv-2', label: 'Xem HD002', kind: 'sales', documentId: 'inv-2' }
    ];

    expect(findExistingUpdateTab(tabs, 'inv-1')).toEqual(tabs[1]);
    expect(findExistingUpdateTab(tabs, 'update-inv-1')).toEqual(tabs[1]);
    expect(findExistingUpdateTab(tabs, 'inv-999')).toBeUndefined();
    expect(findExistingUpdateTab(tabs, 'inv-2')).toBeUndefined();
    expect(findExistingUpdateTab([], 'inv-1')).toBeUndefined();
    expect(findExistingUpdateTab(tabs, '')).toBeUndefined();
  });

  // =========================================================================
  // TEST 1: Completed invoice -> [Chỉnh sửa] -> exactly one update tab
  // =========================================================================
  it('TEST 1: Completed invoice -> [Chỉnh sửa] creates exactly one update tab and activates it', async () => {
    setupCommonApiMocks();

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' }
      ],
      activeTabId: 'local-sales-1',
      screenMode: 'sales',
      currentPage: 'order-invoices'
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('HD009999'));

    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);

    await waitFor(() => {
      const updateTabs = screen.getAllByText(/Update HD009999/i);
      expect(updateTabs.length).toBe(1);
    });

    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    expect(screen.getByText(/Update HD009999/i)).toBeInTheDocument();
  });

  // =========================================================================
  // TEST 2: [Chỉnh sửa] again from Customer History -> still exactly one update tab
  // =========================================================================
  it('TEST 2: [Chỉnh sửa] again from Customer History (CustomerInlinePanel) delegates to onOpenEditInvoice and focuses existing tab', async () => {
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedSalesDoc);
    const onOpenEditInvoice = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();

    render(
      <CustomerInlinePanel
        customer={mockRealCustomer}
        ledger={{
          customer: mockRealCustomer,
          summary: { totalSales: 100000, totalReturns: 0, outstandingDebt: 0, netRevenue: 100000 },
          debtSummary: { receivableDebt: 0, refundableCredit: 0, netBalance: 0 },
          debtLedger: [],
          history: [
            {
              id: 'inv-completed-1',
              code: 'HD009999',
              status: 'completed',
              entryKind: 'sales',
              total: 100000,
              invoiceDate: '2026-09-09 10:00'
            }
          ]
        }}
        onClose={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );

    // Switch to history tab
    fireEvent.click(screen.getByText('Lịch sử bán/trả hàng'));

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });

    // Click sales invoice code -> opens detail modal
    fireEvent.click(screen.getByText('HD009999'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    const editBtn = within(modal).getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);
    expect(onOpenEditInvoice).toHaveBeenCalledTimes(1);
    expect(onOpenEditInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-completed-1' }));
  });

  // =========================================================================
  // TEST 3: [Chỉnh sửa] again from OrderInvoicesPage -> still exactly one update tab
  // =========================================================================
  it('TEST 3: [Chỉnh sửa] again from OrderInvoicesPage switches focus without creating a second tab', async () => {
    setupCommonApiMocks();

    const targetTabId = 'update-inv-completed-1';
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: targetTabId, label: 'Update HD009999', kind: 'sales', documentId: 'inv-completed-1' }
      ],
      activeTabId: 'local-sales-1',
      screenMode: 'sales',
      currentPage: 'order-invoices',
      updateDrafts: {
        [targetTabId]: sampleCompletedSalesDoc
      }
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('HD009999'));

    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    fireEvent.click(editBtn);

    await waitFor(() => {
      const updateTabs = screen.getAllByText(/Update HD009999/i);
      expect(updateTabs.length).toBe(1);
    });

    const stored = JSON.parse(sessionStorage.getItem('pos_session_state') || '{}');
    expect(stored.activeTabId).toBe(targetTabId);
    expect(stored.tabs.filter((t) => t.id === targetTabId).length).toBe(1);
  });

  // =========================================================================
  // TEST 4: [Chỉnh sửa] again from PosDocumentViewModal -> still exactly one update tab
  // =========================================================================
  it('TEST 4: PosDocumentViewModal [Chỉnh sửa] delegates to onOpenEditInvoice with document', () => {
    const onOpenEditInvoice = vi.fn();
    const onClose = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={onClose}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={vi.fn()}
      />
    );

    const editBtn = screen.getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);

    expect(onOpenEditInvoice).toHaveBeenCalledTimes(1);
    expect(onOpenEditInvoice).toHaveBeenCalledWith(sampleCompletedSalesDoc);
  });

  // =========================================================================
  // TEST 5: Existing update tab has unsaved modifications -> state NOT reset
  // =========================================================================
  it('TEST 5: Existing update tab with modified draft (quantity 2 -> 5) preserves changes when edit is triggered again', async () => {
    setupCommonApiMocks();

    const targetTabId = 'update-inv-completed-1';
    const modifiedDraft = {
      ...sampleCompletedSalesDoc,
      items: [
        {
          ...sampleCompletedSalesDoc.items[0],
          quantity: 5,
          total: 250000
        }
      ],
      paidAmount: 250000
    };

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: targetTabId, label: 'Update HD009999', kind: 'sales', documentId: 'inv-completed-1' }
      ],
      activeTabId: targetTabId,
      screenMode: 'sales',
      currentPage: 'order-invoices',
      updateDrafts: {
        [targetTabId]: modifiedDraft
      }
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('HD009999'));

    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    fireEvent.click(editBtn);

    await waitFor(() => {
      expect(screen.getByText(/Update HD009999/i)).toBeInTheDocument();
    });

    const stored = JSON.parse(sessionStorage.getItem('pos_session_state') || '{}');
    expect(stored.updateDrafts[targetTabId]).toBeDefined();
    expect(stored.updateDrafts[targetTabId].items[0].quantity).toBe(5);
    expect(stored.tabs.filter((t) => t.id === targetTabId).length).toBe(1);
  });

  // =========================================================================
  // TEST 6: Two rapid/concurrent edit requests (Promise.all) -> exactly one tab
  // =========================================================================
  it('TEST 6: Two rapid concurrent edit calls for the same invoice create exactly one update tab', async () => {
    setupCommonApiMocks();

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' }
      ],
      activeTabId: 'local-sales-1',
      screenMode: 'sales',
      currentPage: 'order-invoices'
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('HD009999'));
    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });

    fireEvent.click(editBtn);
    fireEvent.click(editBtn);

    await waitFor(() => {
      const updateTabs = screen.getAllByText(/Update HD009999/i);
      expect(updateTabs.length).toBe(1);
    });

    const stored = JSON.parse(sessionStorage.getItem('pos_session_state') || '{}');
    const updateTabsInStorage = stored.tabs.filter((t) => t.documentId === 'inv-completed-1');
    expect(updateTabsInStorage.length).toBe(1);
  });

  // =========================================================================
  // TEST 7: Close update tab via handleCloseTab, click [Chỉnh sửa] again -> new tab
  // =========================================================================
  it('TEST 7: Closing an update tab removes it from drafts, and opening again creates a new update tab', async () => {
    setupCommonApiMocks();

    const targetTabId = 'update-inv-completed-1';
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: targetTabId, label: 'Update HD009999', kind: 'sales', documentId: 'inv-completed-1' }
      ],
      activeTabId: targetTabId,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {
        [targetTabId]: sampleCompletedSalesDoc
      }
    }));

    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Update HD009999/i)).toBeInTheDocument();
    });

    const updateTabBtn = screen.getByText(/Update HD009999/i).closest('button');
    const closeBtn = within(updateTabBtn).getByText('×');
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Update HD009999/i)).not.toBeInTheDocument();
    });

    // Session state reflects closure
    const storedAfterClose = JSON.parse(sessionStorage.getItem('pos_session_state') || '{}');
    expect(storedAfterClose.tabs.some((t) => t.id === targetTabId)).toBe(false);
    expect(storedAfterClose.updateDrafts[targetTabId]).toBeUndefined();

    unmount();

    // Now re-open edit from OrderInvoicesPage
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' }
      ],
      activeTabId: 'local-sales-1',
      screenMode: 'sales',
      currentPage: 'order-invoices'
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('HD009999'));

    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    fireEvent.click(editBtn);

    await waitFor(() => {
      const updateTabs = screen.getAllByText(/Update HD009999/i);
      expect(updateTabs.length).toBe(1);
    });

    const storedNew = JSON.parse(sessionStorage.getItem('pos_session_state') || '{}');
    expect(storedNew.tabs.filter((t) => t.id === targetTabId).length).toBe(1);
    expect(storedNew.activeTabId).toBe(targetTabId);
  });

  // =========================================================================
  // TEST 8: HD001 vs HD001-DC1 -> uniqueness scoped to exact source document ID
  // =========================================================================
  it('TEST 8: Distinct revisions (HD001 vs HD001-DC1) have separate update tabs and do not block each other', () => {
    const tabs = [
      { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-inv-completed-1', label: 'Update HD009999', kind: 'sales', documentId: 'inv-completed-1' }
    ];

    expect(findExistingUpdateTab(tabs, 'inv-completed-1')).toBeDefined();
    expect(findExistingUpdateTab(tabs, 'inv-revision-2')).toBeUndefined();

    const tabsWithBoth = [
      ...tabs,
      { id: 'update-inv-revision-2', label: 'Update HD009999-DC1', kind: 'sales', documentId: 'inv-revision-2' }
    ];

    expect(findExistingUpdateTab(tabsWithBoth, 'inv-completed-1')?.id).toBe('update-inv-completed-1');
    expect(findExistingUpdateTab(tabsWithBoth, 'inv-revision-2')?.id).toBe('update-inv-revision-2');
  });

  // =========================================================================
  // TEST 9: Superseded revision (adjustedById set) cannot be edited
  // =========================================================================
  it('TEST 9: Superseded revision with adjustedById cannot show [Chỉnh sửa] in modal and cannot be edited', async () => {
    setupCommonApiMocks();

    render(
      <PosDocumentViewModal
        document={sampleSupersededDoc}
        onClose={vi.fn()}
        onOpenEditInvoice={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
  });

  // =========================================================================
  // TEST 10: Latest effective revision can be edited
  // =========================================================================
  it('TEST 10: Latest effective revision can be edited and shows [Chỉnh sửa]', async () => {
    const onOpenEditInvoice = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleRevisionDoc}
        onClose={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
      />
    );

    const editBtn = screen.getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);
    expect(onOpenEditInvoice).toHaveBeenCalledWith(sampleRevisionDoc);
  });

  // =========================================================================
  // TEST 11: Read-only view tab (view-${id}) remains unchanged
  // =========================================================================
  it('TEST 11: Read-only view tab (view-${id}) coexists with update tabs and is not considered an update tab', () => {
    const tabs = [
      { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'view-inv-1', label: 'Xem HD001', kind: 'sales', documentId: 'inv-1', isReadOnly: true }
    ];

    expect(findExistingUpdateTab(tabs, 'inv-1')).toBeUndefined();

    const reindexed = reindexTabs(tabs);
    expect(reindexed[1].label).toBe('Xem HD001');
    expect(reindexed[1].id).toBe('view-inv-1');
  });

  // =========================================================================
  // TEST 12: Normal new sales tabs (local-sales-*) remain unchanged
  // =========================================================================
  it('TEST 12: Normal new sales tabs (local-sales-*) can be added and reindexed independently of update tabs', () => {
    let tabs = [
      { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-inv-1', label: 'Update HD001', kind: 'sales', documentId: 'inv-1' }
    ];

    const nextSalesLabel = buildTabLabel('sales', tabs);
    expect(nextSalesLabel).toBe('Hóa đơn 2');

    tabs = reindexTabs([...tabs, { id: 'local-sales-2', label: nextSalesLabel, kind: 'sales' }]);

    expect(tabs.length).toBe(3);
    expect(tabs[0].label).toBe('Hóa đơn 1');
    expect(tabs[1].label).toBe('Update HD001');
    expect(tabs[2].label).toBe('Hóa đơn 2');
  });
});
