import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
// @ts-expect-error JS store module without .d.ts
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-expect-error JS print payload service without .d.ts
import { buildPosPrintPayload, buildPaymentReceiptPayload as buildServerPaymentReceiptPayload } from '../server/services/printPayloadService.js';
import { calculateDocumentTotals, createSalesDraft } from '../lib/pos';
import { calculatePaymentBreakdown } from '../lib/dashboardMetrics';
import { buildReturnInvoicePayload, buildSalesInvoicePayload } from '../lib/printEngine/payloadBuilders';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { SalesPage } from '../pages/SalesPage';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';
import type { Customer, PosDocumentState } from '../types/sales';

const tempDirs: string[] = [];

function createTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezisale-batch2-'));
  tempDirs.push(dir);
  const runtimeFilePath = path.join(dir, 'test.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath });
  return { store, runtimeFilePath };
}

function createSampleProduct(store: any, suffix = '01') {
  return store.createProduct({
    code: `SP-B2-${suffix}`,
    name: `Gach Men ${suffix}`,
    unit: 'Thung',
    basePrice: 100000,
    stockOnHand: 50
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Batch 2 — Backend Financial, Inventory & Timezone Fixes', () => {
  it('1. pure cash return with receivedAmount === refundAmount creates ONLY one -refund payment and ZERO phantom +receipt', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Anh Minh Vat Lieu', phone: '0901234567' });
    const product = createSampleProduct(store, '01');
    expect(product).toBeTruthy();

    const draft = store.createDocument({ kind: 'return', customerId: customer.id });
    store.updateDocument(draft.id, {
      items: [
        {
          id: 'ret-1',
          index: 1,
          lineKind: 'return',
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 2,
          price: 100000
        }
      ],
      refundAmount: 200000,
      paidAmount: 200000,
      receivedAmount: 200000
    });

    const completed = store.completeDocument(draft.id);
    const entries = store.getCashbookEntries().filter((e: any) => e.sourceId === completed.id);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      type: 'payment',
      sourceType: 'return-refund',
      amount: 200000
    });
  });

  it('2. guest exchange overpayment forces changeAmount = excess and keeps only extraDue in cashbook', () => {
    const { store } = createTempStore();
    const product = createSampleProduct(store, '02');
    expect(product).toBeTruthy();

    const draft = store.createDocument({ kind: 'return', customerId: 'guest-new' });
    store.updateDocument(draft.id, {
      items: [
        {
          id: 'ret-g1',
          index: 1,
          lineKind: 'return',
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 100000
        },
        {
          id: 'exc-g1',
          index: 2,
          lineKind: 'exchange',
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 3,
          price: 100000
        }
      ],
      receivedAmount: 500000,
      paidAmount: 500000,
      changeAmount: 0
    });

    const completed = store.completeDocument(draft.id);
    expect(completed.extraDueAmount).toBe(200000);
    expect(completed.changeAmount).toBe(300000);
    expect(completed.creditDeposit ?? 0).toBe(0);

    const receiptEntry = store.getCashbookEntries().find((e: any) => e.sourceId === completed.id && e.type === 'receipt');
    expect(receiptEntry?.amount).toBe(200000);
  });

  it('3. cancelling a debt invoice paid by separate debt_payment does not leave phantom credit in debt statement', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Chi Lan Cong Trinh', phone: '0912345678' });
    const product = createSampleProduct(store, '03');

    const saleDraft = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(saleDraft.id, {
      items: [
        {
          id: 'line-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 5,
          price: 100000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });
    const completedSale = store.completeDocument(saleDraft.id);
    store.createCustomerPayment({ customerId: customer.id, amount: 500000, paymentMethod: 'cash', note: 'Thu no' });
    store.cancelDocument(completedSale.id);

    const summary = store.getCustomerDebtSummary(customer.id);
    expect(summary.netBalance).toBe(0);

    const statement = store.getCustomerDebtStatement({ customerId: customer.id });
    expect(statement.closingBalance).toBe(0);
  });

  it('4. customer debt summary report preserves negative closingBalance (Dư có) and includes credit-only customers', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Du Co', phone: '0988777666' });
    store.createCustomerPayment({ customerId: customer.id, amount: 300000, paymentMethod: 'cash', note: 'Ung truoc' });

    const report = store.getCustomerDebtSummaryReport({});
    const row = report.customers.find((c: any) => c.id === customer.id);
    expect(row).toBeTruthy();
    expect(row.closingBalance).toBe(-300000);
    expect(row.closingDebt).toBe(0);
    expect(row.closingCredit).toBe(300000);
  });

  it('5. UTC+7 timezone boundary classifies 00:30 VN (17:30 prev UTC) into the correct VN date', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khach Midnight VN', phone: '0933444555' });
    const product = createSampleProduct(store, '05');

    const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(draft.id, {
      items: [
        {
          id: 'line-tz',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 400000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });
    const completed = store.completeDocument(draft.id);
    // Patch debt entry timestamp to 2026-11-26T17:30:00.000Z (= 2026-11-27 00:30 +07:00)
    for (const entry of store.customerDebtEntries) {
      if (entry.documentId === completed.id) {
        entry.createdAt = '2026-11-26T17:30:00.000Z';
      }
    }

    const statementNov27 = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-11-27',
      toDate: '2026-11-27'
    });
    expect(statementNov27.openingBalance).toBe(0);
    expect(statementNov27.totalDebtIncrease).toBe(400000);
    expect(statementNov27.closingBalance).toBe(400000);

    const summaryNov27 = store.getCustomerDebtSummaryReport({
      customerId: customer.id,
      fromDate: '2026-11-27',
      toDate: '2026-11-27'
    });
    expect(summaryNov27.customers[0].openingBalance).toBe(0);
    expect(summaryNov27.customers[0].salesIncrease).toBe(400000);
    expect(summaryNov27.customers[0].closingBalance).toBe(400000);
  });

  it('6. negative stock is preserved across hydration and returned by getNegativeInventorySnapshots', () => {
    const { store, runtimeFilePath } = createTempStore();
    const product = store.createProduct({
      code: 'SP-NEG-01',
      name: 'Gach Am Kho',
      unit: 'Thung',
      basePrice: 120000,
      stockOnHand: 2
    });

    const draft = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
    store.updateDocument(draft.id, {
      items: [
        {
          id: 'line-neg',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: 'goods',
          unit: product.unit,
          quantity: 5,
          price: 120000
        }
      ],
      paidAmount: 600000,
      receivedAmount: 600000
    });
    store.completeDocument(draft.id);

    // Reload from SQLite to verify hydration does NOT clamp -3 to 0
    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    const reloadedProd = reloaded.getProducts().find((p: any) => p.id === product.id);
    expect(reloadedProd.stockOnHand).toBe(-3);

    const negSnapshots = reloaded.getNegativeInventorySnapshots();
    const negRow = negSnapshots.find((s: any) => s.productId === product.id);
    expect(negRow).toBeTruthy();
    expect(negRow.stockOnHand).toBe(-3);
    expect(negRow.isNegativeStock).toBe(true);
  });
});

