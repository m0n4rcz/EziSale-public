import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { CashbookPage } from '../pages/CashbookPage';
import { OrderReturnsPage } from '../pages/OrderReturnsPage';
import * as api from '../lib/api';

describe('Feature A & B: Cashbook Delete Payment Receipt & Return Inline Details Regression Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-cashbook-delete-test-'));
    tempDirs.push(dir);
    return new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json')
    });
  };

  async function startTestServer(options = {}) {
    const store = options.store ?? createTempStore();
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

  // =========================================================================
  // FEATURE A: CASHBOOK DELETE CUSTOMER DEBT PAYMENT
  // =========================================================================
  describe('Feature A: Delete Customer Debt Payment Receipt in Cashbook', () => {
    const setupStoreWithDebtAndPayment = (store) => {
      const customer = store.createCustomer({
        code: 'KH009',
        name: 'Nguyễn Văn Kiểm Thử',
        phone: '0988776655'
      });

      // Tạo hóa đơn bán nợ: 1,000,000đ
      const doc = store.createDocument({
        kind: 'sales',
        customerId: customer.id
      });
      store.updateDocument(doc.id, {
        items: [
          {
            id: 'item-1',
            index: 1,
            code: 'SP01',
            name: 'Sản phẩm 1',
            unit: 'Cái',
            quantity: 1,
            price: 1000000,
            basePrice: 1000000,
            total: 1000000
          }
        ],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      // Thu nợ: 400,000đ (tạo PT000001)
      const payResult = store.createCustomerPayment({
        customerId: customer.id,
        amount: 400000,
        paymentMethod: 'Tiền mặt',
        note: 'Thu nợ đợt 1'
      });

      return { customer, invoice: doc, payment: payResult.entry };
    };

    it('1. Eligible debt_payment shows Xóa button in Cashbook', () => {
      const entries = [
        {
          id: 'pay-1',
          code: 'PT000001',
          type: 'receipt',
          sourceType: 'customer-payment',
          sourceId: 'pay-1',
          partnerId: 'cust-1',
          partnerName: 'Khách A',
          amount: 400000,
          balance: 400000,
          createdAt: new Date().toISOString()
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[{ id: 'cust-1', code: 'KH01', name: 'Khách A', debt: 600000 }]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onUpdatePaymentReceipt={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      const deleteBtn = screen.getByTitle('Xóa phiếu thu');
      expect(deleteBtn).toBeTruthy();
    });

    it('2. sales_payment does NOT show Xóa button', () => {
      const entries = [
        {
          id: 'inv-1-paid',
          code: 'HD000001',
          type: 'receipt',
          sourceType: 'sales',
          sourceId: 'inv-1',
          partnerId: 'cust-1',
          partnerName: 'Khách A',
          amount: 500000,
          balance: 500000,
          createdAt: new Date().toISOString()
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      expect(screen.queryByTitle('Xóa phiếu thu')).toBeNull();
    });

    it('3. return-extra-payment and return-refund do NOT show Xóa button', () => {
      const entries = [
        {
          id: 'ret-1-extra-paid',
          code: 'TH000001',
          type: 'receipt',
          sourceType: 'return-extra-payment',
          sourceId: 'ret-1',
          partnerId: 'cust-1',
          partnerName: 'Khách A',
          amount: 200000,
          balance: 200000
        },
        {
          id: 'ret-2-refund',
          code: 'TH000002',
          type: 'payment',
          sourceType: 'return-refund',
          sourceId: 'ret-2',
          partnerId: 'cust-1',
          partnerName: 'Khách A',
          amount: 150000,
          balance: 50000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      expect(screen.queryByTitle('Xóa phiếu thu')).toBeNull();
    });

    it('4. order_deposit does NOT show Xóa button', () => {
      const entries = [
        {
          id: 'dep-1',
          code: 'DH000001',
          type: 'receipt',
          sourceType: 'business-order-deposit',
          sourceId: 'dep-1',
          partnerId: 'cust-1',
          partnerName: 'Khách A',
          amount: 300000,
          balance: 300000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      expect(screen.queryByTitle('Xóa phiếu thu')).toBeNull();
    });

    it('5. supplier-payment does NOT show Xóa button', () => {
      const entries = [
        {
          id: 'supp-1',
          code: 'PC000001',
          type: 'payment',
          sourceType: 'supplier-payment',
          sourceId: 'supp-1',
          partnerId: 'supp-1',
          partnerName: 'NCC A',
          amount: 700000,
          balance: -700000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      expect(screen.queryByTitle('Xóa phiếu thu')).toBeNull();
    });

    it('6. manual-cashbook does NOT show Xóa button', () => {
      const entries = [
        {
          id: 'manual-1',
          code: 'PT000099',
          type: 'receipt',
          sourceType: 'manual-cashbook',
          sourceId: 'manual-1',
          partnerName: 'Người nộp ngoài',
          amount: 100000,
          balance: 100000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      expect(screen.queryByTitle('Xóa phiếu thu')).toBeNull();
    });

    it('7. Clicking Xóa opens confirmation modal with details and warning', () => {
      const entries = [
        {
          id: 'pay-1',
          code: 'PT000123',
          type: 'receipt',
          sourceType: 'customer-payment',
          sourceId: 'pay-1',
          partnerId: 'cust-1',
          partnerName: 'Công ty ABC',
          amount: 850000,
          balance: 850000,
          paymentMethod: 'Chuyển khoản',
          createdAt: '2026-09-08T10:00:00Z'
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[{ id: 'cust-1', code: 'KH01', name: 'Công ty ABC', debt: 150000 }]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTitle('Xóa phiếu thu'));

      expect(screen.getByText('Xác nhận xóa phiếu thu')).toBeTruthy();
      expect(screen.getAllByText('PT000123').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Công ty ABC').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('850.000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Xóa phiếu thu sẽ làm tăng lại công nợ của khách hàng/)).toBeTruthy();
      expect(screen.getByText('Hủy')).toBeTruthy();
      const modal = screen.getByRole('dialog');
      expect(within(modal).getByRole('button', { name: 'Xóa phiếu thu' })).toBeTruthy();
    });

    it('8. Clicking Hủy in modal closes modal and does not call onDeletePaymentReceipt', () => {
      const onDeleteMock = vi.fn();
      const entries = [
        {
          id: 'pay-1',
          code: 'PT000123',
          type: 'receipt',
          sourceType: 'customer-payment',
          sourceId: 'pay-1',
          partnerId: 'cust-1',
          partnerName: 'Công ty ABC',
          amount: 850000,
          balance: 850000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[{ id: 'cust-1', code: 'KH01', name: 'Công ty ABC', debt: 150000 }]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={onDeleteMock}
        />
      );

      fireEvent.click(screen.getByTitle('Xóa phiếu thu'));
      expect(screen.getByText('Xác nhận xóa phiếu thu')).toBeTruthy();

      const modal = screen.getByRole('dialog');
      fireEvent.click(within(modal).getByRole('button', { name: 'Hủy' }));
      expect(screen.queryByText('Xác nhận xóa phiếu thu')).toBeNull();
      expect(onDeleteMock).not.toHaveBeenCalled();
    });

    it('9. Confirm deletes correct payment and calls API', async () => {
      const onDeleteMock = vi.fn().mockResolvedValue(undefined);
      const entries = [
        {
          id: 'pay-1',
          code: 'PT000123',
          type: 'receipt',
          sourceType: 'customer-payment',
          sourceId: 'pay-1',
          partnerId: 'cust-1',
          partnerName: 'Công ty ABC',
          amount: 850000,
          balance: 850000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[{ id: 'cust-1', code: 'KH01', name: 'Công ty ABC', debt: 150000 }]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={onDeleteMock}
        />
      );

      fireEvent.click(screen.getByTitle('Xóa phiếu thu'));
      const modal = screen.getByRole('dialog');
      fireEvent.click(within(modal).getByRole('button', { name: 'Xóa phiếu thu' }));

      await waitFor(() => {
        expect(onDeleteMock).toHaveBeenCalledWith('cust-1', 'pay-1');
      });
    });

    it('10. Backend: deleteCustomerPayment increases customer debt correctly', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      // Ban đầu: Nợ 1,000,000; đã thu 400,000 -> Nợ còn 600,000
      let summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(600000);

      // Xóa phiếu thu 400,000
      const delResult = store.deleteCustomerPayment(customer.id, payment.id);
      expect(delResult.success).toBe(true);
      expect(delResult.deletedEntryId).toBe(payment.id);
      expect(delResult.deletedDocumentCode).toBe('PT000001');

      // Sau khi xóa: Nợ phục hồi lại 1,000,000
      summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(1000000);
    });

    it('11. Backend: cashbook projection row disappears naturally after delete', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      let cashbook = store.getCashbookEntries();
      const foundBefore = cashbook.find((e) => e.sourceType === 'customer-payment' && e.id === payment.id);
      expect(foundBefore).toBeTruthy();

      store.deleteCustomerPayment(customer.id, payment.id);

      cashbook = store.getCashbookEntries();
      const foundAfter = cashbook.find((e) => e.sourceType === 'customer-payment' && e.id === payment.id);
      expect(foundAfter).toBeUndefined();
    });

    it('12. Cashbook running balance recomputes accurately without deleted receipt', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ code: 'KH99', name: 'Khách B' });

      // Hóa đơn 500,000 nợ
      const doc = store.createDocument({
        kind: 'sales',
        customerId: customer.id
      });
      store.updateDocument(doc.id, {
        items: [{ id: '1', index: 1, code: 'A', name: 'A', quantity: 1, price: 500000, basePrice: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(doc.id);

      // Thu nợ 2 lần: 200,000 và 100,000 (cách nhau 2s để đảm bảo thứ tự thời gian)
      const p1 = store.createCustomerPayment({ customerId: customer.id, amount: 200000, paymentMethod: 'Tiền mặt' });
      const p2 = store.createCustomerPayment({ customerId: customer.id, amount: 100000, paymentMethod: 'Tiền mặt' });
      p1.entry.createdAt = new Date(Date.now() - 2000).toISOString();
      p2.entry.createdAt = new Date(Date.now()).toISOString();

      let cashbook = store.getCashbookEntries();
      // Sắp xếp desc theo createdAt: dòng mới nhất có balance = 300,000
      expect(cashbook[0].balance).toBe(300000);

      // Xóa phiếu p1 (200,000)
      store.deleteCustomerPayment(customer.id, p1.entry.id);

      cashbook = store.getCashbookEntries();
      // Chỉ còn p2 (100,000), balance phải là 100,000
      expect(cashbook.length).toBe(1);
      expect(cashbook[0].amount).toBe(100000);
      expect(cashbook[0].balance).toBe(100000);
    });

    it('13. paymentSequence is NOT decremented on delete', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      const seqBefore = store.paymentSequence;
      expect(seqBefore).toBeGreaterThanOrEqual(1);

      store.deleteCustomerPayment(customer.id, payment.id);

      expect(store.paymentSequence).toBe(seqBefore);
    });

    it('14. Deleted PT code is NOT reused for subsequent payments', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      expect(payment.documentCode).toBe('PT000001');

      store.deleteCustomerPayment(customer.id, payment.id);

      // Tạo payment mới sau khi xóa PT000001
      const nextPay = store.createCustomerPayment({
        customerId: customer.id,
        amount: 200000,
        paymentMethod: 'Tiền mặt'
      });

      // Mã mới phải là PT000002, KHÔNG được tái sử dụng PT000001
      expect(nextPay.entry.documentCode).toBe('PT000002');
      expect(nextPay.entry.documentCode).not.toBe('PT000001');
    });

    it('15. Deleted payment can no longer be printed (returns null)', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      // Trước khi xóa: in được
      const detailBefore = store.getPaymentReceiptPrintDetail(payment.id);
      expect(detailBefore).toBeTruthy();

      store.deleteCustomerPayment(customer.id, payment.id);

      // Sau khi xóa: trả về null
      const detailAfter = store.getPaymentReceiptPrintDetail(payment.id);
      expect(detailAfter).toBeNull();
    });

    it('16. Double-submit guard prevents multiple concurrent deletes', async () => {
      let resolvePromise;
      const deferredPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      const onDeleteMock = vi.fn().mockImplementation(() => deferredPromise);

      const entries = [
        {
          id: 'pay-1',
          code: 'PT000123',
          type: 'receipt',
          sourceType: 'customer-payment',
          sourceId: 'pay-1',
          partnerId: 'cust-1',
          partnerName: 'Công ty ABC',
          amount: 850000,
          balance: 850000
        }
      ];

      render(
        <CashbookPage
          entries={entries}
          customers={[{ id: 'cust-1', code: 'KH01', name: 'Công ty ABC', debt: 150000 }]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onDeletePaymentReceipt={onDeleteMock}
        />
      );

      fireEvent.click(screen.getByTitle('Xóa phiếu thu'));
      const modal = screen.getByRole('dialog');
      const confirmBtn = within(modal).getByRole('button', { name: 'Xóa phiếu thu' });

      // Click lần 1
      fireEvent.click(confirmBtn);
      expect(onDeleteMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Đang xóa...')).toBeTruthy();

      // Click lần 2 trong khi đang xóa
      fireEvent.click(confirmBtn);
      expect(onDeleteMock).toHaveBeenCalledTimes(1); // Không tăng!

      resolvePromise();
      await waitFor(() => {
        expect(screen.queryByText('Xác nhận xóa phiếu thu')).toBeNull();
      });
    });

    it('17. Persist failure rolls back in-memory state completely', () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);

      const entriesBeforeCount = store.customerDebtEntries.length;

      // Giả lập persist throw error
      const persistSpy = vi.spyOn(store, 'persist').mockImplementation(() => {
        throw new Error('DISK_FULL');
      });

      expect(() => {
        store.deleteCustomerPayment(customer.id, payment.id);
      }).toThrow('DISK_FULL');

      // State phải được rollback nguyên vẹn
      expect(store.customerDebtEntries.length).toBe(entriesBeforeCount);
      const entryStillExists = store.customerDebtEntries.find((e) => e.id === payment.id);
      expect(entryStillExists).toBeTruthy();

      persistSpy.mockRestore();
    });

    it('18. HTTP DELETE route verifies customer, payment, and handles errors', async () => {
      const store = createTempStore();
      const { customer, payment } = setupStoreWithDebtAndPayment(store);
      const { baseUrl } = await startTestServer({ store });

      // 1. Delete payment không tồn tại -> 404
      const res1 = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/non-existent-id`, {
        method: 'DELETE'
      });
      expect(res1.status).toBe(404);

      // 2. Customer không tồn tại -> 404
      const res2 = await fetch(`${baseUrl}/api/customers/non-existent-cust/payments/${payment.id}`, {
        method: 'DELETE'
      });
      expect(res2.status).toBe(404);

      // 3. Delete đúng payment -> 200
      const res3 = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.id}`, {
        method: 'DELETE'
      });
      expect(res3.status).toBe(200);
      const data3 = await res3.json();
      expect(data3.success).toBe(true);
      expect(data3.deletedEntryId).toBe(payment.id);

      // 4. Delete lại payment đã xóa -> 404
      const res4 = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.id}`, {
        method: 'DELETE'
      });
      expect(res4.status).toBe(404);
    });
  });

  // =========================================================================
  // FEATURE B: RETURN INLINE DETAIL
  // =========================================================================
  describe('Feature B: Order Returns Page Inline Details', () => {
    const createBaseReturnRow = (overrides = {}) => ({
      id: 'ret-001',
      code: 'TH000001',
      createdAt: '2026-09-08T10:30:00Z',
      invoiceDate: '2026-09-08T10:30:00Z',
      customerCode: 'KH001',
      customerName: 'Trần Thị Trả Hàng',
      customerPhone: '0901234567',
      staff: 'Nguyễn Bán Hàng',
      total: 300000,
      paidAmount: 300000,
      refundAmount: 300000,
      debtOffsetAmount: 0,
      status: 'Đã trả',
      rawStatus: 'completed',
      referenceDocumentId: 'inv-001',
      referenceDocumentCode: 'HD000001',
      note: 'Khách trả hàng do sai mẫu',
      paymentMethod: 'cash',
      discount: 0,
      fee: 0,
      items: [
        {
          id: 'item-ret-1',
          code: 'SP01',
          name: 'Áo sơ mi trắng',
          unit: 'Cái',
          quantity: 2,
          price: 150000,
          basePrice: 150000,
          total: 300000,
          lineKind: 'return'
        }
      ],
      returnValue: 300000,
      exchangeValue: 0,
      returnBalance: 300000,
      ...overrides
    });

    it('1. Return inline displays full metadata in header', () => {
      const returnRow = createBaseReturnRow();

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenEditReturnModal={vi.fn()}
        />
      );

      // Expand inline
      fireEvent.click(screen.getAllByText('TH000001')[0]);

      // Check metadata
      expect(screen.getByText('Thông tin phiếu trả hàng')).toBeTruthy();
      expect(screen.getAllByText('Trần Thị Trả Hàng', { exact: false })).toBeTruthy();
      expect(screen.getAllByText('Nguyễn Bán Hàng').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('HD000001').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Khách trả hàng do sai mẫu').length).toBeGreaterThanOrEqual(1);
    });

    it('2. Return inline displays returned items table with correct fields', () => {
      const returnRow = createBaseReturnRow();

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getAllByText('TH000001')[0]);

      expect(screen.getByText('HÀNG KHÁCH TRẢ')).toBeTruthy();
      expect(screen.getByText('Áo sơ mi trắng')).toBeTruthy();
      expect(screen.getAllByText('SP01').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('150.000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('300.000').length).toBeGreaterThanOrEqual(1);
    });

    it('3. Return inline displays correct return totals', () => {
      const returnRow = createBaseReturnRow({
        returnValue: 300000,
        discount: 20000,
        refundAmount: 280000,
        returnBalance: 280000
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getAllByText('TH000001')[0]);

      expect(screen.getByText('Tổng tiền hàng trả (2):')).toBeTruthy();
      expect(screen.getAllByText('-20.000').length).toBeGreaterThanOrEqual(1); // Giảm giá
      expect(screen.getAllByText('280.000').length).toBeGreaterThanOrEqual(1); // Shop trả khách
    });

    it('4. Return-only document: does NOT render Bảng HÀNG KHÁCH ĐỔI', () => {
      const returnRow = createBaseReturnRow({
        items: [
          {
            id: 'r1',
            code: 'SP01',
            name: 'Quần jeans',
            unit: 'Cái',
            quantity: 1,
            price: 250000,
            total: 250000,
            lineKind: 'return'
          }
        ]
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      expect(screen.getByText('HÀNG KHÁCH TRẢ')).toBeTruthy();
      expect(screen.queryByText('HÀNG KHÁCH ĐỔI')).toBeNull();
      expect(screen.queryByText('Hàng đổi')).toBeNull();
    });

    it('5. Exchange case: renders distinct Bảng HÀNG KHÁCH ĐỔI with badge [Hàng đổi]', () => {
      const returnRow = createBaseReturnRow({
        items: [
          {
            id: 'r1',
            code: 'SP01',
            name: 'Áo size M',
            unit: 'Cái',
            quantity: 1,
            price: 200000,
            total: 200000,
            lineKind: 'return'
          },
          {
            id: 'e1',
            code: 'SP02',
            name: 'Áo size L (Đổi)',
            unit: 'Cái',
            quantity: 1,
            price: 200000,
            total: 200000,
            lineKind: 'exchange'
          }
        ],
        returnValue: 200000,
        exchangeValue: 200000,
        returnBalance: 0
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      // Phải có cả 2 bảng
      expect(screen.getByText('HÀNG KHÁCH TRẢ')).toBeTruthy();
      expect(screen.getByText('HÀNG KHÁCH ĐỔI')).toBeTruthy();
      expect(screen.getByText('Hàng đổi')).toBeTruthy();
      expect(screen.getByText('Áo size M')).toBeTruthy();
      expect(screen.getByText('Áo size L (Đổi)')).toBeTruthy();
    });

    it('6. Multiple returned items and multiple exchanged items render in correct tables', () => {
      const returnRow = createBaseReturnRow({
        items: [
          { id: 'r1', code: 'RET1', name: 'Hàng trả 1', unit: 'Cái', quantity: 2, price: 100000, total: 200000, lineKind: 'return' },
          { id: 'r2', code: 'RET2', name: 'Hàng trả 2', unit: 'Cái', quantity: 1, price: 150000, total: 150000, lineKind: 'return' },
          { id: 'e1', code: 'EXC1', name: 'Hàng đổi 1', unit: 'Cái', quantity: 1, price: 250000, total: 250000, lineKind: 'exchange' },
          { id: 'e2', code: 'EXC2', name: 'Hàng đổi 2', unit: 'Cái', quantity: 3, price: 50000, total: 150000, lineKind: 'exchange' }
        ],
        returnValue: 350000,
        exchangeValue: 400000,
        returnBalance: -50000,
        extraPaidAmount: 50000
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      expect(screen.getByText('Hàng trả 1')).toBeTruthy();
      expect(screen.getByText('Hàng trả 2')).toBeTruthy();
      expect(screen.getByText('Hàng đổi 1')).toBeTruthy();
      expect(screen.getByText('Hàng đổi 2')).toBeTruthy();
      expect(screen.getByText('Tổng tiền hàng trả (3):')).toBeTruthy();
      expect(screen.getByText('Tổng tiền hàng đổi (4):')).toBeTruthy();
    });

    it('7. CASE 1: Return > Exchange -> Shop returns money to customer', () => {
      const returnRow = createBaseReturnRow({
        items: [
          { id: 'r1', code: 'RET1', name: 'Váy dạ hội', unit: 'Cái', quantity: 1, price: 800000, total: 800000, lineKind: 'return' },
          { id: 'e1', code: 'EXC1', name: 'Áo thun', unit: 'Cái', quantity: 1, price: 300000, total: 300000, lineKind: 'exchange' }
        ],
        returnValue: 800000,
        exchangeValue: 300000,
        returnBalance: 500000,
        refundAmount: 500000,
        debtOffsetAmount: 0
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getAllByText('TH000001')[0]);

      expect(screen.getByText('Chênh lệch (Trả > Đổi):')).toBeTruthy();
      expect(screen.getAllByText('+500.000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Shop trả lại khách:')).toBeTruthy();
    });

    it('8. CASE 2: Return < Exchange -> Customer pays extra difference', () => {
      const returnRow = createBaseReturnRow({
        items: [
          { id: 'r1', code: 'RET1', name: 'Giày thể thao', unit: 'Đôi', quantity: 1, price: 400000, total: 400000, lineKind: 'return' },
          { id: 'e1', code: 'EXC1', name: 'Giày da cao cấp', unit: 'Đôi', quantity: 1, price: 700000, total: 700000, lineKind: 'exchange' }
        ],
        returnValue: 400000,
        exchangeValue: 700000,
        returnBalance: -300000,
        extraPaidAmount: 200000,
        extraDebtAmount: 100000
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getAllByText('TH000001')[0]);

      expect(screen.getByText('Chênh lệch (Đổi > Trả):')).toBeTruthy();
      expect(screen.getAllByText('-300.000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Khách cần trả thêm:')).toBeTruthy();
      expect(screen.getByText('Khách đã trả:')).toBeTruthy();
      expect(screen.getAllByText('200.000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Tính vào công nợ:')).toBeTruthy();
      expect(screen.getAllByText('100.000').length).toBeGreaterThanOrEqual(1);
    });

    it('9. CASE 3: Return == Exchange -> Difference is 0, no transaction', () => {
      const returnRow = createBaseReturnRow({
        items: [
          { id: 'r1', code: 'RET1', name: 'Mũ len đỏ', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'return' },
          { id: 'e1', code: 'EXC1', name: 'Mũ len xanh', unit: 'Cái', quantity: 1, price: 100000, total: 100000, lineKind: 'exchange' }
        ],
        returnValue: 100000,
        exchangeValue: 100000,
        returnBalance: 0
      });

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      expect(screen.getByText('Chênh lệch đổi hàng:')).toBeTruthy();
      expect(screen.getByText('0 đ')).toBeTruthy();
      expect(screen.getByText('Hai bên cân bằng, không phát sinh thanh toán')).toBeTruthy();
    });

    it('10. Mở / Sửa phiếu action calls onOpenEditReturnModal with item', () => {
      const onOpenEditMock = vi.fn();
      const returnRow = { ...createBaseReturnRow(), status: 'Phiếu tạm', rawStatus: 'draft' };

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenEditReturnModal={onOpenEditMock}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      const editBtn = screen.getByRole('button', { name: /Mở \/ Sửa phiếu/i });
      fireEvent.click(editBtn);

      expect(onOpenEditMock).toHaveBeenCalledWith(returnRow);
    });

    it('11. In action calls onPrintReturn if prop is provided', () => {
      const onPrintMock = vi.fn();
      const returnRow = createBaseReturnRow();

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={vi.fn()}
          onPrintReturn={onPrintMock}
        />
      );

      fireEvent.click(screen.getByText('TH000001'));

      const printBtn = screen.getByRole('button', { name: /In/ });
      fireEvent.click(printBtn);

      expect(onPrintMock).toHaveBeenCalledWith('ret-001');
    });

    it('12. Opening inline does NOT create draft or mutate return data', () => {
      const onOpenReturnModalMock = vi.fn();
      const returnRow = createBaseReturnRow();
      const originalSnapshot = JSON.stringify(returnRow);

      render(
        <OrderReturnsPage
          returns={[returnRow]}
          onOpenReturnInvoiceModal={onOpenReturnModalMock}
        />
      );

      // Mở inline
      fireEvent.click(screen.getAllByText('TH000001')[0]);
      expect(screen.getByText('Thông tin phiếu trả hàng')).toBeTruthy();

      // Đóng inline
      fireEvent.click(screen.getAllByText('TH000001')[0]);
      expect(screen.queryByText('Thông tin phiếu trả hàng')).toBeNull();

      // Modal tạo draft không bao giờ được gọi
      expect(onOpenReturnModalMock).not.toHaveBeenCalled();

      // Data gốc không bị mutate
      expect(JSON.stringify(returnRow)).toBe(originalSnapshot);
    });
  });
});
