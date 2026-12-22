import {
  calculateDocumentTotals,
  calculateLineTotal,
  completeDocument,
  createPosDocument,
  createReturnDraftFromInvoice,
  createSalesDraft,
  duplicateLineWithinSlot,
  getLineDiscountSummary,
  recalculateLineItems,
  setDocumentDiscount,
  setDocumentFee,
  setPaidAmount,
  setPaymentMethod,
  updateLinePricing,
  updateLineNote,
  updateLineQuantity,
  validateDraftForCompletion
} from '../lib/pos';
import { emptyCustomer, selectedCustomer } from '../data/salesMock';

test('calculates line totals from quantity and price', () => {
  expect(calculateLineTotal({ quantity: 3, price: 185000 })).toBe(555000);
});

test('recalculates line item totals for the whole document', () => {
  const items = recalculateLineItems([
    { id: '1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 2, price: 100000, total: 0 },
    { id: '2', index: 2, code: 'B', name: 'B', unit: 'cÃ¡i', quantity: 1, price: 250000, total: 0 }
  ]);

  expect(items[0].total).toBe(200000);
  expect(items[1].total).toBe(250000);
});

test('calculates sales document totals with discount', () => {
  const document = createPosDocument({
    id: 'sales-1',
    kind: 'sales',
    customer: selectedCustomer,
    items: [
      { id: '1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 2, price: 100000, total: 0 },
      { id: '2', index: 2, code: 'B', name: 'B', unit: 'cÃ¡i', quantity: 1, price: 250000, total: 0 }
    ],
    discount: 50000
  });

  const totals = calculateDocumentTotals(document);

  expect(totals.totalQuantity).toBe(3);
  expect(totals.grossTotal).toBe(450000);
  expect(totals.discountTotal).toBe(50000);
  expect(totals.netTotal).toBe(400000);
});

test('calculates return document totals with fee and never goes below zero', () => {
  const document = createPosDocument({
    id: 'return-1',
    kind: 'return',
    customer: selectedCustomer,
    items: [{ id: '1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 1, price: 100000, total: 0 }],
    discount: 70000,
    fee: 40000
  });

  const totals = calculateDocumentTotals(document);

  expect(totals.grossTotal).toBe(100000);
  expect(totals.feeTotal).toBe(40000);
  expect(totals.netTotal).toBe(0);
});

test('updates sales remaining amount after discount and paid amount changes', () => {
  let document = createSalesDraft({
    id: 'sales-remaining-1',
    customer: selectedCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃƒÂ¡i', quantity: 2, price: 150000, total: 0 }]
  });

  document = setDocumentDiscount(document, 50000);
  document = setPaidAmount(document, 180000);

  const totals = calculateDocumentTotals(document);

  expect(totals.grossTotal).toBe(300000);
  expect(totals.netTotal).toBe(250000);
  expect(totals.paidAmount).toBe(180000);
  expect(totals.remainingAmount).toBe(70000);
});

test('updates return net and remaining amount after fee and paid amount changes', () => {
  let document = createPosDocument({
    id: 'return-remaining-1',
    kind: 'return',
    customer: selectedCustomer,
    referenceDocumentId: 'HD000123',
    items: [{ id: 'r1', index: 1, code: 'A', name: 'A', unit: 'cÃƒÂ¡i', quantity: 1, price: 200000, total: 0 }]
  });

  document = setDocumentDiscount(document, 20000);
  document = setDocumentFee(document, 30000);
  document = setPaidAmount(document, 100000);

  const totals = calculateDocumentTotals(document);

  expect(totals.grossTotal).toBe(200000);
  expect(totals.discountTotal).toBe(20000);
  expect(totals.feeTotal).toBe(30000);
  expect(totals.netTotal).toBe(150000);
  expect(totals.remainingAmount).toBe(50000);
});

test('uses persisted return settlement values when calculating completed return totals', () => {
  const document = createPosDocument({
    id: 'return-settlement-1',
    kind: 'return',
    customer: selectedCustomer,
    referenceDocumentId: 'HD000123',
    items: [{ id: 'r1', index: 1, code: 'A', name: 'A', unit: 'cai', quantity: 1, price: 200000, total: 0 }],
    refundAmount: 50000,
    extraPaidAmount: 0,
    extraDebtAmount: 0
  });

  const totals = calculateDocumentTotals(document);

  expect(totals.returnBalance).toBe(200000);
  expect(totals.refundAmount).toBe(50000);
});

test('clamps negative discount fee and paid amount to zero', () => {
  let document = createPosDocument({
    id: 'sales-clamp-1',
    kind: 'sales',
    customer: selectedCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃƒÂ¡i', quantity: 1, price: 100000, total: 0 }]
  });

  document = setDocumentDiscount(document, -50000);
  document = setDocumentFee(document, -10000);
  document = setPaidAmount(document, -25000);

  const totals = calculateDocumentTotals(document);

  expect(document.discount).toBe(0);
  expect(document.fee).toBe(0);
  expect(document.paidAmount).toBe(0);
  expect(totals.remainingAmount).toBe(100000);
});

test('duplicates a line into the same slot with a new id and empty note', () => {
  const document = createSalesDraft({
    id: 'sales-2',
    customer: selectedCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 2, price: 100000, total: 0, note: 'Gá»‘c' }]
  });

  const duplicated = duplicateLineWithinSlot(document, 'line-1', 'line-2');

  expect(duplicated.items).toHaveLength(2);
  expect(duplicated.items[1].index).toBe(1);
  expect(duplicated.items[1].id).toBe('line-2');
  expect(duplicated.items[1].note).toBe('');
  expect(duplicated.items[1].baseLineId).toBe('line-1');
});

test('updates line pricing from amount discount and recalculates totals', () => {
  const document = createSalesDraft({
    id: 'sales-pricing-1',
    customer: selectedCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 2, price: 150000, basePrice: 150000, total: 0 }]
  });

  const updated = updateLinePricing(document, 'line-1', {
    basePrice: 150000,
    discountType: 'amount',
    discountValue: 15000
  });

  expect(updated.items[0].price).toBe(135000);
  expect(updated.items[0].basePrice).toBe(150000);
  expect(updated.items[0].discountType).toBe('amount');
  expect(updated.items[0].discountValue).toBe(15000);
  expect(updated.items[0].total).toBe(270000);
  expect(getLineDiscountSummary(updated.items[0])).toBe('-15.000');
});

