import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deriveMaxDocumentSequence, PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });
});

function createTempStore(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-a002-e004-'));
  tempDirs.push(dir);
  const store = new PosDocumentsStore({
    runtimeFilePath: join(dir, 'pos-runtime.json'),
    ...options
  });
  return store;
}

function ensureProduct(store, price = 100000) {
  if (store.products.length > 0) {
    return store.products[0];
  }
  return store.createProduct({
    name: 'Sản phẩm mẫu',
    code: 'SP001',
    retailPrice: price,
    stockOnHand: 100
  });
}

describe('A002 — Document ID Sequence / Collision Safety', () => {
  it('Scenario 4 & 5: deriveMaxDocumentSequence correctly handles mixed IDs and ignores invalid IDs', () => {
    const docs = [
      { id: 'sales-010' },
      { id: 'return-020' },
      { id: 'draft-030' },
      { id: 'pay-099' },
      { id: 'sup-500' },
      { id: 'sales-invalid' },
      { id: 'draft-' },
      { id: 'unknown-001' },
      null,
      undefined,
      { id: 123 }
    ];

    expect(deriveMaxDocumentSequence(docs)).toBe(30);

    // Also supports Map and string lists
    const map = new Map();
    map.set('sales-005', { id: 'sales-005' });
    map.set('return-015', { id: 'return-015' });
    expect(deriveMaxDocumentSequence(map)).toBe(15);

    expect(deriveMaxDocumentSequence(['sales-001', 'return-042', 'other-999'])).toBe(42);
    expect(deriveMaxDocumentSequence([])).toBe(0);
  });

  it('Scenario 1: Hydrate snapshot with lower sequence derives max and next doc does not overwrite', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    store.hydrateFromSnapshot({
      sequence: 1,
      documents: [
        {
          id: 'sales-005',
          code: 'HD_TAM_005',
          kind: 'sales',
          status: 'completed',
          customer: guestCustomer,
          items: []
        }
      ]
    });

    expect(store.sequence).toBe(5);

    const newDoc = store.createDocument({ kind: 'sales' });
    expect(newDoc.id).toBe('sales-006');
    expect(newDoc.id).not.toBe('sales-002');
    expect(store.sequence).toBe(6);
  });

  it('Scenario 2: Collision safety on sales document skips existing IDs and does not overwrite', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    store.sequence = 9;
    store.documents.set('sales-010', {
      id: 'sales-010',
      code: 'HD_TAM_010',
      kind: 'sales',
      status: 'completed',
      customer: guestCustomer,
      items: [],
      preservedFlag: 'original-data-sales-10'
    });

    const newDoc = store.createDocument({ kind: 'sales' });
    expect(newDoc.id).toBe('sales-011');
    expect(store.sequence).toBe(11);

    // Assert existing document was not overwritten
    const existing = store.documents.get('sales-010');
    expect(existing).toBeDefined();
    expect(existing.preservedFlag).toBe('original-data-sales-10');
    expect(existing.status).toBe('completed');
  });

  it('Scenario 3: Collision safety on return document skips existing IDs and does not overwrite', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    store.sequence = 4;
    store.documents.set('return-005', {
      id: 'return-005',
      code: 'TH_TAM_005',
      kind: 'return',
      status: 'completed',
      customer: guestCustomer,
      items: [],
      preservedFlag: 'original-data-return-5'
    });

    const newDoc = store.createDocument({ kind: 'return' });
    expect(newDoc.id).toBe('return-006');
    expect(store.sequence).toBe(6);

    // Assert existing return doc was not overwritten
    const existing = store.documents.get('return-005');
    expect(existing).toBeDefined();
    expect(existing.preservedFlag).toBe('original-data-return-5');
    expect(existing.status).toBe('completed');
  });

  it('Scenario 6: Existing snapshot sequence greater than derived max remains unchanged', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    store.hydrateFromSnapshot({
      sequence: 100,
      documents: [
        {
          id: 'sales-030',
          code: 'HD_TAM_030',
          kind: 'sales',
          status: 'completed',
          customer: guestCustomer,
          items: []
        }
      ]
    });

    expect(store.sequence).toBe(100);
  });

  it('Scenario 7: Existing snapshot sequence lower than derived max becomes >= max', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    store.hydrateFromSnapshot({
      sequence: 10,
      documents: [
        {
          id: 'sales-030',
          code: 'HD_TAM_030',
          kind: 'sales',
          status: 'completed',
          customer: guestCustomer,
          items: []
        }
      ]
    });

    expect(store.sequence).toBe(30);
  });

  it('Scenario 8: Document identity preserved across hydration', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');

    const originalDoc = {
      id: 'sales-042',
      code: 'HD_TAM_042',
      kind: 'sales',
      status: 'completed',
      customer: guestCustomer,
      items: [],
      customTag: 'preserved-42'
    };

    store.hydrateFromSnapshot({
      sequence: 42,
      documents: [originalDoc]
    });

    const loaded = store.documents.get('sales-042');
    expect(loaded).toBeDefined();
    expect(loaded.id).toBe('sales-042');
    expect(loaded.code === 'HD_TAM_042' || loaded.code === 'HD0042' || loaded.originalCode === 'HD_TAM_042').toBe(true);
    expect(loaded.customTag).toBe('preserved-42');
  });

  it('reviseDocument also respects collision safety', () => {
    const store = createTempStore();
    const guestCustomer = store.getCustomerById('guest-new');
    const product = ensureProduct(store, 100000);

    // Create an initial document with a valid line item
    const original = store.createDocument({ kind: 'sales' });
    const originalId = original.id;
    store.updateDocument(originalId, {
      items: [
        {
          id: 'item-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 100000
        }
      ],
      paidAmount: 100000,
      receivedAmount: 100000
    });

    // Simulate an existing revision with next sequence
    const nextSeq = store.sequence + 1;
    const existingRevId = `${originalId}-rev-${String(nextSeq).padStart(3, '0')}`;
    store.documents.set(existingRevId, {
      id: existingRevId,
      code: 'REVISED-COLLISION-BLOCKER',
      kind: 'sales',
      status: 'completed',
      customer: guestCustomer,
      items: [],
      revisionOfId: originalId
    });

    // Complete the original document so it can be revised
    store.completeDocument(originalId);

    // Revise original document
    const revised = store.reviseDocument(originalId, { note: 'Revised note' });
    expect(revised.id).not.toBe(existingRevId);
    expect(store.documents.has(existingRevId)).toBe(true);
    expect(store.documents.get(existingRevId).code).toBe('REVISED-COLLISION-BLOCKER');
  });
});

