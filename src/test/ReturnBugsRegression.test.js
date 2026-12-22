import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('Return Bugs Regression Tests (Bug #1 & Bug #2)', () => {
  const tempDirs = [];

  const createTestStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-return-reg-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return new PosDocumentsStore({ runtimeFilePath: testDbPath });
  };

  afterEach(() => {
    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch { }
    });
  });

  it('BUG #2: allows returning multiple custom items with productId: "" on the same invoice without collision', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A THANH HAI AU - CHI CÂM', code: 'KH_BUG2_1' });

    // Exact replica of invoice INV-20260907114626-DC1-DC2:
    // 2 lines, both have productId: "", baseLineId: undefined, originQuantity = 1
    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'line-dc1-1',
          index: 1,
          productId: '',
          code: '',
          name: 'gạch catalan 60x60 bóng kiếng',
          unit: 'hộp',
          quantity: 1,
          price: 120000,
          total: 120000
        },
        {
          id: 'line-dc1-2',
          index: 2,
          productId: '',
          code: '',
          name: 'gạch catalan 80x80 bóng kiếng',
          unit: 'hộp',
          quantity: 1,
          price: 160000,
          total: 160000
        }
      ],
      receivedAmount: 280000,
      paidAmount: 280000
    });
    store.completeDocument(sale.id);

    const returnDraft = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });
    expect(returnDraft.items.length).toBe(2);
    expect(returnDraft.items[0].originQuantity).toBe(1);
    expect(returnDraft.items[1].originQuantity).toBe(1);

    const step1 = store.updateDocument(returnDraft.id, {
      items: [
        { ...returnDraft.items[0], quantity: 1, price: 120000, total: 120000 },
        { ...returnDraft.items[1], quantity: 0, price: 160000, total: 0 }
      ]
    });
    expect(step1.items[0].quantity).toBe(1);
    expect(step1.items[1].quantity).toBe(0);

    const step2 = store.updateDocument(returnDraft.id, {
      items: [
        { ...returnDraft.items[0], quantity: 1, price: 120000, total: 120000 },
        { ...returnDraft.items[1], quantity: 1, price: 160000, total: 160000 }
      ]
    });
    expect(step2.items[0].quantity).toBe(1);
    expect(step2.items[1].quantity).toBe(1);

    const completedReturn = store.completeDocument(returnDraft.id);
    expect(completedReturn.status).toBe('completed');
    expect(completedReturn.items[0].quantity).toBe(1);
    expect(completedReturn.items[1].quantity).toBe(1);
  });

  it('BUG #2 Case F: allows returning multiple lines with the same productId without collision', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'Khach Hang F', code: 'KH_CASE_F' });
    const product = store.createProduct({ name: 'Gach 30x60', code: 'SP3060', unit: 'hộp', basePrice: 150000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-f-line-1',
          index: 1,
          productId: product.id,
          name: product.name,
          unit: product.unit,
          quantity: 2,
          price: 150000,
          total: 300000
        },
        {
          id: 'sale-f-line-2',
          index: 2,
          productId: product.id,
          name: product.name,
          unit: product.unit,
          quantity: 3,
          price: 140000,
          total: 420000
        }
      ],
      receivedAmount: 720000,
      paidAmount: 720000
    });
    store.completeDocument(sale.id);

    const returnDraft = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });
    expect(returnDraft.items[0].originQuantity).toBe(2);
    expect(returnDraft.items[1].originQuantity).toBe(3);

    const updated = store.updateDocument(returnDraft.id, {
      items: [
        { ...returnDraft.items[0], quantity: 2, price: 150000, total: 300000 },
        { ...returnDraft.items[1], quantity: 3, price: 140000, total: 420000 }
      ]
    });
    expect(updated.items[0].quantity).toBe(2);
    expect(updated.items[1].quantity).toBe(3);

    const completed = store.completeDocument(returnDraft.id);
    expect(completed.status).toBe('completed');
  });

  it('STRICT VALIDATION: strictly rejects returning more than originQuantity (returned > returnable)', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'Khach Hang Reject', code: 'KH_REJECT' });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: 'rej-line-1', index: 1, productId: '', name: 'Custom 1', unit: 'cái', quantity: 2, price: 50000, total: 100000 },
        { id: 'rej-line-2', index: 2, productId: '', name: 'Custom 2', unit: 'cái', quantity: 1, price: 60000, total: 60000 }
      ],
      receivedAmount: 160000,
      paidAmount: 160000
    });
    store.completeDocument(sale.id);

    const returnDraft = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });

    expect(() => {
      store.updateDocument(returnDraft.id, {
        items: [
          { ...returnDraft.items[0], quantity: 3, price: 50000, total: 150000 },
          { ...returnDraft.items[1], quantity: 1, price: 60000, total: 60000 }
        ]
      });
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');

    expect(() => {
      store.updateDocument(returnDraft.id, {
        items: [
          { ...returnDraft.items[0], quantity: 1, price: 50000, total: 50000 },
          { ...returnDraft.items[1], quantity: 2, price: 60000, total: 120000 }
        ]
      });
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');
  });

  it('MULTI-ROUND RETURN: accurately decrements originQuantity across multiple partial returns', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'Khach Hang Multi', code: 'KH_MULTI' });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: 'multi-line-1', index: 1, productId: '', name: 'Multi Line 1', unit: 'cái', quantity: 10, price: 10000, total: 100000 },
        { id: 'multi-line-2', index: 2, productId: '', name: 'Multi Line 2', unit: 'cái', quantity: 5, price: 20000, total: 100000 }
      ],
      receivedAmount: 200000,
      paidAmount: 200000
    });
    store.completeDocument(sale.id);

    const ret1 = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });
    store.updateDocument(ret1.id, {
      items: [
        { ...ret1.items[0], quantity: 4, price: 10000, total: 40000 },
        { ...ret1.items[1], quantity: 2, price: 20000, total: 40000 }
      ]
    });
    store.completeDocument(ret1.id);

    const ret2 = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });
    expect(ret2.items[0].originQuantity).toBe(6);
    expect(ret2.items[1].originQuantity).toBe(3);

    store.updateDocument(ret2.id, {
      items: [
        { ...ret2.items[0], quantity: 6, price: 10000, total: 60000 },
        { ...ret2.items[1], quantity: 3, price: 20000, total: 60000 }
      ]
    });
    store.completeDocument(ret2.id);

    const ret3 = store.createDocument({ kind: 'return', referenceDocumentId: sale.id });
    expect(ret3.items[0].originQuantity).toBe(0);
    expect(ret3.items[1].originQuantity).toBe(0);

    expect(() => {
      store.updateDocument(ret3.id, {
        items: [
          { ...ret3.items[0], quantity: 1, price: 10000, total: 10000 },
          { ...ret3.items[1], quantity: 0, price: 20000, total: 0 }
        ]
      });
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');
  });
});