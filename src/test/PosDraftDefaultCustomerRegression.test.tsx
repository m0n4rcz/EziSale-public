import { describe, it, expect, beforeEach } from 'vitest';
// @ts-expect-error JS module without declaration
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('POS Draft Default Customer ("Khách lẻ")', () => {
  let store: PosDocumentsStore;

  beforeEach(() => {
    store = new PosDocumentsStore({
      persistenceEnabled: false
    });
  });

  it('automatically defaults customer to "Khách lẻ" when creating a sales draft without customer', () => {
    const doc = store.createDocument({
      kind: 'sales'
    });

    expect(doc.customer).toBeDefined();
    expect(doc.customer.name).toBe('Khách lẻ');
    expect(doc.customer.name).not.toBe('Khách mới');
    expect(doc.customer.name).not.toBe('KHACH MOI');
    expect(doc.customer.debt).toBe(0);
  });

  it('automatically defaults customer to "Khách lẻ" when creating a quick return draft without reference invoice', () => {
    const doc = store.createDocument({
      kind: 'return'
    });

    expect(doc.customer).toBeDefined();
    expect(doc.customer.name).toBe('Khách lẻ');
    expect(doc.customer.name).not.toBe('Khách mới');
    expect(doc.customer.name).not.toBe('KHACH MOI');
  });

  it('preserves default customer "Khách lẻ" when updating draft items without creating KHACH MOI', () => {
    const draft = store.createDocument({
      kind: 'sales'
    });

    const updated = store.updateDocument(draft.id, {
      items: [
        {
          id: 'item-1',
          code: 'SP001',
          name: 'Sản phẩm thử nghiệm',
          unit: 'Cái',
          quantity: 2,
          price: 50000,
          total: 100000
        }
      ]
    });

    expect(updated.customer.name).toBe('Khách lẻ');
    expect(updated.customer.name).not.toBe('Khách mới');
    expect(updated.items.length).toBe(1);
  });

  it('completes the document under "Khách lẻ"', () => {
    const draft = store.createDocument({
      kind: 'sales',
      items: [
        {
          id: 'item-1',
          code: 'SP001',
          name: 'Sản phẩm thử nghiệm',
          unit: 'Cái',
          quantity: 1,
          price: 50000,
          total: 50000
        }
      ],
      paidAmount: 50000
    });

    const completed = store.completeDocument(draft.id);
    expect(completed.status).toBe('completed');
    expect(completed.customer.name).toBe('Khách lẻ');
  });
});
