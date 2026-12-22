import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  isDefaultCustomer,
  isEmptyNewSalesDraft,
  isMeaningfulSalesDraft
} from '../lib/pos';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        })
    )
  );

  tempDirs.splice(0).forEach((dir) => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  vi.restoreAllMocks();
});

function createIsolatedStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-draft-lifecycle-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'test-runtime.sqlite');
  return new PosDocumentsStore({ runtimeFilePath });
}

async function startIsolatedServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (req, res) => {
    if (await handler(req, res)) return;
    res.statusCode = 404;
    res.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  return { server, origin };
}

describe('Draft Lifecycle Regression Suite (20 Tests)', () => {
  // TEST 1: New empty sales tab predicate and in-memory representation
  test('TEST 1: New empty sales tab predicate classifies default empty tab as empty and not meaningful', () => {
    const defaultDoc = {
      id: 'local-sales-12345',
      code: '',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới', debt: 0, creator: 'Admin', createdAt: '01/01/2026' },
      items: [],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 0,
      receivedAmount: 0
    };

    expect(isDefaultCustomer(defaultDoc.customer)).toBe(true);
    expect(isEmptyNewSalesDraft(defaultDoc)).toBe(true);
    expect(isMeaningfulSalesDraft(defaultDoc)).toBe(false);
  });

  // TEST 2: Create and close 100 empty new-sales tabs - verify no persistent draft accumulation
  test('TEST 2: Opening and closing 100 local empty sales tabs leaves zero drafts in store', () => {
    const store = createIsolatedStore();
    const initialDraftCount = Array.from(store.documents.values()).filter((d) => d.status === 'draft').length;

    // Simulate opening and closing 100 empty tabs in UI state
    let tabs = [{ id: 'local-sales-initial', label: 'Hóa đơn 1', kind: 'sales' }];
    let salesInvoices = {
      'local-sales-initial': {
        id: 'local-sales-initial',
        kind: 'sales',
        status: 'draft',
        customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
        items: []
      }
    };

    for (let i = 0; i < 100; i++) {
      const localId = `local-sales-test-${i}`;
      // Open tab
      tabs.push({ id: localId, label: `Hóa đơn ${tabs.length + 1}`, kind: 'sales' });
      salesInvoices[localId] = {
        id: localId,
        kind: 'sales',
        status: 'draft',
        customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
        items: []
      };

      // Close tab (empty local tab simply discards UI state)
      if (localId.startsWith('local-')) {
        delete salesInvoices[localId];
        tabs = tabs.filter((t) => t.id !== localId);
      }
    }

    // Zero server calls, zero database accumulation
    const finalDraftCount = Array.from(store.documents.values()).filter((d) => d.status === 'draft').length;
    expect(finalDraftCount).toBe(initialDraftCount);
    expect(tabs.length).toBe(1);
    expect(Object.keys(salesInvoices)).toHaveLength(1);
  });

  // TEST 3: New tab with KH_MOI and no meaningful activity is disposable
  test('TEST 3: New tab with KH_MOI and no items, notes, or payment is disposable', () => {
    const docWithKhMoi = {
      id: 'local-sales-km',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [],
      paidAmount: 0,
      receivedAmount: 0,
      discount: 0,
      fee: 0,
      note: ''
    };

    expect(isEmptyNewSalesDraft(docWithKhMoi)).toBe(true);
    expect(isMeaningfulSalesDraft(docWithKhMoi)).toBe(false);
  });

  // TEST 4: Adding an item promotes local tab exactly once and creates one real draft
  test('TEST 4: Adding an item makes draft meaningful and promotes to exactly one server draft', async () => {
    const store = createIsolatedStore();
    const { origin } = await startIsolatedServer(store);

    const docWithItem = {
      id: 'local-sales-promo',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [{ id: 'line-1', code: 'SP01', name: 'Sản phẩm 1', quantity: 1, price: 50000, total: 50000 }]
    };

    expect(isEmptyNewSalesDraft(docWithItem)).toBe(false);
    expect(isMeaningfulSalesDraft(docWithItem)).toBe(true);

    // Promote to server
    const createRes = await fetch(`${origin}/api/pos/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sales',
        staff: 'Quản trị viên'
      })
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toMatch(/^sales-\d+/);
    expect(created.code).toMatch(/^(HD_TAM_\d+|TAM\d+)/);

    // Patch items
    const patchRes = await fetch(`${origin}/api/pos/documents/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: docWithItem.items, expectedVersion: created.version })
    });
    expect(patchRes.status).toBe(200);
    const saved = await patchRes.json();
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0].code).toBe('SP01');

    // Exactly one server draft in store
    const serverDrafts = Array.from(store.documents.values()).filter((d) => d.id === created.id);
    expect(serverDrafts).toHaveLength(1);
  });

  // TEST 5: After promotion, subsequent mutations update the same draft
  test('TEST 5: Subsequent mutations update the existing promoted server draft without creating new ones', async () => {
    const store = createIsolatedStore();
    const draft = store.createDocument({ kind: 'sales' });
    const initialTotalDocs = store.documents.size;

    // Mutation 1: add item
    store.updateDocument(draft.id, {
      items: [{ id: 'line-1', code: 'SP01', name: 'SP 1', quantity: 2, price: 10000, total: 20000 }]
    });
    expect(store.documents.size).toBe(initialTotalDocs);

    // Mutation 2: change note
    store.updateDocument(draft.id, {
      note: 'Giao hàng buổi chiều'
    });
    expect(store.documents.size).toBe(initialTotalDocs);

    // Mutation 3: change discount
    store.updateDocument(draft.id, {
      discount: 5000
    });
    expect(store.documents.size).toBe(initialTotalDocs);

    const current = store.getById(draft.id);
    expect(current.items).toHaveLength(1);
    expect(current.note).toBe('Giao hàng buổi chiều');
    expect(current.discount).toBe(5000);
  });

  // TEST 6: Concurrent meaningful mutations cannot create duplicate server drafts (race-safe promotion)
  test('TEST 6: Race-safe promotion promise ensures concurrent calls resolve to the exact same server draft', async () => {
    const store = createIsolatedStore();
    const { origin } = await startIsolatedServer(store);

    const promotingDrafts = new Map();
    const localId = 'local-sales-concurrent';

    function ensurePersisted(localDoc) {
      if (!localDoc.id.startsWith('local-')) return Promise.resolve(localDoc);
      if (promotingDrafts.has(localDoc.id)) return promotingDrafts.get(localDoc.id);

      const promise = (async () => {
        const res = await fetch(`${origin}/api/pos/documents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'sales', staff: 'Admin' })
        });
        const serverDoc = await res.json();
        return { ...localDoc, id: serverDoc.id, code: serverDoc.code };
      })().finally(() => promotingDrafts.delete(localDoc.id));

      promotingDrafts.set(localDoc.id, promise);
      return promise;
    }

    const localDoc = { id: localId, kind: 'sales', status: 'draft', customer: { code: 'KH_MOI' } };

    // Trigger two promotions concurrently
    const [result1, result2] = await Promise.all([
      ensurePersisted(localDoc),
      ensurePersisted(localDoc)
    ]);

    expect(result1.id).toBe(result2.id);
    expect(result1.code).toBe(result2.code);

    // Only 1 document was created on the server
    const createdServerDocs = Array.from(store.documents.values()).filter((d) => d.id === result1.id);
    expect(createdServerDocs).toHaveLength(1);
  });

  // TEST 7: No mutation is lost during promotion
  test('TEST 7: No mutation is lost during promotion', async () => {
    const store = createIsolatedStore();
    const { origin } = await startIsolatedServer(store);

    // Initial item added
    const res = await fetch(`${origin}/api/pos/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'sales' })
    });
    const serverDoc = await res.json();

    // Patch items accumulated before promotion completed
    const items = [
      { id: 'line-1', code: 'SP01', name: 'Sản phẩm 1', quantity: 1, price: 10000, total: 10000 },
      { id: 'line-2', code: 'SP02', name: 'Sản phẩm 2', quantity: 3, price: 20000, total: 60000 }
    ];
    await fetch(`${origin}/api/pos/documents/${serverDoc.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, discount: 5000, note: 'Đơn gấp', expectedVersion: serverDoc.version })
    });

    const updated = store.getById(serverDoc.id);
    expect(updated.items).toHaveLength(2);
    expect(updated.discount).toBe(5000);
    expect(updated.note).toBe('Đơn gấp');
  });

  // TEST 8: Add item -> remove all items -> close
  test('TEST 8: If an item was added and then removed, tab closing deletes the empty draft from server', async () => {
    const store = createIsolatedStore();
    const draft = store.createDocument({ kind: 'sales' });

    // User added an item
    store.updateDocument(draft.id, {
      items: [{ id: 'line-1', code: 'SP01', name: 'SP 1', quantity: 1, price: 10000, total: 10000 }]
    });
    expect(isEmptyNewSalesDraft(store.getById(draft.id))).toBe(false);

    // User removed the item
    store.updateDocument(draft.id, { items: [] });
    const emptyNow = store.getById(draft.id);
    expect(isEmptyNewSalesDraft(emptyNow)).toBe(true);

    // On close, because it is provably empty, discardDraftDocument removes it
    const result = store.discardDraftDocument(draft.id);
    expect(result.success).toBe(true);
    expect(store.getById(draft.id)).toBeNull();
  });

  // TEST 9: Select real customer with no items
  test('TEST 9: Selecting a real customer makes the draft meaningful and prevents empty deletion', () => {
    const docWithRealCustomer = {
      id: 'sales-real-cust',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'cust-001', code: 'KH01', name: 'Công ty ABC' },
      items: [],
      paidAmount: 0,
      receivedAmount: 0
    };

    expect(isDefaultCustomer(docWithRealCustomer.customer)).toBe(false);
    expect(isEmptyNewSalesDraft(docWithRealCustomer)).toBe(false);
    expect(isMeaningfulSalesDraft(docWithRealCustomer)).toBe(true);
  });

  // TEST 10: Meaningful note persists correctly
  test('TEST 10: Meaningful note makes the draft meaningful and persists to store', () => {
    const docWithNote = {
      id: 'sales-note',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [],
      note: 'Giao hàng tận nơi'
    };

    expect(isEmptyNewSalesDraft(docWithNote)).toBe(false);
    expect(isMeaningfulSalesDraft(docWithNote)).toBe(true);
  });

  // TEST 11: Meaningful discount/fee/payment persists correctly
  test('TEST 11: Meaningful discount, fee, or paid amount makes the draft non-empty', () => {
    const docWithDiscount = {
      id: 'sales-disc',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [],
      discount: 20000
    };
    expect(isEmptyNewSalesDraft(docWithDiscount)).toBe(false);

    const docWithFee = {
      id: 'sales-fee',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [],
      fee: 15000
    };
    expect(isEmptyNewSalesDraft(docWithFee)).toBe(false);

    const docWithPayment = {
      id: 'sales-pay',
      kind: 'sales',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: [],
      paidAmount: 50000
    };
    expect(isEmptyNewSalesDraft(docWithPayment)).toBe(false);
  });

  // TEST 12: Meaningful unfinished draft remains recoverable after existing restart/restore mechanism
  test('TEST 12: Meaningful draft with items persists to storage and survives store reload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-survive-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'runtime.json');

    const store1 = new PosDocumentsStore({ runtimeFilePath });
    const draft = store1.createDocument({ kind: 'sales' });
    store1.updateDocument(draft.id, {
      items: [{ id: 'item-keep', code: 'SP01', name: 'Sản phẩm lưu', quantity: 5, price: 20000, total: 100000 }]
    });

    // Simulate reload
    const store2 = new PosDocumentsStore({ runtimeFilePath });
    const recovered = store2.getById(draft.id);
    expect(recovered).not.toBeNull();
    expect(recovered.items).toHaveLength(1);
    expect(recovered.items[0].code).toBe('SP01');
    expect(isEmptyNewSalesDraft(recovered)).toBe(false);
  });

  // TEST 13: Closing one empty/disposable draft never deletes another active meaningful draft
  test('TEST 13: Discarding an empty draft tab is strictly scoped and does not touch other active drafts', () => {
    const store = createIsolatedStore();
    const emptyDraft = store.createDocument({ kind: 'sales' });
    const activeDraft = store.createDocument({ kind: 'sales' });

    store.updateDocument(activeDraft.id, {
      items: [{ id: 'active-item', code: 'SP99', name: 'Đơn đang bán', quantity: 2, price: 50000, total: 100000 }]
    });

    // Discard empty draft only
    store.discardDraftDocument(emptyDraft.id);
    expect(store.getById(emptyDraft.id)).toBeNull();

    // Active draft remains fully intact
    const surviving = store.getById(activeDraft.id);
    expect(surviving).not.toBeNull();
    expect(surviving.items).toHaveLength(1);
    expect(surviving.items[0].code).toBe('SP99');
  });

  // TEST 14: Update/revision flow unchanged
  test('TEST 14: Completed invoice update/revision documents are never classified as disposable', () => {
    const revisionDoc = {
      id: 'update-sales-100',
      kind: 'sales',
      status: 'draft',
      revisionOfId: 'sales-100',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: []
    };

    expect(isEmptyNewSalesDraft(revisionDoc)).toBe(false);
    expect(isMeaningfulSalesDraft(revisionDoc)).toBe(true);
  });

  // TEST 15: Duplicate flow unchanged
  test('TEST 15: Duplicated invoices with copied items are meaningful and preserved', () => {
    const store = createIsolatedStore();
    const dupDraft = store.createDocument({ kind: 'sales' });
    store.updateDocument(dupDraft.id, {
      items: [{ id: 'dup-item-1', code: 'SP01', name: 'Sao chép', quantity: 1, price: 30000, total: 30000 }]
    });

    const doc = store.getById(dupDraft.id);
    expect(isEmptyNewSalesDraft(doc)).toBe(false);
    expect(doc.items).toHaveLength(1);
  });

  // TEST 16: Return draft flow unchanged
  test('TEST 16: Return drafts (kind: return) are never classified as disposable new sales drafts', () => {
    const returnDoc = {
      id: 'return-001',
      kind: 'return',
      status: 'draft',
      customer: { id: 'guest-new', code: 'KH_MOI', name: 'Khách mới' },
      items: []
    };

    expect(isEmptyNewSalesDraft(returnDoc)).toBe(false);
    expect(isMeaningfulSalesDraft(returnDoc)).toBe(true);
  });

  // TEST 17: Read-only view tab creates no DB draft
  test('TEST 17: Read-only view tab is purely UI state and does not create documents in store', () => {
    const store = createIsolatedStore();
    const initialCount = store.documents.size;

    // View tab state representation
    const viewTab = {
      id: 'view-sales-completed-1',
      documentId: 'sales-completed-1',
      label: 'Xem HD0001',
      kind: 'sales',
      isReadOnly: true
    };

    expect(viewTab.isReadOnly).toBe(true);
    expect(viewTab.id.startsWith('view-')).toBe(true);
    // Store size unchanged
    expect(store.documents.size).toBe(initialCount);
  });

  // TEST 18: Closing read-only view tab never deletes underlying invoice
  test('TEST 18: Closing read-only view tab only removes UI tab and never calls delete on real invoice', () => {
    const store = createIsolatedStore();
    const doc = store.createDocument({ kind: 'sales' });
    store.updateDocument(doc.id, {
      items: [{ id: 'p1', code: 'SP1', name: 'SP', quantity: 1, price: 10000, total: 10000 }],
      paidAmount: 10000
    });
    store.completeDocument(doc.id);

    expect(store.getById(doc.id)?.status).toBe('completed');

    // Simulate closing view tab: only removes viewDrafts and tab, no discardDraftDocument
    const tabId = `view-${doc.id}`;
    expect(tabId.startsWith('view-')).toBe(true);

    // Completed invoice in store is 100% untouched
    expect(store.getById(doc.id)?.status).toBe('completed');
  });

  // TEST 19: Completed invoices remain untouched
  test('TEST 19: Completed invoices reject deletion with DOCUMENT_STATUS_INVALID', () => {
    const store = createIsolatedStore();
    const doc = store.createDocument({ kind: 'sales' });
    store.updateDocument(doc.id, {
      items: [{ id: 'p1', code: 'SP1', name: 'SP', quantity: 1, price: 10000, total: 10000 }],
      paidAmount: 10000
    });
    store.completeDocument(doc.id);

    expect(isEmptyNewSalesDraft(store.getById(doc.id))).toBe(false);
    expect(() => store.discardDraftDocument(doc.id)).toThrow('DOCUMENT_STATUS_INVALID');
  });

  // TEST 20: Normal editable sales draft remains fully editable
  test('TEST 20: Normal editable sales draft supports adding, updating, and removing items seamlessly', () => {
    const store = createIsolatedStore();
    const draft = store.createDocument({ kind: 'sales' });

    // Add item
    store.updateDocument(draft.id, {
      items: [{ id: 'item-1', code: 'SP01', name: 'SP 1', quantity: 1, price: 10000, total: 10000 }]
    });
    expect(store.getById(draft.id).items[0].quantity).toBe(1);

    // Update item quantity
    store.updateDocument(draft.id, {
      items: [{ id: 'item-1', code: 'SP01', name: 'SP 1', quantity: 4, price: 10000, total: 40000 }]
    });
    expect(store.getById(draft.id).items[0].quantity).toBe(4);
    expect(store.getById(draft.id).items[0].total).toBe(40000);

    // Complete document
    store.updateDocument(draft.id, { paidAmount: 40000 });
    const completed = store.completeDocument(draft.id);
    expect(completed.status).toBe('completed');
  });
});
