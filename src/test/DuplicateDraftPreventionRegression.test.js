import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { generateClientToken } from '../lib/api';

describe('Duplicate Draft Prevention Regression Tests (BUG B)', () => {
  const tempDirs = [];

  const createTestStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-draft-reg-'));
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

  describe('1. Backend Store Idempotency with clientToken', () => {
    it('replays identical document on duplicate Sales draft creation with same token', () => {
      const store = createTestStore();
      const initialCount = store.documents.size;
      const token = 'token-sales-doubleclick-1';

      const doc1 = store.createDocument({
        kind: 'sales',
        staff: 'Thu ngân 1',
        clientToken: token
      });
      expect(doc1.id).toBeDefined();

      const doc2 = store.createDocument({
        kind: 'sales',
        staff: 'Thu ngân 1',
        clientToken: token
      });

      expect(doc2.id).toBe(doc1.id);
      expect(doc2.code).toBe(doc1.code);

      // Verify exactly 1 new document was created (store.documents increased by only 1)
      expect(store.documents.size).toBe(initialCount + 1);
    });

    it('replays identical document on duplicate Return draft creation with same token and reference', () => {
      const store = createTestStore();
      // Create a valid completed sale invoice to serve as returnable reference
      const customer = store.createCustomer({ name: 'Khách Test Return', code: 'KH_RET_TEST' });
      const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(sale.id, {
        items: [
          {
            id: 'line-test-1',
            index: 1,
            productId: '',
            name: 'Mặt hàng kiểm tra trả',
            unit: 'cái',
            quantity: 2,
            price: 50000,
            total: 100000
          }
        ],
        receivedAmount: 100000,
        paidAmount: 100000
      });
      store.completeDocument(sale.id);

      const countBeforeReturn = store.documents.size;
      const token = 'token-return-doubleclick-1';

      const doc1 = store.createDocument({
        kind: 'return',
        referenceDocumentId: sale.id,
        staff: 'Thu ngân 1',
        clientToken: token
      });
      expect(doc1.id).toBeDefined();

      const doc2 = store.createDocument({
        kind: 'return',
        referenceDocumentId: sale.id,
        staff: 'Thu ngân 1',
        clientToken: token
      });

      expect(doc2.id).toBe(doc1.id);
      expect(doc2.referenceDocumentId).toBe(sale.id);

      // Verify exactly 1 return document was created
      expect(store.documents.size).toBe(countBeforeReturn + 1);
      const returnDocs = Array.from(store.documents.values()).filter((d) => d.kind === 'return');
      expect(returnDocs).toHaveLength(1);
    });

    it('replays identical document on duplicate Quick Return draft (no referenceDocumentId)', () => {
      const store = createTestStore();
      const initialCount = store.documents.size;
      const token = 'token-quick-return-1';

      const doc1 = store.createDocument({
        kind: 'return',
        staff: 'Thu ngân 1',
        clientToken: token
      });
      expect(doc1.id).toBeDefined();

      const doc2 = store.createDocument({
        kind: 'return',
        staff: 'Thu ngân 1',
        clientToken: token
      });

      expect(doc2.id).toBe(doc1.id);
      expect(store.documents.size).toBe(initialCount + 1);

      const returnDocs = Array.from(store.documents.values()).filter((d) => d.kind === 'return');
      expect(returnDocs).toHaveLength(1);
    });

    it('creates distinct documents when tokens differ (genuinely separate user actions)', () => {
      const store = createTestStore();
      const initialCount = store.documents.size;
      const token1 = 'token-user-action-1';
      const token2 = 'token-user-action-2';

      const doc1 = store.createDocument({ kind: 'sales', clientToken: token1 });
      const doc2 = store.createDocument({ kind: 'sales', clientToken: token2 });

      expect(doc1.id).not.toBe(doc2.id);
      expect(doc1.code).not.toBe(doc2.code);

      // Verify 2 new documents were created
      expect(store.documents.size).toBe(initialCount + 2);
    });

    it('throws IDEMPOTENCY_CONFLICT if same token is reused with incompatible payload', () => {
      const store = createTestStore();
      const token = 'token-conflict-check';

      store.createDocument({ kind: 'sales', clientToken: token });

      expect(() => {
        store.createDocument({ kind: 'return', clientToken: token });
      }).toThrow(/IDEMPOTENCY_CONFLICT/);
    });

    it('handles concurrent creation calls safely without sequence skips or double rows', async () => {
      const store = createTestStore();
      const initialCount = store.documents.size;
      const token = 'token-concurrent-race-1';

      const [res1, res2] = await Promise.all([
        Promise.resolve().then(() => store.createDocument({ kind: 'sales', clientToken: token })),
        Promise.resolve().then(() => store.createDocument({ kind: 'sales', clientToken: token }))
      ]);

      expect(res1.id).toBe(res2.id);
      expect(res1.code).toBe(res2.code);

      // Verify exactly 1 document added across concurrent calls
      expect(store.documents.size).toBe(initialCount + 1);
    });
  });

  describe('2. Client Token Generator & Action Identity Semantics', () => {
    it('generates non-empty, unique, correctly prefixed client tokens', () => {
      const token1 = generateClientToken('sales_tab');
      const token2 = generateClientToken('sales_tab');
      const returnToken = generateClientToken('return_inv_123');

      expect(token1).toMatch(/^sales_tab_\w+_\w+$/);
      expect(token2).toMatch(/^sales_tab_\w+_\w+$/);
      expect(returnToken).toMatch(/^return_inv_123_\w+_\w+$/);
      expect(token1).not.toBe(token2);
    });
  });
});
