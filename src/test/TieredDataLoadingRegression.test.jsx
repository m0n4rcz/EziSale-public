import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import * as api from '../lib/api';

describe('Stage 2 Commit B: Frontend Tiered Data Loading Specification', () => {
  const mockProduct = {
    id: 'prod-001',
    code: 'SP001',
    name: 'Sơn Dulux 5L',
    price: 350000,
    basePrice: 350000,
    stockOnHand: 50,
    unit: 'Thùng'
  };

  const mockCustomer = {
    id: 'cust-001',
    code: 'KH001',
    name: 'Nguyễn Văn A',
    debt: 0,
    phone: '0987654321'
  };

  const mockSalesDoc = {
    id: 'invoice-1',
    code: 'HD000001',
    kind: 'sales',
    status: 'draft',
    customer: mockCustomer,
    items: [],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    changeAmount: 0,
    createdAt: new Date().toISOString()
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('pos_current_user', JSON.stringify({
      id: 'admin-01',
      username: 'admin_cs01',
      name: 'Quản trị viên (Chi nhánh Trung tâm)',
      role: 'admin',
      storeCode: 'CS01'
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Tier 1 executes and renders critical POS selling data immediately without waiting for Tier 2', async () => {
    let tier1Resolved = false;
    let tier2Called = false;

    // Spy on Tier 1 APIs
    vi.spyOn(api, 'listPosDocumentDetails').mockImplementation(async () => {
      tier1Resolved = true;
      return [mockSalesDoc];
    });
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockCustomer]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([mockProduct]);
    vi.spyOn(api, 'listStaff').mockResolvedValue([]);
    vi.spyOn(api, 'fetchServerPrintTemplates').mockResolvedValue({ ok: true, templates: {} });

    // Spy on Tier 2 APIs with an artificial delay
    vi.spyOn(api, 'getDashboardReport').mockImplementation(async () => {
      tier2Called = true;
      await new Promise(r => setTimeout(r, 200));
      return { revenue: 1000000, invoiceCount: 10 };
    });
    vi.spyOn(api, 'getReportSummary').mockImplementation(async () => {
      await new Promise(r => setTimeout(r, 200));
      return { revenue: 1000000, returnTotal: 0, netRevenue: 1000000 };
    });
    vi.spyOn(api, 'listCashbookEntries').mockImplementation(async () => {
      await new Promise(r => setTimeout(r, 200));
      return [];
    });
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);

    render(<App />);

    // Critical POS selling elements must appear as soon as Tier 1 finishes
    await waitFor(() => {
      expect(tier1Resolved).toBe(true);
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Tier 2 should have been triggered concurrently in the background
    await waitFor(() => {
      expect(tier2Called).toBe(true);
    });
  });

  it('Fault tolerance: failure in Tier 2 background analytics does not crash or break Tier 1 POS selling', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([mockSalesDoc]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockCustomer]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([mockProduct]);
    vi.spyOn(api, 'listStaff').mockResolvedValue([]);
    vi.spyOn(api, 'fetchServerPrintTemplates').mockResolvedValue({ ok: true, templates: {} });

    // Simulate Tier 2 failure
    vi.spyOn(api, 'getDashboardReport').mockRejectedValue(new Error('Network error on dashboard'));
    vi.spyOn(api, 'getReportSummary').mockRejectedValue(new Error('500 Internal error on reports'));
    vi.spyOn(api, 'listCashbookEntries').mockRejectedValue(new Error('Cashbook timeout'));
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);

    render(<App />);

    // POS Tab must still render perfectly
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Should not show fatal crash screen
    expect(screen.queryByText(/Không thể tải dữ liệu backend POS/i)).not.toBeInTheDocument();
  });
});
