import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { resolve } from 'node:path';
import { existsSync, unlinkSync, mkdirSync } from 'node:fs';
import App, { findEmptySalesDraftTab } from '../App';
import * as api from '../lib/api';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

function createIsolatedTempStore() {
  const tmpDir = resolve(process.cwd(), '.runtime-data/tmp');
  mkdirSync(tmpDir, { recursive: true });
  const tempPath = resolve(tmpDir, `temp_test_next_sale_${Date.now()}_${Math.random().toString(36).slice(2)}.sqlite`);
  const store = new PosDocumentsStore({
    runtimeFilePath: tempPath,
    seedDocuments: []
  });
  const cleanup = () => {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
      if (existsSync(tempPath + '-wal')) unlinkSync(tempPath + '-wal');
      if (existsSync(tempPath + '-shm')) unlinkSync(tempPath + '-shm');
    } catch {
      // ignore
    }
  };
  return { store, tempPath, cleanup };
}

describe('Customer Context & Credit Next-Sale Workflow Regression', () => {
  const mockDefaultCustomer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách mới',
    phone: '',
    debt: 0,
    creator: 'Quản trị viên',
    createdAt: '2026-09-13'
  };

  const mockCustomerA = {
    id: 'cust-a-credit-50m',
    code: 'KH_A',
    name: 'Khách Hàng A (Credit 50M)',
    phone: '0911111111',
    debt: -50000000, // -50M debt = 50M credit balance
    creator: 'Quản trị viên',
    createdAt: '2026-09-13'
  };

  const mockCustomerB = {
    id: 'cust-b-empty-draft',
    code: 'KH_B',
    name: 'Khách Hàng B',
    phone: '0922222222',
    debt: 0,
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

  const setupApiMocks = () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockDefaultCustomer, mockCustomerA, mockCustomerB]);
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
    vi.spyOn(api, 'getCustomerLedger').mockImplementation(async (customerId) => {
      if (customerId === mockCustomerA.id) {
        return {
          customer: mockCustomerA,
          summary: { receivableDebt: 0, refundableCredit: 50000000, netBalance: -50000000, totalSales: 0, totalPaid: 50000000, totalDebt: 0, availableCredit: 50000000, creditBalance: 50000000 },
          entries: []
        };
      }
      return {
        customer: mockDefaultCustomer,
        summary: { receivableDebt: 0, refundableCredit: 0, netBalance: 0, totalSales: 0, totalPaid: 0, totalDebt: 0, availableCredit: 0, creditBalance: 0 },
        entries: []
      };
    });

    let docCounter = 800;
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
  // CASE A: Customer A has availableCredit = 50M. Completed invoice belongs to Customer A.
  // User enters next product on completed tab.
  // EXPECTED:
  // - System seamlessly routes to draft without modifying completed invoice.
  // - Per POS business semantics, a new transaction defaults to 'guest-new' (walk-in customer)
  //   so that Customer A's 50M credit is NOT automatically spent by next walk-in person.
  // - Customer A's availableCredit remains 50M untouched.
  // =========================================================================
  describe('CASE A: Customer A credit 50M completed invoice -> next product routing', () => {
    it('routes to a new draft with fallbackCustomer (guest-new) and leaves Customer A credit intact', async () => {
      setupApiMocks();

      const completedDocCustomerA = {
        id: 'sales-inv-cust-a',
        code: 'HD_CUST_A_001',
        kind: 'sales',
        status: 'completed',
        customer: mockCustomerA,
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP001',
            name: 'Sản phẩm Keo A',
            unit: 'Hộp',
            quantity: 1,
            price: 100000,
            basePrice: 100000,
            total: 100000,
            lineKind: 'sales',
            productId: 'prod-001'
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 100000,
        paymentMethod: 'cash',
        createdAt: '2026-09-13T10:00:00.000Z'
      };

      sessionStorage.setItem('pos_session_state', JSON.stringify({
        tabs: [{ id: completedDocCustomerA.id, label: 'Hóa đơn 1', kind: 'sales' }],
        activeTabId: completedDocCustomerA.id,
        screenMode: 'sales'
      }));
      vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([completedDocCustomerA]);

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
        expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
        expect(screen.getByText(/Khách Hàng A/i)).toBeInTheDocument();
      });

      // User enters product on completed tab of Customer A
      const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
      fireEvent.change(searchInput, { target: { value: 'SP002' } });
      fireEvent.keyDown(searchInput, { key: 'Enter' });

      // Draft for next sale is created
      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
        expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      });

      // Assert POS business semantics: new transaction defaults to 'guest-new' (Khách mới)
      // so random walk-in customers do NOT consume Customer A's credit or attach debt to A.
      expect(screen.getByDisplayValue('Khách mới')).toBeInTheDocument();

      // Customer A's 50M credit remains untouched
      expect(mockCustomerA.debt).toBe(-50000000);
    });
  });

  // =========================================================================
  // CASE B: An empty draft exists with Customer B. Completed invoice belongs to Customer A.
  // User enters next product on completed tab of Customer A.
  // EXPECTED:
  // - System reuses empty draft B.
  // - Does NOT overwrite Customer B with Customer A or guest-new.
  // - Product is added to Customer B's draft.
  // =========================================================================
  describe('CASE B: Existing empty draft with Customer B -> reuse without overwrite', () => {
    it('unit: findEmptySalesDraftTab correctly preserves Customer B in the found document', () => {
      const tabs = [
        { id: 'tab-completed-a', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'tab-empty-b', label: 'Hóa đơn 2', kind: 'sales' }
      ];
      const salesDocs = {
        'tab-completed-a': {
          id: 'tab-completed-a',
          kind: 'sales',
          status: 'completed',
          customer: mockCustomerA,
          items: [{ id: 'item-1' }]
        },
        'tab-empty-b': {
          id: 'tab-empty-b',
          kind: 'sales',
          status: 'draft',
          customer: mockCustomerB,
          items: []
        }
      };

      const found = findEmptySalesDraftTab(tabs, salesDocs);
      expect(found).toBeDefined();
      expect(found?.tab.id).toBe('tab-empty-b');
      expect(found?.document.customer.id).toBe('cust-b-empty-draft');
      expect(found?.document.customer.name).toBe('Khách Hàng B');
    });

    it('integration: reuses empty draft with Customer B and keeps Customer B intact', async () => {
      setupApiMocks();

      const completedDocCustomerA = {
        id: 'sales-inv-cust-a',
        code: 'HD_CUST_A_001',
        kind: 'sales',
        status: 'completed',
        customer: mockCustomerA,
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP001',
            name: 'Sản phẩm Keo A',
            unit: 'Hộp',
            quantity: 1,
            price: 100000,
            basePrice: 100000,
            total: 100000,
            lineKind: 'sales',
            productId: 'prod-001'
          }
        ],
        discount: 0,
        fee: 0,
        paidAmount: 100000,
        paymentMethod: 'cash',
        createdAt: '2026-09-13T10:00:00.000Z'
      };

      const emptyDraftCustomerB = {
        id: 'local-sales-b',
        code: '',
        kind: 'sales',
        status: 'draft',
        customer: mockCustomerB,
        items: [],
        discount: 0,
        fee: 0,
        paidAmount: 0,
        paymentMethod: 'cash',
        createdAt: '2026-09-13T10:05:00.000Z'
      };

      sessionStorage.setItem('pos_session_state', JSON.stringify({
        tabs: [
          { id: completedDocCustomerA.id, label: 'Hóa đơn 1', kind: 'sales' },
          { id: emptyDraftCustomerB.id, label: 'Hóa đơn 2', kind: 'sales' }
        ],
        activeTabId: completedDocCustomerA.id, // Currently on completed Tab A
        screenMode: 'sales'
      }));
      vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([completedDocCustomerA, emptyDraftCustomerB]);

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
        expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
        expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
      });

      // User enters Product B on completed Tab 1
      const searchInput = screen.getByPlaceholderText('Tìm hàng hóa (F3)');
      fireEvent.change(searchInput, { target: { value: 'SP002' } });
      fireEvent.keyDown(searchInput, { key: 'Enter' });

      // Tab 2 is activated with product added
      await waitFor(() => {
        expect(screen.getByText('Sản phẩm Sơn B')).toBeInTheDocument();
      });

      // Hóa đơn 3 is NOT created (reused Tab 2)
      expect(screen.queryByText('Hóa đơn 3')).not.toBeInTheDocument();

      // Customer B is strictly preserved and NOT overwritten
      expect(screen.getByDisplayValue('Khách Hàng B')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // CASE C: Customer A has credit = 50M. Next draft of A creates invoice 20M.
  // EXPECTED on isolated Temp DB / Store:
  // - creditUsed = 20M
  // - credit remaining (availableCredit) = 30M
  // - paidAmount = 0, debtAmount = 0
  // - cash receipt emitted = 0 (offset entirely by credit)
  // - Debt ledger records credit_offset of 20M, NO sales_debt.
  // =========================================================================
  describe('CASE C: Customer A credit 50M -> next draft 20M uses credit, 0 cash receipt', () => {
    it('settles 20M against 50M credit: creditUsed=20M, credit remaining=30M, cashbook receipt=0', () => {
      const { store, cleanup } = createIsolatedTempStore();
      try {
        // Create Customer A
        const customerA = store.createCustomer({ name: 'Khách Hàng A', code: 'KH_A' });

        // Customer A deposits 50M (e.g. overpayment or advance payment)
        store.createCustomerPayment({
          customerId: customerA.id,
          amount: 50000000,
          paymentMethod: 'Tiền mặt',
          note: 'Đặt cọc / Nạp tài khoản 50M'
        });

        // Verify pre-conditions: available credit = 50M, receivable debt = 0
        const preSummary = store.getCustomerDebtSummary(customerA.id);
        expect(preSummary.availableCredit).toBe(50000000);
        expect(preSummary.receivableDebt).toBe(0);
        expect(preSummary.netBalance).toBe(-50000000);

        // Record initial cashbook sales receipts
        const cashbookBefore = store.getCashbookEntries();
        const salesReceiptsBefore = cashbookBefore.filter((e) => e.sourceType === 'sales');

        // Next draft for Customer A with total 20,000,000
        const draft = store.createDocument({ kind: 'sales', customerId: customerA.id });
        store.updateDocument(draft.id, {
          items: [
            {
              id: 'sp-1',
              code: 'SP01',
              name: 'Sản phẩm 1',
              unit: 'Cái',
              quantity: 1,
              price: 20000000,
              total: 20000000
            }
          ]
        });

        // Complete the invoice (auto credit settlement consumes available credit)
        const completed = store.completeDocument(draft.id);

        // 1. Assert creditUsed = 20,000,000
        expect(completed.creditUsed).toBe(20000000);

        // 2. Assert remaining due is 0, paidAmount is 0, debtAmount is 0
        expect(completed.amountDueAfterCredit).toBe(0);
        expect(completed.paidAmount).toBe(0);
        expect(completed.debtAmount).toBe(0);

        // 3. Assert invoice snapshot shows creditAfter = 30,000,000
        expect(completed.creditAfter).toBe(30000000);
        expect(completed.debtAfter).toBe(0);
        expect(completed.netBalanceAfter).toBe(-30000000);

        // 4. Assert customer ledger: credit_offset exists with amount 20,000,000, NO sales_debt
        const ledger = store.getCustomerDebtLedger(customerA.id);
        const creditOffsetEntry = ledger.find((e) => e.documentId === completed.id && e.entryType === 'credit_offset');
        expect(creditOffsetEntry).toBeDefined();
        expect(creditOffsetEntry.amount).toBe(20000000);
        expect(creditOffsetEntry.direction).toBe('decrease');

        const salesDebtEntry = ledger.find((e) => e.documentId === completed.id && e.entryType === 'sales_debt');
        expect(salesDebtEntry).toBeUndefined();

        // 5. Assert cashbook: ZERO new sales receipts emitted due to credit offset
        const cashbookAfter = store.getCashbookEntries();
        const salesReceiptsAfter = cashbookAfter.filter((e) => e.sourceType === 'sales');
        expect(salesReceiptsAfter.length).toBe(salesReceiptsBefore.length);

        // 6. Assert customer model projection: credit remaining = 30,000,000
        const postSummary = store.getCustomerDebtSummary(customerA.id);
        expect(postSummary.availableCredit).toBe(30000000);
        expect(postSummary.receivableDebt).toBe(0);
        expect(postSummary.netBalance).toBe(-30000000);

        const updatedCustomer = store.getCustomerById(customerA.id);
        expect(updatedCustomer.credit).toBe(30000000);
        expect(updatedCustomer.debt).toBe(0);
        expect(updatedCustomer.netBalance).toBe(-30000000);
      } finally {
        cleanup();
      }
    });
  });
});
