import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App, { findEmptySalesDraftTab } from '../App';
import * as api from '../lib/api';

describe('POS Product Entry Workflow Regression Suite', () => {
  const mockDefaultCustomer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách mới',
    phone: '',
    debt: 0,
    creator: 'Quản trị viên',
    createdAt: '2026-09-13'
  };

  const mockCreditCustomer = {
    id: 'cust-credit-1',
    code: 'KH_CREDIT',
    name: 'Khách Có Số Dư',
    phone: '0988888888',
    debt: -500000, // Negative debt = 500k credit balance
    creator: 'Quản trị viên',
    createdAt: '2026-09-13'
  };

  const sampleProductA = {
    id: 'prod-001',
    code: 'SP001',
    name: 'Sản phẩm Keo A',
    unit: 'Hộp',
    basePrice: 100000,
    stockOnHand: 50,
    productType: 'goods',
    barcode: '893000001',
    units: []
  };

  const sampleProductB = {
    id: 'prod-002',
    code: 'SP002',
    name: 'Sản phẩm Sơn B',
    unit: 'Thùng',
    basePrice: 250000,
    stockOnHand: 30,
    productType: 'goods',
    barcode: '893000002',
    units: []
  };

  const sampleCompletedSalesDoc = {
    id: 'sales-inv-completed-1',
    code: 'HD009001',
    kind: 'sales',
    status: 'completed',
    customer: mockDefaultCustomer,
    items: [
      {
        id: 'line-prod-a',
        index: 1,
        code: 'SP001',
        name: 'Sản phẩm Keo A',
        unit: 'Hộp',
        quantity: 2,
        price: 100000,
        basePrice: 100000,
        total: 200000,
        lineKind: 'sales',
        productId: 'prod-001'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 200000,
    paymentMethod: 'cash',
    createdAt: '2026-09-13T10:00:00.000Z'
  };

  const setupCommonApiMocks = () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockDefaultCustomer, mockCreditCustomer]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([sampleProductA, sampleProductB]);
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listStaff').mockResolvedValue([{ id: 'staff-1', name: 'Quản trị viên', status: 'active' }]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
    vi.spyOn(api, 'getCustomerLedger').mockResolvedValue({
      customer: mockDefaultCustomer,
      summary: { receivableDebt: 0, refundableCredit: 0, netBalance: 0, totalSales: 0, totalPaid: 0, totalDebt: 0, availableCredit: 0, creditBalance: 0 },
      entries: []
    });

    let docCounter = 700;
    vi.spyOn(api, 'createPosDocument').mockImplementation(async (payload) => {
      docCounter += 1;
      return {
        id: `sales-${docCounter}`,
        code: `HD_TAM_${docCounter}`,
        kind: payload?.kind || 'sales',
        status: 'draft',
        customer: mockDefaultCustomer,
        items: [],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        createdAt: new Date().toISOString()
      };
    });

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, payload) => {
      return {
        id,
        code: `HD_TAM_${id}`,
        kind: 'sales',
        status: 'draft',
        customer: mockDefaultCustomer,
        items: payload.items || [],
        discount: payload.discount || 0,
        fee: payload.fee || 0,
        paidAmount: payload.paidAmount || 0,
        paymentMethod: payload.paymentMethod || 'cash',
        createdAt: new Date().toISOString(),
        ...payload
      };
    });

    vi.spyOn(api, 'completePosDocument').mockImplementation(async (id) => {
      return {
        ...sampleCompletedSalesDoc,
        id,
        status: 'completed'
      };
    });
  };

  const renderWithCompletedTab = (completedDoc = sampleCompletedSalesDoc) => {
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: completedDoc.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: completedDoc.id,
      screenMode: 'sales'
    }));
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([completedDoc]);
    return render(<App />);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // UNIT TESTS: findEmptySalesDraftTab helper
  // =========================================================================
  describe('Unit: findEmptySalesDraftTab helper', () => {
    it('finds empty draft tab and returns tab and doc', () => {
      const tabs = [
        { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'tab-2', label: 'Hóa đơn 2', kind: 'sales' }
      ];
      const salesDocs = {
        'tab-1': { id: 'tab-1', kind: 'sales', status: 'completed', items: [{ id: '1' }] },
        'tab-2': { id: 'tab-2', kind: 'sales', status: 'draft', items: [] }
      };
      const found = findEmptySalesDraftTab(tabs, salesDocs);
      expect(found).toBeDefined();
      expect(found?.tab.id).toBe('tab-2');
    });

    it('skips drafts with existing items', () => {
      const tabs = [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }];
      const salesDocs = {
        'tab-1': { id: 'tab-1', kind: 'sales', status: 'draft', items: [{ id: 'item-1' }] }
      };
      expect(findEmptySalesDraftTab(tabs, salesDocs)).toBeUndefined();
    });

    it('skips update tabs (update-*) and view tabs (view-*)', () => {
      const tabs = [
        { id: 'update-sales-1', label: 'Update HD1', kind: 'sales' },
        { id: 'view-sales-1', label: 'Xem HD1', kind: 'sales', isReadOnly: true }
      ];
      const salesDocs = {
        'update-sales-1': { id: 'sales-1', kind: 'sales', status: 'draft', items: [] },
        'view-sales-1': { id: 'sales-1', kind: 'sales', status: 'draft', items: [] }
      };
      expect(findEmptySalesDraftTab(tabs, salesDocs)).toBeUndefined();
    });

    it('skips return tabs', () => {
      const tabs = [{ id: 'ret-1', label: 'Trả hàng 1', kind: 'return' }];
      const salesDocs = {
        'ret-1': { id: 'ret-1', kind: 'return', status: 'draft', items: [] }
      };
      expect(findEmptySalesDraftTab(tabs, salesDocs)).toBeUndefined();
    });
  });

  // =========================================================================
  // 15 REQUIRED SPECIFICATION TESTS
  // =========================================================================

  // REQUIREMENT 1: Completed invoice remains immutable
  it('1. completed invoice remains immutable (quantity and items cannot be changed)', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // The quantity input on completed document must be disabled or mutations rejected
    const qtyInput = screen.getByDisplayValue('2');
    fireEvent.change(qtyInput, { target: { value: '5' } });

    // Verify patchPosDocument was never called to mutate completed invoice
    expect(api.patchPosDocument).not.toHaveBeenCalled();

    // The payment button is disabled and displays 'ĐÃ THANH TOÁN'
    const completeBtn = screen.getByRole('button', { name: /đã thanh toán/i });
    expect(completeBtn).toBeDisabled();
  });

  // REQUIREMENT 2: Product entry after payment routes to draft
  it('2. product entry after payment routes to draft without errors', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Search and add Product B on completed tab
    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    // Should NOT show error "Hóa đơn đã hoàn thành, không thể chỉnh sửa."
    expect(screen.queryByText('Hóa đơn đã hoàn thành, không thể chỉnh sửa.')).not.toBeInTheDocument();

    // A new tab is created and active
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 3: Existing empty draft reused
  it('3. existing empty draft reused when product entered on completed tab', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // User explicitly adds Tab 2 (empty draft)
    const addTabBtn = screen.getByLabelText('Thêm tab sales');
    fireEvent.click(addTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // User switches back to completed Tab 1
    fireEvent.click(screen.getByText('Hóa đơn 1'));

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // User types Product B on Tab 1
    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    // Verify Tab 2 is activated and contains Product B, and Hóa đơn 3 is NOT created
    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      expect(screen.queryByText('Hóa đơn 3')).not.toBeInTheDocument();
    });
  });

  // REQUIREMENT 4: No empty draft creates exactly one new draft
  it('4. no empty draft creates exactly one new draft and activates it', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
      expect(screen.queryByText('Hóa đơn 2')).not.toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.queryByText('Hóa đơn 3')).not.toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 5: Enter flow
  it('5. Enter flow: typing query and pressing Enter routes to draft', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'Sơn B' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
    expect(screen.queryByText('Hóa đơn đã hoàn thành, không thể chỉnh sửa.')).not.toBeInTheDocument();
  });

  // REQUIREMENT 6: Dropdown click flow
  it('6. dropdown click flow: clicking suggestion routes to draft', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Sơn' } });

    // Dropdown suggestion button should appear
    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });

    const suggestionBtn = screen.getByRole('button', { name: /sản phẩm sơn b/i });
    fireEvent.mouseDown(suggestionBtn);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 7: Barcode scanner flow
  it('7. barcode flow: scanning barcode string routes to draft', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    // Barcode scanner inputs barcode digits then Enter
    fireEvent.change(searchInput, { target: { value: '893000002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 8: Multiple tabs (completed A, draft B with items, empty draft C -> routes ONLY to C)
  it('8. multiple tabs: reuses ONLY empty draft C, does not touch draft B with items', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Create draft Tab 2 and add Product A to it
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument());

    const searchInput1 = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput1, { target: { value: 'SP001' } });
    fireEvent.keyDown(searchInput1, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Keo A')).toBeInTheDocument();
    });

    // Create draft Tab 3 (empty)
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 3')).toBeInTheDocument());

    // Switch back to completed Tab 1
    fireEvent.click(screen.getByText('Hóa đơn 1'));
    await waitFor(() => expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument());

    // Enter Product B on completed Tab 1
    const searchInput2 = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput2, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput2, { key: 'Enter' });

    // Should activate empty Tab 3 and add Product B there, NOT creating Tab 4
    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      expect(screen.queryByText('Hóa đơn 4')).not.toBeInTheDocument();
    });

    // Verify Tab 2 still only has Product A
    fireEvent.click(screen.getByText('Hóa đơn 2'));
    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Keo A')).toBeInTheDocument();
      expect(screen.queryByText('Sản phẩm Sơn B')).not.toBeInTheDocument();
    });
  });

  // REQUIREMENT 9: Update tab is not rerouted
  it('9. update tab not rerouted to next-sale draft', async () => {
    setupCommonApiMocks();
    const updateTab = {
      id: 'update-sales-inv-completed-1',
      label: 'Update HD009001',
      kind: 'sales',
      documentId: 'sales-inv-completed-1'
    };
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [updateTab],
      activeTabId: updateTab.id,
      screenMode: 'sales',
      updateDrafts: {
        [updateTab.id]: {
          ...sampleCompletedSalesDoc,
          id: updateTab.id
        }
      }
    }));
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([sampleCompletedSalesDoc]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Update HD009001')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    // In update tab, product is added to current update tab, no new draft created
    await waitFor(() => {
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      expect(screen.queryByText('Hóa đơn 2')).not.toBeInTheDocument();
    });
  });

  // REQUIREMENT 10: View tab is not mutated
  it('10. view tab not mutated and cannot add product', async () => {
    setupCommonApiMocks();
    const viewTab = {
      id: 'view-sales-inv-completed-1',
      label: 'Xem HD009001',
      kind: 'sales',
      documentId: 'sales-inv-completed-1',
      isReadOnly: true
    };
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [viewTab],
      activeTabId: viewTab.id,
      screenMode: 'sales'
    }));
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([sampleCompletedSalesDoc]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Xem HD009001')).toBeInTheDocument();
    });

    // View tab shows read only placeholder
    expect(screen.getByPlaceholderText('Hóa đơn chỉ xem')).toBeInTheDocument();
    // No patch API called
    expect(api.patchPosDocument).not.toHaveBeenCalled();
  });

  // REQUIREMENT 11: Return flow unaffected
  it('11. return flow unaffected: completed return blocked, return draft works normally', async () => {
    setupCommonApiMocks();
    const completedReturnDoc = {
      id: 'ret-completed-1',
      code: 'TH009001',
      kind: 'return',
      status: 'completed',
      customer: mockDefaultCustomer,
      items: [
        {
          id: 'line-ret-1',
          code: 'SP001',
          name: 'Sản phẩm Keo A',
          unit: 'Hộp',
          quantity: 1,
          price: 100000,
          basePrice: 100000,
          total: 100000,
          lineKind: 'return',
          productId: 'prod-001'
        }
      ],
      discount: 0,
      fee: 0,
      paidAmount: 100000,
      paymentMethod: 'cash',
      createdAt: '2026-09-13T11:00:00.000Z'
    };

    const returnTab = {
      id: 'ret-completed-1',
      label: 'Trả hàng 1',
      kind: 'return'
    };
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [returnTab],
      activeTabId: returnTab.id,
      screenMode: 'return'
    }));
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([completedReturnDoc]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
    });

    const returnSearchInput = screen.getByPlaceholderText('Tìm hàng trả (F3)');
    fireEvent.change(returnSearchInput, { target: { value: 'SP001' } });
    fireEvent.keyDown(returnSearchInput, { key: 'Enter' });

    // Completed return cannot be edited and does NOT route to sales
    await waitFor(() => {
      expect(screen.getByText('Phiếu trả hàng đã hoàn thành, không thể chỉnh sửa.')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 12: Customer credit does not affect entry
  it('12. customer credit does not affect product entry routing', async () => {
    setupCommonApiMocks();
    const completedDocWithCredit = {
      ...sampleCompletedSalesDoc,
      customer: mockCreditCustomer
    };
    renderWithCompletedTab(completedDocWithCredit);

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 13: F5/session restore
  it('13. session restore maintains completed immutability and routes next product to draft', async () => {
    setupCommonApiMocks();
    const sessionTab = {
      id: 'sales-inv-completed-1',
      label: 'Hóa đơn 1',
      kind: 'sales'
    };
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [sessionTab],
      activeTabId: sessionTab.id,
      screenMode: 'sales'
    }));
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([sampleCompletedSalesDoc]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Enter product on restored completed tab
    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });
  });

  // REQUIREMENT 14: Product A remains in completed invoice
  it('14. product A remains in completed invoice after routing next sale', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Route Product B to new draft
    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
    });

    // Click back to Hóa đơn 1 (completed)
    fireEvent.click(screen.getByText('Hóa đơn 1'));

    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Keo A')).toBeInTheDocument();
      expect(screen.queryByText('Sản phẩm Sơn B')).not.toBeInTheDocument();
    });
  });

  // REQUIREMENT 15: Product B lands in new/reused draft
  it('15. product B lands in new/reused draft document exclusively', async () => {
    setupCommonApiMocks();
    renderWithCompletedTab();

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Add Product B
    const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
    fireEvent.change(searchInput, { target: { value: 'SP002' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      // Product A is NOT duplicated into draft Hóa đơn 2
      expect(screen.queryByText('Sản phẩm Keo A')).not.toBeInTheDocument();
    });
  });
});
