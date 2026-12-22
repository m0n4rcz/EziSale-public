import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

function createTempStore() {
  const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-bug6-test-'));
  const testDbPath = join(tempDir, 'test.sqlite');
  return new PosDocumentsStore({ runtimeFilePath: testDbPath });
}

function createInvoiceWithDebt(store, { customer, amount }) {
  const product = store.createProduct({
    name: `Sản phẩm ${amount}`,
    price: amount,
    basePrice: amount,
    stockOnHand: 100
  });
  const doc = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(doc.id, {
    items: [{ productId: product.id, quantity: 1, price: amount, basePrice: amount, total: amount }],
    paidAmount: 0
  });
  return store.completeDocument(doc.id);
}

describe('Bug Hunt Round 6 Safety Regression Suite (Bug 8, Bug 9, Bug 10)', () => {
  let store;

  beforeEach(() => {
    store = createTempStore();
  });

  describe('Bug 9: Purchase document payment & Supplier debt payment cashbook outflows', () => {
    it('records cashbook payment expense when completing a purchase document with paidAmount > 0', () => {
      const supplier = store.createSupplier({
        name: 'Công ty Xi măng Hà Tiên',
        phone: '0988888888',
        debt: 0
      });
      const product = store.createProduct({
        code: 'XM01',
        name: 'Xi măng PCB40',
        price: 90000,
        costPrice: 70000,
        unit: 'bao'
      });

      const purchaseDoc = store.createPurchaseDocument({ supplierId: supplier.id });
      store.updatePurchaseDocument(purchaseDoc.id, {
        items: [
          {
            productId: product.id,
            code: product.code,
            name: product.name,
            unit: product.unit,
            quantity: 100,
            price: 70000,
            total: 7000000
          }
        ],
        paidAmount: 5000000,
        paymentMethod: 'Tiền mặt'
      });

      const completed = store.completePurchaseDocument(purchaseDoc.id);
      expect(completed.status).toBe('completed');
      expect(completed.paidAmount).toBe(5000000);

      // Verify cashbook entries contains the payment
      const cashbook = store.getCashbookEntries();
      const purchasePayment = cashbook.find(
        (entry) => entry.sourceType === 'supplier-payment' && entry.sourceId === completed.id
      );

      expect(purchasePayment).toBeDefined();
      expect(purchasePayment.type).toBe('payment');
      expect(purchasePayment.amount).toBe(5000000);
      expect(purchasePayment.partnerId).toBe(supplier.id);
      expect(purchasePayment.partnerName).toBe(supplier.name);
    });

    it('records cashbook payment expense when creating a supplier debt payment', () => {
      const supplier = store.createSupplier({
        name: 'Công ty Gạch Đồng Tâm',
        phone: '0977777777',
        debt: 10000000
      });

      store.createSupplierPayment({
        supplierId: supplier.id,
        amount: 4000000,
        paymentMethod: 'Tiền mặt',
        note: 'Trả nợ tiền gạch đợt 1'
      });

      const cashbook = store.getCashbookEntries();
      const paymentEntry = cashbook.find(
        (entry) => entry.sourceType === 'supplier-payment' && entry.partnerId === supplier.id
      );

      expect(paymentEntry).toBeDefined();
      expect(paymentEntry.type).toBe('payment');
      expect(paymentEntry.amount).toBe(4000000);
      expect(paymentEntry.note).toContain('Trả nợ tiền gạch đợt 1');
    });
  });

  describe('Bug 10: Customer Payment Deletion Audit Trail & Accounting Integrity', () => {
    it('creates persistent audit trail when deleting a customer payment receipt', () => {
      const customer = store.createCustomer({
        name: 'Anh Minh',
        code: 'KH00088',
        phone: '0912345678'
      });
      createInvoiceWithDebt(store, { customer, amount: 2000000 });
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(2000000);

      const { entry: payment } = store.createCustomerPayment({
        customerId: customer.id,
        amount: 1000000,
        paymentMethod: 'Tiền mặt',
        note: 'Trả nợ đợt 1'
      });

      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(1000000);

      const deleteResult = store.deleteCustomerPayment(customer.id, payment.id, {
        reason: 'Khách yêu cầu chuyển sang thanh toán chuyển khoản'
      });

      expect(deleteResult.success).toBe(true);
      expect(deleteResult.deletedEntryId).toBe(payment.id);
      expect(deleteResult.cancelledAt).toBeDefined();
      expect(deleteResult.reason).toBe('Khách yêu cầu chuyển sang thanh toán chuyển khoản');

      // Debt is safely restored
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(2000000);

      // Audit trail is preserved in getCancelledCustomerPayments
      const cancelled = store.getCancelledCustomerPayments(customer.id);
      expect(cancelled.length).toBe(1);
      expect(cancelled[0].paymentId).toBe(payment.id);
      expect(cancelled[0].documentCode).toBe(payment.documentCode);
      expect(cancelled[0].amount).toBe(1000000);
      expect(cancelled[0].reason).toBe('Khách yêu cầu chuyển sang thanh toán chuyển khoản');

      // Ledger includes cancelledPayments audit trail
      const ledger = store.getCustomerLedger(customer.id);
      expect(ledger.cancelledPayments).toBeDefined();
      expect(ledger.cancelledPayments.length).toBe(1);
      expect(ledger.cancelledPayments[0].paymentId).toBe(payment.id);
    });

    it('cancelCustomerPayment is an alias for deleteCustomerPayment with audit trail support', () => {
      const customer = store.createCustomer({
        name: 'Chị Lan',
        code: 'KH00099',
        phone: '0923456789'
      });
      createInvoiceWithDebt(store, { customer, amount: 500000 });
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(500000);

      const { entry: payment } = store.createCustomerPayment({
        customerId: customer.id,
        amount: 500000,
        paymentMethod: 'Chuyển khoản'
      });

      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);

      const result = store.cancelCustomerPayment(customer.id, payment.id, {
        reason: 'Hủy phiếu thu nhầm khách'
      });

      expect(result.success).toBe(true);
      expect(store.getCancelledCustomerPayments(customer.id).length).toBe(1);
      expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(500000);
    });
  });
});
