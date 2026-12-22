import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { EditPaymentReceiptModal } from '../components/modals/EditPaymentReceiptModal';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import * as api from '../lib/api';

describe('Edit Payment Receipt Regression Suite', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-edit-payment-test-'));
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
    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    });
  });

  describe('1. Amount Validation & Mathematical Proof (Store Level)', () => {
    // Setup: Customer with 1,000,000 debt from a completed sales invoice.
    // Initial payment of 400,000 -> remaining debt is 600,000.
    function setupCustomerWithPayment(store) {
      const customer = store.createCustomer({ name: 'Nguyễn Văn A', code: 'KH_TEST_01' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP001',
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
      store.completeDocument(sale.id);

      // Customer now has 1,000,000 debt
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1000000);

      // Create old payment: 400k
      const paymentResult = store.createCustomerPayment({
        customerId: customer.id,
        amount: 400000,
        paymentMethod: 'Tiền mặt',
        note: 'Thu nợ đợt 1'
      });

      // Remaining debt is 600k
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(600000);

      return { customer, payment: paymentResult.entry };
    }

    it('editing payment to 1,000,001 settles 1,000k debt and deposits 1 credit', () => {
      const store = createTempStore();
      const { customer, payment } = setupCustomerWithPayment(store);

      const updateResult = store.updateCustomerPayment(customer.id, payment.id, {
        amount: 1000001,
        paymentMethod: 'Tiền mặt'
      });

      expect(updateResult.entries.length).toBe(2);
      const debtPart = updateResult.entries.find((e) => e.entryType === 'debt_payment');
      const creditPart = updateResult.entries.find((e) => e.entryType === 'credit_deposit');
      expect(debtPart.amount).toBe(1000000);
      expect(creditPart.amount).toBe(1);

      const summary = store.getCustomerDebtSummary(customer.id);
      expect(summary.receivableDebt).toBe(0);
      expect(summary.availableCredit).toBe(1);
      expect(summary.netBalance).toBe(-1);
    });

    it('editing 400k -> 400k remains valid and keeps debt at 600k', () => {
      const store = createTempStore();
      const { customer, payment } = setupCustomerWithPayment(store);

      const result = store.updateCustomerPayment(customer.id, payment.id, {
        amount: 400000,
        paymentMethod: 'Tiền mặt',
        note: 'Cập nhật ghi chú'
      });

      expect(result.entry.amount).toBe(400000);
      expect(result.entry.note).toBe('Cập nhật ghi chú');
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(600000);
    });

    it('editing to the exact maximum 1,000,000 remains valid and clears debt to 0', () => {
      const store = createTempStore();
      const { customer, payment } = setupCustomerWithPayment(store);

      const result = store.updateCustomerPayment(customer.id, payment.id, {
        amount: 1000000,
        paymentMethod: 'Chuyển khoản'
      });

      expect(result.entry.amount).toBe(1000000);
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
    });

    it('editing to an intermediate amount (e.g. 700k) updates remaining debt to 300k', () => {
      const store = createTempStore();
      const { customer, payment } = setupCustomerWithPayment(store);

      const result = store.updateCustomerPayment(customer.id, payment.id, {
        amount: 700000,
        paymentMethod: 'Thẻ'
      });

      expect(result.entry.amount).toBe(700000);
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(300000);
    });

    it('rejects editing to 0 or negative amount', () => {
      const store = createTempStore();
      const { customer, payment } = setupCustomerWithPayment(store);

      expect(() => {
        store.updateCustomerPayment(customer.id, payment.id, { amount: 0 });
      }).toThrow('PAYMENT_AMOUNT_INVALID');

      expect(() => {
        store.updateCustomerPayment(customer.id, payment.id, { amount: -50000 });
      }).toThrow('PAYMENT_AMOUNT_INVALID');
    });
  });

  describe('2. Entity Identity, Sequence & sales_payment Immutability', () => {
    it('preserves id, documentCode, documentId, customerId, createdAt and does NOT increment sequence', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Test ID', code: 'KH_ID' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const initialSeq = store.paymentSequence;
      const paymentResult = store.createCustomerPayment({
        customerId: customer.id,
        amount: 200000,
        paymentMethod: 'Tiền mặt'
      });
      const seqAfterCreate = store.paymentSequence;
      expect(seqAfterCreate).toBe(initialSeq + 1);

      const orig = paymentResult.entry;
      const updateResult = store.updateCustomerPayment(customer.id, orig.id, {
        amount: 300000,
        paymentMethod: 'Chuyển khoản',
        note: 'Sửa phiếu'
      });

      const updated = updateResult.entry;
      expect(updated.id).toBe(orig.id);
      expect(updated.documentId).toBe(orig.documentId);
      expect(updated.documentCode).toBe(orig.documentCode);
      expect(updated.customerId).toBe(orig.customerId);
      expect(updated.createdAt).toBe(orig.createdAt);
      expect(updated.entryType).toBe('debt_payment');
      expect(updated.direction).toBe('decrease');
      expect(updated.updatedAt).toBeDefined();

      // Crucial: paymentSequence MUST NOT increment on update
      expect(store.paymentSequence).toBe(seqAfterCreate);
    });

    it('rejects editing sales_payment entries with PAYMENT_NOT_EDITABLE', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Sales Payment', code: 'KH_SP' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 200000
      });
      store.completeDocument(sale.id);

      const salesPayment = store.customerDebtEntries.find(
        (e) => e.customerId === customer.id && e.entryType === 'sales_payment'
      );
      expect(salesPayment).toBeDefined();

      expect(() => {
        store.updateCustomerPayment(customer.id, salesPayment.id, {
          amount: 150000,
          paymentMethod: 'Tiền mặt'
        });
      }).toThrow('PAYMENT_NOT_EDITABLE');
    });

    it('throws PAYMENT_NOT_FOUND when payment does not exist', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách A', code: 'KH_A' });

      expect(() => {
        store.updateCustomerPayment(customer.id, 'non-existent-pay-id', {
          amount: 100000,
          paymentMethod: 'Tiền mặt'
        });
      }).toThrow('PAYMENT_NOT_FOUND');
    });
  });

  describe('3. Payment Method Validation', () => {
    it('accepts exact allowed values: Tiền mặt, Chuyển khoản, Thẻ', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Test Methods', code: 'KH_TM' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const p = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000,
        paymentMethod: 'Tiền mặt'
      }).entry;

      // Update to 'Chuyển khoản'
      const r1 = store.updateCustomerPayment(customer.id, p.id, {
        amount: 100000,
        paymentMethod: 'Chuyển khoản'
      });
      expect(r1.entry.paymentMethod).toBe('Chuyển khoản');

      // Update to 'Thẻ'
      const r2 = store.updateCustomerPayment(customer.id, p.id, {
        amount: 100000,
        paymentMethod: 'Thẻ'
      });
      expect(r2.entry.paymentMethod).toBe('Thẻ');

      // Update back to 'Tiền mặt'
      const r3 = store.updateCustomerPayment(customer.id, p.id, {
        amount: 100000,
        paymentMethod: 'Tiền mặt'
      });
      expect(r3.entry.paymentMethod).toBe('Tiền mặt');
    });

    it('rejects non-allowed payment methods with PAYMENT_METHOD_INVALID', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Test Invalid Method', code: 'KH_IM' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const p = store.createCustomerPayment({
        customerId: customer.id,
        amount: 100000,
        paymentMethod: 'Tiền mặt'
      }).entry;

      expect(() => {
        store.updateCustomerPayment(customer.id, p.id, {
          amount: 100000,
          paymentMethod: 'Ví MoMo'
        });
      }).toThrow('PAYMENT_METHOD_INVALID');

      expect(() => {
        store.updateCustomerPayment(customer.id, p.id, {
          amount: 100000,
          paymentMethod: 'crypto'
        });
      }).toThrow('PAYMENT_METHOD_INVALID');
    });
  });

  describe('4. Cashbook Dynamic Projection & No Duplicates', () => {
    it('reflects updated amount in cashbook entries without duplicating records', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Cashbook', code: 'KH_CB' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 800000, total: 800000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 300000,
        paymentMethod: 'Tiền mặt',
        note: 'Thu đợt đầu'
      }).entry;

      const cashbookInitial = store.getCashbookEntries();
      const debtReceiptsInitial = cashbookInitial.filter((c) => c.sourceType === 'customer-payment');
      expect(debtReceiptsInitial.length).toBe(1);
      expect(debtReceiptsInitial[0].amount).toBe(300000);

      // Edit payment to 500,000
      store.updateCustomerPayment(customer.id, payment.id, {
        amount: 500000,
        paymentMethod: 'Chuyển khoản',
        note: 'Sửa thành 500k qua chuyển khoản'
      });

      const cashbookAfter = store.getCashbookEntries();
      const debtReceiptsAfter = cashbookAfter.filter((c) => c.sourceType === 'customer-payment');
      // No duplicate record was created
      expect(debtReceiptsAfter.length).toBe(1);
      expect(debtReceiptsAfter[0].amount).toBe(500000);
      expect(debtReceiptsAfter[0].note).toBe('Sửa thành 500k qua chuyển khoản');
    });
  });

  describe('5. Transactional Safety & Rollback', () => {
    it('reverts in-memory entry if persist() fails', () => {
      const store = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Rollback', code: 'KH_RB' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 600000, total: 600000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 250000,
        paymentMethod: 'Tiền mặt',
        note: 'Gốc'
      }).entry;

      // Mock persist failure
      const originalPersist = store.persist;
      store.persist = () => {
        throw new Error('DATABASE_DISK_FULL');
      };

      try {
        expect(() => {
          store.updateCustomerPayment(customer.id, payment.id, {
            amount: 400000,
            paymentMethod: 'Thẻ',
            note: 'Thay đổi thất bại'
          });
        }).toThrow('DATABASE_DISK_FULL');

        // Check in-memory rollback: entry was NOT corrupted
        const entryInStore = store.customerDebtEntries.find((e) => e.id === payment.id);
        expect(entryInStore.amount).toBe(250000);
        expect(entryInStore.note).toBe('Gốc');
      } finally {
        store.persist = originalPersist;
      }
    });
  });

  describe('6. HTTP API Endpoint PUT /api/customers/:customerId/payments/:paymentId', () => {
    it('returns 200 with updated entry and ledger on valid request', async () => {
      const { baseUrl, store } = await startTestServer();
      const customer = store.createCustomer({ name: 'Khách API', code: 'KH_API' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 400000,
        paymentMethod: 'Tiền mặt'
      }).entry;

      const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 600000,
          paymentMethod: 'Chuyển khoản',
          note: 'Thu qua Vietcombank'
        })
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.entry.amount).toBe(600000);
      expect(data.entry.paymentMethod).toBe('Chuyển khoản');
      expect(data.entry.note).toBe('Thu qua Vietcombank');
      expect(data.ledger.summary.outstandingDebt).toBe(400000);
    });

    it('returns 400 with PAYMENT_AMOUNT_INVALID when amount is zero or negative', async () => {
      const { baseUrl, store } = await startTestServer();
      const customer = store.createCustomer({ name: 'Khách API Exceed', code: 'KH_API_EXC' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 1000000, total: 1000000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 400000,
        paymentMethod: 'Tiền mặt'
      }).entry;

      const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 0,
          paymentMethod: 'Tiền mặt'
        })
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('PAYMENT_AMOUNT_INVALID');
    });

    it('returns 400 with PAYMENT_METHOD_INVALID on invalid payment method', async () => {
      const { baseUrl, store } = await startTestServer();
      const customer = store.createCustomer({ name: 'Khách API Method', code: 'KH_API_MET' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [{ id: 'l1', code: 'S1', name: 'Item', unit: 'Cái', quantity: 1, price: 500000, total: 500000 }],
        paidAmount: 0
      });
      store.completeDocument(sale.id);

      const payment = store.createCustomerPayment({
        customerId: customer.id,
        amount: 200000,
        paymentMethod: 'Tiền mặt'
      }).entry;

      const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/${payment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 200000,
          paymentMethod: 'Bitcoin'
        })
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('PAYMENT_METHOD_INVALID');
    });

    it('returns 404 when paymentId is unknown', async () => {
      const { baseUrl, store } = await startTestServer();
      const customer = store.createCustomer({ name: 'Khách API 404', code: 'KH_API_404' });

      const res = await fetch(`${baseUrl}/api/customers/${customer.id}/payments/unknown-pay-id`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 100000,
          paymentMethod: 'Tiền mặt'
        })
      });

      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.error).toBe('PAYMENT_NOT_FOUND');
    });
  });

  describe('7. UI Modal & Interaction Tests', () => {
    const mockCustomer = {
      id: 'cust-modal-1',
      code: 'KH_MODAL',
      name: 'Trần Thị B',
      debt: 600000
    };

    const mockReceipt = {
      id: 'pay-100',
      documentId: 'pay-100',
      documentCode: 'PT000100',
      customerId: 'cust-modal-1',
      entryType: 'debt_payment',
      amount: 400000,
      direction: 'decrease',
      createdAt: '2026-09-08T10:00:00.000Z',
      paymentMethod: 'Tiền mặt',
      note: 'Thu nợ đợt 1'
    };

    it('EditPaymentReceiptModal renders initial data and limits amount to maxAmount', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <EditPaymentReceiptModal
          receipt={mockReceipt}
          customer={mockCustomer}
          maxAmount={1000000}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      );

      // Title displays document code
      expect(screen.getByText(/Chỉnh sửa phiếu thu - PT000100/)).toBeInTheDocument();
      // Displays customer name
      expect(screen.getByText(/Trần Thị B/)).toBeInTheDocument();
      // Displays max editable amount
      expect(screen.getByText(/1\.000\.000/)).toBeInTheDocument();

      const input = screen.getByLabelText(/Số tiền thu/i);
      expect(input.value).toBe('400.000');

      // Test entering amount exceeding maxAmount
      fireEvent.change(input, { target: { value: '1000001' } });
      const submitBtn = screen.getByRole('button', { name: /Lưu thay đổi/i });
      expect(submitBtn).toBeDisabled();

      // Test entering valid amount within max
      fireEvent.change(input, { target: { value: '800000' } });
      expect(submitBtn).not.toBeDisabled();
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(800000, 'Tiền mặt', 'Thu nợ đợt 1');
      });
      expect(onClose).toHaveBeenCalled();
    });

    it('CustomerDetailsModal renders "Sửa" button for debt_payment and NOT for sales_payment', () => {
      const mockLedger = {
        customer: mockCustomer,
        summary: { totalSales: 1000000, totalReturns: 0, outstandingDebt: 600000, netRevenue: 1000000 },
        debtLedger: [
          {
            id: 'pay-100',
            documentId: 'pay-100',
            documentCode: 'PT000100',
            customerId: mockCustomer.id,
            entryType: 'debt_payment',
            amount: 400000,
            direction: 'decrease',
            createdAt: '2026-09-08T10:00:00Z'
          },
          {
            id: 'sale-paid-1',
            documentId: 'sale-1',
            documentCode: 'HD000001',
            customerId: mockCustomer.id,
            entryType: 'sales_payment',
            amount: 200000,
            direction: 'decrease',
            createdAt: '2026-09-08T09:00:00Z'
          }
        ]
      };

      const onUpdatePaymentReceipt = vi.fn();

      render(
        <CustomerDetailsModal
          customer={mockCustomer}
          ledger={mockLedger}
          onClose={() => {}}
          onUpdatePaymentReceipt={onUpdatePaymentReceipt}
        />
      );

      // Switch to 'Dư nợ' tab
      const debtTab = screen.getByRole('button', { name: 'Dư nợ' });
      fireEvent.click(debtTab);

      // Find "Sửa" button: should exist exactly once (for debt_payment, not for sales_payment)
      const editButtons = screen.getAllByRole('button', { name: 'Sửa' });
      expect(editButtons.length).toBe(1);

      // Clicking "Sửa" opens EditPaymentReceiptModal
      fireEvent.click(editButtons[0]);
      expect(screen.getByText(/Chỉnh sửa phiếu thu - PT000100/)).toBeInTheDocument();
    });
  });
});
