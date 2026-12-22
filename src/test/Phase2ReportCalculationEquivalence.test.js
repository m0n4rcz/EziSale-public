import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import { getStoreForTenant } from '../server/store/tenantStoreManager.js';
import { PosDocumentsStore, getLineGrossTotal } from '../server/store/posDocuments.js';
import { assertTestSafety } from './testEnvGuard.js';

describe('Phase 2 Commit A - Server Report Calculation Optimization & Equivalence', () => {
  assertTestSafety();

  const originalEnvFlag = process.env.ENABLE_FAST_REPORT_CALC;

  afterEach(() => {
    if (originalEnvFlag !== undefined) {
      process.env.ENABLE_FAST_REPORT_CALC = originalEnvFlag;
    } else {
      delete process.env.ENABLE_FAST_REPORT_CALC;
    }
  });

  it('proves 100% exact numerical match on CS01 snapshot between baseline and optimized calculations', async () => {
    const store = await getStoreForTenant('CS01');

    // 1. Compute using fast optimized methods
    process.env.ENABLE_FAST_REPORT_CALC = 'true';
    const optimizedSummary = store.getReportSummary();
    const optimizedDashboard = store.getDashboardReport();

    // 2. Compute using legacy baseline (ENABLE_FAST_REPORT_CALC = 'false')
    process.env.ENABLE_FAST_REPORT_CALC = 'false';
    const baselineSummary = store.getReportSummary();
    const baselineDashboard = store.getDashboardReport();

    // Deep equal comparison across every single key and value
    expect(optimizedSummary).toEqual(baselineSummary);
    expect(optimizedDashboard).toEqual(baselineDashboard);

    // Verify recentRevenue entries match exactly
    expect(optimizedDashboard.recentRevenue.length).toBeLessThanOrEqual(7);
    optimizedDashboard.recentRevenue.forEach((item) => {
      expect(typeof item.label).toBe('string');
      expect(typeof item.value).toBe('number');
      expect(item.value).toBeGreaterThanOrEqual(0);
    });
  });

  it('proves 100% exact numerical match on CS02 snapshot between baseline and optimized calculations', async () => {
    const store = await getStoreForTenant('CS02');

    process.env.ENABLE_FAST_REPORT_CALC = 'true';
    const optimizedSummary = store.getReportSummary();
    const optimizedDashboard = store.getDashboardReport();

    process.env.ENABLE_FAST_REPORT_CALC = 'false';
    const baselineSummary = store.getReportSummary();
    const baselineDashboard = store.getDashboardReport();

    expect(optimizedSummary).toEqual(baselineSummary);
    expect(optimizedDashboard).toEqual(baselineDashboard);
  });

  it('verifies deep equality across synthetic edge cases (returns, exchange, cancelled, revised, debt, deactivated entities)', async () => {
    // Construct a fresh, isolated in-memory store backed by isolated temp db
    const testDbPath = join(tmpdir(), `ezisale-equiv-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
    try {
      const store = new PosDocumentsStore({ runtimeFilePath: testDbPath });

    // 1. Create a customer and product
    const customer = store.createCustomer({
      name: 'Khách hàng Edge Case',
      phone: '0901234567',
      address: '123 Đường Test'
    });
    const product1 = store.createProduct({
      code: 'SP_TEST_1',
      name: 'Sản phẩm Test 1',
      basePrice: 100000,
      price: 100000,
      unit: 'Cái',
      stockOnHand: 100
    });
    const product2 = store.createProduct({
      code: 'SP_TEST_2',
      name: 'Sản phẩm Test 2',
      basePrice: 200000,
      price: 200000,
      unit: 'Hộp',
      stockOnHand: 50
    });

    // 2. Completed Sales Invoice with discounts, fee, and bank payment
    const draft1 = store.createDocument({
      code: 'HD-EDGE-01',
      kind: 'sales',
      customer,
      items: [
        {
          productId: product1.id,
          code: product1.code,
          name: product1.name,
          quantity: 3,
          price: 100000,
          basePrice: 100000,
          discount: 5000,
          total: 295000
        }
      ]
    });
    store.updateDocument(draft1.id, {
      paymentMethod: 'bank',
      discount: 10000,
      fee: 5000,
      paidAmount: 290000,
      receivedAmount: 290000
    });
    const invoice1 = store.completeDocument(draft1.id);

    // 3. Invoice that gets revised: HD-EDGE-02 revised to HD-EDGE-02-REV
    const draft2 = store.createDocument({
      code: 'HD-EDGE-02',
      kind: 'sales',
      customer,
      items: [
        {
          productId: product2.id,
          code: product2.code,
          name: product2.name,
          quantity: 2,
          price: 200000,
          basePrice: 200000,
          total: 400000
        }
      ]
    });
    store.updateDocument(draft2.id, { paymentMethod: 'cash', paidAmount: 400000, receivedAmount: 400000 });
    const invoice2 = store.completeDocument(draft2.id);

    // Revise invoice2
    const revisedInvoice2 = store.reviseDocument(invoice2.id, {
      items: [
        {
          productId: product2.id,
          code: product2.code,
          name: product2.name,
          quantity: 3,
          price: 200000,
          basePrice: 200000,
          total: 600000
        }
      ],
      paymentMethod: 'card',
      paidAmount: 600000,
      receivedAmount: 600000
    });

    // 4. Invoice that gets cancelled
    const draft3 = store.createDocument({
      code: 'HD-EDGE-03',
      kind: 'sales',
      customer,
      items: [
        {
          productId: product1.id,
          code: product1.code,
          name: product1.name,
          quantity: 1,
          price: 100000,
          basePrice: 100000,
          total: 100000
        }
      ]
    });
    store.updateDocument(draft3.id, { paymentMethod: 'debt', debtAmount: 100000 });
    const invoice3 = store.completeDocument(draft3.id);
    store.cancelPosDocument(invoice3.id, { reason: 'Khách hủy đơn' });

    // 5. Return order with both Return items and Exchange items
    const retDraft = store.createDocument({
      code: 'TH-EDGE-01',
      kind: 'return',
      customer,
      referenceDocumentId: invoice1.id,
      returnValue: 100000,
      fee: 0,
      discount: 0,
      items: [
        {
          baseLineId: invoice1.items[0]?.id,
          productId: product1.id,
          code: product1.code,
          name: product1.name,
          lineKind: 'return',
          quantity: 1,
          price: 100000,
          basePrice: 100000,
          total: 100000
        },
        {
          productId: product2.id,
          code: product2.code,
          name: product2.name,
          lineKind: 'exchange',
          quantity: 1,
          price: 200000,
          basePrice: 200000,
          total: 200000
        }
      ]
    });
    store.completeDocument(retDraft.id);

    // 6. Cashbook customer payment (debt allocation)
    store.createCashbookEntry({
      type: 'receipt',
      amount: 50000,
      category: 'Thu nợ khách hàng',
      partnerId: customer.id,
      partnerName: customer.name,
      paymentMethod: 'Tiền mặt',
      sourceType: 'customer-payment'
    });

    // 7. Deactivate product and customer
    store.deactivateCustomer(customer.id);
    store.updateProduct(product1.id, { active: false });

    // NOW: Assert that fast calc and legacy baseline return IDENTICAL results
    process.env.ENABLE_FAST_REPORT_CALC = 'true';
    const fastSummary = store.getReportSummary();
    const fastDashboard = store.getDashboardReport();

    process.env.ENABLE_FAST_REPORT_CALC = 'false';
    const oldSummary = store.getReportSummary();
    const oldDashboard = store.getDashboardReport();

    // 100% deep equal across all fields and calculations
    expect(fastSummary).toEqual(oldSummary);
    expect(fastDashboard).toEqual(oldDashboard);

    // Verify key values are calculated accurately
    expect(fastSummary.revenue).toBeGreaterThan(0);
    expect(fastSummary.returnCount).toBe(1);
    expect(fastSummary.endOfDay.salesCount).toBe(2); // invoice1 and revisedInvoice2 (invoice3 was cancelled, invoice2 was revised)
    } finally {
      try {
        if (testDbPath && existsSync(testDbPath)) {
          unlinkSync(testDbPath);
        }
      } catch {}
    }
  });
});
