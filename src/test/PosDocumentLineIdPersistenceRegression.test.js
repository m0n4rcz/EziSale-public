import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildTestFoundationSnapshot } from './fixtures/foundationFixture.js';
import { saveRuntimeSnapshot } from '../server/store/runtimePersistence.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('PosDocumentLineIdPersistenceRegression', () => {
  let tempDir;
  let tempDbPath;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'ezisale-lineid-test-'));
    tempDbPath = join(tempDir, 'test-persistence.sqlite');
  });

  afterEach(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('Case A: Document with 2+ lines without line.id persists successfully in SQLite', () => {
    const baseSnapshot = buildTestFoundationSnapshot();
    const docWithNoLineIds = {
      id: 'DOC-CASE-A',
      code: 'HD-CASE-A',
      kind: 'sales',
      status: 'completed',
      customer: baseSnapshot.customers[0],
      paymentMethod: 'cash',
      paidAmount: 250000,
      discount: 0,
      fee: 0,
      createdAt: '2026-09-08T10:00:00.000Z',
      completedAt: '2026-09-08T10:00:00.000Z',
      items: [
        { productId: baseSnapshot.products[0].id, code: 'P1', name: 'Product 1', unit: 'Cái', quantity: 2, price: 50000, total: 100000 },
        { productId: baseSnapshot.products[1].id, code: 'P2', name: 'Product 2', unit: 'Cái', quantity: 1, price: 100000, total: 100000 },
        { productId: baseSnapshot.products[2].id, code: 'P3', name: 'Product 3', unit: 'Cái', quantity: 1, price: 50000, total: 50000 }
      ]
    };

    // Must not throw UNIQUE constraint failed: pos_document_lines.id
    expect(() => {
      saveRuntimeSnapshot(tempDbPath, {
        ...baseSnapshot,
        documents: [docWithNoLineIds]
      });
    }).not.toThrow();

    const db = new DatabaseSync(tempDbPath);
    try {
      const lines = db.prepare('SELECT id, document_id, product_id, quantity, price, total FROM pos_document_lines WHERE document_id = ? ORDER BY id').all('DOC-CASE-A');
      expect(lines.length).toBe(3);
      expect(lines.map((l) => l.id)).toEqual([
        'DOC-CASE-A:line-1',
        'DOC-CASE-A:line-2',
        'DOC-CASE-A:line-3'
      ]);
      expect(lines[0].price).toBe(50000);
      expect(lines[1].price).toBe(100000);
      expect(lines[2].price).toBe(50000);
    } finally {
      db.close();
    }
  });

  test('Case B: Re-persisting the same document does not create duplicate lines', () => {
    const baseSnapshot = buildTestFoundationSnapshot();
    const doc = {
      id: 'DOC-CASE-B',
      code: 'HD-CASE-B',
      kind: 'sales',
      status: 'completed',
      customer: baseSnapshot.customers[0],
      paymentMethod: 'cash',
      paidAmount: 200000,
      discount: 0,
      fee: 0,
      createdAt: '2026-09-08T10:00:00.000Z',
      completedAt: '2026-09-08T10:00:00.000Z',
      items: [
        { productId: baseSnapshot.products[0].id, code: 'P1', name: 'Product 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 },
        { productId: baseSnapshot.products[1].id, code: 'P2', name: 'Product 2', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }
      ]
    };

    const snapshot = {
      ...baseSnapshot,
      documents: [doc]
    };

    // First persist
    saveRuntimeSnapshot(tempDbPath, snapshot);

    // Second persist
    saveRuntimeSnapshot(tempDbPath, snapshot);

    // Third persist
    saveRuntimeSnapshot(tempDbPath, snapshot);

    const db = new DatabaseSync(tempDbPath);
    try {
      const count = db.prepare('SELECT count(*) as count FROM pos_document_lines WHERE document_id = ?').get('DOC-CASE-B');
      expect(count.count).toBe(2);

      const lines = db.prepare('SELECT id FROM pos_document_lines WHERE document_id = ? ORDER BY id').all('DOC-CASE-B');
      expect(lines.map((l) => l.id)).toEqual([
        'DOC-CASE-B:line-1',
        'DOC-CASE-B:line-2'
      ]);
    } finally {
      db.close();
    }
  });

  test('Case C: Document with existing line.id retains original line.id', () => {
    const baseSnapshot = buildTestFoundationSnapshot();
    const docWithFixedIds = {
      id: 'DOC-CASE-C',
      code: 'HD-CASE-C',
      kind: 'sales',
      status: 'completed',
      customer: baseSnapshot.customers[0],
      paymentMethod: 'cash',
      paidAmount: 180000,
      discount: 0,
      fee: 0,
      createdAt: '2026-09-08T10:00:00.000Z',
      completedAt: '2026-09-08T10:00:00.000Z',
      items: [
        { id: 'custom-sp1-unique', productId: baseSnapshot.products[0].id, code: 'P1', name: 'Product 1', unit: 'Cái', quantity: 1, price: 80000, total: 80000 },
        { id: 'custom-sp2-unique', productId: baseSnapshot.products[1].id, code: 'P2', name: 'Product 2', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }
      ]
    };

    saveRuntimeSnapshot(tempDbPath, {
      ...baseSnapshot,
      documents: [docWithFixedIds]
    });

    const db = new DatabaseSync(tempDbPath);
    try {
      const lines = db.prepare('SELECT id, payload_json FROM pos_document_lines WHERE document_id = ? ORDER BY id').all('DOC-CASE-C');
      expect(lines.length).toBe(2);
      expect(lines.map((l) => l.id)).toEqual([
        'DOC-CASE-C:custom-sp1-unique',
        'DOC-CASE-C:custom-sp2-unique'
      ]);

      const payload1 = JSON.parse(lines[0].payload_json);
      expect(payload1.id).toBe('custom-sp1-unique');

      const payload2 = JSON.parse(lines[1].payload_json);
      expect(payload2.id).toBe('custom-sp2-unique');
    } finally {
      db.close();
    }
  });

  test('Case D: Mixed: line with id and line without id persist cleanly', () => {
    const baseSnapshot = buildTestFoundationSnapshot();
    const docMixed = {
      id: 'DOC-CASE-D',
      code: 'HD-CASE-D',
      kind: 'sales',
      status: 'completed',
      customer: baseSnapshot.customers[0],
      paymentMethod: 'cash',
      paidAmount: 200000,
      discount: 0,
      fee: 0,
      createdAt: '2026-09-08T10:00:00.000Z',
      completedAt: '2026-09-08T10:00:00.000Z',
      items: [
        { id: 'explicit-item-alpha', productId: baseSnapshot.products[0].id, code: 'P1', name: 'Product 1', unit: 'Cái', quantity: 1, price: 100000, total: 100000 },
        { productId: baseSnapshot.products[1].id, code: 'P2', name: 'Product 2', unit: 'Cái', quantity: 1, price: 100000, total: 100000 }
      ]
    };

    saveRuntimeSnapshot(tempDbPath, {
      ...baseSnapshot,
      documents: [docMixed]
    });

    const db = new DatabaseSync(tempDbPath);
    try {
      const lines = db.prepare('SELECT id FROM pos_document_lines WHERE document_id = ? ORDER BY id').all('DOC-CASE-D');
      expect(lines.length).toBe(2);
      expect(lines.map((l) => l.id)).toEqual([
        'DOC-CASE-D:explicit-item-alpha',
        'DOC-CASE-D:line-2'
      ]);
    } finally {
      db.close();
    }
  });

  test('Case E: Multiple revisions/updates of a document produce no line ID collisions', () => {
    saveRuntimeSnapshot(tempDbPath, buildTestFoundationSnapshot());
    const store = new PosDocumentsStore({ runtimeFilePath: tempDbPath });
    const customer = store.getCustomers()[0];
    const products = store.getProducts();

    // Create initial draft and complete it with items lacking id
    const draft = store.createDocument({
      kind: 'sales',
      customerId: customer.id
    });

    store.updateDocument(draft.id, {
      paidAmount: 300000,
      receivedAmount: 300000,
      items: [
        { productId: products[0].id, code: products[0].code, name: products[0].name, quantity: 2, price: 50000 },
        { productId: products[1].id, code: products[1].code, name: products[1].name, quantity: 2, price: 100000 }
      ]
    });

    const invoice = store.completeDocument(draft.id);
    expect(invoice.id).toBeDefined();

    // First revision
    const rev1 = store.reviseDocument(invoice.id, {
      items: [
        { ...invoice.items[0], quantity: 3 },
        { ...invoice.items[1], quantity: 1 },
        { productId: products[2].id, code: products[2].code, name: products[2].name, quantity: 1, price: 70000 }
      ],
      paidAmount: 320000,
      receivedAmount: 320000
    });

    expect(rev1.id).toBeDefined();

    // Second revision
    const rev2 = store.reviseDocument(rev1.id, {
      items: [
        { ...rev1.items[0], quantity: 1 },
        { productId: products[3].id, code: products[3].code, name: products[3].name, quantity: 2, price: 40000 }
      ],
      paidAmount: 130000,
      receivedAmount: 130000
    });

    expect(rev2.id).toBeDefined();

    // Verify in SQLite database
    const db = new DatabaseSync(tempDbPath);
    try {
      const allLines = db.prepare('SELECT id, document_id FROM pos_document_lines').all();
      const uniqueIds = new Set(allLines.map((l) => l.id));
      expect(uniqueIds.size).toBe(allLines.length);

      const invLines = allLines.filter((l) => l.document_id === invoice.id);
      const rev1Lines = allLines.filter((l) => l.document_id === rev1.id);
      const rev2Lines = allLines.filter((l) => l.document_id === rev2.id);

      expect(invLines.length).toBe(2);
      expect(rev1Lines.length).toBe(3);
      expect(rev2Lines.length).toBe(2);
    } finally {
      db.close();
    }
  });

  test('Case F: Return document with multiple lines has no collision', () => {
    saveRuntimeSnapshot(tempDbPath, buildTestFoundationSnapshot());
    const store = new PosDocumentsStore({ runtimeFilePath: tempDbPath });
    const customer = store.getCustomers()[0];
    const products = store.getProducts();

    // Create sales invoice with 3 lines lacking explicit id
    const salesDraft = store.createDocument({
      kind: 'sales',
      customerId: customer.id
    });

    store.updateDocument(salesDraft.id, {
      paidAmount: 400000,
      receivedAmount: 400000,
      items: [
        { productId: products[0].id, code: products[0].code, name: products[0].name, quantity: 2, price: 50000 },
        { productId: products[1].id, code: products[1].code, name: products[1].name, quantity: 2, price: 100000 },
        { productId: products[2].id, code: products[2].code, name: products[2].name, quantity: 1, price: 100000 }
      ]
    });

    const invoice = store.completeDocument(salesDraft.id);
    expect(invoice.id).toBeDefined();

    // Create a return document from that invoice with 2 returned lines
    const returnDraft = store.createDocument({
      kind: 'return',
      referenceDocumentId: invoice.id,
      customerId: customer.id
    });

    store.updateDocument(returnDraft.id, {
      paidAmount: 150000,
      receivedAmount: 150000,
      items: [
        { ...invoice.items[0], quantity: 1, price: 50000 },
        { ...invoice.items[1], quantity: 1, price: 100000 }
      ]
    });

    const returnDoc = store.completeDocument(returnDraft.id);
    expect(returnDoc.id).toBeDefined();

    // Verify SQLite
    const db = new DatabaseSync(tempDbPath);
    try {
      const returnLines = db.prepare('SELECT id, document_id FROM pos_document_lines WHERE document_id = ?').all(returnDoc.id);
      expect(returnLines.length).toBe(2);
      const uniqueLineIds = new Set(returnLines.map((l) => l.id));
      expect(uniqueLineIds.size).toBe(2);

      const movements = db.prepare('SELECT id, document_id, kind FROM inventory_movements WHERE document_id = ?').all(returnDoc.id);
      expect(movements.length).toBe(2);
      const uniqueMovementIds = new Set(movements.map((m) => m.id));
      expect(uniqueMovementIds.size).toBe(2);
    } finally {
      db.close();
    }
  });
});