describe('Batch 2 — Frontend Totals, Dư có UI, Non-Compounding % Discount & Dashboard Metrics', () => {
  const namedCustomer: Customer = {
    id: 'cust-named-1',
    code: 'KH001',
    name: 'Anh Tuan',
    phone: '0909111222',
    address: '123 Duong A',
    debt: 50000,
    credit: 100000,
    creator: 'admin',
    createdAt: '2026-11-27T00:00:00.000Z'
  };

  const guestCustomer: Customer = {
    id: 'guest-new',
    code: 'KH_MOI',
    name: 'Khách lẻ',
    phone: '',
    address: '',
    debt: 0,
    credit: 0,
    creator: 'admin',
    createdAt: '2026-11-27T00:00:00.000Z'
  };

  it('7. calculateDocumentTotals enforces guest changeAmount = grossExcess while allowing named customer Dư có', () => {
    const guestDoc = createSalesDraft({
      id: 'sale-guest',
      customer: guestCustomer,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Gach', unit: 'Vien', quantity: 3, price: 100000, total: 300000 }]
    });
    guestDoc.receivedAmount = 500000;
    guestDoc.paidAmount = 500000;
    guestDoc.changeAmount = 0; // Even when initialized to 0!

    const guestTotals = calculateDocumentTotals(guestDoc);
    expect(guestTotals.changeAmount).toBe(200000);
    expect(guestTotals.retainedExcess).toBe(0);
    expect(guestTotals.creditDeposit).toBe(0);

    const namedDoc = createSalesDraft({
      id: 'sale-named',
      customer: { ...namedCustomer, credit: 0 },
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Gach', unit: 'Vien', quantity: 3, price: 100000, total: 300000 }]
    });
    namedDoc.receivedAmount = 500000;
    namedDoc.paidAmount = 500000;
    namedDoc.changeAmount = 0;

    const namedKeepTotals = calculateDocumentTotals(namedDoc);
    expect(namedKeepTotals.changeAmount).toBe(0);
    expect(namedKeepTotals.retainedExcess).toBe(200000);
    expect(namedKeepTotals.debtReduction).toBe(50000);
    expect(namedKeepTotals.creditDeposit).toBe(150000);

    namedDoc.changeAmount = 200000;
    const namedReturnChangeTotals = calculateDocumentTotals(namedDoc);
    expect(namedReturnChangeTotals.changeAmount).toBe(200000);
    expect(namedReturnChangeTotals.retainedExcess).toBe(0);
    expect(namedReturnChangeTotals.creditDeposit).toBe(0);
  });

  it('8. Desktop SalesPage renders Dư có offset, Tiền thối / Giữ làm Dư có controls, and fixes compounding % discount', () => {
    const onDiscountChange = vi.fn();
    const onChangeAmountChange = vi.fn();
    const onUseCreditChange = vi.fn();

    const doc = createSalesDraft({
      id: 'sale-ui-1',
      customer: namedCustomer,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Xi mang', unit: 'Bao', quantity: 3, price: 100000, total: 300000 }]
    });
    doc.discount = 30000; // 10% of 300k already applied -> netTotal = 270k, creditUsed = 100k -> amountDueAfterCredit = 170k
    doc.receivedAmount = 370000; // 200k excess -> 50k Trừ nợ cũ + 150k Cộng vào Dư có
    doc.paidAmount = 370000;
    doc.changeAmount = 0;
    const totals = calculateDocumentTotals(doc);

    render(
      <SalesPage
        tabs={[{ id: 't1', documentId: doc.id, label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="t1"
        menuOpen={false}
        status="draft"
        customer={namedCustomer}
        customers={[guestCustomer, namedCustomer]}
        products={[]}
        items={doc.items}
        totals={totals}
        useCredit={true}
        creditUsed={100000}
        onUseCreditChange={onUseCreditChange}
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onDiscountChange={onDiscountChange}
        onPaidAmountChange={vi.fn()}
        onChangeAmountChange={onChangeAmountChange}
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
        onSearchProduct={vi.fn()}
      />
    );

    // 1. Dư có offset card & amountDueAfterCredit (270k - 100k = 170k)
    expect(screen.getByTestId('desktop-customer-balance-badge').textContent).toContain('50.000');
    expect(screen.getByTestId('desktop-credit-offset-card')).toBeTruthy();
    expect(screen.getByTestId('desktop-amount-due-value').textContent).toBe('170.000');

    // 2. Excess settlement card shows live breakdown (50k Trừ nợ cũ + 150k Cộng Dư có) & quick toggle
    expect(screen.getByTestId('desktop-excess-settlement-card')).toBeTruthy();
    expect(screen.getByTestId('desktop-excess-debt-reduction').textContent).toContain('50.000');
    expect(screen.getByTestId('desktop-excess-credit-deposit').textContent).toContain('150.000');

    fireEvent.click(screen.getByTestId('desktop-return-all-change-btn'));
    expect(onChangeAmountChange).toHaveBeenCalledWith(200000);

    fireEvent.click(screen.getByTestId('desktop-keep-as-credit-btn'));
    expect(onChangeAmountChange).toHaveBeenCalledWith(0);

    // 3. Non-compounding % order discount (10% of grossTotal=300k must be 30,000, NOT 33,000)
    fireEvent.click(screen.getByTestId('order-discount-trigger'));
    fireEvent.click(screen.getByTestId('discount-type-percent'));
    fireEvent.change(screen.getByTestId('order-discount-input'), { target: { value: '10' } });
    expect(onDiscountChange).toHaveBeenLastCalledWith(30000);
  });

  it('9. MobileCheckoutSheet does not force named customer overpayment into changeAmount and renders Dư có controls', () => {
    const onPaidAmountChange = vi.fn();
    const onChangeAmountChange = vi.fn();

    const doc = createSalesDraft({
      id: 'sale-mob-1',
      customer: namedCustomer,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Son', unit: 'Thung', quantity: 3, price: 100000, total: 300000 }]
    });
    doc.receivedAmount = 400000; // netTotal=300k, creditUsed=100k -> amountDueAfterCredit=200k -> grossExcess=200k
    doc.paidAmount = 400000;
    doc.changeAmount = 0;
    const totals = calculateDocumentTotals(doc);

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={vi.fn()}
        customer={namedCustomer}
        customers={[guestCustomer, namedCustomer]}
        totals={totals}
        useCredit={true}
        creditUsed={100000}
        paymentMethod="cash"
        onPaymentMethodChange={vi.fn()}
        onPaidAmountChange={onPaidAmountChange}
        onChangeAmountChange={onChangeAmountChange}
        onComplete={vi.fn()}
      />
    );

    expect(screen.getByTestId('mobile-credit-offset-card')).toBeTruthy();
    expect(screen.getByTestId('mobile-net-total').textContent).toContain('200.000');
    expect(screen.getByTestId('mobile-excess-settlement-card')).toBeTruthy();
    expect(screen.getByTestId('mobile-excess-debt-reduction').textContent).toContain('50.000');
    expect(screen.getByTestId('mobile-excess-credit-deposit').textContent).toContain('150.000');

    // Typing higher receivedAmount for named customer must NOT force changeAmount = excess
    const paidInput = document.getElementById('drawerPaidInput') as HTMLInputElement;
    fireEvent.change(paidInput, { target: { value: '500000' } });
    expect(onPaidAmountChange).toHaveBeenCalledWith(500000);
    expect(onChangeAmountChange).not.toHaveBeenCalled();

    // Clicking "Thối hết" sets changeAmount = 200000
    fireEvent.click(screen.getByTestId('mobile-return-all-change-btn'));
    expect(onChangeAmountChange).toHaveBeenCalledWith(200000);
  });

  it('9b. Desktop SalesPage & MobileCheckoutSheet display Nợ/Dư in green when customer has credit > 0 and debt === 0', () => {
    const creditOnlyCustomer: Customer = {
      ...namedCustomer,
      debt: 0,
      credit: 250000
    };
    const doc = createSalesDraft({
      id: 'sale-credit-badge',
      customer: creditOnlyCustomer,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Son', unit: 'Thung', quantity: 1, price: 300000, total: 300000 }]
    });
    const totals = calculateDocumentTotals(doc);

    const { unmount } = render(
      <SalesPage
        tabs={[{ id: 't1', documentId: doc.id, label: 'Hóa đơn 1', kind: 'sales' }]}
        activeTabId="t1"
        menuOpen={false}
        status="draft"
        customer={creditOnlyCustomer}
        customers={[guestCustomer, creditOnlyCustomer]}
        products={[]}
        items={doc.items}
        totals={totals}
        useCredit={true}
        creditUsed={250000}
        paymentMethod="cash"
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onChangeAmountChange={vi.fn()}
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
        onSearchProduct={vi.fn()}
      />
    );

    const desktopBadge = screen.getByTestId('desktop-customer-balance-badge');
    expect(desktopBadge.textContent).toContain('Dư');
    expect(desktopBadge.textContent).toContain('250.000');
    expect(desktopBadge.className).toContain('text-[#248A3D]');
    unmount();

    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={vi.fn()}
        customer={creditOnlyCustomer}
        customers={[guestCustomer, creditOnlyCustomer]}
        totals={totals}
        useCredit={true}
        creditUsed={250000}
        paymentMethod="cash"
        onPaymentMethodChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onChangeAmountChange={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    const mobileBadge = screen.getByTestId('mobile-customer-debt');
    expect(mobileBadge.textContent).toContain('Dư 250.000 ₫');
    expect(mobileBadge.className).toContain('text-[#248A3D]');
  });

  it('10. PaymentReceiptModal shows Dư có mới when collecting more than current debt', () => {
    render(
      <PaymentReceiptModal
        initialCustomer={{ ...namedCustomer, debt: 300000, credit: 0 }}
        customers={[{ ...namedCustomer, debt: 300000, credit: 0 }]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    const amountInput = document.getElementById('collectAmountInput') as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: '500000' } });

    const creditBadge = screen.getByTestId('payment-receipt-new-credit');
    expect(creditBadge.textContent).toContain('+200.000 ₫');
    expect(creditBadge.textContent).toContain('Dư có: 200.000 ₫');
  });

  it('11. calculatePaymentBreakdown deducts creditUsed and orderDepositAmount before counting debt', () => {
    const doc = {
      id: 'sale-credit',
      code: 'HD001',
      kind: 'sales',
      status: 'completed',
      customer: namedCustomer,
      items: [{ id: 'i1', index: 1, productId: 'p1', code: 'P1', name: 'Cat', unit: 'm3', quantity: 1, price: 300000, total: 300000 }],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      creditUsed: 100000,
      orderDepositAmount: 50000,
      paidAmount: 150000,
      receivedAmount: 150000
    } as PosDocumentState;

    const breakdown = calculatePaymentBreakdown([doc]);
    const debtBucket = breakdown.find((b) => b.method === 'debt');
    const cashBucket = breakdown.find((b) => b.method === 'cash');
    expect(debtBucket?.total ?? 0).toBe(0);
    expect(cashBucket?.total).toBe(150000);
  });
});

describe('Batch 2 — Print Payload Builders & Renderers', () => {
  it('12. buildReturnInvoicePayload trusts server debtAfter on pure cash refund and reports actual refundAmount', () => {
    const returnDoc = {
      id: 'ret-print-1',
      code: 'TH001',
      kind: 'return',
      status: 'completed',
      paymentMethod: 'cash',
      customer: { id: 'c1', code: 'KH1', name: 'Khach A', debt: 1000000, credit: 0, phone: '', address: '', creator: 'admin', createdAt: '2026-11-27T00:00:00.000Z' },
      items: [{ id: 'r1', index: 1, lineKind: 'return', productId: 'p1', code: 'P1', name: 'Gach', unit: 'Hop', quantity: 2, price: 100000 }],
      discount: 0,
      fee: 0,
      refundAmount: 200000,
      debtOffsetAmount: 0,
      paidAmount: 0,
      previousDebt: 1000000,
      previousCredit: 0,
      debtAfter: 1000000,
      creditAfter: 0,
      netBalanceAfter: 1000000
    } as unknown as PosDocumentState;

    const payload = buildReturnInvoicePayload(returnDoc);
    expect(payload.summary.paidAmount).toBe(200000);
    expect(payload.summary.remainingBalance).toBe(1000000);
    expect(payload.sections[0].lines[0].lineTotal).toBe(200000);
  });

  it('13. buildSalesInvoicePayload & backend printPayloadService preserve signed Dư có on sales overpayment', () => {
    const salesDoc = {
      id: 'sale-print-1',
      code: 'HD002',
      kind: 'sales',
      status: 'completed',
      customer: { id: 'c2', code: 'KH2', name: 'Khach B', debt: 0, credit: 200000, phone: '', address: '', creator: 'admin', createdAt: '2026-11-27T00:00:00.000Z' },
      items: [{ id: 's1', index: 1, productId: 'p1', code: 'P1', name: 'Xi mang', unit: 'Bao', quantity: 3, price: 100000 }],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      receivedAmount: 500000,
      paidAmount: 300000,
      changeAmount: 0,
      previousDebt: 0,
      previousCredit: 0,
      previousNetBalance: 0,
      debtAfter: 0,
      creditAfter: 200000,
      netBalanceAfter: -200000
    } as unknown as PosDocumentState;

    const fePayload = buildSalesInvoicePayload(salesDoc);
    expect(fePayload.summary.paidAmount).toBe(500000);
    expect(fePayload.summary.remainingBalance).toBe(-200000);
    expect(fePayload.lines[0].lineTotal).toBe(300000);

    const bePayload = buildPosPrintPayload(salesDoc);
    expect(bePayload.summary.paidAmount).toBe(500000);
    expect(bePayload.summary.remainingBalance).toBe(-200000);
    expect(bePayload.summary.netBalanceAfter).toBe(-200000);

    const receiptPayload = buildServerPaymentReceiptPayload({
      id: 'pt-1',
      amount: 200000,
      debtBefore: 0,
      creditBefore: 300000,
      debtAfter: 0,
      creditAfter: 500000,
      netBalanceAfter: -500000,
      customer: { name: 'Khach B' }
    });
    expect(receiptPayload.summary.netBalanceAfter).toBe(-500000);
  });

  it('14. renderPaymentReceiptHtml prints Dư có cũ when creditBefore > 0 and renderReturnHtml prints pure return fee/discount', () => {
    const paymentHtml = renderPaymentReceiptHtml({} as any, {
      summary: {
        debtBefore: 0,
        creditBefore: 300000,
        paymentAmount: 200000,
        debtAfter: 0,
        creditAfter: 500000,
        netBalanceAfter: -500000
      }
    });
    expect(paymentHtml).toContain('Dư có cũ');
    expect(paymentHtml).toContain('300.000');

    const returnHtml = renderReturnHtml({} as any, {
      sections: [
        {
          visible: true,
          lines: [{ productName: 'Gach', unit: 'Hop', quantity: 2, price: 100000, lineTotal: 200000 }]
        }
      ],
      summary: {
        previousBalance: 0,
        returnValue: 200000,
        exchangeValue: 0,
        discountAmount: 20000,
        difference: 180000,
        paidAmount: 180000,
        netBalanceAfter: 0
      }
    });
    expect(returnHtml).toContain('Phí / Giảm trừ:');
    expect(returnHtml).toContain('-20.000');
    expect(returnHtml).toContain('Tổng tiền hoàn trả:');
  });
});
