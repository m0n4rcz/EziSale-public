import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildReturnInvoicePayload, buildSalesInvoicePayload } from '../lib/printEngine/payloadBuilders.js';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer.js';

describe('Cross-Date Revision Debt Chronology & Return Debt Deduction Regression', () => {
  const tempDirs = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-lineage-test-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return {
      store: new PosDocumentsStore({ runtimeFilePath: testDbPath }),
      runtimeFilePath: testDbPath
    };
  };

  it('1. Revision with shifted invoiceDate does not double-count old revision in chronological previousDebt', () => {
    const { store } = createTempStore();

    // Customer with 0 initial debt
    const customer = store.createCustomer({
      code: 'KH000007',
      name: 'ĐỀN THỜ PHẬT MẪU BẾN TRE',
      phone: '0912345678'
    });

    const prodA = store.createProduct({
      code: 'SP000174',
      name: 'Gạch 6060',
      price: 185000,
      unit: 'M',
      stockOnHand: 1000
    });

    const prodB = store.createProduct({
      code: 'SP000159',
      name: 'Gạch 4080',
      price: 260000,
      unit: 'M',
      stockOnHand: 1000
    });

    // Step 1: Create Order 736 on 2026-09-28 with unpaid debt: 159.500.000
    const draft736 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [
        { productId: prodA.id, quantity: 300, price: 185000 },
        { productId: prodB.id, quantity: 400, price: 260000 }
      ],
      paidAmount: 0,
      createdAt: '2026-09-28T09:00:00.000Z'
    });
    const order736 = store.completeDocument(draft736.id);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(159500000);

    // Step 2: Create Order 821 on 2026-10-14 with unpaid debt: 107.632.000
    const draft821 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [
        { productId: prodB.id, quantity: 1, price: 107632000 }
      ],
      paidAmount: 0,
      invoiceDate: '2026-10-14T10:00:00.000Z',
      createdAt: '2026-10-14T10:00:00.000Z'
    });
    const order821 = store.completeDocument(draft821.id);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(159500000 + 107632000);

    // Step 3: On 2026-10-23, user revises Order 736 into revision DC1 and shifts invoiceDate to 2026-10-19
    // Revised order total: 172.162.000
    const revised736 = store.reviseDocument(order736.id, {
      invoiceDate: '2026-10-19T05:00:00.000Z',
      items: [
        { productId: prodA.id, quantity: 1, price: 172162000 }
      ],
      paidAmount: 0
    });

    // Verification:
    // Before 2026-10-19, only Order 821 (107.632.000) exists as prior debt.
    // Order 736 (159.500.000) was in the SAME lineage and must NOT be double-counted!
    expect(revised736.previousDebt).toBe(107632000);
    // After adding revised 736: 107.632.000 + 172.162.000 = 279.794.000
    expect(revised736.debtAfter).toBe(107632000 + 172162000);

    // Final customer ledger summary in store
    const finalSummary = store.getCustomerDebtSummary(customer.id);
    expect(finalSummary.receivableDebt).toBe(107632000 + 172162000);
  });

  it('2. Orders list maintains fixed sorting by original document creation time and does not push old order to top after revision', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Test Sort', code: 'KH-SORT' });
    const product = store.createProduct({ code: 'SP-1', name: 'Sản phẩm 1', price: 100000, stockOnHand: 100 });

    // Order 1 created on 2026-09-28
    const draft1 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 100000 }],
      createdAt: '2026-09-28T10:00:00.000Z'
    });
    const order1 = store.completeDocument(draft1.id);

    // Order 2 created on 2026-10-05
    const draft2 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 100000 }],
      createdAt: '2026-10-05T10:00:00.000Z'
    });
    const order2 = store.completeDocument(draft2.id);

    // Order 3 created on 2026-10-15
    const draft3 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 100000 }],
      createdAt: '2026-10-15T10:00:00.000Z'
    });
    const order3 = store.completeDocument(draft3.id);

    // Initial list order: Order 3 (15/10), Order 2 (05/10), Order 1 (28/09)
    let salesOrders = store.listSalesOrders().filter(d => d.status === 'completed');
    expect(salesOrders.map(d => d.id)).toEqual([order3.id, order2.id, order1.id]);

    // Case A: Revise Order 1 WITHOUT changing invoiceDate -> stays at original root creation time (28/09)
    const revisedNoDate = store.reviseDocument(order1.id, {
      items: [{ productId: product.id, quantity: 2, price: 100000 }]
    });
    salesOrders = store.listSalesOrders().filter(d => d.status === 'completed');
    expect(salesOrders.map(d => d.id)).toEqual([order3.id, order2.id, revisedNoDate.id]);

    // Case B: Revise with explicit invoiceDate (2026-10-19) -> reflects 19/10 in display and sorting
    const revisedWithDate = store.reviseDocument(revisedNoDate.id, {
      invoiceDate: '2026-10-19T10:00:00.000Z',
      items: [{ productId: product.id, quantity: 3, price: 100000 }]
    });

    salesOrders = store.listSalesOrders().filter(d => d.status === 'completed');
    expect(salesOrders.map(d => d.id)).toEqual([revisedWithDate.id, order3.id, order2.id]);

    const completedDocs = store.list().filter(d => d.status === 'completed');
    expect(completedDocs.map(d => d.id)).toEqual([revisedWithDate.id, order3.id, order2.id]);
  });

  it('3. Return invoice print payload automatically deducts returned value from customer previous debt', () => {
    const customer = {
      id: 'cust-1',
      code: 'KH000001',
      name: 'Khách Có Nợ',
      phone: '0901234567',
      address: 'Bến Tre',
      debt: 5000000,
      netBalance: 5000000
    };

    // Customer returns 1 item worth 1.000.000
    const returnDoc = {
      id: 'return-001',
      code: 'TH_TAM_001',
      kind: 'return',
      status: 'draft',
      customer,
      items: [
        {
          id: 'item-1',
          code: 'SP001',
          name: 'Hàng trả',
          unit: 'Cái',
          quantity: 2,
          price: 500000,
          total: 1000000,
          lineKind: 'return'
        }
      ],
      discount: 0,
      fee: 0,
      paidAmount: 0
    };

    const payload = buildReturnInvoicePayload(returnDoc, customer);

    // Verify Previous Balance (Nợ cũ)
    expect(payload.summary.previousBalance).toBe(5000000);
    // Verify Return Value (Giá trị hàng trả)
    expect(payload.summary.returnValue).toBe(1000000);
    // Verify Remaining Balance (Còn nợ after auto-deduction)
    expect(payload.summary.remainingBalance).toBe(4000000);
    expect(payload.summary.netBalanceAfter).toBe(4000000);

    // Render HTML and verify visual financial rows
    const html = renderReturnHtml({}, payload);
    expect(html).toContain('Nợ cũ:');
    expect(html).toContain('5.000.000');
    expect(html).toMatch(/(Tổng tiền|Giá trị) hàng trả:/);
    expect(html).toContain('1.000.000');
    expect(html).toContain('Còn nợ:');
    expect(html).toContain('4.000.000');
  });

  it('4. Return invoice with exchange items automatically calculates net deduction from customer debt', () => {
    const customer = {
      id: 'cust-2',
      code: 'KH000002',
      name: 'Khách Đổi Trả',
      debt: 10000000,
      netBalance: 10000000
    };

    // Returns 3.000.000, Exchanges/Buys 1.000.000 (net return: 2.000.000)
    const returnDoc = {
      id: 'return-002',
      code: 'TH_TAM_002',
      kind: 'return',
      status: 'draft',
      customer,
      items: [
        {
          id: 'item-1',
          name: 'Hàng trả',
          quantity: 3,
          price: 1000000,
          total: 3000000,
          lineKind: 'return'
        },
        {
          id: 'item-2',
          name: 'Hàng đổi lấy',
          quantity: 1,
          price: 1000000,
          total: 1000000,
          lineKind: 'exchange'
        }
      ],
      paidAmount: 0
    };

    const payload = buildReturnInvoicePayload(returnDoc, customer);

    expect(payload.summary.previousBalance).toBe(10000000);
    expect(payload.summary.returnValue).toBe(3000000);
    expect(payload.summary.exchangeValue).toBe(1000000);
    expect(payload.summary.difference).toBe(2000000); // 3M - 1M
    // Debt after deduction: 10M - 2M = 8M
    expect(payload.summary.remainingBalance).toBe(8000000);

    const html = renderReturnHtml({}, payload);
    expect(html).toContain('Nợ cũ:');
    expect(html).toContain('10.000.000');
    expect(html).toMatch(/(Tổng tiền|Giá trị) hàng trả:/);
    expect(html).toContain('3.000.000');
    expect(html).toMatch(/(Tổng tiền|Giá trị) hàng đổi:/);
    expect(html).toContain('1.000.000');
    expect(html).toContain('Còn nợ:');
    expect(html).toContain('8.000.000');
  });

  it('5. Multi-revision lineage (DC1..DC4) preserves originalCreatedAt through every generation', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Đa Sửa', code: 'KH-MULTI' });
    const product = store.createProduct({ code: 'SP-M', name: 'Sản phẩm M', price: 50000, stockOnHand: 100 });

    const rootDraft = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 50000 }],
      createdAt: '2026-09-28T09:00:00.000Z'
    });
    const rootOrder = store.completeDocument(rootDraft.id);

    // Later order created on 2026-10-10
    const laterDraft = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 50000 }],
      createdAt: '2026-10-10T10:00:00.000Z'
    });
    const laterOrder = store.completeDocument(laterDraft.id);

    // Multi-generation revisions
    const dc1 = store.reviseDocument(rootOrder.id, { items: [{ productId: product.id, quantity: 2, price: 50000 }] });
    const dc2 = store.reviseDocument(dc1.id, { items: [{ productId: product.id, quantity: 3, price: 50000 }] });
    const dc3 = store.reviseDocument(dc2.id, { items: [{ productId: product.id, quantity: 4, price: 50000 }] });
    const dc4 = store.reviseDocument(dc3.id, {
      invoiceDate: '2026-10-19T05:00:00.000Z',
      items: [{ productId: product.id, quantity: 5, price: 50000 }]
    });

    expect(dc4.originalCreatedAt).toBe('2026-09-28T09:00:00.000Z');

    // List sorting places dc4 (invoiceDate 19/10) BEFORE laterOrder (10/10) to match the printed invoice date
    const salesOrders = store.listSalesOrders().filter(d => d.status === 'completed');
    expect(salesOrders.map(d => d.id)).toEqual([dc4.id, laterOrder.id]);
  });
  it('6. Sales invoice print payload does NOT leak current customer debt into historical previousBalance', () => {
    const historicalDoc = {
      id: 'sales-hist-1',
      code: 'HD-OLD-01',
      kind: 'sales',
      status: 'completed',
      createdAt: '2026-09-28T09:00:00.000Z',
      discount: 0, paidAmount: 0, items: [{ productId: 'p1', quantity: 2, price: 100000, total: 200000 }]
    };

    // Customer with high CURRENT debt (e.g. today after multiple purchases)
    const currentCustomer = {
      id: 'cust-1',
      code: 'KH000007',
      name: 'ĐỀN THỜ PHẬT MẪU BẾN TRE',
      debt: 697312320,
      netBalance: 697312320
    };

    const payload = buildSalesInvoicePayload(historicalDoc, currentCustomer);

    // previousBalance of historical completed sales must NOT be current customer debt!
    expect(payload.summary.previousBalance).toBe(0);
    expect(payload.summary.grandTotal).toBe(200000);
    expect(payload.summary.remainingBalance).toBe(200000);
  });

  it('7. getById and getPosDocumentById heal originalCreatedAt for legacy revisions & guarantee print balance identity', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'ĐỀN THỜ PHẬT MẪU', code: 'KH-PTM' });
    const product = store.createProduct({ code: 'SP-1', name: 'Sản phẩm 1', price: 100000, stockOnHand: 100 });

    const rootDraft = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 1, price: 100000 }],
      createdAt: '2026-09-28T09:00:00.000Z'
    });
    const rootOrder = store.completeDocument(rootDraft.id);

    // Simulate legacy revision where originalCreatedAt was NOT saved in database
    const legacyRev = {
      ...rootOrder,
      id: 'legacy-rev-001',
      code: 'HD-LEGACY-DC1',
      revisionOfId: rootOrder.id,
      originalCreatedAt: undefined,
      createdAt: '2026-10-23T08:00:00.000Z',
      invoiceDate: '2026-10-19T05:00:00.000Z',
      previousDebt: 500000000,
      previousBalance: 500000000,
      debtAfter: 500000000, // e.g. cancelled or stale
      status: 'cancelled'
    };
    store.documents.set(legacyRev.id, legacyRev);

    // getById must dynamically resolve originalCreatedAt from rootDoc
    const fetched = store.getById(legacyRev.id);
    expect(fetched.originalCreatedAt).toBe('2026-09-28T09:00:00.000Z');

    const posDoc = store.getPosDocumentById(legacyRev.id);
    expect(posDoc.originalCreatedAt).toBe('2026-09-28T09:00:00.000Z');

    // Printing this invoice must balance: Còn nợ = Nợ cũ + Tổng tiền - Đã trả
    const payload = buildSalesInvoicePayload(posDoc);
    expect(payload.summary.previousBalance).toBe(500000000);
    expect(payload.summary.grandTotal).toBe(100000);
    expect(payload.summary.paidAmount).toBe(0);
    expect(payload.summary.remainingBalance).toBe(500100000);
  });

  it('8. Solution 1 (Retroactive Historical Alignment): Cancelled lineages & intermediate revisions do not corrupt chronological debt continuity', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'ĐỀN THỜ PHẬT MẪU BẾN TRE', code: 'KH000007' });
    const product = store.createProduct({ code: 'SP-BEN-TRE', name: 'Sản phẩm Bến Tre', price: 1000000, stockOnHand: 1000 });

    // 1. Order 1 on 2026-10-09: 300M
    const d1 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 300, price: 1000000 }],
      invoiceDate: '2026-10-09T05:00:00.000Z',
      createdAt: '2026-10-09T05:00:00.000Z'
    });
    const order1 = store.completeDocument(d1.id);

    // 2. Order 2 on 2026-10-14: 100M, which is later revised and cancelled on 2026-10-23
    const d2 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 100, price: 1000000 }],
      invoiceDate: '2026-10-14T05:00:00.000Z',
      createdAt: '2026-10-14T05:00:00.000Z'
    });
    const order2 = store.completeDocument(d2.id);
    const order2Rev = store.reviseDocument(order2.id, {
      items: [{ productId: product.id, quantity: 105, price: 1000000 }]
    });
    store.cancelPosDocument(order2Rev.id);

    // 3. Order 3: Originally created on 2026-09-28 (150M), revised to 2026-10-19 with 172M
    const d3 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 150, price: 1000000 }],
      createdAt: '2026-09-28T09:00:00.000Z'
    });
    const order3 = store.completeDocument(d3.id);
    const order3Rev1 = store.reviseDocument(order3.id, {
      items: [{ productId: product.id, quantity: 160, price: 1000000 }]
    });
    const order3Rev2 = store.reviseDocument(order3Rev1.id, {
      invoiceDate: '2026-10-19T05:00:00.000Z',
      items: [{ productId: product.id, quantity: 172, price: 1000000 }]
    });

    // 4. Order 4 on 2026-10-22: 18M
    const d4 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 18, price: 1000000 }],
      invoiceDate: '2026-10-22T05:00:00.000Z',
      createdAt: '2026-10-22T05:00:00.000Z'
    });
    const order4 = store.completeDocument(d4.id);

    // 5. Order 5 on 2026-10-23: 7M
    const d5 = store.createDocument({
      kind: 'sales',
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 7, price: 1000000 }],
      createdAt: '2026-10-23T07:55:00.000Z'
    });
    const order5 = store.completeDocument(d5.id);

    // Verify chronological balances for active documents:
    const bOrder3 = store.getDocumentChronologicalBalances(order3Rev2);
    const bOrder4 = store.getDocumentChronologicalBalances(order4);
    const bOrder5 = store.getDocumentChronologicalBalances(order5);

    // Order 3 (19/10): Previous debt must be 300M (Order 1), NOT including cancelled Order 2 (100M)!
    expect(bOrder3.previousDebt).toBe(300000000);
    expect(bOrder3.debtAfter).toBe(472000000); // 300M + 172M

    // Continuity 1: Ending debt of 19/10 MUST EQUAL Previous debt of 22/10
    expect(bOrder4.previousDebt).toBe(bOrder3.debtAfter);
    expect(bOrder4.previousDebt).toBe(472000000);
    expect(bOrder4.debtAfter).toBe(490000000); // 472M + 18M

    // Continuity 2: Ending debt of 22/10 MUST EQUAL Previous debt of 23/10
    expect(bOrder5.previousDebt).toBe(bOrder4.debtAfter);
    expect(bOrder5.previousDebt).toBe(490000000);
    expect(bOrder5.debtAfter).toBe(497000000); // 490M + 7M

    // Final ending debt of Order 5 must match customer debt
    const finalCust = store.getCustomerDebtSummary(customer.id);
    expect(finalCust.receivableDebt).toBe(497000000);
    expect(bOrder5.debtAfter).toBe(finalCust.receivableDebt);
  });
});