describe('E004 — Preserve Embedded Customer Debt When Updating Customer', () => {
  it('Scenario 1, 2, 3, 4: customer with 500,000 debt keeps debt when updated via updateCustomer', () => {
    const store = createTempStore();
    const product = ensureProduct(store, 500000);

    // 1. Create a customer
    const customer = store.createCustomer({
      name: 'Nguyen Van Debt',
      phone: '0901234567',
      address: '123 Test Street'
    });

    // Create 500,000 VND debt by completing a sales invoice of 500,000 with 0 paid
    const salesDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'line-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 500000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });
    store.completeDocument(salesDoc.id);

    // Verify customer's hydrated debt is 500,000
    const customerWithDebt = store.getCustomerById(customer.id);
    expect(customerWithDebt.debt).toBe(500000);

    // 2. Create draft document assigned to this customer
    const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
    expect(draft.customer.debt).toBe(500000);

    // 3. Update customer details (e.g. phone)
    const updateResult = store.updateCustomer(customer.id, {
      phone: '0987654321',
      address: '456 Updated Street'
    });

    // 4. Assert:
    // - Customer phone and address updated
    expect(updateResult.phone).toBe('0987654321');
    expect(updateResult.address).toBe('456 Updated Street');
    expect(updateResult.debt).toBe(500000);

    // - Raw customer record in store.customers has updated fields
    const rawCustomer = store.customers.find((c) => c.id === customer.id);
    expect(rawCustomer.phone).toBe('0987654321');
    expect(rawCustomer.address).toBe('456 Updated Street');

    // - Embedded document customer in store.documents has updated metadata AND preserves 500,000 debt
    const rawDocInStore = store.documents.get(draft.id);
    expect(rawDocInStore.customer.phone).toBe('0987654321');
    expect(rawDocInStore.customer.address).toBe('456 Updated Street');
    expect(rawDocInStore.customer.debt).toBe(500000); // MUST NOT BE 0

    // - getById also returns 500,000 debt
    const fetchedDraft = store.getById(draft.id);
    expect(fetchedDraft.customer.debt).toBe(500000);
  });

  it('Scenario 5: customer with 0 debt remains 0 after updateCustomer', () => {
    const store = createTempStore();
    const customer = store.createCustomer({
      name: 'Zero Debt Customer',
      phone: '0911000000'
    });

    const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
    expect(draft.customer.debt).toBe(0);

    store.updateCustomer(customer.id, { note: 'VIP customer' });

    const rawDoc = store.documents.get(draft.id);
    expect(rawDoc.customer.note).toBe('VIP customer');
    expect(rawDoc.customer.debt).toBe(0);
  });

  it('Scenario 7: multiple draft documents for the same customer all preserve accurate debt', () => {
    const store = createTempStore();
    const product = ensureProduct(store, 300000);
    const customer = store.createCustomer({
      name: 'Multi Draft Customer',
      phone: '0922000000'
    });

    // Create 300,000 debt
    const salesDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'item-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 300000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });
    store.completeDocument(salesDoc.id);

    // Create 3 draft documents
    const draft1 = store.createDocument({ kind: 'sales', customerId: customer.id });
    const draft2 = store.createDocument({ kind: 'sales', customerId: customer.id });
    const draft3 = store.createDocument({ kind: 'sales', customerId: customer.id });

    // Update customer
    store.updateCustomer(customer.id, { phone: '0999888777' });

    // All embedded customer objects must have updated phone and preserved debt
    for (const draftId of [draft1.id, draft2.id, draft3.id]) {
      const doc = store.documents.get(draftId);
      expect(doc.customer.phone).toBe('0999888777');
      expect(doc.customer.debt).toBe(300000);
    }
  });

  it('Scenario 8: completed document preserves historical financial data when customer is updated', () => {
    const store = createTempStore();
    const product = ensureProduct(store, 200000);
    const customer = store.createCustomer({
      name: 'Historical Customer',
      phone: '0933000000'
    });

    // Create and complete invoice with total = 200,000, paid = 150,000
    const salesDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'item-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 200000
        }
      ],
      paidAmount: 150000,
      receivedAmount: 150000
    });
    const completed = store.completeDocument(salesDoc.id);

    // Verify original completed document values
    expect(completed.paidAmount).toBe(150000);
    expect(completed.customer.debt).toBe(50000);

    // Update customer metadata
    store.updateCustomer(customer.id, { name: 'Historical Customer Renamed', phone: '0933999999' });

    // Check completed document in store
    const completedDoc = store.documents.get(completed.id);
    expect(completedDoc.customer.name).toBe('Historical Customer Renamed');
    expect(completedDoc.customer.phone).toBe('0933999999');
    expect(completedDoc.customer.debt).toBe(50000);
    expect(completedDoc.paidAmount).toBe(150000);
    expect(completedDoc.status).toBe('completed');
  });

  it('Scenario 9: return document embedded customer debt is preserved accurately', () => {
    const store = createTempStore();
    const product = ensureProduct(store, 200000);
    const customer = store.createCustomer({
      name: 'Return Customer',
      phone: '0944000000'
    });

    // Complete original sales document for 400,000 (unpaid, debt = 400,000)
    const salesDoc = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'item-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 2,
          price: 200000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });
    store.completeDocument(salesDoc.id);

    // Create return draft referencing the sales document
    const returnDraft = store.createDocument({
      kind: 'return',
      referenceDocumentId: salesDoc.id,
      customerId: customer.id
    });
    expect(returnDraft.customer.debt).toBe(400000);

    // Update customer
    store.updateCustomer(customer.id, { phone: '0944111222' });

    const rawReturnDoc = store.documents.get(returnDraft.id);
    expect(rawReturnDoc.customer.phone).toBe('0944111222');
    expect(rawReturnDoc.customer.debt).toBe(400000);
  });
});
