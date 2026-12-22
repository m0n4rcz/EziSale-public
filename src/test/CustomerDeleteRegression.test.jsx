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
import * as api from '../lib/api';

describe('Safe Customer Deletion & Missing Delete Actions Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-customer-delete-test-'));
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

  // 1. Customer with no debt and no documents -> deletion succeeds
  it('1. Customer with no debt and no documents -> deletion succeeds', () => {
    const store = createTempStore();
    const created = store.createCustomer({ name: 'Khach Test Khong No', phone: '0901112233' });
    expect(store.customers.some((c) => c.id === created.id)).toBe(true);

    const result = store.deleteCustomer(created.id);
    expect(result.success).toBe(true);
    expect(result.id).toBe(created.id);
    expect(store.customers.some((c) => c.id === created.id)).toBe(false);
  });

  // 2. Customer with zero debt but one invoice -> deletion rejected
  it('2. Customer with zero debt but one invoice -> deletion rejected with CUSTOMER_HAS_DOCUMENTS', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Co Hoa Don', phone: '0902223344' });

    // Create a sales invoice for this customer
    const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
    expect(doc).toBeDefined();

    expect(() => store.deleteCustomer(customer.id)).toThrow('CUSTOMER_HAS_DOCUMENTS');
    expect(store.customers.some((c) => c.id === customer.id)).toBe(true);
  });

  // 3. Customer with debt but no invoice -> deletion rejected
  it('3. Customer with debt but no invoice -> deletion rejected with CUSTOMER_HAS_DEBT', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Co No Dau Ky', phone: '0903334455' });
    
    // Simulate opening debt entry in customerDebtEntries
    store.customerDebtEntries.push({
      id: 'debt-opening-1',
      customerId: customer.id,
      entryType: 'sales_debt',
      amount: 500000,
      direction: 'increase',
      createdAt: new Date().toISOString()
    });

    expect(() => store.deleteCustomer(customer.id)).toThrow('CUSTOMER_HAS_DEBT');
    expect(store.customers.some((c) => c.id === customer.id)).toBe(true);
  });

  // 4. Customer with both debt and invoice -> deletion rejected
  it('4. Customer with both debt and invoice -> deletion rejected', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Co Ca No Va Don', phone: '0904445566' });
    
    // Add document
    store.createDocument({ kind: 'sales', customerId: customer.id });
    // Add debt
    store.customerDebtEntries.push({
      id: 'debt-test-4',
      customerId: customer.id,
      entryType: 'sales_debt',
      amount: 200000,
      direction: 'increase',
      createdAt: new Date().toISOString()
    });

    expect(() => store.deleteCustomer(customer.id)).toThrow();
    expect(store.customers.some((c) => c.id === customer.id)).toBe(true);
  });

  // 5. guest-new / KH_MOI -> deletion rejected
  it('5. guest-new / KH_MOI -> deletion rejected with CUSTOMER_DEFAULT_IMMUTABLE', () => {
    const store = createTempStore();
    expect(() => store.deleteCustomer('guest-new')).toThrow('CUSTOMER_DEFAULT_IMMUTABLE');

    const khMoi = store.customers.find((c) => c.code === 'KH_MOI');
    if (khMoi) {
      expect(() => store.deleteCustomer(khMoi.id)).toThrow('CUSTOMER_DEFAULT_IMMUTABLE');
    }
  });

  // 6. Customer not found -> correct error
  it('6. Customer not found -> correct error CUSTOMER_NOT_FOUND', () => {
    const store = createTempStore();
    expect(() => store.deleteCustomer('non-existent-id')).toThrow('CUSTOMER_NOT_FOUND');
  });

  // 7. Double delete -> first succeeds, second throws CUSTOMER_NOT_FOUND
  it('7. Double delete -> only one effective deletion, second throws not found', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Double Delete' });
    
    const firstResult = store.deleteCustomer(customer.id);
    expect(firstResult.success).toBe(true);

    expect(() => store.deleteCustomer(customer.id)).toThrow('CUSTOMER_NOT_FOUND');
  });

  // 8. API endpoint DELETE /api/pos/customers/:id works end-to-end and NEVER returns Route was not found
  it('8. DELETE /api/pos/customers/:id endpoint works end-to-end with proper status codes and NEVER returns Route was not found', async () => {
    const { baseUrl, store } = await startTestServer();
    const customer1 = store.createCustomer({ name: 'Khach API Delete 1' });
    const customer2 = store.createCustomer({ name: 'Khach API Delete 2' });
    const customerWithDoc = store.createCustomer({ name: 'Khach Co Don' });
    store.createDocument({ kind: 'sales', customerId: customerWithDoc.id });

    // 8a: Delete via primary route /api/pos/customers/:id
    const res1 = await fetch(`${baseUrl}/api/pos/customers/${customer1.id}`, { method: 'DELETE' });
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(body1.id).toBe(customer1.id);
    expect(body1.message).not.toBe('Route was not found.');

    // 8b: Delete via alternative route /api/customers/:id (without /pos/ prefix)
    const res2 = await fetch(`${baseUrl}/api/customers/${customer2.id}`, { method: 'DELETE' });
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.success).toBe(true);
    expect(body2.id).toBe(customer2.id);
    expect(body2.message).not.toBe('Route was not found.');

    // 8c: Try deleting customer with document -> must return 400 CUSTOMER_HAS_DOCUMENTS, NEVER "Route was not found."
    const docRes = await fetch(`${baseUrl}/api/pos/customers/${customerWithDoc.id}`, { method: 'DELETE' });
    expect(docRes.status).toBe(400);
    const docBody = await docRes.json();
    expect(docBody.error).toBe('CUSTOMER_HAS_DOCUMENTS');
    expect(docBody.message).not.toBe('Route was not found.');

    // 8d: Try deleting guest-new -> must return 400 CUSTOMER_DEFAULT_IMMUTABLE, NEVER "Route was not found."
    const guestRes = await fetch(`${baseUrl}/api/pos/customers/guest-new`, { method: 'DELETE' });
    expect(guestRes.status).toBe(400);
    const guestBody = await guestRes.json();
    expect(guestBody.error).toBe('CUSTOMER_DEFAULT_IMMUTABLE');
    expect(guestBody.message).not.toBe('Route was not found.');

    // 8e: Try deleting non-existent -> must return 404 CUSTOMER_NOT_FOUND, NEVER "Route was not found."
    const notFoundRes = await fetch(`${baseUrl}/api/pos/customers/kh-ghost`, { method: 'DELETE' });
    expect(notFoundRes.status).toBe(404);
    const notFoundBody = await notFoundRes.json();
    expect(notFoundBody.error).toBe('CUSTOMER_NOT_FOUND');
    expect(notFoundBody.message).toBe('Không tìm thấy khách hàng.');
    expect(notFoundBody.message).not.toBe('Route was not found.');

    // 8f: Path with trailing slash /api/pos/customers/:id/
    const customer3 = store.createCustomer({ name: 'Khach Trailing Slash' });
    const trailingRes = await fetch(`${baseUrl}/api/pos/customers/${customer3.id}/`, { method: 'DELETE' });
    expect(trailingRes.status).toBe(200);
    const trailingBody = await trailingRes.json();
    expect(trailingBody.success).toBe(true);
  });

  // 9. Verify deletion does NOT delete or mutate unrelated business data
  it('9. Verify customer deletion does NOT delete or mutate unrelated business data', () => {
    const store = createTempStore();
    
    // Snapshot initial state of other customers, products, warehouses
    const initialProductCount = store.products.length;
    const initialCustomerCount = store.customers.length;
    const initialMovementsCount = store.inventoryMovements.length;
    const initialWarehouseCount = store.warehouses.length;

    // Create a new isolated customer
    const tempCustomer = store.createCustomer({ name: 'Khach Don Doc' });
    expect(store.customers.length).toBe(initialCustomerCount + 1);

    // Delete that customer
    store.deleteCustomer(tempCustomer.id);

    // Assert complete integrity of everything else
    expect(store.customers.length).toBe(initialCustomerCount);
    expect(store.products.length).toBe(initialProductCount);
    expect(store.inventoryMovements.length).toBe(initialMovementsCount);
    expect(store.warehouses.length).toBe(initialWarehouseCount);
  });

  // 10. UI Test: CustomersPage shows Xoa khach button and confirms deletion
  it('10. UI Test: CustomersPage renders Xóa khách for eligible customer and calls onDeleteCustomer on confirm', async () => {
    const onDeleteCustomer = vi.fn().mockResolvedValue(undefined);
    const testCustomer = {
      id: 'kh-999',
      code: 'KH00999',
      name: 'Nguyen Van Test',
      phone: '0988776655',
      debt: 0,
      group: 'Khách quen',
      creator: 'Quản trị viên',
      createdAt: '01/01/2026'
    };

    render(
      <CustomersPage
        customers={[testCustomer]}
        ledgerByCustomerId={{}}
        onLoadCustomerLedger={vi.fn()}
        onCreateCustomer={vi.fn()}
        onDeleteCustomer={onDeleteCustomer}
        onBackToPos={vi.fn()}
        onOpenDashboard={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onOpenStaffPage={vi.fn()}
        onOpenSettingsPage={vi.fn()}
        onOpenCashbookPage={vi.fn()}
        onOpenReportsPage={vi.fn()}
        onOpenCustomersPage={vi.fn()}
        onOpenOrderInvoicesPage={vi.fn()}
        onOpenOrderReturnsPage={vi.fn()}
        onOpenSuppliersPage={vi.fn()}
        onOpenPurchaseOrdersPage={vi.fn()}
        onOpenPurchaseReturnsPage={vi.fn()}
        onOpenBusinessOrdersPage={vi.fn()}
        onOpenInventoryCheckPage={vi.fn()}
        onOpenPriceBookPage={vi.fn()}
      />
    );

    // Click customer row to expand
    const customerRow = screen.getByText('KH00999');
    fireEvent.click(customerRow);

    // Verify "Xóa khách" button appears
    const deleteBtn = await screen.findByRole('button', { name: /xóa khách/i });
    expect(deleteBtn).toBeDefined();

    // Click "Xóa khách" to open confirmation modal
    fireEvent.click(deleteBtn);

    // Modal appears
    const modalTitle = await screen.findByText(/xác nhận xóa khách hàng/i);
    expect(modalTitle).toBeDefined();

    // Click confirm in modal
    const confirmBtn = screen.getByRole('button', { name: /xóa khách hàng/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onDeleteCustomer).toHaveBeenCalledWith('kh-999');
    });
  });

  // 11. UI Test: CustomerDetailsModal allows deleting debt_payment receipt (Part B2 fix)
  it('11. UI Test: CustomerDetailsModal renders Xóa button for debt_payment receipt and calls onDeletePaymentReceipt', async () => {
    const onDeletePaymentReceipt = vi.fn().mockResolvedValue(undefined);
    const customer = {
      id: 'kh-payment-test',
      code: 'KH_PAY',
      name: 'Khach Thu No',
      debt: 100000
    };

    const mockLedger = {
      customer,
      summary: {
        totalSales: 200000,
        totalReturns: 0,
        netRevenue: 200000,
        totalPaid: 100000,
        outstandingDebt: 100000
      },
      debtSummary: {
        receivableDebt: 100000,
        refundableCredit: 0,
        netBalance: 100000
      },
      debtLedger: [
        {
          id: 'pay-receipt-001',
          documentCode: 'PT000001',
          documentId: 'pay-receipt-001',
          createdAt: '2026-09-08T10:00:00Z',
          entryType: 'debt_payment',
          direction: 'decrease',
          amount: 100000,
          note: 'Thu tiền mặt'
        }
      ],
      history: []
    };

    // Spy on window.confirm
    vi.spyOn(window, 'confirm').mockImplementation(() => true);

    render(
      <CustomerDetailsModal
        customer={customer}
        ledger={mockLedger}
        onClose={vi.fn()}
        onDeletePaymentReceipt={onDeletePaymentReceipt}
      />
    );

    // Switch to Dư nợ tab
    const debtTab = screen.getByRole('button', { name: /dư nợ/i });
    fireEvent.click(debtTab);

    // Verify "Xóa" button is present for the debt_payment row
    const deleteReceiptBtn = await screen.findByRole('button', { name: /xóa/i });
    expect(deleteReceiptBtn).toBeDefined();

    // Click "Xóa"
    fireEvent.click(deleteReceiptBtn);

    await waitFor(() => {
      expect(onDeletePaymentReceipt).toHaveBeenCalledWith('pay-receipt-001');
    });
  });
});
