import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';

describe('Customer Payment Deletion Guard against Cancelled Invoices Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = (options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-payment-guard-test-'));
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
    while (servers.length) {
      const s = servers.pop();
      try {
        await new Promise((resolve) => s.close(resolve));
      } catch {}
    }
    while (tempDirs.length) {
      const dir = tempDirs.pop();
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    }
  });

  // Helper to create product, invoice and complete it
  function setupCustomerWithCompletedInvoice(store, { customerName = 'Khách Test', price = 100000 } = {}) {
    const customer = store.createCustomer({ name: customerName, debt: 0 });
    const product = store.createProduct({ name: 'SP Test', price, basePrice: price, stockOnHand: 50 });
    const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(doc.id, {
      items: [{ productId: product.id, quantity: 1, price, basePrice: price, total: price }],
      paidAmount: 0
    });
    const completed = store.completeDocument(doc.id, { paidAmount: 0, paymentMethod: 'debt' });
    return { customer, product, completed };
  }

  // 1. Active invoice + debt payment -> payment deletion still works
  it('1. Active invoice + debt payment: deleteCustomerPayment still succeeds and restores debt', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 200000 });

    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 200000,
      paymentMethod: 'cash',
      note: 'Thu nợ hóa đơn active'
    });

    let summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);

    const result = store.deleteCustomerPayment(customer.id, payment.entry.id);
    expect(result.success).toBe(true);

    summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(200000);
  });

  // 2. Fully paid invoice + then cancelled -> debt payment deletion is rejected
  it('2. Fully paid invoice + then cancelled: deleteCustomerPayment is rejected with CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 150000 });

    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 150000,
      paymentMethod: 'cash',
      note: 'Thu đủ tiền'
    });

    // Hủy hóa đơn đã thanh toán đầy đủ
    store.cancelPosDocument(completed.id, { note: 'Hủy đơn đã thu tiền' });

    // Số dư nợ sau khi hủy phải là 0
    let summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);

    // Cố gắng xóa phiếu thu -> phải bị từ chối
    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    // Số dư nợ vẫn an toàn ở mức 0
    summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(0);
  });

  // 3. Cancelled invoice with cash refund -> deleting original debt_payment is rejected
  it('3. Cancelled invoice with cash refund: verifies lock details and refund mapping', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 300000 });

    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 300000,
      paymentMethod: 'cash',
      note: 'Thu tiền trước'
    });

    store.cancelPosDocument(completed.id, { note: 'Hủy đơn' });

    // Kiểm tra có phiếu chi hoàn tiền trong Sổ Quỹ
    const refund = store.getCashbookEntries().find((cb) => cb.sourceId === completed.id && cb.sourceType === 'pos-cancel-reversal');
    expect(refund).toBeTruthy();
    expect(refund.amount).toBe(300000);

    try {
      store.deleteCustomerPayment(customer.id, payment.entry.id);
      expect.fail('Should have thrown CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    } catch (err) {
      expect(err.message).toBe('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
      expect(err.details).toMatchObject({
        customerId: customer.id,
        paymentId: payment.entry.id,
        documentId: completed.id,
        allocatedAmount: 300000,
        refundAmount: 300000
      });
    }
  });

  // 4. Cancelled invoice with multiple debt payments -> deleting either payment that contributed is rejected
  it('4. Cancelled invoice with multiple debt payments: deleting any contributing payment is rejected', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 100000 });

    const p1 = store.createCustomerPayment({ customerId: customer.id, amount: 60000, paymentMethod: 'cash' });
    const p2 = store.createCustomerPayment({ customerId: customer.id, amount: 40000, paymentMethod: 'cash' });

    store.cancelPosDocument(completed.id, { note: 'Hủy đơn 2 lần trả' });

    expect(() => store.deleteCustomerPayment(customer.id, p1.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(() => store.deleteCustomerPayment(customer.id, p2.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
  });

  // 5. Unrelated customer-level debt payment -> existing deletion behavior preserved
  it('5. Unrelated customer-level debt payment: payment for active invoice can still be deleted even if customer has an earlier cancelled invoice', () => {
    const store = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Hai Don', debt: 0 });
    const product = store.createProduct({ name: 'SP Chung', price: 100000, basePrice: 100000, stockOnHand: 50 });

    // Đơn 1: 100k, thanh toán 100k, sau đó bị hủy
    const doc1 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(doc1.id, { items: [{ productId: product.id, quantity: 1, price: 100000, total: 100000 }], paidAmount: 0 });
    const comp1 = store.completeDocument(doc1.id, { paidAmount: 0, paymentMethod: 'debt' });
    const p1 = store.createCustomerPayment({ customerId: customer.id, amount: 100000 });
    store.cancelPosDocument(comp1.id);

    // Đơn 2: 50k, thanh toán 50k, đơn này ACTIVE
    const doc2 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(doc2.id, { items: [{ productId: product.id, quantity: 1, price: 50000, total: 50000 }], paidAmount: 0 });
    const comp2 = store.completeDocument(doc2.id, { paidAmount: 0, paymentMethod: 'debt' });
    const p2 = store.createCustomerPayment({ customerId: customer.id, amount: 50000 });

    // p1 bị khóa vì liên quan đến đơn 1 đã hủy
    expect(() => store.deleteCustomerPayment(customer.id, p1.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    // p2 liên quan đến đơn 2 (đang active) -> XÓA ĐƯỢC
    const res = store.deleteCustomerPayment(customer.id, p2.entry.id);
    expect(res.success).toBe(true);

    // Nợ phục hồi lại 50k của đơn 2
    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.receivableDebt).toBe(50000);
  });

  // 6. Rejected deletion: guarantees no data mutations
  it('6. Rejected deletion: guarantees no mutations to customerDebtEntries, cashbookEntries, or documents', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 75000 });
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 75000 });
    store.cancelPosDocument(completed.id);

    const debtEntriesBefore = JSON.stringify(store.customerDebtEntries);
    const cashbookBefore = JSON.stringify(store.cashbookEntries);
    const docBefore = JSON.stringify(store.documents.get(completed.id));

    expect(() => store.deleteCustomerPayment(customer.id, payment.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    expect(JSON.stringify(store.customerDebtEntries)).toBe(debtEntriesBefore);
    expect(JSON.stringify(store.cashbookEntries)).toBe(cashbookBefore);
    expect(JSON.stringify(store.documents.get(completed.id))).toBe(docBefore);
  });

  // 7. A THỨC reproduction in an ISOLATED FIXTURE:
  it('7. A THỨC reproduction in an ISOLATED FIXTURE: prevents fake debt creation and keeps debt at 0', () => {
    const store = createTempStore();
    // Tạo khách hàng tương đương A THỨC
    const customer = store.createCustomer({ name: 'A THỨC Fixture', code: 'KH_TEST_ATHUC', debt: 0 });
    const product = store.createProduct({ name: 'Hàng Test', price: 10000, basePrice: 10000, stockOnHand: 1000 });

    // Tạo 3 đơn mô phỏng:
    // Đơn 1: 125,528,000
    const d1 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d1.id, { items: [{ productId: product.id, quantity: 125528, price: 1000, total: 125528000 }], paidAmount: 0 });
    const c1 = store.completeDocument(d1.id, { paidAmount: 0, paymentMethod: 'debt' });
    const p1 = store.createCustomerPayment({ customerId: customer.id, amount: 125528000 });

    // Đơn 2: 6,147,000
    const d2 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d2.id, { items: [{ productId: product.id, quantity: 6147, price: 1000, total: 6147000 }], paidAmount: 0 });
    const c2 = store.completeDocument(d2.id, { paidAmount: 0, paymentMethod: 'debt' });
    const p2 = store.createCustomerPayment({ customerId: customer.id, amount: 6147000 });

    // Đơn 3: 12,000,000 (chưa trả)
    const d3 = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(d3.id, { items: [{ productId: product.id, quantity: 12000, price: 1000, total: 12000000 }], paidAmount: 0 });
    const c3 = store.completeDocument(d3.id, { paidAmount: 0, paymentMethod: 'debt' });

    // Hủy cả 3 đơn
    store.cancelPosDocument(c3.id);
    store.cancelPosDocument(c2.id);
    store.cancelPosDocument(c1.id);

    // Ngay sau khi hủy, nợ phải bằng 0
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);

    // Cố xóa p1 và p2 -> CẢ 2 ĐỀU PHẢI BỊ CHẶN
    expect(() => store.deleteCustomerPayment(customer.id, p1.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(() => store.deleteCustomerPayment(customer.id, p2.entry.id)).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    // Số dư nợ TUYỆT ĐỐI KHÔNG BỊ TĂNG VỌT LÊN 131,675,000, vẫn giữ vững ở mức 0
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  });

  // 8. API route HTTP end-to-end test
  it('8. DELETE /api/customers/:id/payments/:paymentId returns 400 with proper error code and message', async () => {
    const { baseUrl, store } = await startTestServer();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 80000 });
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 80000 });
    store.cancelPosDocument(completed.id);

    const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.entry.id}`, {
      method: 'DELETE'
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
    expect(body.message).toBe('Phiếu thu này liên quan đến hóa đơn đã hủy và tiền đã được hoàn lại; không thể xóa vì sẽ làm sai công nợ.');
    expect(body.details.documentId).toBe(completed.id);
    expect(body.details.allocatedAmount).toBe(80000);
  });

  it('9. blocks editing a payment whose allocated cash was refunded by a cancelled invoice', () => {
    const store = createTempStore();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 200000 });
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 150000,
      paymentMethod: 'cash',
      note: 'Thu nợ trước khi hủy'
    });

    store.cancelPosDocument(completed.id, { note: 'Hủy và hoàn tiền đã thu' });
    const debtEntriesBefore = structuredClone(store.customerDebtEntries);
    const cashbookBefore = structuredClone(store.cashbookEntries);

    expect(() => store.updateCustomerPayment(customer.id, payment.entry.id, {
      amount: 10000,
      paymentMethod: 'cash',
      note: 'Không được phép sửa'
    })).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');

    expect(store.customerDebtEntries).toEqual(debtEntriesBefore);
    expect(store.cashbookEntries).toEqual(cashbookBefore);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  });

  it('10. PUT /api/customers/:id/payments/:paymentId returns the typed cancellation lock', async () => {
    const { baseUrl, store } = await startTestServer();
    const { customer, completed } = setupCustomerWithCompletedInvoice(store, { price: 120000 });
    const payment = store.createCustomerPayment({ customerId: customer.id, amount: 120000, paymentMethod: 'cash' });
    store.cancelPosDocument(completed.id, { note: 'Hủy và hoàn tiền' });

    const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.entry.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10000, paymentMethod: 'cash', note: 'Không được sửa' })
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toMatchObject({
      error: 'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT',
      details: {
        customerId: customer.id,
        paymentId: payment.entry.id,
        documentId: completed.id,
        allocatedAmount: 120000,
        refundAmount: 120000
      }
    });
    expect(body.message).toContain('không thể chỉnh sửa');
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  });
});
