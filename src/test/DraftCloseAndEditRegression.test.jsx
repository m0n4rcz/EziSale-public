import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '../App';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomersPage } from '../pages/CustomersPage';
import { OrderInvoicesPage } from '../pages/OrderInvoicesPage';
import * as api from '../lib/api';

describe('Draft Close Confirmation + Scoped Discard + [Chỉnh sửa] Restoration Suite', () => {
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

  const sampleAdjustedSalesDoc = {
    ...sampleCompletedSalesDoc,
    id: 'inv-adjusted-1',
    code: 'HD008888',
    adjustedById: 'inv-adj-superseded'
  };

  const sampleCancelledSalesDoc = {
    ...sampleCompletedSalesDoc,
    id: 'inv-cancelled-1',
    code: 'HD007777',
    status: 'cancelled'
  };

  const sampleCompletedReturnDoc = {
    id: 'ret-completed-1',
    code: 'TH001111',
    kind: 'return',
    status: 'completed',
    customer: mockRealCustomer,
    items: [
      {
        id: 'ret-item-1',
        index: 1,
        code: 'SP01',
        name: 'Sản phẩm 1',
        unit: 'Cái',
        quantity: 1,
        price: 50000,
        basePrice: 50000,
        total: 50000,
        lineKind: 'return'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 50000,
    paymentMethod: 'cash',
    createdAt: '2026-09-09T10:30:00.000Z'
  };

  const sampleDraftReturnDoc = {
    ...sampleCompletedReturnDoc,
    id: 'ret-draft-1',
    code: 'TH_TAM_002',
    status: 'draft'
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
  // PROBLEM A: DRAFT CLOSE CONFIRMATION & SCOPED DISCARD
  // =========================================================================

  it('TEST A1: New local empty sales tab closes immediately without confirmation, API call, or DB draft', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const createPosDocSpy = vi.spyOn(api, 'createPosDocument');
    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: '' });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Add second tab
    const addTabBtn = screen.getByLabelText('Thêm tab sales');
    fireEvent.click(addTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // 0 server create requests on adding tab
    expect(createPosDocSpy).not.toHaveBeenCalled();

    // Close second empty tab
    const tab2 = screen.getByText('Hóa đơn 2').closest('button');
    const closeTabBtn = within(tab2).getByText('×');
    fireEvent.click(closeTabBtn);

    await waitFor(() => {
      expect(screen.queryByText('Hóa đơn 2')).not.toBeInTheDocument();
    });

    // No confirmation dialog appeared
    expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    // No delete API call
    expect(deletePosDocSpy).not.toHaveBeenCalled();
    // No create API call
    expect(createPosDocSpy).not.toHaveBeenCalled();
  });

  it('TEST A2: New sales tab with real customer promoted to server draft shows confirmation modal on close', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const serverDraft = {
      id: 'sales-longthoi-1',
      code: 'HD_TAM_101',
      kind: 'sales',
      status: 'draft',
      customer: mockRealCustomer,
      items: [],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      paymentMethod: 'cash',
      createdAt: '2026-09-09T11:00:00.000Z'
    };

    vi.spyOn(api, 'createPosDocument').mockResolvedValue(serverDraft);
    vi.spyOn(api, 'patchPosDocument').mockResolvedValue(serverDraft);
    vi.spyOn(api, 'getCustomerLedger').mockResolvedValue({
      customer: mockRealCustomer,
      summary: { totalSales: 0, totalReturns: 0, outstandingDebt: 0, netRevenue: 0 },
      debtSummary: { receivableDebt: 0, refundableCredit: 0, netBalance: 0 },
      debtLedger: [],
      history: [
        {
          id: 'sales-longthoi-1',
          code: 'HD_TAM_101',
          status: 'draft',
          entryKind: 'sales',
          total: 0,
          invoiceDate: '2026-09-09 11:00'
        }
      ]
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Add Tab 2
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // In Tab 2, search & select real customer "Anh Long Long Thới"
    const customerInput = screen.getByPlaceholderText(/tìm khách hàng/i);
    fireEvent.change(customerInput, { target: { value: 'Long Thới' } });

    await waitFor(() => {
      expect(screen.getByText('Anh Long Long Thới')).toBeInTheDocument();
    });

    fireEvent.mouseDown(screen.getByText('Anh Long Long Thới'));

    // Promoted to server draft
    await waitFor(() => {
      expect(api.createPosDocument).toHaveBeenCalled();
    });

    // Now click close on Tab 2
    const tab2 = screen.getByText('Hóa đơn 2').closest('button');
    const closeTabBtn = within(tab2).getByText('×');
    fireEvent.click(closeTabBtn);

    // Confirmation dialog appears!
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Xác nhận đóng phiếu bán')).toBeInTheDocument();
      expect(screen.getByText(/Phiếu bán.*chưa hoàn tất/i)).toBeInTheDocument();
      expect(screen.getByText(/Bạn muốn hủy phiếu này hay giữ lại để làm tiếp\?/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /quay lại/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /hủy phiếu/i })).toBeInTheDocument();
    });
  });

  it('TEST A3: Confirmation [Quay lại] keeps tab open and draft intact', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const serverDraft = {
      id: 'sales-longthoi-2',
      code: 'HD_TAM_102',
      kind: 'sales',
      status: 'draft',
      customer: mockRealCustomer,
      items: [],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      paymentMethod: 'cash',
      createdAt: '2026-09-09T11:00:00.000Z'
    };

    vi.spyOn(api, 'createPosDocument').mockResolvedValue(serverDraft);
    vi.spyOn(api, 'patchPosDocument').mockResolvedValue(serverDraft);
    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument');

    render(<App />);
    await waitFor(() => expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument());

    const customerInput = screen.getByPlaceholderText(/tìm khách hàng/i);
    fireEvent.change(customerInput, { target: { value: 'Long Thới' } });
    await waitFor(() => expect(screen.getByText('Anh Long Long Thới')).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByText('Anh Long Long Thới'));

    await waitFor(() => expect(api.createPosDocument).toHaveBeenCalled());

    // Click close
    const tab2 = screen.getByText('Hóa đơn 2').closest('button');
    const closeTabBtn = within(tab2).getByText('×');
    fireEvent.click(closeTabBtn);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());

    // Click [Quay lại]
    fireEvent.click(screen.getByRole('button', { name: /quay lại/i }));

    // Dialog closes
    await waitFor(() => {
      expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    });

    // Tab 2 remains open and active
    expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    // Delete API never called
    expect(deletePosDocSpy).not.toHaveBeenCalled();
  });

  it('TEST A4 & A5: Confirmation [Hủy phiếu] deletes exactly that draft, closes tab, and removes from customer history', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const serverDraft = {
      id: 'sales-longthoi-3',
      code: 'HD_TAM_103',
      kind: 'sales',
      status: 'draft',
      customer: mockRealCustomer,
      items: [],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      paymentMethod: 'cash',
      createdAt: '2026-09-09T11:00:00.000Z'
    };

    vi.spyOn(api, 'createPosDocument').mockResolvedValue(serverDraft);
    vi.spyOn(api, 'patchPosDocument').mockResolvedValue(serverDraft);
    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: 'sales-longthoi-3' });

    render(<App />);
    await waitFor(() => expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument());

    const customerInput = screen.getByPlaceholderText(/tìm khách hàng/i);
    fireEvent.change(customerInput, { target: { value: 'Long Thới' } });
    await waitFor(() => expect(screen.getByText('Anh Long Long Thới')).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByText('Anh Long Long Thới'));

    await waitFor(() => expect(api.createPosDocument).toHaveBeenCalled());

    // Click close
    const tab2 = screen.getByText('Hóa đơn 2').closest('button');
    const closeTabBtn = within(tab2).getByText('×');
    fireEvent.click(closeTabBtn);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());

    // User chooses [Hủy phiếu]
    fireEvent.click(screen.getByRole('button', { name: /hủy phiếu/i }));

    // Dialog closes, exactly that draft is deleted via deletePosDraftDocument
    await waitFor(() => {
      expect(deletePosDocSpy).toHaveBeenCalledWith('sales-longthoi-3');
    });

    // Tab 2 closes and draft is absent
    await waitFor(() => {
      expect(screen.queryByText('Hóa đơn 2')).not.toBeInTheDocument();
      expect(screen.queryByText('HD_TAM_103')).not.toBeInTheDocument();
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });
  });

  it('TEST A6: Multiple drafts: cancel draft A leaves draft B untouched', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    let draftCount = 0;
    vi.spyOn(api, 'createPosDocument').mockImplementation(async () => {
      draftCount++;
      return {
        id: `sales-multi-${draftCount}`,
        code: `HD_TAM_${draftCount}`,
        kind: 'sales',
        status: 'draft',
        customer: mockRealCustomer,
        items: [],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        createdAt: '2026-09-09T11:00:00.000Z'
      };
    });
    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, data) => ({
      id,
      code: id.toUpperCase(),
      kind: 'sales',
      status: 'draft',
      customer: mockRealCustomer,
      items: [],
      ...data
    }));
    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: '' });

    render(<App />);
    await waitFor(() => expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument());

    // Create and promote Tab 2 (draft A -> sales-multi-1)
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument());

    const customerInput2 = screen.getByPlaceholderText(/tìm khách hàng/i);
    fireEvent.change(customerInput2, { target: { value: 'Long Thới' } });
    await waitFor(() => expect(screen.getByText('Anh Long Long Thới')).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByText('Anh Long Long Thới'));
    await waitFor(() => expect(api.createPosDocument).toHaveBeenCalledTimes(1));

    // Create and promote Tab 3 (draft B -> sales-multi-2)
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));
    await waitFor(() => expect(screen.getByText('Hóa đơn 3')).toBeInTheDocument());

    const customerInput3 = screen.getByPlaceholderText(/tìm khách hàng/i);
    fireEvent.change(customerInput3, { target: { value: 'Long Thới' } });
    await waitFor(() => expect(screen.getByText('Anh Long Long Thới')).toBeInTheDocument());
    fireEvent.mouseDown(screen.getByText('Anh Long Long Thới'));
    await waitFor(() => expect(api.createPosDocument).toHaveBeenCalledTimes(2));

    // Close Tab 3 (draft B)
    const tab3 = screen.getByText('Hóa đơn 3').closest('button');
    const closeTabBtn = within(tab3).getByText('×');
    fireEvent.click(closeTabBtn);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());

    // Confirm cancel on Tab 3
    fireEvent.click(screen.getByRole('button', { name: /hủy phiếu/i }));

    await waitFor(() => {
      // Exactly sales-multi-2 was deleted, sales-multi-1 remains untouched
      expect(deletePosDocSpy).toHaveBeenCalledWith('sales-multi-2');
      expect(deletePosDocSpy).not.toHaveBeenCalledWith('sales-multi-1');
    });

    // Tab 2 remains active and open, Tab 3 is closed
    expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    expect(screen.queryByText('Hóa đơn 3')).not.toBeInTheDocument();
  });

  it('TEST 6: Update tab (update-${id}) closes immediately without draft-close confirmation', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument');

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'update-inv-1', label: 'Cập nhật HD009999', kind: 'sales', documentId: 'inv-1' }
      ],
      activeTabId: 'update-inv-1',
      updateDrafts: {
        'update-inv-1': {
          id: 'inv-1',
          code: 'HD009999',
          kind: 'sales',
          status: 'completed',
          customer: mockRealCustomer,
          items: []
        }
      }
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Cập nhật HD009999')).toBeInTheDocument();
    });

    const updateTab = screen.getByText('Cập nhật HD009999').closest('button');
    const closeBtn = within(updateTab).getByText('×');
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Cập nhật HD009999')).not.toBeInTheDocument();
    });

    expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    expect(deletePosDocSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
  });

  it('TEST 7: View tab (view-${id}) closes immediately without confirmation', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument');

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'view-inv-1', label: 'Xem HD009999', kind: 'sales', documentId: 'inv-1' }
      ],
      activeTabId: 'view-inv-1'
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Xem HD009999')).toBeInTheDocument();
    });

    const viewTab = screen.getByText('Xem HD009999').closest('button');
    const closeBtn = within(viewTab).getByText('×');
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Xem HD009999')).not.toBeInTheDocument();
    });

    expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    expect(deletePosDocSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
  });

  it('TEST 8: Return tab (return-...) closes without draft-close confirmation', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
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
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ revenue: 0, invoiceCount: 0, newCustomerCount: 0, returnTotal: 0, recentRevenue: [], topProducts: [] });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({ totalRevenue: 0, totalProfit: 0, orderCount: 0, returnCount: 0 });
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);

    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument');

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'return-order-1', label: 'Trả hàng 1', kind: 'return' }
      ],
      activeTabId: 'return-order-1',
      screenMode: 'return'
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
    });

    const returnTab = screen.getByText('Trả hàng 1').closest('button');
    const closeBtn = within(returnTab).getByText('×');
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Trả hàng 1')).not.toBeInTheDocument();
    });

    expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    expect(deletePosDocSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
  });

  it('TEST 9: Initial fresh tab displays Khách mới even when ANH TEST is at index 0 of customers; closing empty tab 2 is silent', async () => {
    const mockAnhTestCustomer = {
      id: 'kh-000135',
      code: 'KH000135',
      name: 'ANH TEST',
      phone: '0901000101',
      debt: 0,
      creator: 'Quản trị viên',
      createdAt: '2026-09-09'
    };

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
    // ANH TEST is explicitly at index 0, followed by KH_MOI
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockAnhTestCustomer, mockDefaultCustomer, mockRealCustomer]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([]);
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

    const deletePosDocSpy = vi.spyOn(api, 'deletePosDraftDocument');
    const createPosDocSpy = vi.spyOn(api, 'createPosDocument');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Verify customer displayed is "Khách mới" and NOT "ANH TEST"
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /khách mới/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /anh test/i })).not.toBeInTheDocument();

    // Add Tab 2
    fireEvent.click(screen.getByLabelText('Thêm tab sales'));

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // In Tab 2, customer should also be default "Khách mới", NOT "ANH TEST"
    expect(screen.getByRole('button', { name: /khách mới/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /anh test/i })).not.toBeInTheDocument();

    // Close Tab 2 immediately without touching anything
    const tab2 = screen.getByText('Hóa đơn 2').closest('button');
    const closeBtn = within(tab2).getByText('×');
    fireEvent.click(closeBtn);

    // Tab 2 closes immediately
    await waitFor(() => {
      expect(screen.queryByText('Hóa đơn 2')).not.toBeInTheDocument();
    });

    // NO confirmation modal
    expect(screen.queryByText('Xác nhận đóng phiếu bán')).not.toBeInTheDocument();
    // NO delete API call
    expect(deletePosDocSpy).not.toHaveBeenCalled();
    // NO create API call
    expect(createPosDocSpy).not.toHaveBeenCalled();
  });

  // =========================================================================
  // PROBLEM B: RESTORE [CHỈNH SỬA] IN SALES INVOICE DETAIL MODAL
  // =========================================================================

  it('TEST B1: CustomerInlinePanel completed eligible sales invoice opens modal with [Chỉnh sửa]', async () => {
    const onOpenEditInvoice = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();

    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedSalesDoc);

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
      expect(screen.getByText('Hóa đơn HD009999')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    // BOTH [Chỉnh sửa] and [Xem] must exist!
    expect(within(modal).getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /^xem$/i })).toBeInTheDocument();
  });

  it('TEST B2: CustomersPage completed eligible sales invoice opens modal with [Chỉnh sửa]', async () => {
    const onOpenEditInvoice = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();

    vi.spyOn(api, 'getPosDocument').mockResolvedValue(sampleCompletedSalesDoc);

    render(
      <CustomersPage
        customers={[mockRealCustomer]}
        ledgerByCustomerId={{
          'cust-real-1': {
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
          }
        }}
        onLoadCustomerLedger={vi.fn().mockResolvedValue(undefined)}
        onCreateCustomer={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );

    // Click customer row to select
    fireEvent.click(screen.getByText('Anh Long Long Thới'));

    // Switch to history tab
    fireEvent.click(screen.getByRole('button', { name: /lịch sử/i }));

    await waitFor(() => {
      expect(screen.getByText('HD009999')).toBeInTheDocument();
    });

    // Click invoice code
    fireEvent.click(screen.getByText('HD009999'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn HD009999')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    expect(within(modal).getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /^xem$/i })).toBeInTheDocument();
  });

  it('TEST B3, B4, B5, B6, B7: Modal renders BOTH [Chỉnh sửa] and [Xem], handlers are independent', () => {
    const onOpenEditInvoice = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();
    const onClose = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={onClose}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
        onPrint={vi.fn()}
        onShareZalo={vi.fn()}
      />
    );

    const modal = screen.getByRole('dialog');
    const editBtn = within(modal).getByRole('button', { name: /chỉnh sửa/i });
    const viewBtn = within(modal).getByRole('button', { name: /^xem$/i });

    // TEST B3: Both exist
    expect(editBtn).toBeInTheDocument();
    expect(viewBtn).toBeInTheDocument();

    // TEST B4 & B6: Click [Chỉnh sửa] -> calls onOpenEditInvoice, does NOT call onOpenInvoiceViewTab
    fireEvent.click(editBtn);
    expect(onOpenEditInvoice).toHaveBeenCalledWith(sampleCompletedSalesDoc);
    expect(onOpenInvoiceViewTab).not.toHaveBeenCalled();

    // Reset mocks
    onOpenEditInvoice.mockClear();
    onOpenInvoiceViewTab.mockClear();

    // TEST B5 & B7: Click [Xem] -> calls onOpenInvoiceViewTab & onClose, does NOT call onOpenEditInvoice
    fireEvent.click(viewBtn);
    expect(onOpenInvoiceViewTab).toHaveBeenCalledWith(sampleCompletedSalesDoc);
    expect(onOpenEditInvoice).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('TEST B8: Legitimately non-editable invoice still does NOT show [Chỉnh sửa]', () => {
    const onOpenEditInvoice = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();

    // 1. Adjusted / revised invoice
    const { unmount: unmountAdjusted } = render(
      <PosDocumentViewModal
        document={sampleAdjustedSalesDoc}
        onClose={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
    unmountAdjusted();

    // 2. Cancelled invoice
    const { unmount: unmountCancelled } = render(
      <PosDocumentViewModal
        document={sampleCancelledSalesDoc}
        onClose={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
      />
    );
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
    unmountCancelled();

    // 3. Completed return document
    const { unmount: unmountCompletedReturn } = render(
      <PosDocumentViewModal
        document={sampleCompletedReturnDoc}
        onClose={vi.fn()}
        onOpenEditReturn={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
    unmountCompletedReturn();

    // 4. Draft return document CAN show Chỉnh sửa
    render(
      <PosDocumentViewModal
        document={sampleDraftReturnDoc}
        onClose={vi.fn()}
        onOpenEditReturn={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
  });

  it('TEST B9: Invoice with completed return uses existing reversal/edit guard', async () => {
    const invoiceWithReturn = {
      ...sampleCompletedSalesDoc,
      hasCompletedReturn: true
    };
    const onOpenEditInvoice = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(invoiceWithReturn);

    render(
      <CustomerInlinePanel
        customer={mockRealCustomer}
        ledger={{
          customer: mockRealCustomer,
          summary: { totalSales: 100000, totalReturns: 50000, outstandingDebt: 0, netRevenue: 50000 },
          debtSummary: { receivableDebt: 0, refundableCredit: 0, netBalance: 0 },
          debtLedger: [],
          history: [
            {
              id: 'inv-completed-1',
              code: 'HD009999',
              status: 'completed',
              entryKind: 'sales',
              total: 100000,
              hasCompletedReturn: true,
              invoiceDate: '2026-09-09 10:00'
            },
            {
              id: 'ret-1',
              code: 'TH001',
              status: 'completed',
              entryKind: 'return',
              referenceDocumentId: 'inv-completed-1',
              total: 50000,
              invoiceDate: '2026-09-09 10:30'
            }
          ]
        }}
        onClose={vi.fn()}
        onOpenEditInvoice={onOpenEditInvoice}
      />
    );

    fireEvent.click(screen.getByText('Lịch sử bán/trả hàng'));
    fireEvent.click(screen.getByText('HD009999'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn HD009999')).toBeInTheDocument();
    });

    const modal = screen.getByRole('dialog');
    const editBtn = within(modal).getByRole('button', { name: /chỉnh sửa/i });
    expect(editBtn).toBeInTheDocument();

    // Click edit -> prompts confirmation
    fireEvent.click(editBtn);
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Hóa đơn đã có phiếu trả hàng'));
    expect(onOpenEditInvoice).not.toHaveBeenCalled();

    // When user confirms -> proceeds
    confirmSpy.mockReturnValue(true);
    fireEvent.click(editBtn);
    expect(onOpenEditInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ confirmedReturnReversal: true })
    );
  });

  it('TEST B10 & B11: ZALO and IN handlers remain intact and functional', () => {
    const onShareZalo = vi.fn();
    const onPrint = vi.fn();

    render(
      <PosDocumentViewModal
        document={sampleCompletedSalesDoc}
        onClose={vi.fn()}
        onOpenEditInvoice={vi.fn()}
        onOpenInvoiceViewTab={vi.fn()}
        onShareZalo={onShareZalo}
        onPrint={onPrint}
      />
    );

    const modal = screen.getByRole('dialog');
    const zaloBtn = within(modal).getByRole('button', { name: /gửi zalo/i });
    const printBtn = within(modal).getByRole('button', { name: /^in$/i });

    expect(zaloBtn).toBeInTheDocument();
    expect(printBtn).toBeInTheDocument();

    fireEvent.click(zaloBtn);
    expect(onShareZalo).toHaveBeenCalledWith(sampleCompletedSalesDoc);

    fireEvent.click(printBtn);
    expect(onPrint).toHaveBeenCalledWith(sampleCompletedSalesDoc.id);
  });

  it('TEST OrderInvoicesPage: Completed sales invoice shows [Chỉnh sửa], [Gửi Zalo], and [Xem]', () => {
    const onOpenEditInvoiceModal = vi.fn();
    const onOpenInvoiceViewTab = vi.fn();
    const onShareZaloInvoice = vi.fn();

    const invoiceRow = {
      id: 'inv-row-1',
      code: 'HD005555',
      customerCode: 'KH01',
      customerName: 'Khách hàng 1',
      staff: 'Admin',
      total: 200000,
      amountDue: 200000,
      paidAmount: 200000,
      status: 'Hoàn thành',
      rawStatus: 'completed',
      createdAt: '2026-09-09 10:00',
      items: []
    };

    render(
      <OrderInvoicesPage
        invoices={[invoiceRow]}
        onOpenEditInvoiceModal={onOpenEditInvoiceModal}
        onOpenInvoiceViewTab={onOpenInvoiceViewTab}
        onShareZaloInvoice={onShareZaloInvoice}
      />
    );

    // Expand invoice row
    const rowBtn = screen.getByRole('button', { name: /hd005555/i });
    fireEvent.click(rowBtn);

    expect(screen.getByRole('button', { name: /chỉnh sửa/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /gửi zalo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^xem$/i })).toBeInTheDocument();

    // Click [Chỉnh sửa]
    fireEvent.click(screen.getByRole('button', { name: /chỉnh sửa/i }));
    expect(onOpenEditInvoiceModal).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-row-1' }));

    // Click [Xem]
    fireEvent.click(screen.getByRole('button', { name: /^xem$/i }));
    expect(onOpenInvoiceViewTab).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-row-1' }));
  });
});
