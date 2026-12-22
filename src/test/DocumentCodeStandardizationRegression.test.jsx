import { describe, it, expect } from 'vitest';
// @ts-ignore
import {
  getDocumentPrefix,
  formatOfficialDocumentCode,
  formatDraftDocumentCode,
  isTemporaryCode,
  formatAdjustedDocumentCode,
  normalizeLegacyCode,
  deriveMaxOfficialSequence,
  promoteToOfficialCode,
  migrateLegacyDocumentCodes
} from '../server/store/documentCode.js';
// @ts-ignore
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('Document Code Standardization Engine (Phương án 1)', () => {
  describe('1. Prefix & Formatter Unit Tests', () => {
    it('1.1. Resolves correct prefixes for all document kinds', () => {
      expect(getDocumentPrefix('sales')).toBe('HD');
      expect(getDocumentPrefix('return')).toBe('TH');
      expect(getDocumentPrefix('purchase_return')).toBe('TH');
      expect(getDocumentPrefix('order')).toBe('DH');
      expect(getDocumentPrefix('purchase')).toBe('PN');
      expect(getDocumentPrefix('unknown')).toBe('HD');
    });

    it('1.2. Formats official document codes as 4-digit padded (6 chars total)', () => {
      expect(formatOfficialDocumentCode('sales', 1)).toBe('HD0001');
      expect(formatOfficialDocumentCode('sales', 42)).toBe('HD0042');
      expect(formatOfficialDocumentCode('sales', 625)).toBe('HD0625');
      expect(formatOfficialDocumentCode('sales', 9999)).toBe('HD9999');
      expect(formatOfficialDocumentCode('sales', 10000)).toBe('HD10000');

      expect(formatOfficialDocumentCode('return', 1)).toBe('TH0001');
      expect(formatOfficialDocumentCode('return', 16)).toBe('TH0016');
      expect(formatOfficialDocumentCode('order', 5)).toBe('DH0005');
      expect(formatOfficialDocumentCode('purchase', 12)).toBe('PN0012');
    });

    it('1.3. Formats draft document codes as TAM01, TAM02...', () => {
      expect(formatDraftDocumentCode(1)).toBe('TAM01');
      expect(formatDraftDocumentCode(9)).toBe('TAM09');
      expect(formatDraftDocumentCode(10)).toBe('TAM10');
    });

    it('1.4. Accurately identifies temporary/draft codes vs official codes', () => {
      expect(isTemporaryCode('HD_TAM_001')).toBe(true);
      expect(isTemporaryCode('TH_TAM_005')).toBe(true);
      expect(isTemporaryCode('TAM01')).toBe(true);
      expect(isTemporaryCode('DRAFT-01')).toBe(true);
      expect(isTemporaryCode('TEMP-1')).toBe(true);
      expect(isTemporaryCode('')).toBe(true);
      expect(isTemporaryCode(null)).toBe(true);
      expect(isTemporaryCode(undefined)).toBe(true);

      expect(isTemporaryCode('HD0001')).toBe(false);
      expect(isTemporaryCode('HD0625')).toBe(false);
      expect(isTemporaryCode('TH0001')).toBe(false);
      expect(isTemporaryCode('HD0001.1')).toBe(false);
      expect(isTemporaryCode('INV-20260428154414')).toBe(false);
    });

    it('1.5. Promotes temporary codes to official codes without altering already official codes', () => {
      expect(promoteToOfficialCode({ kind: 'sales', code: 'TAM01' }, 1)).toBe('HD0001');
      expect(promoteToOfficialCode({ kind: 'sales', code: 'HD_TAM_001' }, 5)).toBe('HD0005');
      expect(promoteToOfficialCode({ kind: 'return', code: 'TH_TAM_002' }, 2)).toBe('TH0002');
      expect(promoteToOfficialCode({ kind: 'sales', code: 'HD0042' }, 99)).toBe('HD0042'); // Preserves already official
      expect(promoteToOfficialCode({ kind: 'sales', code: 'HD0042.1' }, 99)).toBe('HD0042.1'); // Preserves revision
    });
  });

  describe('2. Revision Code Formatting (No Stacking)', () => {
    it('2.1. Formats clean decimal revisions: HD0001.1, HD0001.2, HD0001.3', () => {
      expect(formatAdjustedDocumentCode('HD0001', 1, 'sales')).toBe('HD0001.1');
      expect(formatAdjustedDocumentCode('HD0001.1', 2, 'sales')).toBe('HD0001.2');
      expect(formatAdjustedDocumentCode('HD0001.2', 3, 'sales')).toBe('HD0001.3');
    });

    it('2.2. Completely strips legacy -DC chains: HD_TAM_571-DC1-DC2-DC3-DC4 -> HD0571.5', () => {
      const stackedLegacy = 'HD_TAM_571-DC1-DC2-DC3-DC4';
      const cleanRevision = formatAdjustedDocumentCode(stackedLegacy, 5, 'sales');
      expect(cleanRevision).toBe('HD0571.5');
      expect(cleanRevision).not.toContain('-DC');
    });

    it('2.3. Formats return document revisions: TH0001.1, TH0001.2', () => {
      expect(formatAdjustedDocumentCode('TH0001', 1, 'return')).toBe('TH0001.1');
      expect(formatAdjustedDocumentCode('TH0001.1', 2, 'return')).toBe('TH0001.2');
    });
  });

  describe('3. Legacy Normalization & Database Migration', () => {
    it('3.1. Normalizes legacy document codes while saving originalCode', () => {
      const res1 = normalizeLegacyCode('HD_TAM_609', 'sales', 609, 'completed');
      expect(res1.code).toBe('HD0609');
      expect(res1.originalCode).toBe('HD_TAM_609');

      const res2 = normalizeLegacyCode('TH_TAM_005', 'return', 5, 'completed');
      expect(res2.code).toBe('TH0005');
      expect(res2.originalCode).toBe('TH_TAM_005');

      const res3 = normalizeLegacyCode('INV-20260428154414', 'sales', 1, 'completed');
      expect(res3.code).toBe('HD0001');
      expect(res3.originalCode).toBe('INV-20260428154414');
    });

    it('3.2. migrateLegacyDocumentCodes migrates an entire snapshot without duplicate codes', () => {
      const mockSnapshot = {
        documents: [
          { id: 'sales-1', code: 'INV-20260428154414', kind: 'sales', status: 'completed', createdAt: '2026-04-28T10:00:00Z' },
          { id: 'sales-2', code: 'HD_TAM_002', kind: 'sales', status: 'completed', createdAt: '2026-05-01T10:00:00Z' },
          { id: 'sales-2-rev-1', code: 'HD_TAM_002-DC1', kind: 'sales', status: 'completed', revisionOfId: 'sales-2', createdAt: '2026-05-02T10:00:00Z' },
          { id: 'return-1', code: 'RT-20260505120000', kind: 'return', status: 'completed', referenceDocumentId: 'sales-1', createdAt: '2026-05-05T10:00:00Z' },
          { id: 'draft-1', code: 'TAM01', kind: 'sales', status: 'draft', createdAt: '2026-05-06T10:00:00Z' }
        ],
        returnableInvoices: [
          { id: 'sales-1', code: 'INV-20260428154414' }
        ],
        customerDebtEntries: [
          { documentId: 'sales-1', documentCode: 'INV-20260428154414', amount: 500000 }
        ]
      };

      const result = migrateLegacyDocumentCodes(mockSnapshot);
      expect(result.migratedCount).toBeGreaterThan(0);

      const doc1 = mockSnapshot.documents.find((d) => d.id === 'sales-1');
      expect(doc1?.code).toBe('HD0001');
      expect(doc1?.originalCode).toBe('INV-20260428154414');

      const doc2 = mockSnapshot.documents.find((d) => d.id === 'sales-2');
      expect(doc2?.code).toBe('HD0002');

      const doc2Rev = mockSnapshot.documents.find((d) => d.id === 'sales-2-rev-1');
      expect(doc2Rev?.code).toBe('HD0002.1');

      const ret1 = mockSnapshot.documents.find((d) => d.id === 'return-1');
      expect(ret1?.code).toBe('TH0001');
      expect(ret1?.referenceDocumentCode).toBe('HD0001');

      // Debt entry synchronized
      expect(mockSnapshot.customerDebtEntries[0].documentCode).toBe('HD0001');
      // Returnable invoices synchronized
      expect(mockSnapshot.returnableInvoices[0].code).toBe('HD0001');
    });
  });

  describe('4. Full Lifecycle in PosDocumentsStore', () => {
    it('4.1. Creating a draft assigns TAMxx, completing promotes to HD0001, revising produces HD0001.1 and HD0001.2', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      const customer = store.createCustomer({ code: `KH-LIFECYCLE-${Date.now()}-${Math.random()}`, name: 'Khách Test Mã' });
      const product = store.createProduct({ code: `SP-LIFECYCLE-${Date.now()}-${Math.random()}`, name: 'Sản phẩm Test', basePrice: 100000 });

      // 1. Create draft
      const draft = store.createDocument({
        kind: 'sales',
        customerId: customer.id
      });
      expect(draft.status).toBe('draft');
      expect(draft.code).toMatch(/^TAM\d+$/);

      // 2. Add item & complete document
      store.updateDocument(draft.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 100000, total: 200000 }],
        paidAmount: 200000,
        receivedAmount: 200000
      });

      const completed = store.completeDocument(draft.id);
      expect(completed.status).toBe('completed');
      expect(completed.code).toMatch(/^HD\d{4}$/); // Standard 6-char official code!
      expect(completed.code).not.toContain('TAM');
      expect(completed.originalCode).toBe(draft.code);

      // 3. First revision
      const rev1 = store.reviseDocument(completed.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 100000, total: 300000 }],
        paidAmount: 300000,
        receivedAmount: 300000
      });
      expect(rev1.code).toBe(`${completed.code}.1`);
      expect(rev1.originalCode).toBe(completed.code);

      // 4. Second revision
      const rev2 = store.reviseDocument(rev1.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 4, price: 100000, total: 400000 }],
        paidAmount: 400000,
        receivedAmount: 400000
      });
      expect(rev2.code).toBe(`${completed.code}.2`); // NOT .1.2 or -DC1-DC2!
    });

    it('4.2. Return document completes with TH0001 and revises with TH0001.1', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      const customer = store.createCustomer({ code: `KH-RET-LIFECYCLE-${Date.now()}-${Math.random()}`, name: 'Khách Trả Hàng' });
      const product = store.createProduct({ code: `SP-RET-LIFECYCLE-${Date.now()}-${Math.random()}`, name: 'Sản phẩm Trả', basePrice: 50000 });

      // Create & complete sale first
      const saleDraft = store.createDocument({ kind: 'sales', customerId: customer.id });
      store.updateDocument(saleDraft.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 5, price: 50000, total: 250000 }],
        paidAmount: 250000,
        receivedAmount: 250000
      });
      const saleInvoice = store.completeDocument(saleDraft.id);

      // Create return draft
      const returnDraft = store.createDocument({
        kind: 'return',
        referenceDocumentId: saleInvoice.id,
        customerId: customer.id
      });
      expect(returnDraft.status).toBe('draft');

      store.updateDocument(returnDraft.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 2, price: 50000, total: 100000 }],
        refundAmount: 100000
      });

      const returnCompleted = store.completeDocument(returnDraft.id);
      expect(returnCompleted.status).toBe('completed');
      expect(returnCompleted.code).toMatch(/^TH\d{4}$/); // Standard TH0001!

      // Revise return document
      const returnRev = store.reviseDocument(returnCompleted.id, {
        items: [{ productId: product.id, code: product.code, name: product.name, unit: 'cái', quantity: 3, price: 50000, total: 150000 }],
        refundAmount: 150000
      });
      expect(returnRev.code).toBe(`${returnCompleted.code}.1`);
    });
  });

  describe('5. Legacy 6-digit Standardization & Collision Resolution', () => {
    it('5.1. Normalizes 6-digit sales (HD000008 -> HD0008) and avoids collision by filling vacant slots', () => {
      const mockSnapshot = {
        documents: [
          { id: 'legacy-1', code: 'HD000001', kind: 'sales', status: 'cancelled', createdAt: '2026-04-15T10:00:00Z' },
          { id: 'legacy-2', code: 'HD000002', kind: 'sales', status: 'completed', createdAt: '2026-04-15T11:00:00Z' },
          { id: 'legacy-5', code: 'HD000005', kind: 'sales', status: 'completed', createdAt: '2026-04-16T10:00:00Z' },
          { id: 'legacy-8', code: 'HD000008', kind: 'sales', status: 'completed', createdAt: '2026-04-16T14:00:00Z' },
          { id: 'legacy-9', code: 'HD000009', kind: 'sales', status: 'completed', createdAt: '2026-04-16T15:00:00Z' },
          { id: 'legacy-12', code: 'HD000012', kind: 'sales', status: 'completed', createdAt: '2026-04-17T10:00:00Z' },
          { id: 'legacy-13', code: 'HD000013', kind: 'sales', status: 'completed', createdAt: '2026-04-17T11:00:00Z' },
          { id: 'official-11', code: 'HD0011', kind: 'sales', status: 'completed', createdAt: '2026-04-18T10:00:00Z' },
          { id: 'official-12', code: 'HD0012', kind: 'sales', status: 'completed', createdAt: '2026-04-18T11:00:00Z' },
          { id: 'official-13', code: 'HD0013', kind: 'sales', status: 'completed', createdAt: '2026-04-18T12:00:00Z' },
        ],
        customerDebtEntries: [
          { documentId: 'legacy-8', documentCode: 'HD000008', amount: 371426640 },
          { documentId: 'official-12', documentCode: 'HD0012', amount: 500000 }
        ]
      };

      const result = migrateLegacyDocumentCodes(mockSnapshot);
      expect(result.migratedCount).toBe(7);

      expect(mockSnapshot.documents.find(d => d.id === 'legacy-1')?.code).toBe('HD0001');
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-2')?.code).toBe('HD0002');
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-5')?.code).toBe('HD0005');
      // ĐỀN THỜ PHẬT MẪU BẾN TRE:
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-8')?.code).toBe('HD0008');
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-9')?.code).toBe('HD0009');
      // Fills vacant slots #3 and #4 to avoid collision with HD0012/HD0013:
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-12')?.code).toBe('HD0003');
      expect(mockSnapshot.documents.find(d => d.id === 'legacy-13')?.code).toBe('HD0004');
      // Existing valid 4-digit codes must remain untouched:
      expect(mockSnapshot.documents.find(d => d.id === 'official-11')?.code).toBe('HD0011');
      expect(mockSnapshot.documents.find(d => d.id === 'official-12')?.code).toBe('HD0012');
      expect(mockSnapshot.documents.find(d => d.id === 'official-13')?.code).toBe('HD0013');

      // Debt entry synchronized
      expect(mockSnapshot.customerDebtEntries[0].documentCode).toBe('HD0008');
      expect(mockSnapshot.customerDebtEntries[1].documentCode).toBe('HD0012');
    });

    it('5.2. Standardizes purchase documents, purchase returns, and orders', () => {
      const mockSnapshot = {
        purchaseDocuments: [
          { id: 'pn-000002', code: 'PN000002', status: 'completed' },
          { id: 'pn-000010', code: 'PN000010', status: 'completed' }
        ],
        purchaseReturnOrders: [
          { id: 'prn-000001', code: 'THN000001', purchaseDocumentId: 'pn-000002', status: 'completed' }
        ],
        businessOrders: [
          { id: 'order-000004', code: 'DH000004', status: 'cancelled' },
          { id: 'qtn-1', code: 'QTN-20260417163321', status: 'completed' }
        ],
        supplierDebtEntries: [
          { documentId: 'pn-000002', documentCode: 'PN000002', amount: 35800000 },
          { documentId: 'prn-000001', documentCode: 'THN000001', amount: 1450000 }
        ]
      };

      const result = migrateLegacyDocumentCodes(mockSnapshot);
      expect(result.migratedCount).toBe(5);

      expect(mockSnapshot.purchaseDocuments[0].code).toBe('PN0002');
      expect(mockSnapshot.purchaseDocuments[1].code).toBe('PN0010');
      expect(mockSnapshot.purchaseReturnOrders[0].code).toBe('THN0001');
      expect(mockSnapshot.purchaseReturnOrders[0].purchaseDocumentCode).toBe('PN0002');
      expect(mockSnapshot.businessOrders[0].code).toBe('DH0004');
      expect(mockSnapshot.businessOrders[1].code).toBe('DH0001');

      expect(mockSnapshot.supplierDebtEntries[0].documentCode).toBe('PN0002');
      expect(mockSnapshot.supplierDebtEntries[1].documentCode).toBe('THN0001');
    });
  });
});
