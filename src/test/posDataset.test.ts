import { describe, expect, test } from 'vitest';
import {
  emptyCustomer,
  getInitialPosTabs,
  getInitialSalesDocument,
  getReturnDraftItems,
  posDataset,
  returnInvoices,
  selectedCustomer
} from '../data/posDataset';

describe('canonical POS dataset adapter', () => {
  test('provides the minimum dataset coverage for POS core flows', () => {
    expect(Array.isArray(posDataset.products)).toBe(true);
    expect(posDataset.customers.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(posDataset.completedSalesInvoices)).toBe(true);
    expect(posDataset.draftDocuments.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(posDataset.returnScenarios)).toBe(true);
    expect(Array.isArray(posDataset.paymentSamples)).toBe(true);
  });

  test('maps selected and guest customers from the canonical dataset', () => {
    expect(selectedCustomer.code).toBe('KH_MOI');
    expect(emptyCustomer.code).toBe('KH_MOI');
    expect(emptyCustomer.name).toBe('Khách lẻ');
  });

  test('builds current POS UI seeds from canonical dataset', () => {
    const tabs = getInitialPosTabs();
    const salesDocument = getInitialSalesDocument();
    const returnItems = getReturnDraftItems();

    expect(tabs).toHaveLength(1);
    expect(tabs[0]).toMatchObject({
      id: salesDocument.id,
      kind: 'sales'
    });
    expect(returnInvoices).toHaveLength(posDataset.completedSalesInvoices.length);
    expect(Array.isArray(returnItems)).toBe(true);
  });
});
