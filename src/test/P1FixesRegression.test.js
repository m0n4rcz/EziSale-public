import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, copyFileSync, statSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { openDatabase, loadRuntimeSnapshot } from '../server/store/runtimePersistence.js';

describe('P1 Fixes Regression Tests (FIX 1, FIX 2, FIX 3)', () => {
  const tempDirs = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-p1-test-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    const store = new PosDocumentsStore({ runtimeFilePath: testDbPath });
    const customer = store.createCustomer({ name: 'Khách Test Fixture', code: 'KH_TEST_FIX' });
    const product1 = store.createProduct({ name: 'Hàng Test Fixture 1', code: 'SP_TEST_FIX1', price: 100000, unit: 'Cái' });
    const product2 = store.createProduct({ name: 'Hàng Test Fixture 2', code: 'SP_TEST_FIX2', price: 120000, unit: 'Cái' });
    return {
      store,
      runtimeFilePath: testDbPath,
      tempDir,
      customer,
      product1,
      product2
    };
  };

  afterEach(() => {
    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch (_) {}
    });
  });

  describe('FIX 3: Read-Only Database Truly Read-Only (No immutable on live DB)', () => {
    it('clean DB without WAL: openDatabase with readOnly: true preserves main DB file SHA256 and blocks writes', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-clean-ro-'));
      tempDirs.push(tempDir);
      const cleanDbPath = join(tempDir, 'clean.sqlite');

      // Create a standard clean database with rollback journal (no WAL)
      const creator = new DatabaseSync(cleanDbPath);
      creator.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)');
      creator.exec("INSERT INTO items (id, name) VALUES (1, 'Item 1')");
      creator.close();

      const statBefore = statSync(cleanDbPath);
      const shaBefore = createHash('sha256').update(readFileSync(cleanDbPath)).digest('hex').toUpperCase();

      // Read using openDatabase with readOnly: true (no immutable on live path)
      const readOnlyDb = openDatabase(cleanDbPath, { readOnly: true });
      const row = readOnlyDb.prepare('SELECT count(*) as count FROM items').get();
      expect(row.count).toBe(1);

      // Verify writes are blocked on readOnly connection
      expect(() => {
        readOnlyDb.exec("INSERT INTO items (id, name) VALUES (2, 'Item 2')");
      }).toThrow();

      readOnlyDb.close();

      const statAfter = statSync(cleanDbPath);
      const shaAfter = createHash('sha256').update(readFileSync(cleanDbPath)).digest('hex').toUpperCase();

      expect(statAfter.size).toBe(statBefore.size);
      expect(shaAfter).toBe(shaBefore);
      expect(existsSync(cleanDbPath + '-wal')).toBe(false);
    });

    it('live WAL scenario: openDatabase with readOnly: true reads uncheckpointed committed data from WAL and preserves main DB SHA', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-live-wal-'));
      tempDirs.push(tempDir);
      const walDbPath = join(tempDir, 'live_wal.sqlite');

      // 1. Create DB in WAL mode and commit baseline
      const writer = new DatabaseSync(walDbPath);
      writer.exec('PRAGMA journal_mode = WAL');
      writer.exec('CREATE TABLE test_data (id INTEGER PRIMARY KEY, message TEXT)');
      writer.exec("INSERT INTO test_data (id, message) VALUES (1, 'Baseline')");
      writer.exec('PRAGMA wal_checkpoint(TRUNCATE)');

      const mainShaBefore = createHash('sha256').update(readFileSync(walDbPath)).digest('hex').toUpperCase();
      const mainStatBefore = statSync(walDbPath);

      // 2. Commit a transaction while keeping writer open (live WAL database scenario)
      writer.exec('BEGIN IMMEDIATE');
      writer.exec("INSERT INTO test_data (id, message) VALUES (2, 'Uncheckpointed In WAL')");
      writer.exec('COMMIT');

      const walFile = walDbPath + '-wal';
      expect(existsSync(walFile)).toBe(true);
      expect(statSync(walFile).size).toBeGreaterThan(0);

      // 3. Open with openDatabase in readOnly mode (NO immutable=1)
      const roDb = openDatabase(walDbPath, { readOnly: true });

      // 4. Assert read-only connection successfully reads the committed data in WAL!
      const rows = roDb.prepare('SELECT * FROM test_data ORDER BY id').all();
      expect(rows).toHaveLength(2);
      expect(rows[1].message).toBe('Uncheckpointed In WAL');

      // 5. Assert writes are blocked
      expect(() => {
        roDb.exec("INSERT INTO test_data (id, message) VALUES (3, 'Illegal')");
      }).toThrow();

      roDb.close();

      // 6. Assert main DB file SHA256 and size were NOT modified
      const mainShaAfter = createHash('sha256').update(readFileSync(walDbPath)).digest('hex').toUpperCase();
      const mainStatAfter = statSync(walDbPath);

      expect(mainShaAfter).toBe(mainShaBefore);
      expect(mainStatAfter.size).toBe(mainStatBefore.size);

      writer.close();
    });

    it('loadRuntimeSnapshot uses readOnly: true on existing database without mutating file', () => {
      const { runtimeFilePath, store } = createTempStore();
      store.persist();

      const statBefore = statSync(runtimeFilePath);
      const shaBefore = createHash('sha256').update(readFileSync(runtimeFilePath)).digest('hex').toUpperCase();

      const snapshot = loadRuntimeSnapshot(runtimeFilePath);
      expect(snapshot).not.toBeNull();
      expect(snapshot.customers.length).toBeGreaterThan(0);

      const statAfter = statSync(runtimeFilePath);
      const shaAfter = createHash('sha256').update(readFileSync(runtimeFilePath)).digest('hex').toUpperCase();

      expect(statAfter.size).toBe(statBefore.size);
      expect(shaAfter).toBe(shaBefore);
    });
  });

  describe('FIX 2: Customer Debt Synchronization with Ledger', () => {
    it('synchronizes customer.debt upon sale completion, payment, revision, and cancellation', () => {
      const { store, runtimeFilePath } = createTempStore();
      const customer = store.createCustomer({ name: 'Khách Test Sync', code: 'KH_TEST' });
      const product = store.createProduct({ name: 'Hàng Test', code: 'SP_TEST', price: 100000, unit: 'Cái' });

      // 1. Create a completed sale on debt
      const draftSale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          {
            productId: product.id,
            code: product.code,
            name: product.name,
            unit: product.unit,
            quantity: 2,
            price: 100000
          }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });

      const completedSale = store.completeDocument(draftSale.id);
      expect(completedSale.status).toBe('completed');

      // Check customer.debt in memory
      const custAfterSale = store.findCustomerById(customer.id);
      const ledgerEntriesAfterSale = store.customerDebtEntries.filter((e) => e.customerId === customer.id);
      const expectedDebtAfterSale = ledgerEntriesAfterSale.reduce(
        (sum, e) => sum + (e.direction === 'increase' ? e.amount : -e.amount),
        0
      );
      expect(custAfterSale.debt).toBe(expectedDebtAfterSale);

      // Check customer.debt in SQLite table
      const db = new DatabaseSync(runtimeFilePath, { readOnly: true });
      const rowAfterSale = db.prepare('SELECT debt FROM customers WHERE id = ?').get(customer.id);
      expect(Number(rowAfterSale.debt)).toBe(expectedDebtAfterSale);
      db.close();

      // 2. Create customer payment
      const paymentResult = store.createCustomerPayment({
        customerId: customer.id,
        amount: 50000,
        paymentMethod: 'cash'
      });
      expect(paymentResult.entry).toBeDefined();

      const custAfterPay = store.findCustomerById(customer.id);
      const ledgerAfterPay = store.customerDebtEntries.filter((e) => e.customerId === customer.id);
      const expectedDebtAfterPay = ledgerAfterPay.reduce(
        (sum, e) => sum + (e.direction === 'increase' ? e.amount : -e.amount),
        0
      );
      expect(custAfterPay.debt).toBe(expectedDebtAfterPay);

      // 3. Cancel sale
      store.cancelDocument(completedSale.id);
      const custAfterCancel = store.findCustomerById(customer.id);
      const ledgerAfterCancel = store.customerDebtEntries.filter((e) => e.customerId === customer.id);
      const expectedDebtAfterCancel = ledgerAfterCancel.reduce(
        (sum, e) => sum + (e.direction === 'increase' ? e.amount : -e.amount),
        0
      );
      expect(custAfterCancel.debt).toBe(expectedDebtAfterCancel);

      // Verify reloadFromDisk keeps synchronized debt
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath });
      const reloadedCust = reloadedStore.findCustomerById(customer.id);
      expect(reloadedCust.debt).toBe(expectedDebtAfterCancel);
    });

    it('preserves negative net balance as available credit without negative receivable debt', () => {
      const { store, customer } = createTempStore();

      // Add direct entries resulting in overpayment: +100k sales, -150k payment
      store.customerDebtEntries.push(
        {
          id: 'test-sale-entry',
          customerId: customer.id,
          documentId: 'doc-sale-1',
          documentCode: 'HD001',
          entryType: 'sales_debt',
          direction: 'increase',
          amount: 100000,
          createdAt: new Date().toISOString()
        },
        {
          id: 'test-pay-entry',
          customerId: customer.id,
          documentId: 'doc-pay-1',
          documentCode: 'PT001',
          entryType: 'debt_payment',
          direction: 'decrease',
          amount: 150000,
          createdAt: new Date().toISOString()
        }
      );

      store.syncCustomerDebtProjection(customer.id);
      expect(store.findCustomerById(customer.id).debt).toBe(0);
      expect(store.findCustomerById(customer.id).credit).toBe(50000);
      expect(store.findCustomerById(customer.id).netBalance).toBe(-50000);

      const hydrated = store.hydrateCustomerDebt(customer);
      expect(hydrated.debt).toBe(0);
      expect(hydrated.credit).toBe(50000);
      expect(hydrated.netBalance).toBe(-50000);
    });
  });

  describe('FIX 1: Return Reference & Revision Lineage', () => {
    it('completes return normally when reference invoice has not been revised', () => {
      const { store, customer, product1 } = createTempStore();

      // Create and complete sales invoice
      const sale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          {
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 5,
            price: 100000
          }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });
      const completedSale = store.completeDocument(sale.id);

      // Create and complete return for 2 items
      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: completedSale.id,
        referenceDocumentCode: completedSale.code,
        items: [
          {
            baseLineId: completedSale.items[0].id,
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 2,
            price: 100000
          }
        ],
        paymentMethod: 'cash'
      });

      const completedReturn = store.completeDocument(draftReturn.id);
      expect(completedReturn.status).toBe('completed');
      expect(completedReturn.referenceDocumentId).toBe(completedSale.id);
    });

    it('resolves to latest revision when reference invoice was revised and mapping is safe', () => {
      const { store, customer, product1 } = createTempStore();

      // 1. Create and complete sales invoice
      const sale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          {
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 5,
            price: 100000
          }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });
      const completedSale = store.completeDocument(sale.id);

      // 2. Create a draft return referencing completedSale.id BEFORE it gets revised
      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: completedSale.id,
        referenceDocumentCode: completedSale.code,
        items: [
          {
            baseLineId: completedSale.items[0].id,
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 2,
            price: 100000
          }
        ],
        paymentMethod: 'cash'
      });

      // 3. Revise the sales invoice (change qty from 5 to 4)
      const revisedSale = store.reviseDocument(completedSale.id, {
        items: [
          {
            id: completedSale.items[0].id,
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 4,
            price: 100000
          }
        ]
      });
      expect(revisedSale.id).not.toBe(completedSale.id);
      expect(store.getById(completedSale.id).adjustedById).toBe(revisedSale.id);

      // 4. Complete the draft return: should auto-resolve to revisedSale
      const completedReturn = store.completeDocument(draftReturn.id);
      expect(completedReturn.status).toBe('completed');
      expect(completedReturn.referenceDocumentId).toBe(revisedSale.id);
      expect(completedReturn.referenceDocumentCode).toBe(revisedSale.code);
    });

    it('blocks return completion when return quantity exceeds latest revision returnable quantity', () => {
      const { store, customer, product1 } = createTempStore();

      // 1. Create and complete sales invoice with 5 items
      const sale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          {
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 5,
            price: 100000
          }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });
      const completedSale = store.completeDocument(sale.id);

      // 2. Draft return requests 4 items (valid on original 5)
      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: completedSale.id,
        items: [
          {
            baseLineId: completedSale.items[0].id,
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 4,
            price: 100000
          }
        ],
        paymentMethod: 'cash'
      });

      // 3. Revise sale down to 2 items
      store.reviseDocument(completedSale.id, {
        items: [
          {
            id: completedSale.items[0].id,
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 2,
            price: 100000
          }
        ]
      });

      // 4. Completing return now exceeds revised 2 items
      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/RETURN_QUANTITY_EXCEEDS_ORIGIN/);
    });

    it('blocks return completion when line was removed or price changed in latest revision', () => {
      const { store, customer, product1, product2 } = createTempStore();

      // 1. Create sale with product 1
      const sale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          {
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 5,
            price: 100000
          }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });
      const completedSale = store.completeDocument(sale.id);

      // 2. Draft return referencing sale with product 1
      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: completedSale.id,
        items: [
          {
            productId: product1.id,
            code: product1.code,
            name: product1.name,
            unit: product1.unit,
            quantity: 2,
            price: 100000
          }
        ],
        paymentMethod: 'cash'
      });

      // 3. Revise sale: change product to product 2
      store.reviseDocument(completedSale.id, {
        items: [
          {
            productId: product2.id,
            code: product2.code,
            name: product2.name,
            unit: product2.unit,
            quantity: 5,
            price: 120000
          }
        ]
      });

      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED/);
    });
  });

  describe('TH_TAM_576 Realistic Production Fixture Regression', () => {
    const setupRealistic571Fixture = () => {
      const { store, runtimeFilePath, tempDir } = createTempStore();
      const customer = store.createCustomer({ name: 'A KIM BC', code: 'KH000028' });
      const p1 = store.createProduct({ name: '4080', code: 'SP000014', price: 140000, unit: 'M' });
      const p2 = store.createProduct({ name: '4081', code: 'SP000015', price: 150000, unit: 'M' });

      // Step 1: Create original sales invoice (HD_TAM_571)
      const draftSale = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [
          { productId: p1.id, code: p1.code, name: p1.name, unit: p1.unit, quantity: 20, price: 140000 },
          { productId: p2.id, code: p2.code, name: p2.name, unit: p2.unit, quantity: 10, price: 150000 }
        ],
        paymentMethod: 'debt',
        paidAmount: 0
      });
      const originalSale = store.completeDocument(draftSale.id);

      // Step 2: Create draft return TH_TAM_576 with quantity: 0 referencing original sale
      const draftReturn = store.createDocument({
        kind: 'return',
        customerId: customer.id,
        referenceDocumentId: originalSale.id,
        items: [
          { baseLineId: originalSale.items[0].id, productId: p1.id, code: p1.code, name: p1.name, unit: p1.unit, quantity: 0, price: 140000 },
          { baseLineId: originalSale.items[1].id, productId: p2.id, code: p2.code, name: p2.name, unit: p2.unit, quantity: 0, price: 150000 }
        ],
        paymentMethod: 'cash'
      });

      // Step 3: Revise the original sale to rev-583 (reduced p1 qty to 11.52)
      const revisedSale = store.reviseDocument(originalSale.id, {
        items: [
          { id: originalSale.items[0].id, productId: p1.id, code: p1.code, name: p1.name, unit: p1.unit, quantity: 11.52, price: 140000 },
          { id: originalSale.items[1].id, productId: p2.id, code: p2.code, name: p2.name, unit: p2.unit, quantity: 10, price: 150000 }
        ]
      });

      return {
        store,
        runtimeFilePath,
        customer,
        p1,
        p2,
        originalSale,
        revisedSale,
        draftReturn
      };
    };

    it('reference_document_id in DB is NOT rewritten while in draft', () => {
      const { store, runtimeFilePath, draftReturn, originalSale } = setupRealistic571Fixture();

      // Check in-memory store
      expect(store.getById(draftReturn.id).referenceDocumentId).toBe(originalSale.id);

      // Check raw SQLite database
      const db = new DatabaseSync(runtimeFilePath, { readOnly: true });
      const row = db.prepare('SELECT reference_document_id as referenceDocumentId FROM pos_documents WHERE id = ?').get(draftReturn.id);
      expect(row.referenceDocumentId).toBe(originalSale.id);
      db.close();

      // Re-load snapshot from disk
      const reloadedStore = new PosDocumentsStore({ runtimeFilePath });
      expect(reloadedStore.getById(draftReturn.id).referenceDocumentId).toBe(originalSale.id);
    });

    it('quantity = 0 draft completion does NOT create debt or inventory movements', () => {
      const { store, draftReturn, customer } = setupRealistic571Fixture();

      const movementsBefore = store.inventoryMovements.length;
      const debtEntriesBefore = store.customerDebtEntries.filter((e) => e.customerId === customer.id).length;
      const customerDebtBefore = store.findCustomerById(customer.id).debt;

      // Completion with quantity: 0 is blocked and does not create debt/movements
      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/DOCUMENT_VALIDATION_FAILED/);

      const movementsAfter = store.inventoryMovements.length;
      const debtEntriesAfter = store.customerDebtEntries.filter((e) => e.customerId === customer.id).length;
      const customerDebtAfter = store.findCustomerById(customer.id).debt;

      expect(movementsAfter).toBe(movementsBefore);
      expect(debtEntriesAfter).toBe(debtEntriesBefore);
      expect(customerDebtAfter).toBe(customerDebtBefore);
    });

    it('completion logic resolves to latest revision at runtime when quantities are positive and safe', () => {
      const { store, draftReturn, revisedSale, originalSale } = setupRealistic571Fixture();

      // Update draft return with safe quantity: 5 meters of p1 (available: 11.52)
      store.updateDocument(draftReturn.id, {
        items: [
          { ...draftReturn.items[0], quantity: 5, originQuantity: 11.52 },
          { ...draftReturn.items[1], quantity: 0, originQuantity: 10 }
        ]
      });

      const completed = store.completeDocument(draftReturn.id);
      expect(completed.status).toBe('completed');
      expect(completed.referenceDocumentId).toBe(revisedSale.id);
      expect(completed.referenceDocumentId).not.toBe(originalSale.id);
      expect(completed.returnValue).toBe(5 * 140000);
    });

    it('blocks completion with RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED if a line was removed from latest revision', () => {
      const { store, revisedSale, p1, draftReturn } = setupRealistic571Fixture();

      // Revise latest revision to completely remove p2
      store.reviseDocument(revisedSale.id, {
        items: [
          { id: revisedSale.items[0].id, productId: p1.id, code: p1.code, name: p1.name, unit: p1.unit, quantity: 11.52, price: 140000 }
        ]
      });

      // Draft return includes p2 which no longer exists on latest revision
      store.updateDocument(draftReturn.id, {
        items: [
          { ...draftReturn.items[0], quantity: 0 },
          { ...draftReturn.items[1], quantity: 2 }
        ]
      });

      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED/);
    });

    it('blocks completion with RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED if unit price changed in latest revision', () => {
      const { store, revisedSale, p1, p2, draftReturn } = setupRealistic571Fixture();

      // Revise latest revision changing p1 price from 140000 to 160000
      store.reviseDocument(revisedSale.id, {
        items: [
          { id: revisedSale.items[0].id, productId: p1.id, code: p1.code, name: p1.name, unit: p1.unit, quantity: 11.52, price: 160000 },
          { id: revisedSale.items[1].id, productId: p2.id, code: p2.code, name: p2.name, unit: p2.unit, quantity: 10, price: 150000 }
        ]
      });

      // Draft return still requests p1 at old price 140000
      store.updateDocument(draftReturn.id, {
        items: [
          { ...draftReturn.items[0], quantity: 2, price: 140000 },
          { ...draftReturn.items[1], quantity: 0 }
        ]
      });

      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED/);
    });

    it('blocks completion with RETURN_QUANTITY_EXCEEDS_ORIGIN if quantity exceeds latest revision returnable limit', () => {
      const { store, draftReturn } = setupRealistic571Fixture();

      // In latest revision, p1 quantity is 11.52.
      // Draft return requests 15
      store.updateDocument(draftReturn.id, {
        items: [
          { ...draftReturn.items[0], quantity: 15 },
          { ...draftReturn.items[1], quantity: 0 }
        ]
      });

      expect(() => {
        store.completeDocument(draftReturn.id);
      }).toThrow(/RETURN_QUANTITY_EXCEEDS_ORIGIN/);
    });
  });
});
