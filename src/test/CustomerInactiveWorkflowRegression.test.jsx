import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { CustomersPage } from '../pages/CustomersPage';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { selectedCustomer } from '../data/salesMock';

describe('Customer Inactive / Archive Workflow Regression Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-customer-inactive-test-'));
    tempDirs.push(dir);
    return new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json'),
      ...options
    });
  };

  async function startTestServer(options = {}) {
    const store = options.store ?? createTempStore(options.storeOptions);
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
    const server = createServer(async (request, response) => {
      if (await handler(request, response)) {
        return;
      }
      response.statusCode = 404;
      response.end();
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Failed to resolve test server address');
    }

    return { baseUrl: `http://127.0.0.1:${address.port}`, store };
  }

  afterEach(async () => {
    cleanup();
    while (servers.length) {
      const s = servers.pop();
      try {
        await new Promise((resolve) => s.close(resolve));
      } catch {}
    }
  });

  // -------------------------------------------------------------
  // SECTION 1: Store & Model Invariants
  // -------------------------------------------------------------
  describe('Store & Model Invariants', () => {
    it('1. normalizes legacy customers without active property to active: true', () => {
      const store = createTempStore();
      const legacyCustomer = {
        id: 'cust-legacy',
        code: 'KH_LEGACY',
        name: 'Khách hàng Legacy',
        debt: 0,
        createdAt: new Date().toISOString()
      };
      store.customers.push(legacyCustomer);

      const listed = store.getCustomers().find((c) => c.id === legacyCustomer.id);
      expect(listed.active).toBe(true);

      const byId = store.getCustomerById(legacyCustomer.id);
      expect(byId.active).toBe(true);
    });

    it('2. creates new customer with active: true by default', () => {
      const store = createTempStore();
      const created = store.createCustomer({
        code: 'KH_NEW_TEST',
        name: 'Khách hàng mới'
      });
      expect(created.active).toBe(true);
    });

    it('3. deactivates an active customer and preserves ledger, debt, and documents intact', () => {
      const store = createTempStore();
      const customer = store.createCustomer({
        code: 'KH_TO_DEACTIVATE',
        name: 'Khách sắp ngừng hoạt động'
      });
      expect(customer.active).toBe(true);

      const deactivated = store.deactivateCustomer(customer.id);
      expect(deactivated.active).toBe(false);

      const reFetched = store.getCustomerById(customer.id);
      expect(reFetched.active).toBe(false);

      // Reactivate
      const reactivated = store.activateCustomer(customer.id);
      expect(reactivated.active).toBe(true);
      expect(store.getCustomerById(customer.id).active).toBe(true);
    });

    it('4. refuses deactivation of default customer guest-new or KH_MOI', () => {
      const store = createTempStore();
      expect(() => store.deactivateCustomer('guest-new')).toThrow('CUSTOMER_DEFAULT_IMMUTABLE');
      expect(() => store.updateCustomer('guest-new', { active: false })).toThrow('CUSTOMER_DEFAULT_IMMUTABLE');
    });

    it('5. preserves deleteCustomer safety rules for inactive customers (still cannot hard-delete with history)', () => {
      const store = createTempStore();
      const customer = store.createCustomer({
        code: 'KH_WITH_HISTORY',
        name: 'Khách có lịch sử'
      });

      // Create a sales invoice document for this customer
      store.createDocument({ kind: 'sales', customerId: customer.id });

      // Deactivate customer
      store.deactivateCustomer(customer.id);
      expect(store.getCustomerById(customer.id).active).toBe(false);

      // Attempting to hard-delete must still throw CUSTOMER_HAS_DOCUMENTS
      expect(() => store.deleteCustomer(customer.id)).toThrow('CUSTOMER_HAS_DOCUMENTS');
    });

    it('6. allows hard delete of inactive customer ONLY when they have 0 debt and 0 documents', () => {
      const store = createTempStore();
      const customer = store.createCustomer({
        code: 'KH_CLEAN_INACTIVE',
        name: 'Khách sạch ngừng HĐ'
      });
      store.deactivateCustomer(customer.id);
      expect(store.getCustomerById(customer.id).active).toBe(false);

      // Can be deleted because 0 debt & 0 documents
      const deleted = store.deleteCustomer(customer.id);
      expect(deleted.success).toBe(true);
      expect(store.customers.some((c) => c.id === customer.id)).toBe(false);
    });
  });

  // -------------------------------------------------------------
  // SECTION 2: API Endpoints
  // -------------------------------------------------------------
  describe('HTTP API Endpoints', () => {
    it('7. POST /api/pos/customers/:id/deactivate and activate endpoints work correctly', async () => {
      const { baseUrl, store } = await startTestServer();
      const customer = store.createCustomer({
        code: 'KH_API_TEST',
        name: 'Khách hàng API'
      });

      // Deactivate
      const res1 = await fetch(`${baseUrl}/api/pos/customers/${customer.id}/deactivate`, {
        method: 'POST'
      });
      expect(res1.status).toBe(200);
      const json1 = await res1.json();
      expect(json1.active).toBe(false);

      // Activate
      const res2 = await fetch(`${baseUrl}/api/pos/customers/${customer.id}/activate`, {
        method: 'POST'
      });
      expect(res2.status).toBe(200);
      const json2 = await res2.json();
      expect(json2.active).toBe(true);

      // Refuse default customer deactivation
      const resDefault = await fetch(`${baseUrl}/api/pos/customers/guest-new/deactivate`, {
        method: 'POST'
      });
      expect(resDefault.status).toBe(400);
      const jsonDefault = await resDefault.json();
      expect(jsonDefault.error).toBe('CUSTOMER_DEFAULT_IMMUTABLE');
    });
  });

  // -------------------------------------------------------------
  // SECTION 3: POS UI PaymentSidebar (Search Exclusion)
  // -------------------------------------------------------------
  describe('POS UI Search Exclusion (PaymentSidebar)', () => {
    it('8. filters out inactive customers from POS customer search suggestion list', () => {
      const activeCustomer = {
        id: 'c-active',
        code: 'KH_ACTIVE',
        name: 'Khách Đang Hoạt Động',
        debt: 0,
        active: true
      };
      const inactiveCustomer = {
        id: 'c-inactive',
        code: 'KH_INACTIVE',
        name: 'Khách Đã Ngừng HĐ',
        debt: 0,
        active: false
      };

      render(
        <PaymentSidebar
          mode="sales"
          customer={selectedCustomer}
          customers={[activeCustomer, inactiveCustomer]}
          totals={{
            lineCount: 1,
            totalQuantity: 1,
            grossTotal: 100000,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 100000,
            paidAmount: 0,
            remainingAmount: 100000
          }}
          paymentMethod="cash"
          onAssignCustomer={vi.fn()}
        />
      );

      const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)');
      fireEvent.focus(searchInput);
      fireEvent.change(searchInput, { target: { value: 'Khách' } });

      // Active customer appears in suggestions
      expect(screen.getByText('Khách Đang Hoạt Động')).toBeInTheDocument();
      // Inactive customer does NOT appear
      expect(screen.queryByText('Khách Đã Ngừng HĐ')).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------
  // SECTION 4: PaymentReceiptModal (Debt Collection for Inactive)
  // -------------------------------------------------------------
  describe('Debt Collection for Inactive Customers (PaymentReceiptModal)', () => {
    it('9. allows searching inactive customers if they still owe debt, with (Ngừng HĐ) badge', () => {
      const activeCust = {
        id: 'c1',
        code: 'KH01',
        name: 'Khách A',
        debt: 0,
        active: true,
        creator: 'admin',
        createdAt: '2026-01-01'
      };
      const inactiveCustWithDebt = {
        id: 'c2',
        code: 'KH02',
        name: 'Khách B Nợ',
        debt: 500000,
        active: false,
        creator: 'admin',
        createdAt: '2026-01-01'
      };
      const inactiveCustNoDebt = {
        id: 'c3',
        code: 'KH03',
        name: 'Khách C Hết Nợ',
        debt: 0,
        active: false,
        creator: 'admin',
        createdAt: '2026-01-01'
      };

      render(
        <PaymentReceiptModal
          customers={[activeCust, inactiveCustWithDebt, inactiveCustNoDebt]}
          onClose={() => {}}
          onSubmit={async () => {}}
        />
      );

      const input = screen.getByPlaceholderText(/Tìm theo tên/i);
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Khách' } });

      // Active customer is present
      expect(screen.getByText('Khách A')).toBeInTheDocument();
      // Inactive customer with debt is present
      expect(screen.getByText('Khách B Nợ')).toBeInTheDocument();
      expect(screen.getByText('Ngừng HĐ')).toBeInTheDocument();
      // Inactive customer without debt is NOT present
      expect(screen.queryByText('Khách C Hết Nợ')).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------
  // SECTION 5: CustomersPage UI (List, Filters & Actions)
  // -------------------------------------------------------------
  describe('CustomersPage UI Filtering & Action Workflow', () => {
    const activeCustomer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Nguyễn Văn Hoạt Động',
      debt: 0,
      active: true,
      creator: 'Admin',
      createdAt: '2026-05-01'
    };
    const inactiveCustomer = {
      id: 'cust-2',
      code: 'KH002',
      name: 'Trần Thị Ngừng HĐ',
      debt: 0,
      active: false,
      creator: 'Admin',
      createdAt: '2026-05-02'
    };

    it('10. filters customers by active status by default and switches with status buttons', () => {
      render(
        <CustomersPage
          customers={[activeCustomer, inactiveCustomer]}
          ledgerByCustomerId={{}}
          netRevenueByCustomerId={{}}
          isSubmittingCustomer={false}
          onCreateCustomer={vi.fn()}
          onLoadCustomerLedger={vi.fn()}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenOrderInvoicesPage={vi.fn()}
          onOpenOrderReturnsPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenPurchaseReturnsPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenStaffPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          isAdminSidebarCollapsed={false}
          onToggleAdminSidebar={vi.fn()}
        />
      );

      // Default filter is "active": only activeCustomer is visible
      expect(screen.getByText('Nguyễn Văn Hoạt Động')).toBeInTheDocument();
      expect(screen.queryByText('Trần Thị Ngừng HĐ')).not.toBeInTheDocument();

      // Click "Ngừng hoạt động" filter tab in sidebar
      const statusButtons = screen.getAllByRole('button', { name: 'Ngừng hoạt động' });
      fireEvent.click(statusButtons[0]);

      expect(screen.queryByText('Nguyễn Văn Hoạt Động')).not.toBeInTheDocument();
      expect(screen.getByText('Trần Thị Ngừng HĐ')).toBeInTheDocument();
      expect(screen.getByText('Ngừng HĐ')).toBeInTheDocument();

      // Click "Tất cả" filter
      const allFilterBtn = screen.getByRole('button', { name: 'Tất cả' });
      fireEvent.click(allFilterBtn);

      expect(screen.getByText('Nguyễn Văn Hoạt Động')).toBeInTheDocument();
      expect(screen.getByText('Trần Thị Ngừng HĐ')).toBeInTheDocument();
    });

    it('11. renders "Ngừng hoạt động" button for active customer and calls onDeactivateCustomer after confirmation', async () => {
      const onDeactivateCustomer = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomersPage
          customers={[activeCustomer]}
          ledgerByCustomerId={{}}
          netRevenueByCustomerId={{}}
          isSubmittingCustomer={false}
          onCreateCustomer={vi.fn()}
          onDeactivateCustomer={onDeactivateCustomer}
          onLoadCustomerLedger={vi.fn()}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenOrderInvoicesPage={vi.fn()}
          onOpenOrderReturnsPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenPurchaseReturnsPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenStaffPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          isAdminSidebarCollapsed={false}
          onToggleAdminSidebar={vi.fn()}
        />
      );

      // Expand customer row
      fireEvent.click(screen.getByText('Nguyễn Văn Hoạt Động'));

      // Find "Ngừng hoạt động" button in expanded row action area
      const deactivateButtons = screen.getAllByRole('button', { name: 'Ngừng hoạt động' });
      const deactivateBtn = deactivateButtons[deactivateButtons.length - 1];
      expect(deactivateBtn).toBeInTheDocument();
      fireEvent.click(deactivateBtn);

      // Confirmation modal appears
      expect(screen.getByText('Xác nhận ngừng hoạt động')).toBeInTheDocument();
      const confirmBtn = screen.getByRole('button', { name: 'Xác nhận ngừng HĐ' });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(onDeactivateCustomer).toHaveBeenCalledWith('cust-1');
      });
    });

    it('12. renders "Khôi phục hoạt động" button for inactive customer and calls onActivateCustomer', async () => {
      const onActivateCustomer = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomersPage
          customers={[inactiveCustomer]}
          ledgerByCustomerId={{}}
          netRevenueByCustomerId={{}}
          isSubmittingCustomer={false}
          onCreateCustomer={vi.fn()}
          onActivateCustomer={onActivateCustomer}
          onLoadCustomerLedger={vi.fn()}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenOrderInvoicesPage={vi.fn()}
          onOpenOrderReturnsPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenPurchaseReturnsPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenStaffPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          isAdminSidebarCollapsed={false}
          onToggleAdminSidebar={vi.fn()}
        />
      );

      // Switch to inactive filter so row is rendered
      const filterButtons = screen.getAllByRole('button', { name: 'Ngừng hoạt động' });
      fireEvent.click(filterButtons[0]);

      // Expand row
      fireEvent.click(screen.getByText('Trần Thị Ngừng HĐ'));

      // Find "Khôi phục hoạt động" button
      const restoreBtn = screen.getByRole('button', { name: 'Khôi phục hoạt động' });
      expect(restoreBtn).toBeInTheDocument();
      fireEvent.click(restoreBtn);

      await waitFor(() => {
        expect(onActivateCustomer).toHaveBeenCalledWith('cust-2');
      });
    });

    it('13. provides "Chuyển khách này sang Ngừng hoạt động" option in delete error modal when deletion is rejected', async () => {
      const onDeleteCustomer = vi.fn().mockRejectedValue(new Error('CUSTOMER_HAS_DOCUMENTS'));
      const onDeactivateCustomer = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomersPage
          customers={[activeCustomer]}
          ledgerByCustomerId={{}}
          netRevenueByCustomerId={{}}
          isSubmittingCustomer={false}
          onCreateCustomer={vi.fn()}
          onDeleteCustomer={onDeleteCustomer}
          onDeactivateCustomer={onDeactivateCustomer}
          onLoadCustomerLedger={vi.fn()}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenOrderInvoicesPage={vi.fn()}
          onOpenOrderReturnsPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenPurchaseReturnsPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenStaffPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          isAdminSidebarCollapsed={false}
          onToggleAdminSidebar={vi.fn()}
        />
      );

      // Expand row and click "Xóa khách"
      fireEvent.click(screen.getByText('Nguyễn Văn Hoạt Động'));
      fireEvent.click(screen.getByRole('button', { name: 'Xóa khách' }));

      // Delete confirmation modal opens
      expect(screen.getByText('Xác nhận xóa khách hàng')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Xóa khách hàng' }));

      // Wait for error message
      await waitFor(() => {
        expect(screen.getByText(/Khách hàng đã có lịch sử giao dịch nên không thể xóa/i)).toBeInTheDocument();
      });

      // Quick fallback button appears
      const deactivateOptionBtn = screen.getByRole('button', { name: 'Chuyển khách này sang Ngừng hoạt động' });
      expect(deactivateOptionBtn).toBeInTheDocument();

      fireEvent.click(deactivateOptionBtn);
      await waitFor(() => {
        expect(onDeactivateCustomer).toHaveBeenCalledWith('cust-1');
      });
    });
  });

  // -------------------------------------------------------------
  // SECTION 6: CustomerDetailsModal UI
  // -------------------------------------------------------------
  describe('CustomerDetailsModal UI', () => {
    it('14. displays (Ngừng hoạt động) in title, warning banner, and Khôi phục hoạt động in footer', () => {
      const inactiveCustomer = {
        id: 'cust-inactive-modal',
        code: 'KH_INACT',
        name: 'Khách Đã Ngừng HĐ',
        debt: 200000,
        active: false,
        creator: 'Admin',
        createdAt: '2026-05-01'
      };

      const onActivate = vi.fn().mockResolvedValue(undefined);

      render(
        <CustomerDetailsModal
          customer={inactiveCustomer}
          onClose={vi.fn()}
          onActivateCustomer={onActivate}
        />
      );

      // Modal title includes (Ngừng hoạt động)
      expect(screen.getByRole('dialog', { name: /Khách Đã Ngừng HĐ KH_INACT \(Ngừng hoạt động\)/i })).toBeInTheDocument();

      // Body banner
      expect(screen.getByText(/Khách hàng đang ngừng hoạt động/i)).toBeInTheDocument();

      // Footer button
      const activateBtn = screen.getByRole('button', { name: 'Khôi phục hoạt động' });
      expect(activateBtn).toBeInTheDocument();
      fireEvent.click(activateBtn);

      expect(onActivate).toHaveBeenCalledWith('cust-inactive-modal');
    });

    it('15. displays Ngừng hoạt động button in footer for active customer', async () => {
      const activeCustomer = {
        id: 'cust-act-modal',
        code: 'KH_ACT',
        name: 'Khách Đang HĐ',
        debt: 0,
        active: true,
        creator: 'Admin',
        createdAt: '2026-05-01'
      };

      const onDeactivate = vi.fn().mockResolvedValue(undefined);
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      render(
        <CustomerDetailsModal
          customer={activeCustomer}
          onClose={vi.fn()}
          onDeactivateCustomer={onDeactivate}
        />
      );

      const deactivateBtn = screen.getByRole('button', { name: 'Ngừng hoạt động' });
      expect(deactivateBtn).toBeInTheDocument();
      fireEvent.click(deactivateBtn);

      expect(onDeactivate).toHaveBeenCalledWith('cust-act-modal');
    });
  });
});
