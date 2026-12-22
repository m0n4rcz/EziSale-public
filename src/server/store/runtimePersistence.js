import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, extname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { repairMojibakeDeep } from './textRepair.js';

const GZIP_SNAPSHOT_PREFIX = 'gz:';

function parseSnapshotText(raw) {
  if (typeof raw !== 'string') {
    return raw;
  }
  const jsonText = raw.startsWith(GZIP_SNAPSHOT_PREFIX)
    ? gunzipSync(Buffer.from(raw.slice(GZIP_SNAPSHOT_PREFIX.length), 'base64')).toString('utf8')
    : raw;
  return JSON.parse(jsonText);
}

const defaultRuntimeFilePath = resolve(process.cwd(), '.runtime-data', 'banhang.sqlite');
const legacyRuntimeFilePath = resolve(process.cwd(), '.runtime-data', 'pos-runtime.json');

export function getRuntimeFilePath(customPath) {
  return resolve(customPath ?? process.env.POS_DATA_FILE ?? defaultRuntimeFilePath);
}

function shouldUseJson(runtimeFilePath) {
  return extname(runtimeFilePath).toLowerCase() === '.json';
}

export function openDatabase(runtimeFilePath, { readOnly = false, immutable = false } = {}) {
  if (readOnly) {
    let target = runtimeFilePath;
    if (immutable) {
      const normalized = resolve(runtimeFilePath).replace(/\\/g, '/');
      target = `file:///${normalized}?immutable=1`;
    }
    const database = new DatabaseSync(target, { readOnly: true });
    database.exec('PRAGMA foreign_keys = ON');
    return database;
  }

  mkdirSync(dirname(runtimeFilePath), { recursive: true });
  const database = new DatabaseSync(runtimeFilePath);
  database.exec('PRAGMA busy_timeout = 5000');
  database.exec('PRAGMA journal_mode = WAL');
  database.exec('PRAGMA foreign_keys = ON');
  ensureSchema(database);
  return database;
}

function ensureSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL,
      saved_at TEXT NOT NULL,
      snapshot_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      debt REAL NOT NULL DEFAULT 0,
      phone TEXT,
      email TEXT,
      address TEXT,
      note TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      code TEXT,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      address TEXT,
      note TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL,
      category TEXT,
      base_price REAL NOT NULL DEFAULT 0,
      stock_on_hand REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS pos_documents (
      id TEXT PRIMARY KEY,
      code TEXT,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      customer_id TEXT,
      customer_name TEXT,
      payment_method TEXT,
      paid_amount REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      fee REAL NOT NULL DEFAULT 0,
      reference_document_id TEXT,
      created_at TEXT,
      completed_at TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pos_document_lines (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      product_id TEXT,
      code TEXT,
      name TEXT NOT NULL,
      unit TEXT,
      quantity REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      note TEXT,
      payload_json TEXT NOT NULL,
      FOREIGN KEY(document_id) REFERENCES pos_documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS purchase_documents (
      id TEXT PRIMARY KEY,
      code TEXT,
      status TEXT NOT NULL,
      supplier_id TEXT,
      supplier_name TEXT,
      created_at TEXT,
      completed_at TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      counted_quantity REAL,
      document_id TEXT NOT NULL,
      created_at TEXT,
      note TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS debt_entries (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      document_id TEXT NOT NULL,
      document_code TEXT,
      entry_type TEXT NOT NULL,
      direction TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      created_at TEXT,
      note TEXT
    );
  `);

  database
    .prepare('INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)')
    .run('version', '1');
}

function readLegacySnapshot() {
  if (!existsSync(legacyRuntimeFilePath)) {
    return null;
  }

  return repairMojibakeDeep(JSON.parse(readFileSync(legacyRuntimeFilePath, 'utf8')));
}

export function loadRuntimeSnapshot(runtimeFilePath, options = {}) {
  if (shouldUseJson(runtimeFilePath)) {
    if (!existsSync(runtimeFilePath)) {
      return null;
    }

    return repairMojibakeDeep(JSON.parse(readFileSync(runtimeFilePath, 'utf8')));
  }

  if (!existsSync(runtimeFilePath)) {
    return null;
  }

  const readOnly = options.readOnly !== false;
  const database = openDatabase(runtimeFilePath, { readOnly });
  try {
    const row = database.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
    if (row?.snapshot_json) {
      return repairMojibakeDeep(parseSnapshotText(row.snapshot_json));
    }

    return readLegacySnapshot();
  } catch (error) {
    if (readOnly && (error.code === 'SQLITE_ERROR' || error.message?.includes('no such table'))) {
      return readLegacySnapshot();
    }
    throw error;
  } finally {
    database.close();
  }
}

function clearProjectionTables(database) {
  database.exec(`
    DELETE FROM debt_entries;
    DELETE FROM inventory_movements;
    DELETE FROM purchase_documents;
    DELETE FROM pos_document_lines;
    DELETE FROM pos_documents;
    DELETE FROM products;
    DELETE FROM suppliers;
    DELETE FROM customers;
  `);
}

function insertCustomers(database, customers = []) {
  const insert = database.prepare(`
    INSERT INTO customers (id, code, name, debt, phone, email, address, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  customers.forEach((customer) => {
    insert.run(
      customer.id,
      customer.code,
      customer.name,
      Number(customer.debt ?? 0),
      customer.phone ?? '',
      customer.email ?? '',
      customer.address ?? '',
      customer.note ?? '',
      customer.createdAt ?? ''
    );
  });
}

function insertProducts(database, products = [], inventorySnapshots = []) {
  const stockByProductId = new Map(inventorySnapshots.map((snapshot) => [snapshot.productId, Number(snapshot.stockOnHand ?? 0)]));
  const insert = database.prepare(`
    INSERT INTO products (id, code, name, unit, category, base_price, stock_on_hand)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  products.forEach((product) => {
    insert.run(
      product.id,
      product.code,
      product.name,
      product.unit,
      product.category ?? '',
      Number(product.basePrice ?? 0),
      stockByProductId.get(product.id) ?? Number(product.stockOnHand ?? 0)
    );
  });
}

function insertSuppliers(database, suppliers = []) {
  const insert = database.prepare(`
    INSERT INTO suppliers (id, code, name, phone, email, address, note, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  suppliers.forEach((supplier) => {
    insert.run(
      supplier.id,
      supplier.code ?? '',
      supplier.name,
      supplier.phone ?? '',
      supplier.email ?? '',
      supplier.address ?? '',
      supplier.note ?? '',
      JSON.stringify(supplier)
    );
  });
}

function getPersistentLineId(documentId, line, index, usedLineKeys = new Set()) {
  const rawId = line?.id !== undefined && line?.id !== null ? String(line.id).trim() : '';
  const fallbackIndex = index + 1;
  let lineId = rawId || `line-${fallbackIndex}`;
  let candidateKey = `${documentId}:${lineId}`;
  if (usedLineKeys.has(candidateKey)) {
    let suffix = fallbackIndex;
    while (usedLineKeys.has(`${documentId}:${lineId}-${suffix}`)) {
      suffix += 1;
    }
    lineId = `${lineId}-${suffix}`;
    candidateKey = `${documentId}:${lineId}`;
  }
  usedLineKeys.add(candidateKey);
  return lineId;
}

function normalizeDocumentsForPersistence(documents = []) {
  if (!Array.isArray(documents)) {
    return documents;
  }
  return documents.map((document) => {
    if (!document || !Array.isArray(document.items)) {
      return document;
    }
    let hasChanges = false;
    const usedLineKeys = new Set();
    const normalizedItems = document.items.map((line, index) => {
      const lineId = getPersistentLineId(document.id, line, index, usedLineKeys);
      if (line && line.id === lineId) {
        return line;
      }
      hasChanges = true;
      return { ...line, id: lineId };
    });
    return hasChanges ? { ...document, items: normalizedItems } : document;
  });
}

function insertPosDocuments(database, documents = []) {
  const insertDocument = database.prepare(`
    INSERT INTO pos_documents (
      id, code, kind, status, customer_id, customer_name, payment_method, paid_amount,
      discount, fee, reference_document_id, created_at, completed_at, payload_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLine = database.prepare(`
    INSERT INTO pos_document_lines (
      id, document_id, product_id, code, name, unit, quantity, price, total, note, payload_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  documents.forEach((document) => {
    const usedLineKeys = new Set();
    const normalizedItems = (document.items ?? []).map((line, index) => {
      const lineId = getPersistentLineId(document.id, line, index, usedLineKeys);
      if (line && line.id === lineId) {
        return line;
      }
      return { ...line, id: lineId };
    });

    const docToPersist = normalizedItems === document.items ? document : { ...document, items: normalizedItems };

    insertDocument.run(
      docToPersist.id,
      docToPersist.code ?? '',
      docToPersist.kind,
      docToPersist.status,
      docToPersist.customer?.id ?? '',
      docToPersist.customer?.name ?? '',
      docToPersist.paymentMethod ?? '',
      Number(docToPersist.paidAmount ?? 0),
      Number(docToPersist.discount ?? 0),
      Number(docToPersist.fee ?? 0),
      docToPersist.referenceDocumentId ?? '',
      docToPersist.createdAt ?? '',
      docToPersist.completedAt ?? '',
      JSON.stringify(docToPersist)
    );

    normalizedItems.forEach((line) => {
      insertLine.run(
        `${docToPersist.id}:${line.id}`,
        docToPersist.id,
        line.productId ?? '',
        line.code ?? '',
        line.name ?? line.code ?? '',
        line.unit ?? '',
        Number(line.quantity ?? 0),
        Number(line.price ?? 0),
        Number(line.total ?? 0),
        line.note ?? '',
        JSON.stringify(line)
      );
    });
  });
}

function insertPurchaseDocuments(database, purchaseDocuments = []) {
  const insert = database.prepare(`
    INSERT INTO purchase_documents (id, code, status, supplier_id, supplier_name, created_at, completed_at, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  purchaseDocuments.forEach((document) => {
    insert.run(
      document.id,
      document.code ?? '',
      document.status,
      document.supplier?.id ?? '',
      document.supplier?.name ?? '',
      document.createdAt ?? '',
      document.completedAt ?? '',
      JSON.stringify(document)
    );
  });
}

function insertInventoryMovements(database, movements = []) {
  const insert = database.prepare(`
    INSERT INTO inventory_movements (id, product_id, kind, quantity, counted_quantity, document_id, created_at, note, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  movements.forEach((movement) => {
    insert.run(
      movement.id,
      movement.productId,
      movement.kind,
      Number(movement.quantity ?? 0),
      movement.countedQuantity === undefined ? null : Number(movement.countedQuantity),
      movement.documentId,
      movement.createdAt ?? '',
      movement.note ?? '',
      JSON.stringify(movement)
    );
  });
}

function insertDebtEntries(database, entries = []) {
  const insert = database.prepare(`
    INSERT INTO debt_entries (id, customer_id, document_id, document_code, entry_type, direction, amount, created_at, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  entries.forEach((entry) => {
    insert.run(
      entry.id,
      entry.customerId,
      entry.documentId,
      entry.documentCode ?? '',
      entry.entryType,
      entry.direction,
      Number(entry.amount ?? 0),
      entry.createdAt ?? '',
      entry.note ?? ''
    );
  });
}

function projectSnapshot(database, snapshot) {
  clearProjectionTables(database);
  insertCustomers(database, snapshot.customers);
  insertProducts(database, snapshot.products, snapshot.inventorySnapshots);
  insertSuppliers(database, snapshot.suppliers);
  insertPosDocuments(database, snapshot.documents);
  insertPurchaseDocuments(database, snapshot.purchaseDocuments);
  insertInventoryMovements(database, snapshot.inventoryMovements);
  insertDebtEntries(database, snapshot.customerDebtEntries);
}

export function saveRuntimeSnapshot(runtimeFilePath, snapshot, options = {}) {
  const savedAt = snapshot?.savedAt || new Date().toISOString();
  const normalizedDocuments = normalizeDocumentsForPersistence(snapshot?.documents);
  const versionedSnapshot = {
    version: 1,
    savedAt,
    ...snapshot,
    savedAt,
    revision: Number(snapshot?.revision) || 0,
    documents: normalizedDocuments
  };

  if (shouldUseJson(runtimeFilePath)) {
    mkdirSync(dirname(runtimeFilePath), { recursive: true });
    writeFileSync(runtimeFilePath, JSON.stringify(versionedSnapshot, null, 2), 'utf8');
    return;
  }

  const skipProjections = options.skipProjections === true || process.env.EZISALE_SKIP_PROJECTIONS === 'true';
  const database = openDatabase(runtimeFilePath, { readOnly: false });
  try {
    database.exec('BEGIN IMMEDIATE');
    database
      .prepare('INSERT OR REPLACE INTO app_state (id, version, saved_at, snapshot_json) VALUES (1, ?, ?, ?)')
      .run(1, savedAt, JSON.stringify(versionedSnapshot));
    if (!skipProjections) {
      projectSnapshot(database, versionedSnapshot);
    }
    database.exec('COMMIT');
  } catch (error) {
    if (database.inTransaction) {
      try {
        database.exec('ROLLBACK');
      } catch {
        // Ignore secondary rollback failures
      }
    }
    throw error;
  } finally {
    database.close();
  }
}
