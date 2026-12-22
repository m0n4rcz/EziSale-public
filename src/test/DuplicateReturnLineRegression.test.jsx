import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { updateLineQuantity } from '../lib/pos';

describe('Duplicate Return Line Regression Tests (Customer A LONG LONG THỚI & Product 4080)', () => {
  const tempDirs = [];

  const createTestStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-dup-return-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return new PosDocumentsStore({ runtimeFilePath: testDbPath });
  };

  afterEach(() => {
    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    });
  });

  const setupAlongInvoice = (store) => {
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    const line1Id = 'sales-571-1788837438741';
    const line2Id = 'sales-571-1788837438741-copy-1788838062269';

    store.updateDocument(sale.id, {
      items: [
        {
          id: line1Id,
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 11.52,
          price: 100000,
          total: 1152000
        },
        {
          id: line2Id,
          baseLineId: line1Id, // duplicateLineWithinSlot sets baseLineId to line 1 in sales
          index: 2,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 4224000,
      paidAmount: 4224000
    });
    const completedSale = store.completeDocument(sale.id);

    return { customer, product4080, sale: completedSale, line1Id, line2Id };
  };

  it('1 & 2. Generates independent return identities and quotas for duplicated product lines', () => {
    const store = createTestStore();
    const { sale, line1Id, line2Id } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    expect(draftItems).toHaveLength(2);

    const draftLine1 = draftItems.find((item) => item.id === line1Id);
    const draftLine2 = draftItems.find((item) => item.id === line2Id);

    expect(draftLine1).toBeDefined();
    expect(draftLine2).toBeDefined();

    // Each physical line must have its own baseLineId corresponding to its source line id
    expect(draftLine1.baseLineId).toBe(line1Id);
    expect(draftLine2.baseLineId).toBe(line2Id);

    // Origin quotas must be independent and match source line quantities
    expect(draftLine1.originQuantity).toBe(11.52);
    expect(draftLine2.originQuantity).toBe(30.72);
  });

  it('3. Allows entering a valid quantity on line 2 exceeding line 1 quota (e.g. 15 > 11.52) without over-limit error', () => {
    const store = createTestStore();
    const { sale, line1Id, line2Id, customer } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    // Update Line 2 with quantity 15 (which is > 11.52 but <= 30.72)
    const updated = store.updateDocument(retDoc.id, {
      items: [
        { ...draftItems[0], quantity: 0 },
        { ...draftItems[1], quantity: 15 }
      ]
    });

    expect(updated.items[1].quantity).toBe(15);
    expect(updated.items[1].total).toBe(1500000);
  });

  it('4. Rejects true over-limit on line 2 (e.g. 35 > 30.72) with RETURN_QUANTITY_EXCEEDS_ORIGIN', () => {
    const store = createTestStore();
    const { sale, line1Id, line2Id, customer } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    // In-memory updateLineQuantity check:
    expect(() => {
      updateLineQuantity(retDoc, line2Id, 35);
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');

    // Store updateDocument check:
    expect(() => {
      store.updateDocument(retDoc.id, {
        items: [
          { ...draftItems[0], quantity: 0 },
          { ...draftItems[1], quantity: 35 }
        ]
      });
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');
  });

  it('5. Quotas of line 1 and line 2 are fully independent and do not constrain each other', () => {
    const store = createTestStore();
    const { sale, line1Id, line2Id, customer } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    // Both lines can be returned up to their full respective capacities
    const updated = store.updateDocument(retDoc.id, {
      items: [
        { ...draftItems[0], quantity: 11.52 },
        { ...draftItems[1], quantity: 30.72 }
      ]
    });

    expect(updated.items[0].quantity).toBe(11.52);
    expect(updated.items[1].quantity).toBe(30.72);

    // Can complete cleanly
    const completed = store.completeDocument(retDoc.id);
    expect(completed.status).toBe('completed');
  });

  it('6 & 7. Backward compatibility: heals existing drafts that had collided baseLineId', () => {
    const store = createTestStore();
    const { sale, line1Id, line2Id, customer } = setupAlongInvoice(store);

    // Simulate an existing draft saved before the fix, where both lines had line1Id as baseLineId
    const bugDraft = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: [
        {
          id: line1Id,
          index: 1,
          code: 'SP000014',
          name: '4080',
          unit: 'thùng',
          quantity: 0,
          originQuantity: 11.52,
          baseLineId: line1Id,
          price: 100000,
          total: 0
        },
        {
          id: line2Id,
          index: 2,
          code: 'SP000014',
          name: '4080',
          unit: 'thùng',
          quantity: 0,
          originQuantity: 30.72,
          baseLineId: line1Id, // buggy collision!
          price: 100000,
          total: 0
        }
      ]
    });

    // When retrieved, normalizeReturnDraftLineIdentities automatically aligns line 2 to its own line2Id
    const loaded = store.getById(bugDraft.id);
    expect(loaded.items[1].baseLineId).toBe(line2Id);

    // Updating line 2 with 20 succeeds without colliding with line 1
    const updated = store.updateDocument(bugDraft.id, {
      items: [
        { ...loaded.items[0], quantity: 0 },
        { ...loaded.items[1], quantity: 20 }
      ]
    });
    expect(updated.items[1].quantity).toBe(20);
  });

  it('8. Draft validation allows intermediate editing states (e.g. all 0 quantity) during updateDocument', () => {
    const store = createTestStore();
    const { sale, customer } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    // Updating draft with all 0 quantity must succeed and not throw DOCUMENT_POSITIVE_QUANTITY_REQUIRED
    expect(() => {
      store.updateDocument(retDoc.id, {
        note: 'Đang chuẩn bị trả hàng',
        items: draftItems.map((it) => ({ ...it, quantity: 0 }))
      });
    }).not.toThrow();

    // But completing with all 0 quantity must fail
    expect(() => {
      store.completeDocument(retDoc.id);
    }).toThrow('DOCUMENT_VALIDATION_FAILED');
  });

  it('9 & 10. Decimal quantities (11.52 and 30.72) persist and round-trip accurately through store', () => {
    const store = createTestStore();
    const { sale, customer } = setupAlongInvoice(store);

    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    store.updateDocument(retDoc.id, {
      items: [
        { ...draftItems[0], quantity: 10.3 },
        { ...draftItems[1], quantity: 25.44 }
      ]
    });

    const reloaded = store.getById(retDoc.id);
    expect(reloaded.items[0].quantity).toBe(10.3);
    expect(reloaded.items[1].quantity).toBe(25.44);
  });

  it('11. Backend PATCH route returns stable error code RETURN_QUANTITY_EXCEEDS_ORIGIN and friendly message', async () => {
    const { createServer } = await import('node:http');
    const { once } = await import('node:events');
    const { createPosApiHandler } = await import('../server/routes/posApi.js');

    const store = createTestStore();
    const { sale, line2Id, customer } = setupAlongInvoice(store);
    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    const handler = createPosApiHandler(store);
    const server = createServer(async (req, res) => {
      await handler(req, res);
    });
    server.listen(0);
    await once(server, 'listening');
    const port = server.address().port;

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/pos/documents/${retDoc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedVersion: retDoc.version,
          items: [
            { ...draftItems[0], quantity: 0 },
            { ...draftItems[1], quantity: 40 } // over-limit > 30.72
          ]
        })
      });

      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toBe('RETURN_QUANTITY_EXCEEDS_ORIGIN');
      expect(data.message).toBe('Số lượng trả vượt quá số lượng còn được trả.');
      // Must NOT be the generic DOCUMENT_PATCH_FAILED error
      expect(data.error).not.toBe('DOCUMENT_PATCH_FAILED');
      expect(data.message).not.toBe('Không thể cập nhật chứng từ POS.');
    } finally {
      server.close();
    }
  });

  it('12. Completed sales invoice date edit still works as expected', () => {
    const store = createTestStore();
    const { sale } = setupAlongInvoice(store);

    expect(sale.status).toBe('completed');
    const updated = store.updateDocument(sale.id, {
      invoiceDate: '2026-05-10T08:00:00.000Z'
    });

    expect(updated.invoiceDate).toBe('2026-05-10T08:00:00.000Z');
    const reloaded = store.getById(sale.id);
    expect(reloaded.invoiceDate).toBe('2026-05-10T08:00:00.000Z');
  });

  it('13. Duplicate draft creation prevention with clientToken continues to work', () => {
    const store = createTestStore();
    const { sale, customer } = setupAlongInvoice(store);

    const doc1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      clientToken: 'token-along-return-1'
    });

    const doc2 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      clientToken: 'token-along-return-1'
    });

    expect(doc1.id).toBe(doc2.id);
  });

  it('14. updateLineQuantity respects exact decimal quota boundaries', () => {
    const store = createTestStore();
    const { sale, customer, line1Id } = setupAlongInvoice(store);
    const draftItems = store.getReturnDraftItems(sale.id);
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id,
      items: draftItems
    });

    // Exactly 11.52 on line 1 succeeds
    const exact = updateLineQuantity(retDoc, line1Id, 11.52);
    expect(exact.items[0].quantity).toBe(11.52);

    // 11.53 on line 1 exceeds quota and throws RETURN_QUANTITY_EXCEEDS_ORIGIN
    expect(() => {
      updateLineQuantity(retDoc, line1Id, 11.53);
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');
  });
});
