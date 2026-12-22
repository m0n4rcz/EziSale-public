import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildCustomerDebtStatementPayload,
  createCustomerDebtStatementPreview,
  getPreviewPdf,
  cancelPreview
} from '../server/services/printPayloadService.js';

const tempDirs = [];
function createTempStore() {
  const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-debt-test-'));
  tempDirs.push(tempDir);
  const testDbPath = join(tempDir, 'test.sqlite');
  return new PosDocumentsStore({ runtimeFilePath: testDbPath });
}

function createCompletedInvoice(store, { customer, items, paidAmount = 0, invoiceDate = '2026-03-01T10:00:00.000Z' }) {
  const invoice = store.createDocument({
    kind: 'sales',
    customer: {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address || ''
    },
    items: items.map((it) => ({
      productId: it.product.id,
      code: it.product.code,
      name: it.product.name,
      unit: it.product.unit || 'cái',
      quantity: it.quantity,
      price: it.price,
      basePrice: it.price,
      finalPrice: it.finalPrice ?? it.price,
      discountAmount: it.discountAmount ?? 0,
      total: it.quantity * (it.finalPrice ?? it.price)
    })),
    paidAmount,
    paymentMethod: 'Tiền mặt',
    invoiceDate
  });

  return store.completeDocument(invoice.id);
}

describe('ISSUE A: Payment Delete Guard False-Positive Fix', () => {
  let store;

  beforeEach(() => {
    store = createTempStore();
  });

  it('allows deleting payment receipt when earlier invoices were cancelled without cash refunds (reproducing PT000005 on K LE)', () => {
    const customer = store.createCustomer({
      name: 'K LẺ',
      code: 'KH000025',
      phone: '0900000000'
    });

    // 1. Older invoice with debt
    createCompletedInvoice(store, {
      customer,
      items: [{ product: store.createProduct({ code: 'SP1', name: 'Gạch A', price: 1000000 }), quantity: 1, price: 1000000 }],
      paidAmount: 0,
      invoiceDate: '2026-01-10T10:00:00.000Z'
    });

    // 2. Draft invoice HD_TAM_574 (5.6M) created and cancelled with 0 refund
    const cancelInv1 = createCompletedInvoice(store, {
      customer,
      items: [{ product: store.createProduct({ code: 'SP2', name: 'Gạch B', price: 5600000 }), quantity: 1, price: 5600000 }],
      paidAmount: 0,
      invoiceDate: '2026-01-15T10:00:00.000Z'
    });
    store.cancelDocument(cancelInv1.id, { reason: 'Khách hủy không lấy hàng' });

    // 3. Another draft invoice HD_TAM_591 (5.85M) created and cancelled with 0 refund
    const cancelInv2 = createCompletedInvoice(store, {
      customer,
      items: [{ product: store.createProduct({ code: 'SP3', name: 'Gạch C', price: 5850000 }), quantity: 1, price: 5850000 }],
      paidAmount: 0,
      invoiceDate: '2026-01-20T10:00:00.000Z'
    });
    store.cancelDocument(cancelInv2.id, { reason: 'Hủy tạo lại' });

    // 4. Customer makes a debt payment of 322,920 VND (representing PT000005)
    const { entry: payment } = store.createCustomerPayment({
      customerId: customer.id,
      amount: 322920,
      paymentMethod: 'Tiền mặt',
      note: 'Thu nợ tiền gạch'
    });

    // 5. Deleting this payment must NOT be blocked by cancelInv1 or cancelInv2!
    const deleteResult = store.deleteCustomerPayment(customer.id, payment.id);
    expect(deleteResult).toBeDefined();
    expect(deleteResult.success).toBe(true);
    expect(deleteResult.deletedEntryId).toBe(payment.id);

    // Verify payment is removed and debt balance is restored
    const afterSummary = store.getCustomerDebtSummary(customer.id);
    expect(afterSummary.receivableDebt).toBe(1000000);
  });

  it('correctly blocks deleting payment if payment was genuinely allocated to an invoice cancelled with a cash refund', () => {
    const customer = store.createCustomer({
      name: 'Nguyễn Văn Hoàn Tiền',
      code: 'KH000099',
      phone: '0911111111'
    });

    // 1. Invoice of 2,000,000 created with 0 paid
    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: store.createProduct({ code: 'SP1', name: 'Gạch A', price: 2000000 }), quantity: 1, price: 2000000 }],
      paidAmount: 0,
      invoiceDate: '2026-02-01T10:00:00.000Z'
    });

    // 2. Customer pays 1,500,000
    const { entry: payment } = store.createCustomerPayment({
      customerId: customer.id,
      amount: 1500000,
      paymentMethod: 'Tiền mặt',
      note: 'Trả bớt nợ'
    });

    // 3. Invoice is cancelled WITH cash refund of 1,500,000 paid back to customer
    store.cancelDocument(inv.id, {
      reason: 'Trả lại tiền cho khách',
      refundAmount: 1500000,
      refundMethod: 'Tiền mặt'
    });

    // 4. Deleting payment must be blocked because the cash was already refunded!
    expect(() => {
      store.deleteCustomerPayment(customer.id, payment.id);
    }).toThrow('CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT');
  });

  it('allows deleting normal unrelated payment receipts without any false positives', () => {
    const customer = store.createCustomer({
      name: 'Khách Hàng Bình Thường',
      code: 'KH000010',
      phone: '0922222222'
    });

    const p = store.createProduct({ code: 'SP1', name: 'Xi măng', price: 500000 });
    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 2, price: 500000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T10:00:00.000Z'
    });

    const { entry: payment } = store.createCustomerPayment({
      customerId: customer.id,
      amount: 400000,
      paymentMethod: 'Chuyển khoản',
      note: 'Thu nợ thường'
    });

    const deleted = store.deleteCustomerPayment(customer.id, payment.id);
    expect(deleted.success).toBe(true);
    expect(deleted.deletedEntryId).toBe(payment.id);
  });
});

