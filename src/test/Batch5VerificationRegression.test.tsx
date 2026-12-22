import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
// @ts-expect-error JS route module without .d.ts
import { createPosApiHandler } from '../server/routes/posApi.js';
// @ts-expect-error JS store module without .d.ts
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-expect-error JS tenant manager without .d.ts
import { getStoreForTenant, checkTenantStorageHealth } from '../server/store/tenantStoreManager.js';
import {
  clearAllFailedPinAttempts,
  generateAuthToken,
  isIpLoginRateLimited,
  recordIpLoginFailure,
  resetAllIpRateLimitsForTest,
  resetTokenVersionsForTest,
  syncTokenVersionsFromStore
// @ts-expect-error JS auth module without .d.ts
} from '../server/services/authService.js';
// @ts-expect-error JS history renderer without .d.ts
import { getCustomerHistoryStyles as getServerCustomerHistoryStyles, renderCustomerHistoryHtml as renderServerCustomerHistoryHtml } from '../server/services/printEngine/customerHistoryRenderer.js';
import { getCustomerHistoryStyles as getClientCustomerHistoryStyles, renderCustomerHistoryHtml as renderClientCustomerHistoryHtml } from '../lib/printEngine/customerHistoryRenderer';
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from '../lib/printEngine/customerHistoryTemplate';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { getDefaultTemplate } from '../lib/printEngine/templateStorage';
import { sanitizeCssFontFamily } from '../lib/printEngine/renderers/commonStyles';
import { ReturnPage } from '../pages/ReturnPage';
import { SalesPage } from '../pages/SalesPage';
import { InventoryAuditPage } from '../pages/InventoryAuditPage';
import { MobileReturnCheckoutSheet } from '../components/mobile/MobileReturnCheckoutSheet';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { useState } from 'react';
import { ToastProvider } from '../context/ToastContext';
import { AppErrorBoundary } from '../components/common/AppErrorBoundary';
import { confirmAction, confirmActionWithCallback } from '../context/ConfirmContext';
import { PurchaseOrderDetailModal } from '../components/modals/PurchaseOrderDetailModal';
import { ReturnDetailSheetModal } from '../components/modals/ReturnDetailSheetModal';
import type { OrderReturnRow } from '../pages/OrderReturnsPage';
import { formatDateInputValueVN } from '../lib/format';
import { calculateDocumentTotals, createSalesDraft } from '../lib/pos';
import type { Customer, LineItem, PosDocumentTotals } from '../types/sales';

const createdTempDirs: string[] = [];

function createIsolatedStore(filename = 'test.sqlite') {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-batch5-test-'));
  createdTempDirs.push(dir);
  const runtimeFilePath = join(dir, filename);
  return {
    dir,
    runtimeFilePath,
    store: new PosDocumentsStore({ runtimeFilePath })
  };
}

async function invokeApi(
  handler: any,
  method: string,
  url: string,
  options: { headers?: Record<string, string>; body?: any } = {}
) {
  const payload = options.body !== undefined ? JSON.stringify(options.body) : '';
  const req = {
    method,
    url,
    headers: options.headers || {},
    [Symbol.asyncIterator]: async function* () {
      if (payload) yield Buffer.from(payload);
    }
  };
  let rawBody = '';
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    setHeader: (k: string, v: string) => {
      res.headers[k.toLowerCase()] = v;
    },
    writeHead: (code: number, hdrs?: Record<string, string>) => {
      res.statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          res.headers[k.toLowerCase()] = v;
        }
      }
    },
    end: (chunk?: any) => {
      if (chunk) rawBody += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    }
  };
  await handler(req, res);
  let json: any = null;
  try {
    json = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    json = rawBody;
  }
  return { status: res.statusCode, headers: res.headers, body: json };
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust-1',
    code: 'KH0001',
    name: 'Khách Kiểm Tra B5',
    phone: '0909123456',
    address: '123 Test',
    debt: 0,
    credit: 0,
    creator: 'admin',
    createdAt: '2026-11-27T00:00:00.000Z',
    ...overrides
  };
}

const dummyTotals: PosDocumentTotals = {
  lineCount: 1,
  totalQuantity: 1,
  grossTotal: 600000,
  returnValue: 600000,
  exchangeValue: 0,
  discountTotal: 0,
  feeTotal: 0,
  netTotal: 600000,
  paidAmount: 0,
  remainingAmount: 600000,
  returnBalance: 600000
};

