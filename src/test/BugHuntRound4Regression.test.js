import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildCustomerDebtStatementPayload,
  buildPosPrintPayload
} from '../server/services/printPayloadService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer.ts';

const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

function createHarness(label) {
  const dir = mkdtempSync(join(tmpdir(), `ezisale-round4-${label}-`));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-${label}`, name: `Khách ${label}` });
  const product = store.createProduct({
    code: `SP-${label}`,
    name: `Sản phẩm ${label}`,
    productType: 'service',
    unit: 'Lần',
    basePrice: 100000,
    price: 100000
  });
  return { store, customer, product, runtimeFilePath };
}

function completeSale(store, customerId, product, total, options = {}) {
  const draft = store.createDocument({ kind: 'sales', customerId });
  store.updateDocument(draft.id, {
    items: [{
      id: `${draft.id}-line`,
      productId: product.id,
      code: product.code,
      name: product.name,
      productType: product.productType,
      unit: product.unit,
      quantity: 1,
      price: total,
      total
    }],
    receivedAmount: options.receivedAmount ?? 0,
    paidAmount: options.receivedAmount ?? 0,
    changeAmount: options.changeAmount ?? 0,
    useCredit: options.useCredit ?? false,
    paymentMethod: options.paymentMethod ?? 'Tiền mặt',
    invoiceDate: options.invoiceDate ?? '2026-09-01T08:00:00.000Z'
  });
  return store.completeDocument(draft.id);
}

describe('Bug hunt vòng 4 — công nợ, revision, credit và khách lẻ', () => {
  it('BUG-20: báo cáo tổng hợp chỉ được tính phiên bản hóa đơn đang hiệu lực là doanh số', () => {
    const { store, customer, product } = createHarness('revision-report');
    const original = completeSale(store, customer.id, product, 100000);
    const revision1 = store.reviseDocument(original.id, {
      items: original.items.map((item) => ({ ...item, price: 70000, total: 70000 })),
      receivedAmount: 0,
      paidAmount: 0,
      invoiceDate: '2026-09-02T08:00:00.000Z'
    });
    const revision2 = store.reviseDocument(revision1.id, {
      items: revision1.items.map((item) => ({ ...item, price: 40000, total: 40000 })),
      receivedAmount: 0,
      paidAmount: 0,
      invoiceDate: '2026-09-03T08:00:00.000Z'
    });

    const summary = store.getCustomerDebtSummaryReport({
      customerId: customer.id,
      fromDate: '2026-09-01',
      toDate: '2026-09-30'
    });
    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-09-01',
      toDate: '2026-09-30'
    });

    expect(revision2.debtAfter).toBe(40000);
    expect(summary.totalSales).toBe(40000);
    expect(summary.customers[0].salesIncrease).toBe(40000);
    expect(summary.totalSales).toBe(statement.totalSales);
  });

  it('BUG-21: bảng kê dùng credit phải có tổng phát sinh khớp số dư và các dòng hiển thị', () => {
    const { store, customer, product } = createHarness('credit-statement');
    store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Chuyển khoản',
      createdAt: '2026-09-01T07:00:00.000Z'
    });
    completeSale(store, customer.id, product, 80000, { useCredit: true });

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-09-01',
      toDate: '2026-09-30'
    });
    const visibleEffect = statement.rows
      .filter((row) => row.rowKind === 'transaction')
      .reduce((sum, row) => sum + row.financialEffect, 0);

    expect(statement.closingBalance).toBe(30000);
    expect(statement.openingBalance + visibleEffect).toBe(statement.closingBalance);
    expect(statement.openingBalance + statement.totalDebtIncrease - statement.totalDebtDecrease)
      .toBe(statement.closingBalance);
    expect(statement.totalDebtIncrease).toBe(80000);
    expect(statement.totalDebtDecrease).toBe(50000);
  });

  it('BUG-22: khách lẻ không được hoàn tất hóa đơn khi còn thiếu tiền', async () => {
    const { store, product } = createHarness('guest-unpaid');
    const draft = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
    store.updateDocument(draft.id, {
      items: [{
        id: `${draft.id}-line`,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000,
        total: 100000
      }],
      receivedAmount: 0,
      paidAmount: 0,
      paymentMethod: 'debt'
    });

    expect(() => store.completeDocument(draft.id)).toThrow('GUEST_PAYMENT_REQUIRED');
    expect(store.getById(draft.id)).toMatchObject({ status: 'draft' });
    expect(store.getCustomerDebtSummary('guest-new')).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });

    const handler = createPosApiHandler(store, {});
    const server = createServer(async (request, response) => {
      if (!(await handler(request, response))) {
        response.statusCode = 404;
        response.end();
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      const response = await fetch(`http://127.0.0.1:${address.port}/api/pos/documents/${draft.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedVersion: store.getById(draft.id).version })
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: 'GUEST_PAYMENT_REQUIRED',
        details: { remainingAmount: 100000 }
      });
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }

    const paidSale = completeSale(store, 'guest-new', product, 100000, { receivedAmount: 100000 });
    expect(() => store.reviseDocument(paidSale.id, {
      items: paidSale.items.map((item) => ({ ...item, price: 150000, total: 150000 })),
      receivedAmount: 100000,
      paidAmount: 100000,
      invoiceDate: '2026-09-02T08:00:00.000Z'
    })).toThrow('GUEST_PAYMENT_REQUIRED');
    expect(store.getById(paidSale.id).status).toBe('completed');
    expect(store.getById(paidSale.id).adjustedById).toBeUndefined();
  });

  it('BUG-23: bảng kê và bản in phải hiển thị dư có, không ép thành nợ 0 hoặc nợ âm', () => {
    const { store, customer } = createHarness('credit-print');
    store.createCustomerPayment({
      customerId: customer.id,
      amount: 50000,
      paymentMethod: 'Chuyển khoản'
    });

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2020-01-01',
      toDate: '2030-12-31'
    });
    const payload = buildCustomerDebtStatementPayload(statement);
    const html = renderDebtStatementHtml({}, payload);

    expect(statement).toMatchObject({
      closingBalance: -50000,
      closingDebt: 0,
      closingCredit: 50000
    });
    expect(payload).toMatchObject({
      closingBalance: -50000,
      closingDebt: 0,
      closingCredit: 50000
    });
    expect(html).toContain('Dư có cuối kỳ');
    expect(html).toContain('50.000');
  });

  it('BUG-24: khách lẻ đổi sang hàng giá trị cao hơn phải thanh toán đủ', () => {
    const { store, product } = createHarness('guest-exchange-unpaid');
    const original = completeSale(store, 'guest-new', product, 100000, { receivedAmount: 100000 });
    const draft = store.createDocument({
      kind: 'return',
      customerId: 'guest-new',
      referenceDocumentId: original.id
    });
    store.updateDocument(draft.id, {
      items: [
        {
          ...original.items[0],
          id: `${draft.id}-return`,
          lineKind: 'return',
          price: 50000,
          total: 50000
        },
        {
          ...original.items[0],
          id: `${draft.id}-exchange`,
          lineKind: 'exchange',
          price: 100000,
          total: 100000
        }
      ],
      receivedAmount: 0,
      paidAmount: 0,
      paymentMethod: 'debt'
    });

    expect(() => store.completeDocument(draft.id)).toThrow('GUEST_PAYMENT_REQUIRED');
    expect(store.getById(draft.id)).toMatchObject({ status: 'draft' });
    expect(store.getCustomerDebtSummary('guest-new')).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });

    const paidDraft = store.createDocument({
      kind: 'return',
      customerId: 'guest-new',
      referenceDocumentId: original.id
    });
    store.updateDocument(paidDraft.id, {
      items: [
        {
          ...original.items[0],
          id: `${paidDraft.id}-return`,
          lineKind: 'return',
          price: 50000,
          total: 50000
        },
        {
          ...original.items[0],
          id: `${paidDraft.id}-exchange`,
          lineKind: 'exchange',
          price: 100000,
          total: 100000
        }
      ],
      receivedAmount: 50000,
      paidAmount: 50000,
      paymentMethod: 'cash'
    });
    const paidExchange = store.completeDocument(paidDraft.id);
    expect(() => store.reviseDocument(paidExchange.id, {
      items: paidExchange.items.map((item) => item.lineKind === 'exchange'
        ? { ...item, price: 150000, total: 150000 }
        : item),
      receivedAmount: 50000,
      paidAmount: 50000
    })).toThrow('GUEST_PAYMENT_REQUIRED');
    expect(store.getById(paidExchange.id).adjustedById).toBeUndefined();
  });

  it('BUG-25: revision qua ranh giới kỳ phải giải thích được chênh lệch từ đầu kỳ đến cuối kỳ', () => {
    const { store, customer, product } = createHarness('revision-period-boundary');
    const original = completeSale(store, customer.id, product, 100000, {
      invoiceDate: '2026-08-31T08:00:00.000Z'
    });
    store.reviseDocument(original.id, {
      items: original.items.map((item) => ({ ...item, price: 40000, total: 40000 })),
      receivedAmount: 0,
      paidAmount: 0,
      invoiceDate: '2026-09-03T08:00:00.000Z'
    });

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-09-01',
      toDate: '2026-09-30'
    });
    const visibleEffect = statement.rows
      .filter((row) => row.rowKind === 'transaction')
      .reduce((sum, row) => sum + row.financialEffect, 0);
    const adjustmentRow = statement.rows.find((row) => row.documentType === 'adjustment');
    const summary = store.getCustomerDebtSummaryReport({
      customerId: customer.id,
      fromDate: '2026-09-01',
      toDate: '2026-09-30'
    });
    const customerSummary = summary.customers[0];

    expect(statement.openingBalance).toBe(100000);
    expect(statement.closingBalance).toBe(40000);
    expect(adjustmentRow).toMatchObject({
      debtIncrease: null,
      debtDecrease: 100000,
      financialEffect: -100000
    });
    expect(statement.openingBalance + visibleEffect).toBe(statement.closingBalance);
    expect(statement.openingBalance + statement.totalDebtIncrease - statement.totalDebtDecrease)
      .toBe(statement.closingBalance);
    expect(customerSummary).toMatchObject({
      openingBalance: 100000,
      salesIncrease: 40000,
      adjustmentDecrease: 100000,
      closingBalance: 40000
    });
    expect(customerSummary.openingBalance + customerSummary.debtIncrease - customerSummary.debtDecrease)
      .toBe(customerSummary.closingBalance);
  });

  it('đối chứng: revision phiếu trả rồi hủy vẫn khôi phục công nợ và bản in đúng', () => {
    const { store, customer, product, runtimeFilePath } = createHarness('return-revise-cancel');
    completeSale(store, customer.id, product, 200000);

    const draft = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(draft.id, {
      items: [{
        id: `${draft.id}-line`,
        productId: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        unit: product.unit,
        quantity: 1,
        price: 100000,
        total: 100000,
        lineKind: 'return'
      }],
      allocationMode: 'debt_offset',
      debtOffsetAmount: 100000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0
    });
    const returned = store.completeDocument(draft.id);
    const revised = store.reviseDocument(returned.id, {
      items: returned.items.map((item) => ({ ...item, price: 60000, total: 60000 })),
      allocationMode: 'debt_offset',
      debtOffsetAmount: 60000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0
    });

    expect(buildPosPrintPayload(store.getPrintablePosDocumentById(revised.id)).summary.remainingBalance).toBe(140000);
    store.cancelPosDocument(revised.id);
    expect(store.getCustomerDebtSummary(customer.id).netBalance).toBe(200000);
    expect(new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] }).getCustomerDebtSummary(customer.id).netBalance)
      .toBe(200000);
  });
});