describe('TASK B: Detailed Debt Statement (bangkecongnonew.xlsx Structure & Invariants)', () => {
  let store;

  beforeEach(() => {
    store = createTempStore();
  });

  it('verifies single-item sales invoice produces 1 header row and 1 detail item row with zero item debt effect', () => {
    const customer = store.createCustomer({ name: 'Anh A', code: 'KH001', phone: '0901' });
    const p = store.createProduct({ code: 'SP001', name: 'Gạch 60x60', price: 250000, unit: 'thùng' });

    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 10, price: 250000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-05T09:00:00.000Z'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });

    expect(stmt.rows.length).toBe(3);
    const header = stmt.rows[1];
    const item = stmt.rows[2];

    expect(header.rowKind).toBe('transaction');
    expect(header.documentCode).toBe(inv.code);
    expect(header.debtIncrease).toBe(2500000);
    expect(header.debtDecrease).toBeNull();
    expect(header.financialEffect).toBe(2500000);
    expect(header.runningBalanceAfter).toBe(2500000);

    expect(item.rowKind).toBe('item');
    expect(item.productCode).toBe('SP001');
    expect(item.productName).toBe('Gạch 60x60');
    expect(item.unit).toBe('thùng');
    expect(item.quantity).toBe(10);
    expect(item.unitPrice).toBe(250000);
    expect(item.lineTotal).toBe(2500000);
    expect(item.debtIncrease).toBeNull();
    expect(item.debtDecrease).toBeNull();
    expect(item.financialEffect).toBe(0);
    expect(item.runningBalanceAfter).toBeNull();
  });

  it('verifies multi-item invoice produces 1 header row and multiple detail rows with financial effect recorded only once', () => {
    const customer = store.createCustomer({ name: 'Công Ty Xây Dựng B', code: 'KH002', phone: '0902' });
    const p1 = store.createProduct({ code: 'SP001', name: 'Gạch Lát Nền', price: 200000, unit: 'm2' });
    const p2 = store.createProduct({ code: 'SP002', name: 'Keo Dán Gạch', price: 150000, unit: 'bao' });
    const p3 = store.createProduct({ code: 'SP003', name: 'Ke Cân Bằng', price: 50000, unit: 'bịch' });

    createCompletedInvoice(store, {
      customer,
      items: [
        { product: p1, quantity: 20, price: 200000 },
        { product: p2, quantity: 10, price: 150000 },
        { product: p3, quantity: 5, price: 50000 }
      ],
      paidAmount: 0,
      invoiceDate: '2026-03-08T10:00:00.000Z'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });

    expect(stmt.rows.length).toBe(5);
    const header = stmt.rows[1];
    expect(header.rowKind).toBe('transaction');
    expect(header.debtIncrease).toBe(5750000);
    expect(header.financialEffect).toBe(5750000);

    const items = stmt.rows.slice(2);
    expect(items.length).toBe(3);
    for (const it of items) {
      expect(it.rowKind).toBe('item');
      expect(it.financialEffect).toBe(0);
      expect(it.debtIncrease).toBeNull();
      expect(it.debtDecrease).toBeNull();
    }

    const sumEffect = stmt.rows.reduce((acc, r) => acc + (r.financialEffect || 0), stmt.openingBalance);
    expect(sumEffect).toBe(stmt.closingBalance);
    expect(stmt.closingBalance).toBe(5750000);
  });

  it('verifies invoice with desk partial payment records net debt increase and item breakdown', () => {
    const customer = store.createCustomer({ name: 'Chị C', code: 'KH003', phone: '0903' });
    const p = store.createProduct({ code: 'SP010', name: 'Thiết bị vệ sinh', price: 10000000, unit: 'bộ' });

    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 1, price: 10000000 }],
      paidAmount: 3000000,
      invoiceDate: '2026-03-10T14:00:00.000Z'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });

    const header = stmt.rows[1];
    expect(header.debtIncrease).toBe(7000000);
    expect(header.displayAmount).toBe(10000000);
    expect(header.paidAmount).toBe(3000000);
    expect(header.financialEffect).toBe(7000000);
    expect(header.runningBalanceAfter).toBe(7000000);

    const item = stmt.rows[2];
    expect(item.lineTotal).toBe(10000000);
    expect(item.financialEffect).toBe(0);

    expect(stmt.totalSales).toBe(10000000);
    expect(stmt.totalPaid).toBe(3000000);
    expect(stmt.totalDebtIncrease).toBe(7000000);
    expect(stmt.closingBalance).toBe(7000000);
  });

  it('verifies standalone debt receipt (Phiếu thu) records debtDecrease and credit effect', () => {
    const customer = store.createCustomer({ name: 'Anh D', code: 'KH004', phone: '0904' });
    const p = store.createProduct({ code: 'SP020', name: 'Xi măng SCG', price: 100000, unit: 'bao' });

    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 50, price: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });

    store.createCustomerPayment({
      customerId: customer.id,
      amount: 2000000,
      paymentMethod: 'Chuyển khoản',
      note: 'Chuyển khoản thanh toán đợt 1'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-12-31' });

    expect(stmt.rows.length).toBe(4);
    const paymentHeader = stmt.rows[3];
    expect(paymentHeader.rowKind).toBe('transaction');
    expect(paymentHeader.documentType).toBe('payment');
    expect(paymentHeader.debtDecrease).toBe(2000000);
    expect(paymentHeader.debtIncrease).toBeNull();
    expect(paymentHeader.financialEffect).toBe(-2000000);
    expect(paymentHeader.runningBalanceAfter).toBe(3000000);
    expect(stmt.closingBalance).toBe(3000000);
  });

  it('verifies customer return with item details produces header and return item rows', () => {
    const customer = store.createCustomer({ name: 'Anh E', code: 'KH005', phone: '0905' });
    const p = store.createProduct({ code: 'SP030', name: 'Gạch 80x80', price: 300000, unit: 'hộp' });

    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 10, price: 300000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });

    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      customer: { id: customer.id, name: customer.name, phone: customer.phone },
      referenceDocumentId: inv.id,
      warehouseCode: 'DEFAULT',
      items: [{
        productId: p.id,
        code: p.code,
        name: p.name,
        unit: 'hộp',
        quantity: 2,
        price: 300000,
        total: 600000,
        lineKind: 'return'
      }],
      allocationMode: 'debt_offset',
      debtOffsetAmount: 600000,
      refundAmount: 0,
      paidAmount: 0,
      receivedAmount: 0
    });
    store.completeDocument(retDoc.id);

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-12-31' });

    expect(stmt.rows.length).toBe(5);
    const returnHeader = stmt.rows[3];
    const returnItem = stmt.rows[4];

    expect(returnHeader.rowKind).toBe('transaction');
    expect(returnHeader.documentType).toBe('return');
    expect(returnHeader.debtDecrease).toBe(600000);
    expect(returnHeader.financialEffect).toBe(-600000);
    expect(returnHeader.runningBalanceAfter).toBe(2400000);

    expect(returnItem.rowKind).toBe('item');
    expect(returnItem.productCode).toBe('SP030');
    expect(returnItem.quantity).toBe(2);
    expect(returnItem.lineTotal).toBe(600000);
    expect(returnItem.financialEffect).toBe(0);

    expect(stmt.closingBalance).toBe(2400000);
  });

  it('verifies multi-revision lineage (DC1, DC2) only displays the latest active revision', () => {
    const customer = store.createCustomer({ name: 'Anh F', code: 'KH006', phone: '0906' });
    const p1 = store.createProduct({ code: 'SP1', name: 'Ống nước', price: 100000 });
    const p2 = store.createProduct({ code: 'SP2', name: 'Co nối', price: 20000 });

    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p1, quantity: 10, price: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T10:00:00.000Z'
    });

    const dc1 = store.revisePosDocument(inv.id, {
      items: [{
        productId: p1.id,
        code: p1.code,
        name: p1.name,
        quantity: 15,
        price: 100000,
        total: 1500000
      }],
      note: 'Điều chỉnh lần 1'
    });

    const dc2 = store.revisePosDocument(dc1.id, {
      items: [
        {
          productId: p1.id,
          code: p1.code,
          name: p1.name,
          quantity: 15,
          price: 100000,
          total: 1500000
        },
        {
          productId: p2.id,
          code: p2.code,
          name: p2.name,
          quantity: 10,
          price: 20000,
          total: 200000
        }
      ],
      note: 'Điều chỉnh lần 2'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-12-31' });

    const txHeaders = stmt.rows.filter((r) => r.rowKind === 'transaction');
    expect(txHeaders.length).toBe(1);
    expect(txHeaders[0].documentCode).toBe(dc2.code);
    expect(txHeaders[0].debtIncrease).toBe(1700000);
    expect(stmt.closingBalance).toBe(1700000);

    const items = stmt.rows.filter((r) => r.rowKind === 'item');
    expect(items.length).toBe(2);
    expect(items[0].productCode).toBe('SP1');
    expect(items[1].productCode).toBe('SP2');
  });

  it('verifies date-range period filtering and opening balance continuity', () => {
    const customer = store.createCustomer({ name: 'Anh G', code: 'KH007', phone: '0907' });
    const p = store.createProduct({ code: 'SP', name: 'Gạch', price: 100000 });

    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 5, price: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-02-15T10:00:00.000Z'
    });

    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 3, price: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-10T10:00:00.000Z'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });

    expect(stmt.openingBalance).toBe(500000);
    expect(stmt.totalDebtIncrease).toBe(300000);
    expect(stmt.closingBalance).toBe(800000);

    const computedClosing = stmt.openingBalance + stmt.totalDebtIncrease - stmt.totalDebtDecrease;
    expect(computedClosing).toBe(stmt.closingBalance);
  });

  it('verifies strict financial invariant across all customers: Delta (Old Summary vs Detailed Statement) is exactly 0', () => {
    for (let c = 1; c <= 5; c++) {
      const cust = store.createCustomer({ name: 'Khách Hàng ' + c, code: 'KH00' + c, phone: '090' + c });
      const p1 = store.createProduct({ code: 'SP_' + c + '_1', name: 'Hàng A ' + c, price: 100000 * c });
      const p2 = store.createProduct({ code: 'SP_' + c + '_2', name: 'Hàng B ' + c, price: 50000 * c });

      createCompletedInvoice(store, {
        customer: cust,
        items: [
          { product: p1, quantity: 2, price: 100000 * c },
          { product: p2, quantity: 4, price: 50000 * c }
        ],
        paidAmount: 50000 * c,
        invoiceDate: '2026-03-05T10:00:00.000Z'
      });

      store.createCustomerPayment({
        customerId: cust.id,
        amount: 30000 * c,
        paymentMethod: 'Tiền mặt',
        note: 'Thu nợ'
      });
    }

    const summaryReport = store.getCustomerDebtSummaryReport({ fromDate: '2026-03-01', toDate: '2026-12-31' });

    for (const custReport of summaryReport.customers) {
      const stmt = store.getCustomerDebtStatement({ customerId: custReport.id, fromDate: '2026-03-01', toDate: '2026-12-31' });

      expect(stmt.openingBalance).toBe(custReport.openingBalance);
      expect(stmt.closingBalance).toBe(custReport.closingBalance);
      expect(stmt.totalDebtIncrease).toBe(custReport.salesIncrease);
      expect(stmt.totalDebtDecrease).toBe(custReport.debtDecrease);

      const totalItemEffect = stmt.rows
        .filter((r) => r.rowKind === 'item')
        .reduce((sum, r) => sum + (r.financialEffect || 0), 0);
      expect(totalItemEffect).toBe(0);

      const totalHeaderEffect = stmt.rows
        .filter((r) => r.rowKind === 'transaction')
        .reduce((sum, r) => sum + (r.financialEffect || 0), 0);
      expect(stmt.openingBalance + totalHeaderEffect).toBe(stmt.closingBalance);
    }
  });

  it('builds canonical payload for bangkecongnonew.xlsx with correct template and field mappings', () => {
    const customer = store.createCustomer({ name: 'Chị Hoa', code: 'KH888', phone: '0988888888' });
    const p = store.createProduct({ code: 'SP88', name: 'Đá 1x2', price: 300000, unit: 'khối' });

    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 5, price: 300000 }],
      paidAmount: 500000,
      invoiceDate: '2026-03-02T10:00:00.000Z'
    });

    const stmt = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
    const payload = buildCustomerDebtStatementPayload(stmt);

    expect(payload.templateName).toBe('bangkecongnonew.xlsx');
    expect(payload.customer.name).toBe('Chị Hoa');
    expect(payload.customer.code).toBe('KH888');
    expect(payload.customer.phone).toBe('0988888888');
    expect(payload.openingBalance).toBe(0);
    expect(payload.totalDebtIncrease).toBe(1000000);
    expect(payload.totalSales).toBe(1500000);
    expect(payload.totalPaid).toBe(500000);
    expect(payload.closingBalance).toBe(1000000);

    expect(payload.rows.length).toBe(stmt.rows.length);
    const itemRow = payload.rows.find((r) => r.rowKind === 'item');
    expect(itemRow).toBeDefined();
    expect(itemRow.productCode).toBe('SP88');
    expect(itemRow.unit).toBe('khối');
    expect(itemRow.quantity).toBe(5);
    expect(itemRow.unitPrice).toBe(300000);
    expect(itemRow.lineTotal).toBe(1500000);
    expect(itemRow.financialEffect).toBe(0);
  });

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  });
});