describe('Batch 5 Comprehensive Verification Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearAllFailedPinAttempts();
    resetTokenVersionsForTest();
    localStorage.clear();
    while (createdTempDirs.length > 0) {
      const dir = createdTempDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('Part 1: Phương án 2 Return Settlement (End-to-End)', () => {
    it('1a. Customer owes 1,000,000, returns 600,000, store refunds 100,000 -> offsets 500,000 debt and deposits 0 credit', () => {
      const { store } = createIsolatedStore();
      const customer = store.createCustomer({ name: 'Khách Nợ 1tr', code: 'KH-1TR', phone: '0911000001' });
      const prod = store.createProduct({ code: 'G-600', name: 'Gạch Test 600', price: 1000000, unit: 'Hộp', stockOnHand: 20 });

      const inv = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 1, price: 1000000 }],
        paidAmount: 0
      });
      store.completeDocument(inv.id);
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1000000);

      const retDraft = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        items: [{
          id: 'ret-i1',
          productId: prod.id,
          code: prod.code,
          name: prod.name,
          unit: 'Hộp',
          quantity: 1,
          price: 600000,
          basePrice: 600000,
          total: 600000,
          lineKind: 'return'
        }],
        allocationMode: 'auto',
        refundAmount: 100000,
        paidAmount: 100000,
        paymentMethod: 'cash'
      });

      const completed = store.completeDocument(retDraft.id);
      expect(completed).toMatchObject({
        returnBalance: 600000,
        refundAmount: 100000,
        debtOffsetAmount: 500000,
        creditDeposit: 0
      });
      expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
        receivableDebt: 500000,
        availableCredit: 0,
        netBalance: 500000
      });

      const cashOut = store.getCashbookEntries().filter((e: any) => e.sourceId === completed.id && e.sourceType === 'return-refund');
      expect(cashOut).toHaveLength(1);
      expect(cashOut[0].amount).toBe(100000);
    });

    it('1b. Customer owes 300,000, returns 600,000, store refunds 100,000 -> offsets 300,000 debt, deposits 200,000 credit, then cancel reverses cleanly', () => {
      const { store } = createIsolatedStore();
      const customer = store.createCustomer({ name: 'Khách Nợ 300k', code: 'KH-300K', phone: '0911000002' });
      const prod = store.createProduct({ code: 'G-300', name: 'Gạch Test 300', price: 300000, unit: 'Hộp', stockOnHand: 20 });

      const inv = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [{ productId: prod.id, quantity: 1, price: 300000 }],
        paidAmount: 0
      });
      store.completeDocument(inv.id);

      const retDraft = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        items: [{
          id: 'ret-i2',
          productId: prod.id,
          code: prod.code,
          name: prod.name,
          unit: 'Hộp',
          quantity: 1,
          price: 600000,
          basePrice: 600000,
          total: 600000,
          lineKind: 'return'
        }],
        allocationMode: 'auto',
        refundAmount: 100000,
        paidAmount: 100000,
        paymentMethod: 'cash'
      });

      const completed = store.completeDocument(retDraft.id);
      expect(completed).toMatchObject({
        returnBalance: 600000,
        refundAmount: 100000,
        debtOffsetAmount: 300000,
        creditDeposit: 200000
      });
      expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
        receivableDebt: 0,
        availableCredit: 200000,
        netBalance: -200000
      });

      // Revision: change refundAmount from 100,000 to 250,000 -> kept 350,000 -> 300,000 debt offset + 50,000 credit
      const revised = store.revisePosDocument(completed.id, {
        items: completed.items,
        allocationMode: 'auto',
        refundAmount: 250000,
        paidAmount: 250000,
        paymentMethod: 'cash'
      });
      expect(revised).toMatchObject({
        refundAmount: 250000,
        debtOffsetAmount: 300000,
        creditDeposit: 50000
      });
      expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
        receivableDebt: 0,
        availableCredit: 50000
      });

      // Cancel revised return -> restores 300k debt and wipes 50k credit
      store.cancelPosDocument(revised.id, { note: 'Hủy để kiểm tra' });
      expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
        receivableDebt: 300000,
        availableCredit: 0
      });
    });

    it('1c. Desktop ReturnPage displays Phương án 2 auto-allocation summary, fires callbacks, and MobileBottomNav Summary button works', () => {
      const onReturnRefundAmountChange = vi.fn();
      const onPaymentMethodChange = vi.fn();
      const onOpenSummaryPage = vi.fn();
      const onOpenInventoryPage = vi.fn();
      const cust1tr = makeCustomer({ id: 'c-1tr', name: 'Khách 1tr', debt: 1000000 });
      const cust300k = makeCustomer({ id: 'c-300k', name: 'Khách 300k', debt: 300000 });
      const lineItem: LineItem = {
        id: 'r-1',
        index: 1,
        productId: 'p-1',
        code: 'SP01',
        name: 'Gạch Ceramic',
        unit: 'Hộp',
        quantity: 1,
        price: 600000,
        total: 600000,
        lineKind: 'return'
      };

      const baseProps: any = {
        tabs: [{ id: 'ret-1', label: 'Trả hàng 1', kind: 'return' as const }],
        activeTabId: 'ret-1',
        menuOpen: false,
        status: 'draft' as const,
        items: [lineItem],
        products: [],
        customers: [cust1tr, cust300k],
        paymentMethod: 'cash' as const,
        onToggleMenu: vi.fn(),
        onOpenCustomerModal: vi.fn(),
        onOpenCustomerDetails: vi.fn(),
        onOpenReturnInvoiceModal: vi.fn(),
        onOpenInventoryPage,
        onOpenSummaryPage,
        onDiscountChange: vi.fn(),
        onFeeChange: vi.fn(),
        onPaidAmountChange: vi.fn(),
        onPaymentMethodChange,
        onReturnRefundAmountChange,
        onCompleteDocument: vi.fn(),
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
        <ReturnPage
          {...baseProps}
          customer={cust1tr}
          refundAmount={100000}
          totals={{ ...dummyTotals, returnBalance: 600000, refundAmount: 100000, debtOffsetAmount: 500000 }}
        />
      );

      expect(screen.getByTestId('return-auto-allocation-summary')).toHaveTextContent('-500.000 ₫');

      rerender(
        <ReturnPage
          {...baseProps}
          customer={cust300k}
          refundAmount={100000}
          totals={{ ...dummyTotals, returnBalance: 600000, refundAmount: 100000, debtOffsetAmount: 300000, creditDeposit: 200000 }}
        />
      );
      const summary300 = screen.getByTestId('return-auto-allocation-summary');
      expect(summary300).toHaveTextContent('-300.000 ₫');
      expect(summary300).toHaveTextContent('+200.000 ₫');

      const refundInput = screen.getByLabelText('Thực hoàn khách');
      fireEvent.change(refundInput, { target: { value: '200000' } });
      expect(onReturnRefundAmountChange).toHaveBeenCalledWith(200000);

      fireEvent.click(screen.getByRole('button', { name: 'Cấn trừ nợ' }));
      expect(onPaymentMethodChange).toHaveBeenCalledWith('debt');

      // MobileBottomNav "Tổng kết" button navigates to summary page, not inventory
      const originalWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
      fireEvent(window, new Event('resize'));
      try {
        const summaryBtn = screen.getByRole('button', { name: 'Tổng kết' });
        fireEvent.click(summaryBtn);
        expect(onOpenSummaryPage).toHaveBeenCalledTimes(1);
        expect(onOpenInventoryPage).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
        fireEvent(window, new Event('resize'));
      }
    });

    it('1d. MobileReturnCheckoutSheet displays -Nợ cũ/+Dư có preview, wires Thực hoàn khách, and stays open when onComplete returns false', async () => {
      const cust300k = makeCustomer({ id: 'm-300k', name: 'Khách Mobile 300k', debt: 300000 });
      const onClose = vi.fn();
      const onComplete = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      const onReturnRefundAmountChange = vi.fn();
      const onPaymentMethodChange = vi.fn();

      render(
        <MobileReturnCheckoutSheet
          isOpen
          onClose={onClose}
          customer={cust300k}
          totals={{ ...dummyTotals, returnBalance: 600000, refundAmount: 100000 }}
          refundAmount={100000}
          paymentMethod="cash"
          onPaymentMethodChange={onPaymentMethodChange}
          onReturnRefundAmountChange={onReturnRefundAmountChange}
          onComplete={onComplete}
        />
      );

      expect(screen.getByText(/Tự động trừ nợ cũ:/)).toBeInTheDocument();
      expect(screen.getByText(/-300\.000 ₫/)).toBeInTheDocument();
      expect(screen.getByText(/Tự động nạp vào dư có:/)).toBeInTheDocument();
      expect(screen.getByText(/\+200\.000 ₫/)).toBeInTheDocument();

      const mobileRefundInput = screen.getByLabelText('Thực hoàn khách');
      fireEvent.change(mobileRefundInput, { target: { value: '150000' } });
      expect(onReturnRefundAmountChange).toHaveBeenCalledWith(150000);

      fireEvent.click(screen.getByRole('button', { name: /Cấn trừ/i }));
      expect(onReturnRefundAmountChange).toHaveBeenCalledWith(0);

      const completeBtn = screen.getByRole('button', { name: /HOÀN TẤT TRẢ HÀNG/i });
      fireEvent.click(completeBtn);
      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(completeBtn);
      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('Part 2: Security, Token Revocation, Tenant Isolation, Cashier RBAC & Error Leaks', () => {
    it('2a. Owner tokenVersion persists in isolated store across reload, /api/auth/me & /api/notifications enforce revocation, and ADMIN store does not load banhang.sqlite products', async () => {
      const { runtimeFilePath, store: store1 } = createIsolatedStore('admin-test.sqlite');
      store1.ownerTokenVersion = 4;
      store1.persist();

      const store2 = new PosDocumentsStore({ runtimeFilePath });
      expect(store2.ownerTokenVersion).toBe(4);
      syncTokenVersionsFromStore(store2, 'ADMIN');

      const ownerTokenV4 = generateAuthToken({
        username: 'owner',
        name: 'Chủ hệ thống',
        role: 'owner',
        storeCode: 'ADMIN'
      }, 'ADMIN', store2);

      // Simulate owner revoking older sessions
      store2.ownerTokenVersion = 5;
      syncTokenVersionsFromStore(store2, 'ADMIN');

      const handler = createPosApiHandler({ store: store2, getStoreForTenant: async () => store2 });
      const meRes = await invokeApi(handler, 'GET', '/api/auth/me', {
        headers: { authorization: `Bearer ${ownerTokenV4}` }
      });
      expect(meRes.status).toBe(401);
      expect(['UNAUTHORIZED', 'INVALID_TOKEN']).toContain(meRes.body.error);

      const postNotifRes = await invokeApi(handler, 'POST', '/api/notifications', {
        headers: { authorization: `Bearer ${ownerTokenV4}` },
        body: { title: 'Test', content: 'Body' }
      });
      expect(postNotifRes.status).toBe(401);

      const delNotifRes = await invokeApi(handler, 'DELETE', '/api/notifications/notif-1', {
        headers: { authorization: `Bearer ${ownerTokenV4}` }
      });
      expect(delNotifRes.status).toBe(401);

      // Verify getStoreForTenant('ADMIN') isolates itself from banhang.sqlite
      const adminStore = await getStoreForTenant('ADMIN');
      expect(adminStore.runtimeFilePath).toContain('ADMIN.sqlite');
    });

    it('2b. Cashier role strips cost fields from /api/orders/business and POST /api/share-zalo returns 503 on PDF_QUEUE_FULL in production', async () => {
      const { store } = createIsolatedStore();
      const prod = store.createProduct({ code: 'SP-SEC', name: 'Hàng Mật', price: 200000, costPrice: 120000, averageCost: 118000 });
      const cust = store.createCustomer({ name: 'Khách Đơn', code: 'KH-ORD' });
      const order = store.createBusinessOrder({
        customerId: cust.id,
        items: [{ productId: prod.id, quantity: 1, price: 200000, costPriceAtSale: 120000 }]
      });

      const cashier = store.getStaffById('staff-002') || store.staff.find((s: any) => s.role === 'cashier');
      syncTokenVersionsFromStore(store, 'CS01');
      const cashierToken = generateAuthToken({
        id: cashier.id,
        username: cashier.username,
        name: cashier.name,
        role: 'cashier',
        storeCode: 'CS01'
      }, 'CS01', store);

      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const handler = createPosApiHandler(store, {
          createHtmlPdfBuffer: async () => {
            const err: any = new Error('Hàng đợi PDF quá tải, thử lại sau.');
            err.statusCode = 503;
            err.code = 'PDF_QUEUE_FULL';
            throw err;
          }
        });

        const getRes = await invokeApi(handler, 'GET', '/api/orders/business', {
          headers: { authorization: `Bearer ${cashierToken}` }
        });
        expect(getRes.status).toBe(200);
        expect(getRes.body.items[0].items[0].costPriceAtSale).toBeUndefined();
        expect(getRes.body.items[0].items[0].averageCost).toBeUndefined();

        const patchRes = await invokeApi(handler, 'PATCH', `/api/orders/business/${order.id}`, {
          headers: { authorization: `Bearer ${cashierToken}` },
          body: { note: 'Thu ngân sửa ghi chú' }
        });
        expect(patchRes.status).toBe(200);
        expect(patchRes.body.items[0].costPriceAtSale).toBeUndefined();

        const cancelRes = await invokeApi(handler, 'POST', `/api/orders/business/${order.id}/cancel`, {
          headers: { authorization: `Bearer ${cashierToken}` },
          body: { note: 'Hủy' }
        });
        expect(cancelRes.status).toBe(200);
        expect(cancelRes.body.items[0].costPriceAtSale).toBeUndefined();

        const doc = store.createDocument({
          kind: 'sales',
          customerId: cust.id,
          items: [{ productId: prod.id, quantity: 1, price: 200000 }],
          paidAmount: 200000
        });
        store.completeDocument(doc.id);

        const pdfRes = await invokeApi(handler, 'POST', `/api/share-zalo/pos-documents/${doc.id}?format=pdf`, {
          headers: { authorization: `Bearer ${cashierToken}` },
          body: { printHtml: '<html><body>Ok</body></html>' }
        });
        expect(pdfRes.status).toBe(503);
        expect(pdfRes.body.error).toBe('PDF_QUEUE_FULL');
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
      }
    });
  });

  describe('Part 3: Print XSS, Debt Report Accounting Equation, Inventory & UI Parity', () => {
    it('3a. Print renderers escape XSS in itemIndex and reject unbalanced CSS font-family quotes', () => {
      const payloadWithXss = {
        header: { customerName: '<script>alert(1)</script>', invoiceCode: 'HD01' },
        transactions: [{
          date: '27/11/2026',
          documentCode: 'HD01',
          type: 'sales',
          items: [{ itemIndex: '<img src=x onerror=alert(1)>', productCode: 'SP1', productName: 'Gạch', unit: 'Hộp', quantity: 1, unitPrice: 100000, lineTotal: 100000 }]
        }],
        returnLines: [{ itemIndex: '<svg onload=alert(1)>', productName: 'Trả', unit: 'Cái', quantity: 1, unitPrice: 50000, lineTotal: 50000 }],
        exchangeLines: [],
        lines: [{ itemIndex: '<svg onload=alert(1)>', productName: 'Bán', unit: 'Cái', quantity: 1, unitPrice: 50000, lineTotal: 50000 }]
      };

      const serverHistory = renderServerCustomerHistoryHtml(DEFAULT_CUSTOMER_HISTORY_TEMPLATE as any, payloadWithXss);
      const clientHistory = renderClientCustomerHistoryHtml(DEFAULT_CUSTOMER_HISTORY_TEMPLATE, payloadWithXss as any);
      const returnHtml = renderReturnHtml(getDefaultTemplate('return', 'CS01'), payloadWithXss);
      const salesHtml = renderSalesInvoiceHtml(getDefaultTemplate('sales', 'CS01'), payloadWithXss);

      expect(serverHistory).not.toContain('<img src=x onerror=alert(1)>');
      expect(clientHistory).not.toContain('<img src=x onerror=alert(1)>');
      expect(returnHtml).not.toContain('<svg onload=alert(1)>');
      expect(salesHtml).not.toContain('<svg onload=alert(1)>');

      expect(sanitizeCssFontFamily("Arial'")).not.toBe("Arial'");
      const badStyle = getServerCustomerHistoryStyles({ page: { fontFamily: "Arial';}</style><script>" } });
      expect(badStyle).not.toContain('<script>');
      const badClientStyle = getClientCustomerHistoryStyles({
        ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
        page: { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page, fontFamily: "Arial'[" } as any
      });
      expect(badClientStyle).not.toContain("Arial'[");
    });

    it('3b. Cancelled invoice paid by separate debt_payment preserves opening + increase - decrease === closingBalance in Statement & Summary Report', () => {
      const { store } = createIsolatedStore();
      const cust = store.createCustomer({ name: 'Khách Hủy Thanh Toán', code: 'KH-CAN-PAY' });
      const prod = store.createProduct({ code: 'SP-C', name: 'Sản phẩm C', price: 1000000 });

      const inv = store.createDocument({
        kind: 'sales',
        customerId: cust.id,
        items: [{ productId: prod.id, quantity: 1, price: 1000000 }],
        paidAmount: 0
      });
      const completed = store.completeDocument(inv.id);

      store.createCustomerPayment({
        customerId: cust.id,
        amount: 400000,
        paymentMethod: 'cash',
        paymentAllocations: [{ documentId: completed.id, amount: 400000 }]
      });

      store.cancelPosDocument(completed.id, { note: 'Hủy hóa đơn đã thu nợ một phần' });

      const statement = store.getCustomerDebtStatement({ customerId: cust.id });
      expect(statement.openingBalance + statement.totalDebtIncrease - statement.totalDebtDecrease).toBe(statement.closingBalance);
      expect(statement.closingBalance).toBe(0);

      const summary = store.getCustomerDebtSummaryReport({ customerId: cust.id });
      const row = summary.customers[0];
      expect(row.openingBalance + row.debtIncrease - row.debtDecrease).toBe(row.closingBalance);
      expect(row.closingBalance).toBe(0);
    });

    it('3c. createProduct preserves negative opening stock and records initial movement; PaymentSidebar caps credit by netTotal - orderDepositAmount; F4 modal is outside sr-only and blocks F9', () => {
      const { store } = createIsolatedStore();
      const negProd = store.createProduct({ code: 'SP-NEG', name: 'Hàng Âm Kho', price: 50000, stockOnHand: -3 });
      expect(negProd.stockOnHand).toBe(-3);
      const initMov = store.inventoryMovements.find((m: any) => m.productId === negProd.id);
      expect(initMov).toBeTruthy();
      expect(initMov.deltaQuantity).toBe(-3);
      expect(initMov.stockOnHand).toBe(-3);

      const onUseCreditChange = vi.fn();
      const onCreditUsedChange = vi.fn();
      const richCustomer = makeCustomer({ id: 'c-rich', name: 'Khách Dư Có', credit: 500000 });
      render(
        <PaymentSidebar
          mode="sales"
          customer={richCustomer}
          totals={{
            ...dummyTotals,
            netTotal: 400000,
            orderDepositAmount: 150000,
            paidAmount: 250000,
            remainingAmount: 0
          }}
          useCredit
          onUseCreditChange={onUseCreditChange}
          onCreditUsedChange={onCreditUsedChange}
        />
      );
      // netTotal 400k - orderDepositAmount 150k = max 250k applicable credit
      const creditInput = screen.getByLabelText('Credit sử dụng') as HTMLInputElement;
      expect(creditInput.value).toBe('250.000');

      const toggle = screen.getByRole('checkbox');
      fireEvent.click(toggle);
      expect(onUseCreditChange).toHaveBeenCalledTimes(1);
      expect(onCreditUsedChange).not.toHaveBeenCalled();

      // SalesPage F4 modal outside sr-only and blocks F9
      const onCompleteDocument = vi.fn();
      const draftDoc = createSalesDraft({
        id: 'sale-b5',
        customer: richCustomer,
        items: [{ id: 'i-b5', index: 1, productId: 'p1', code: 'P1', name: 'Gach', unit: 'Hop', quantity: 1, price: 100000, total: 100000 }]
      });
      render(
        <SalesPage
          tabs={[{ id: 't1', documentId: draftDoc.id, label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="t1"
          menuOpen={false}
          status="draft"
          customer={richCustomer}
          customers={[richCustomer]}
          products={[]}
          items={draftDoc.items}
          totals={calculateDocumentTotals(draftDoc)}
          paymentMethod="cash"
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={onCompleteDocument}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onSearchProduct={vi.fn()}
        />
      );

      fireEvent.keyDown(window, { key: 'F4' });
      const dialog = screen.getByRole('dialog', { name: 'Đổi khách hàng' });
      expect(dialog.closest('.sr-only')).toBeNull();
      fireEvent.keyDown(window, { key: 'F9' });
      expect(onCompleteDocument).not.toHaveBeenCalled();
    });
  });

  describe('Part 4: Batch 5.1 Audit Follow-up Hardening & Parity Fixes', () => {
    it('4a. ReturnPage & MobileReturnCheckoutSheet prioritize updated totals.refundAmount and preserve restorableDebtOffsetAmount on adjusting returns', () => {
      const cust500 = makeCustomer({ id: 'c-500', name: 'Khách 500k', debt: 500000 });
      const lineItem: LineItem = {
        id: 'r-4a',
        index: 1,
        productId: 'p-1',
        code: 'SP01',
        name: 'Gạch Ceramic',
        unit: 'Hộp',
        quantity: 1,
        price: 800000,
        total: 800000,
        lineKind: 'return'
      };
      const updatedTotals = calculateDocumentTotals({
        kind: 'return',
        status: 'completed',
        customer: cust500,
        items: [lineItem],
        discount: 0,
        fee: 0,
        paidAmount: 100000,
        receivedAmount: 100000,
        allocationMode: 'split',
        debtOffsetAmount: 500000,
        originalDebtOffsetAmount: 300000,
        refundAmount: 100000
      });
      // returnBalance 800k, split with debtOffsetAmount 500k -> totals.refundAmount MUST become 300k
      expect(updatedTotals.refundAmount).toBe(300000);
      expect(updatedTotals.restorableDebtOffsetAmount).toBe(300000);

      render(
        <ReturnPage
          tabs={[{ id: 'ret-4a', label: 'Trả hàng 1', kind: 'return' }]}
          activeTabId="ret-4a"
          menuOpen={false}
          status="completed"
          canCompleteCompleted
          customer={cust500}
          customers={[cust500]}
          products={[]}
          items={[lineItem]}
          totals={updatedTotals}
          paymentMethod="cash"
          refundAmount={100000}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
          onAssignCustomer={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
        />
      );
      expect((screen.getByLabelText('Thực hoàn khách') as HTMLInputElement).value).toBe('300.000');

      render(
        <MobileReturnCheckoutSheet
          isOpen
          onClose={vi.fn()}
          customer={cust500}
          totals={updatedTotals}
          refundAmount={100000}
          paymentMethod="cash"
          onPaymentMethodChange={vi.fn()}
          onComplete={vi.fn()}
        />
      );
      const mobileInputs = screen.getAllByLabelText('Thực hoàn khách') as HTMLInputElement[];
      expect(mobileInputs[mobileInputs.length - 1].value).toBe('300.000');
    });

    it('4b. Cancelling/revising Phương án 2 Return with creditDeposit > 0, cross-period cancelled invoice, and revised return preserve Debt Statement/Summary equations', () => {
      const { store } = createIsolatedStore();
      const cust = store.createCustomer({ name: 'Khách Công Nợ 5.1', code: 'KH-51' });
      const prod = store.createProduct({ code: 'SP-51', name: 'Sản phẩm 5.1', price: 600000, stockOnHand: 20 });

      // Period 1 unpaid invoice (500k), cancelled in Period 2 -> openingBalance +500k, Period 2 adj -500k, closingBalance 0 (no phantom -500k credit!)
      const invJan = store.createDocument({
        kind: 'sales',
        customerId: cust.id,
        items: [{ productId: prod.id, quantity: 1, price: 500000 }],
        paidAmount: 0,
        invoiceDate: '2026-01-15T10:00:00.000+07:00'
      });
      const doneJan = store.completeDocument(invJan.id);
      store.cancelPosDocument(doneJan.id, { note: 'Hủy liên kỳ', cancelledAt: '2026-02-10T10:00:00.000+07:00' });
      // Ensure cancellation debt reversal timestamp is in Feb for cross-period verification
      const janCancelEntry = store.customerDebtEntries.find((e: any) => String(e.id).startsWith(`${doneJan.id}-cancel-`));
      if (janCancelEntry) janCancelEntry.createdAt = '2026-02-10T10:00:00.000+07:00';

      const crossStmt = store.getCustomerDebtStatement({ customerId: cust.id, fromDate: '2026-02-01', toDate: '2026-02-28' });
      const crossSummary = store.getCustomerDebtSummaryReport({ customerId: cust.id, fromDate: '2026-02-01', toDate: '2026-02-28' });
      expect(crossStmt.openingBalance).toBe(500000);
      expect(crossStmt.closingBalance).toBe(0);
      expect(crossStmt.openingBalance + crossStmt.totalDebtIncrease - crossStmt.totalDebtDecrease).toBe(crossStmt.closingBalance);
      expect(crossSummary.customers[0].openingBalance).toBe(500000);
      expect(crossSummary.customers[0].closingBalance).toBe(0);

      // Phương án 2 Return generating creditDeposit (debt 300k, return 600k, refund 100k -> offset 300k + credit 200k), then cancelled in same period
      const invMar = store.createDocument({
        kind: 'sales',
        customerId: cust.id,
        items: [{ productId: prod.id, quantity: 1, price: 300000 }],
        paidAmount: 0,
        invoiceDate: '2026-03-01T10:00:00.000+07:00'
      });
      store.completeDocument(invMar.id);
      const retDraft = store.createDocument({
        kind: 'return',
        customerId: cust.id,
        items: [{
          id: 'ret-51',
          productId: prod.id,
          code: prod.code,
          name: prod.name,
          unit: 'cái',
          quantity: 1,
          price: 600000,
          basePrice: 600000,
          total: 600000,
          lineKind: 'return'
        }],
        allocationMode: 'auto',
        refundAmount: 100000,
        paidAmount: 100000,
        paymentMethod: 'cash',
        invoiceDate: '2026-03-05T10:00:00.000+07:00'
      });
      const completedRet = store.completeDocument(retDraft.id);
      expect(completedRet.creditDeposit).toBe(200000);
      store.cancelPosDocument(completedRet.id, { note: 'Hủy trả có dư có' });
      // Ensure cancellation entries fall within same March query window
      store.customerDebtEntries.forEach((e: any) => {
        if (e.documentId === completedRet.id && String(e.id).includes('-cancel-')) {
          e.createdAt = '2026-03-06T10:00:00.000+07:00';
        }
      });

      const marStmt = store.getCustomerDebtStatement({ customerId: cust.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
      const marSummary = store.getCustomerDebtSummaryReport({ customerId: cust.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
      expect(marStmt.closingBalance).toBe(300000);
      expect(marStmt.rows.some((r: any) => r.documentCode === completedRet.code)).toBe(false);
      expect(marStmt.openingBalance + marStmt.totalDebtIncrease - marStmt.totalDebtDecrease).toBe(marStmt.closingBalance);
      expect(marSummary.customers[0].closingBalance).toBe(300000);
      expect(marSummary.customers[0].openingBalance + marSummary.customers[0].debtIncrease - marSummary.customers[0].debtDecrease).toBe(300000);
    });

    it('4c. SalesPage & MobileCheckoutSheet clamp creditUsed by netTotal - orderDepositAmount; InventoryAuditPage renders mobile Back-to-POS; bare VN dates format safely', () => {
      const richCustomer = makeCustomer({ id: 'c-dep', name: 'Khách Cọc Dư Có', credit: 500000 });
      const onCreditMobile = vi.fn();
      render(
        <MobileCheckoutSheet
          isOpen
          onClose={vi.fn()}
          customer={richCustomer}
          totals={{ ...dummyTotals, netTotal: 400000, orderDepositAmount: 150000, paidAmount: 250000, remainingAmount: 0 }}
          paymentMethod="cash"
          useCredit
          onCreditUsedChange={onCreditMobile}
          onPaymentMethodChange={vi.fn()}
          onComplete={vi.fn()}
        />
      );
      const mobileCreditInput = screen.getByTestId('mobile-credit-used-input') as HTMLInputElement;
      expect(mobileCreditInput.value).toBe('250.000');
      fireEvent.change(mobileCreditInput, { target: { value: '350000' } });
      expect(onCreditMobile).toHaveBeenCalledWith(250000);

      render(
        <InventoryAuditPage
          checks={[]}
          onOpenInventoryCheckSheetPage={vi.fn()}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
        />
      );
      expect(screen.getByTestId('mobile-inventory-audit-back-btn')).toBeInTheDocument();

      expect(formatDateInputValueVN('2026-11-27')).toBe('2026-11-27');
      expect(formatDateInputValueVN('2026-11-26T20:00:00.000Z')).toBe('2026-11-27');
    });

    it('4d. posApi blocks cashier on isAdminOnlyEndpoint even with authEnforced=false, masks customer create error, and disableDefaultSeeds keeps ADMIN reload clean', async () => {
      const { runtimeFilePath, store } = createIsolatedStore('admin-clean.sqlite');
      store.customers = [];
      store.products = [];
      store.staff = [];
      store.ownerTokenVersion = 2;
      store.persist();

      const reloadedAdmin = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath, disableDefaultSeeds: true });
      expect(reloadedAdmin.staff).toHaveLength(0);
      expect(reloadedAdmin.customers).toHaveLength(0);
      expect(reloadedAdmin.ownerTokenVersion).toBe(2);

      const { store: csStore } = createIsolatedStore();
      const cashier = csStore.getStaffById('staff-002')!;
      syncTokenVersionsFromStore(csStore, 'CS01');
      const cashierToken = generateAuthToken({
        id: cashier.id,
        username: cashier.username,
        name: cashier.name,
        role: 'cashier',
        storeCode: 'CS01'
      }, 'CS01', csStore);

      const handler = createPosApiHandler(csStore, {}, { authEnforced: false });
      const reportRes = await invokeApi(handler, 'GET', '/api/reports/end-of-day', {
        headers: { authorization: `Bearer ${cashierToken}` }
      });
      expect(reportRes.status).toBe(403);
      expect(reportRes.body.error).toBe('FORBIDDEN_ROLE');

      const originalCreateCustomer = csStore.createCustomer.bind(csStore);
      vi.spyOn(csStore, 'createCustomer').mockImplementation(() => {
        throw new Error('SQLITE_CANTOPEN: /secret/disk/path/banhang.sqlite');
      });
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const errRes = await invokeApi(handler, 'POST', '/api/pos/customers', {
          headers: { authorization: `Bearer ${cashierToken}` },
          body: { name: 'Khách Lỗi' }
        });
        expect(errRes.status).toBe(400);
        expect(errRes.body.message).not.toContain('SQLITE_CANTOPEN');
        expect(errRes.body.message).not.toContain('/secret/disk/path');
      } finally {
        process.env.NODE_ENV = originalEnv;
        csStore.createCustomer = originalCreateCustomer;
      }
    });
  });

  describe('Batch 5.2 Regression Verification Suite', () => {
    it('5a. Cancelling Return with creditDeposit > 0 keeps debt=0 across reload and self-heals legacy broken reversal direction', () => {
      const { store, runtimeFilePath } = createIsolatedStore('batch52-cancel-heal.sqlite');
      const prod = store.createProduct({ code: 'SP52A', name: 'SP 5.2 A', price: 100000, cost: 50000, stock: 10 });
      const cust = store.createCustomer({ code: 'KH52A', name: 'Khách 5.2 A', phone: '0905200001' });

      const retDraft = store.createDocument({
        kind: 'return',
        customer: cust,
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 6, price: 100000, basePrice: 100000, total: 600000, lineKind: 'return' }],
        allocationMode: 'auto',
        refundAmount: 0,
        paidAmount: 0,
        paymentMethod: 'cash'
      });
      const completed = store.completeDocument(retDraft.id);
      expect(completed.creditDeposit).toBe(600000);

      store.cancelPosDocument(completed.id, { note: 'Hủy phiếu có nạp dư có' });
      const revEntry = store.customerDebtEntries.find((e: any) => e.id === `${completed.id}-cancel-excess-credit-reversal`);
      expect(revEntry?.entryType).toBe('credit_offset');
      expect(revEntry?.direction).toBe('increase');

      const reloaded = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath });
      expect(reloaded.getCustomerDebtSummary(cust.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0, netBalance: 0 });
      expect(reloaded.customerDebtEntries.some((e: any) => String(e.id).includes('-auto-cancel-balance'))).toBe(false);

      // Simulate legacy broken DB snapshot (reversal with direction:'decrease' + phantom auto-cancel-balance)
      const brokenRev = reloaded.customerDebtEntries.find((e: any) => e.id === `${completed.id}-cancel-excess-credit-reversal`);
      brokenRev.direction = 'decrease';
      reloaded.customerDebtEntries.push({
        id: `${completed.id}-auto-cancel-balance`,
        customerId: cust.id,
        documentId: completed.id,
        documentCode: completed.code,
        entryType: 'sales_debt',
        amount: 1200000,
        direction: 'increase',
        createdAt: new Date().toISOString(),
        note: 'Cân bằng công nợ đơn hủy'
      });
      reloaded.persist();

      const healedStore = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath });
      expect(healedStore.getCustomerDebtSummary(cust.id)).toMatchObject({ receivableDebt: 0, availableCredit: 0, netBalance: 0 });
      expect(healedStore.customerDebtEntries.some((e: any) => e.id === `${completed.id}-auto-cancel-balance`)).toBe(false);
    });

    it('5b. Same-period reviseDocument on Return with creditDeposit > 0 keeps Debt Statement equation balanced', () => {
      const { store } = createIsolatedStore('batch52-revise-stmt.sqlite');
      const prod = store.createProduct({ code: 'SP52B', name: 'SP 5.2 B', price: 100000, cost: 50000, stock: 10 });
      const cust = store.createCustomer({ code: 'KH52B', name: 'Khách 5.2 B', phone: '0905200002' });

      const draft = store.createDocument({
        kind: 'return',
        customer: cust,
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 6, price: 100000, basePrice: 100000, total: 600000, lineKind: 'return' }],
        allocationMode: 'auto',
        refundAmount: 100000,
        paidAmount: 100000,
        paymentMethod: 'cash'
      });
      const completed = store.completeDocument(draft.id);
      expect(completed.creditDeposit).toBe(500000);

      const revised = store.reviseDocument(completed.id, {
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 5, price: 100000, basePrice: 100000, total: 500000, lineKind: 'return' }],
        allocationMode: 'auto',
        refundAmount: 100000,
        paymentMethod: 'cash'
      });
      expect(revised.creditDeposit).toBe(400000);

      const today = formatDateInputValueVN();
      const stmt = store.getCustomerDebtStatement({ customerId: cust.id, fromDate: today, toDate: today });
      expect(stmt.openingBalance).toBe(0);
      expect(stmt.closingBalance).toBe(-400000);
      expect(stmt.totalDebtDecrease).toBe(400000);
      expect(stmt.openingBalance + stmt.totalDebtIncrease - stmt.totalDebtDecrease).toBe(stmt.closingBalance);
    });

    it('5c. Debt Statement matches Debt Summary Report when an invoice created in-period is cancelled after toDate', () => {
      const { store } = createIsolatedStore('batch52-post-endms.sqlite');
      const prod = store.createProduct({ code: 'SP52C', name: 'SP 5.2 C', price: 100000, cost: 50000, stock: 10 });
      const cust = store.createCustomer({ code: 'KH52C', name: 'Khách 5.2 C', phone: '0905200003' });

      const draft = store.createDocument({
        kind: 'sales',
        customer: cust,
        invoiceDate: '2026-11-01',
        receivedAmount: 0,
        paidAmount: 0,
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 5, price: 100000, basePrice: 100000, total: 500000 }]
      });
      const comp = store.completeDocument(draft.id);
      store.cancelPosDocument(comp.id, { note: 'Hủy sau kỳ' });
      store.customerDebtEntries.forEach((e: any) => {
        if (e.documentId === comp.id) {
          e.createdAt = String(e.id).includes('-cancel-')
            ? '2026-11-10T10:00:00.000+07:00'
            : '2026-11-01T10:00:00.000+07:00';
        }
      });

      const stmt = store.getCustomerDebtStatement({ customerId: cust.id, fromDate: '2026-11-01', toDate: '2026-11-05' });
      const report = store.getCustomerDebtSummaryReport({ customerId: cust.id, fromDate: '2026-11-01', toDate: '2026-11-05' });
      expect(stmt.totalDebtIncrease).toBe(500000);
      expect(stmt.closingBalance).toBe(500000);
      expect(report.customers[0].debtIncrease).toBe(500000);
      expect(report.customers[0].closingBalance).toBe(500000);
    });

    it('5d. Guest detection covers khach-le/KH0000 and auto draft debtOffsetAmount:null avoids stale debt conflict', () => {
      const { store } = createIsolatedStore('batch52-guest-draft.sqlite');
      const prod = store.createProduct({ code: 'SP52D', name: 'SP 5.2 D', price: 100000, cost: 50000, stock: 10 });
      const guestCust = store.createCustomer({ code: 'KH0000', name: 'Khách lẻ', phone: '0905200004' });

      const unpaidGuestSale = store.createDocument({
        kind: 'sales',
        customer: guestCust,
        receivedAmount: 0,
        paidAmount: 0,
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 1, price: 100000, basePrice: 100000, total: 100000 }]
      });
      expect(() => store.completeDocument(unpaidGuestSale.id)).toThrow('GUEST_PAYMENT_REQUIRED');

      const cust = store.createCustomer({ code: 'KH52D', name: 'Khách Nợ Trả', phone: '0905200005' });
      const debtSale = store.completeDocument(
        store.createDocument({
          kind: 'sales',
          customer: cust,
          receivedAmount: 0,
          paidAmount: 0,
          items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 5, price: 100000, basePrice: 100000, total: 500000 }]
        }).id
      );
      expect(debtSale.debtAmount).toBe(500000);

      // Simulate draft edited with allocationMode:'auto' and cleared debtOffsetAmount:null before debt is paid down
      const retDraft = store.createDocument({
        kind: 'return',
        customer: cust,
        items: [{ productId: prod.id, code: prod.code, name: prod.name, unit: 'Cái', quantity: 3, price: 100000, basePrice: 100000, total: 300000, lineKind: 'return' }],
        allocationMode: 'auto',
        debtOffsetAmount: 300000,
        refundAmount: 0
      });
      store.updateDocument(retDraft.id, { allocationMode: 'auto', debtOffsetAmount: null, refundAmount: 0 });
      // Pay off all customer debt before completing return draft
      store.createCustomerPayment({ customerId: cust.id, amount: 500000, paymentMethod: 'cash' });
      const completedRet = store.completeDocument(retDraft.id);
      expect(completedRet.debtOffsetAmount).toBe(0);
      expect(completedRet.creditDeposit).toBe(300000);
    });

    it('5e. CustomerDetailsModal delete and deactivate sub-modals expose role="dialog" and aria-modal="true"', () => {
      const cust = makeCustomer({ id: 'c-5e', code: 'KH52E', name: 'Khách Modal 5.2', active: true });
      render(
        <CustomerDetailsModal
          customer={cust}
          onClose={vi.fn()}
          onDeleteCustomer={vi.fn().mockResolvedValue(undefined)}
          onDeactivateCustomer={vi.fn().mockResolvedValue(undefined)}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Xóa khách' }));
      const dialogsAfterDeleteClick = screen.getAllByRole('dialog');
      expect(dialogsAfterDeleteClick.some((d) => d.getAttribute('aria-modal') === 'true' && d.textContent?.includes('Xác nhận xóa khách hàng'))).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

      fireEvent.click(screen.getByRole('button', { name: 'Ngừng hoạt động' }));
      const dialogsAfterDeactivateClick = screen.getAllByRole('dialog');
      expect(dialogsAfterDeactivateClick.some((d) => d.getAttribute('aria-modal') === 'true' && d.textContent?.includes('Xác nhận ngừng hoạt động'))).toBe(true);
    });

    it('5f. Global ConfirmDialogHost renders in-app dialog instead of window.confirm, supports Escape/confirm, preserves spy tests, and PurchaseOrderDetailModal copy uses Toast', async () => {
      const nativeConfirmRef = window.confirm;
      const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

      render(
        <ToastProvider>
          <PurchaseOrderDetailModal
            isOpen
            onClose={vi.fn()}
            order={{
              id: 'po-1',
              code: 'PN0001',
              kind: 'purchase',
              status: 'completed',
              supplier: { id: 'sup-1', code: 'NCC1', name: 'NCC A', debt: 0 },
              items: [],
              paidAmount: 0,
              paymentMethod: 'cash',
              createdAt: '2026-11-27T10:00:00.000Z'
            }}
          />
        </ToastProvider>
      );

      // Copy button uses in-app Toast, never browser window.alert
      fireEvent.click(screen.getByRole('button', { name: 'Sao chép' }));
      expect(alertSpy).not.toHaveBeenCalled();
      expect(screen.getByText(/Đã sao chép mã PN0001 vào clipboard!/)).toBeInTheDocument();
      alertSpy.mockRestore();

      // Confirm dialog opens inside app UI when window.confirm is not mocked
      const confirmPromise = confirmAction({
        title: 'Điều chỉnh phiếu trả hàng đã hoàn tất',
        message: 'Đoạn mô tả 1.\n\nBạn có chắc chắn muốn tiếp tục?',
        confirmLabel: 'Tiếp tục',
        cancelLabel: 'Hủy',
        tone: 'warning'
      });

      const dialog = await screen.findByTestId('in-app-confirm-dialog');
      expect(dialog).toHaveAttribute('role', 'dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveTextContent('Điều chỉnh phiếu trả hàng đã hoàn tất');
      expect(dialog).toHaveTextContent('Đoạn mô tả 1.');

      fireEvent.click(screen.getByTestId('confirm-dialog-confirm-btn'));
      expect(await confirmPromise).toBe(true);

      // Escape key cancels safely
      const escapePromise = confirmAction({ title: 'Xác nhận hủy', message: 'Thử nhấn Escape' });
      await screen.findByTestId('in-app-confirm-dialog');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(await escapePromise).toBe(false);

      // Spy compatibility: when window.confirm is mocked by legacy unit tests, delegates synchronously
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
      const onConfirmed = vi.fn();
      confirmActionWithCallback({ message: 'Legacy spy confirm' }, onConfirmed);
      expect(confirmSpy).toHaveBeenCalledWith('Legacy spy confirm');
      expect(onConfirmed).toHaveBeenCalledTimes(1);
      confirmSpy.mockRestore();
      expect(window.confirm).toBe(nativeConfirmRef);
    });

    it('5g: ReturnDetailSheetModal stays open behind ConfirmDialogModal on Điều chỉnh -> Hủy, closing only after confirmation', async () => {
      const onConfirmedEdit = vi.fn();
      const sampleReturn: OrderReturnRow = {
        id: 'ret-modal-keep-1',
        code: 'TH-TEST-01',
        customerName: 'Khách test giữ modal',
        staff: 'Admin',
        total: 120000,
        paidAmount: 120000,
        status: 'Đã hoàn thành',
        rawStatus: 'completed',
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP001',
            productId: 'prod-1',
            name: 'Sản phẩm test',
            unit: 'Cái',
            quantity: 1,
            price: 120000,
            total: 120000
          }
        ]
      };

      function ReturnModalHarness() {
        const [activeDoc, setActiveDoc] = useState<OrderReturnRow | null>(sampleReturn);
        return (
          <ToastProvider>
            <ReturnDetailSheetModal
              returnDoc={activeDoc}
              onClose={() => setActiveDoc(null)}
              onOpenEdit={async (doc) => {
                const confirmed = await confirmAction({
                  title: 'Điều chỉnh phiếu trả hàng đã hoàn tất',
                  message: 'Xác nhận điều chỉnh phiếu trả hàng?',
                  confirmLabel: 'Tiếp tục',
                  cancelLabel: 'Hủy',
                  tone: 'warning'
                });
                if (!confirmed) return false;
                onConfirmedEdit(doc.id);
                return true;
              }}
            />
          </ToastProvider>
        );
      }

      render(<ReturnModalHarness />);

      // Modal is initially open
      expect(screen.getByText('TH-TEST-01')).toBeInTheDocument();

      // Click Điều chỉnh -> confirm dialog pops up while ReturnDetailSheetModal stays open
      fireEvent.click(screen.getByRole('button', { name: 'Điều chỉnh' }));
      const dialog = await screen.findByTestId('in-app-confirm-dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByText('TH-TEST-01')).toBeInTheDocument();
      expect(onConfirmedEdit).not.toHaveBeenCalled();

      // Click Hủy -> ConfirmDialogModal disappears, ReturnDetailSheetModal remains OPEN
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel-btn'));
      await waitFor(() => {
        expect(screen.queryByTestId('in-app-confirm-dialog')).not.toBeInTheDocument();
      });
      expect(screen.getByText('TH-TEST-01')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Điều chỉnh' })).toBeInTheDocument();
      expect(onConfirmedEdit).not.toHaveBeenCalled();

      // Click Điều chỉnh again -> click Tiếp tục -> callback runs and modal closes
      fireEvent.click(screen.getByRole('button', { name: 'Điều chỉnh' }));
      await screen.findByTestId('in-app-confirm-dialog');
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm-btn'));

      await waitFor(() => {
        expect(onConfirmedEdit).toHaveBeenCalledWith('ret-modal-keep-1');
        expect(screen.queryByText('TH-TEST-01')).not.toBeInTheDocument();
      });
    });
  });

  describe('Pre-Production Hardening Verification', () => {
    it('6a: AppErrorBoundary isolates render failures with recovery UI and resets on retry or route change', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let shouldThrow = true;

      function FlakyChild() {
        if (shouldThrow) {
          throw new Error('Simulated runtime crash');
        }
        return <div>Nội dung đã khôi phục</div>;
      }

      const onNavigateHome = vi.fn();
      const { rerender } = render(
        <AppErrorBoundary resetKey="reports" scopeLabel="báo cáo" onNavigateHome={onNavigateHome}>
          <FlakyChild />
        </AppErrorBoundary>
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Đã xảy ra sự cố hiển thị')).toBeInTheDocument();

      shouldThrow = false;
      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
      expect(screen.getByText('Nội dung đã khôi phục')).toBeInTheDocument();

      // Trigger another error and verify resetKey transition recovers automatically
      shouldThrow = true;
      rerender(
        <AppErrorBoundary resetKey="reports-2" scopeLabel="báo cáo" onNavigateHome={onNavigateHome}>
          <FlakyChild />
        </AppErrorBoundary>
      );
      expect(screen.getByRole('alert')).toBeInTheDocument();

      shouldThrow = false;
      rerender(
        <AppErrorBoundary resetKey="pos" scopeLabel="báo cáo" onNavigateHome={onNavigateHome}>
          <FlakyChild />
        </AppErrorBoundary>
      );
      expect(screen.getByText('Nội dung đã khôi phục')).toBeInTheDocument();
      consoleErrorSpy.mockRestore();
    });

    it('6b: IP login rate limiter enforces 429 RATE_LIMITED after threshold and resets cleanly', async () => {
      resetAllIpRateLimitsForTest();
      const store = createIsolatedStore('ip-ratelimit.sqlite');
      const handler = createPosApiHandler(store, { disableAutoShutdown: true });

      const testIp = '203.0.113.77';
      expect(isIpLoginRateLimited(testIp)).toBe(false);
      for (let i = 0; i < 30; i++) {
        recordIpLoginFailure(testIp);
      }
      expect(isIpLoginRateLimited(testIp)).toBe(true);

      let statusCode = 0;
      let rawBody = '';
      const mockReq = {
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'x-forwarded-for': testIp, 'content-type': 'application/json' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ storeCode: 'CS01', username: 'admin_cs01', password: 'wrong' }));
        }
      };
      const mockRes = {
        statusCode: 200,
        headers: {} as Record<string, string>,
        setHeader(k: string, v: string) {
          this.headers[k] = v;
        },
        end(chunk: any) {
          statusCode = this.statusCode;
          rawBody = String(chunk || '');
        }
      };

      const handled = await handler(mockReq, mockRes);
      expect(handled).toBe(true);
      expect(statusCode).toBe(429);
      expect(JSON.parse(rawBody).error).toBe('RATE_LIMITED');
      resetAllIpRateLimitsForTest();
    });

    it('6c: CustomerDetailsModal Escape closes delete confirm dialog first without closing parent modal', () => {
      const onClose = vi.fn();
      render(
        <ToastProvider>
          <CustomerDetailsModal
            customer={{
              id: 'cust-esc-1',
              code: 'KH-ESC-01',
              name: 'Khách hàng test Escape',
              phone: '0901234567',
              debt: 0,
              creator: 'Admin',
              createdAt: '2026-11-01T00:00:00.000Z'
            }}
            onClose={onClose}
            onDeleteCustomer={vi.fn()}
          />
        </ToastProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Xóa khách' }));
      expect(screen.getByText('Xác nhận xóa khách hàng')).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByText('Xác nhận xóa khách hàng')).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('6d: checkTenantStorageHealth reports local SQLite storage health cleanly', () => {
      const health = checkTenantStorageHealth('CS01');
      expect(health.connected).toBe(true);
      expect(typeof health.latencyMs).toBe('number');
      expect(health.storagePath).toContain('CS01.sqlite');
    });
  });
});