test('updates line pricing from sale price and percent discount', () => {
  const document = createSalesDraft({
    id: 'sales-pricing-2',
    customer: selectedCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 1, price: 200000, basePrice: 200000, total: 0 }]
  });

  const updated = updateLinePricing(document, 'line-1', {
    basePrice: 200000,
    discountType: 'percent',
    salePrice: 150000
  });

  expect(updated.items[0].discountType).toBe('percent');
  expect(updated.items[0].discountValue).toBe(25);
  expect(updated.items[0].price).toBe(150000);
  expect(getLineDiscountSummary(updated.items[0])).toBe('-25%');
});

test('rejects return quantity that exceeds the origin quantity', () => {
  const document = createReturnDraftFromInvoice({
    id: 'return-draft-1',
    customer: selectedCustomer,
    sourceInvoice: {
      id: 'hd-1',
      code: 'HD0001',
      customerId: selectedCustomer.id,
      items: [{ id: 'r1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 0, price: 100000, total: 0, originQuantity: 2 }]
    }
  });

  expect(() => updateLineQuantity(document, 'r1', 3)).toThrowError('RETURN_QUANTITY_EXCEEDS_ORIGIN');
});

test('validates and completes a sales draft', () => {
  let document = createSalesDraft({
    id: 'sales-3',
    customer: emptyCustomer,
    items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 1, price: 100000, total: 0 }]
  });

  document = setDocumentDiscount(document, 15000);
  document = setPaymentMethod(document, 'bank');
  document = updateLineNote(document, 'line-1', 'KhÃ¡ch Ä‘áº·t trÆ°á»›c');

  const validation = validateDraftForCompletion(document);

  expect(validation.ok).toBe(true);

  const completed = completeDocument(document, '2026-04-24T10:00:00.000Z');

  expect(completed.status).toBe('completed');
  expect(completed.paymentMethod).toBe('bank');
  expect(completed.completedAt).toBe('2026-04-24T10:00:00.000Z');
});

test('allows completing a quick return draft without reference document', () => {
  const document = createPosDocument({
    id: 'return-raw',
    kind: 'return',
    customer: selectedCustomer,
    items: [{ id: 'r1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 1, price: 100000, total: 0 }]
  });

  const validation = validateDraftForCompletion(document);

  expect(validation.ok).toBe(true);
  expect(completeDocument(document).status).toBe('completed');
});

test('allows editing a completed document', () => {
  const completed = completeDocument(
    createSalesDraft({
      id: 'sales-4',
      customer: selectedCustomer,
      items: [{ id: 'line-1', index: 1, code: 'A', name: 'A', unit: 'cÃ¡i', quantity: 1, price: 100000, total: 0 }]
    }),
    '2026-04-24T10:00:00.000Z'
  );

  const updated = updateLineNote(completed, 'line-1', 'Da chinh sua');

  expect(updated.items[0].note).toBe('Da chinh sua');
  expect(updated.status).toBe('completed');
});
