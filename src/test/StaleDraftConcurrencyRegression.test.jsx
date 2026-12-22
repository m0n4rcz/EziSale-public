import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-stale-draft-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'test.sqlite');
  return { store: new PosDocumentsStore({ runtimeFilePath }), runtimeFilePath };
}

function line(quantity, overrides = {}) {
  return {
    id: 'line-1',
    index: 1,
    code: 'CONCURRENCY',
    name: 'Concurrency item',
    unit: 'cái',
    quantity,
    price: 100_000,
    discount: 0,
    total: quantity * 100_000,
    ...overrides
  };
}

function createVersionedDraft(store, overrides = {}) {
  const created = store.createDocument({ kind: 'sales', ...overrides });
  return store.updateDocument(created.id, { items: [line(1)], paidAmount: 100_000, receivedAmount: 100_000 }, { expectedVersion: created.version });
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) return;
    response.statusCode = 404;
    response.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

describe('StaleDraftConcurrencyRegression', () => {
  it('1. rejects a stale draft save', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    const savedByB = store.updateDocument(v1.id, { items: [line(5)] }, { expectedVersion: v1.version });

    expect(() => store.updateDocument(v1.id, { items: [line(3)] }, { expectedVersion: v1.version }))
      .toThrow('DOCUMENT_VERSION_CONFLICT');
    expect(savedByB.version).toBe((v1.version ?? 1) + 1);
  });

  it('2. preserves the newer draft after stale rejection', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    store.updateDocument(v1.id, { items: [line(5)] }, { expectedVersion: v1.version });
    expect(() => store.updateDocument(v1.id, { items: [line(3)] }, { expectedVersion: v1.version })).toThrow();

    expect(store.getById(v1.id).items[0].quantity).toBe(5);
  });

  it('3. allows save after the same client reloads the current version', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    store.updateDocument(v1.id, { items: [line(5)] }, { expectedVersion: v1.version });
    const reloaded = store.getById(v1.id);
    const saved = store.updateDocument(v1.id, { items: [line(3)] }, { expectedVersion: reloaded.version });

    expect(saved.items[0].quantity).toBe(3);
  });

  it('4. detects concurrent edits from two snapshots of the same POS draft', () => {
    const { store } = createStore();
    const source = createVersionedDraft(store);
    const clientA = structuredClone(source);
    const clientB = structuredClone(source);
    store.updateDocument(source.id, { note: 'B' }, { expectedVersion: clientB.version });

    expect(() => store.updateDocument(source.id, { note: 'A' }, { expectedVersion: clientA.version }))
      .toThrow('DOCUMENT_VERSION_CONFLICT');
  });

  it('5. accepts a no-op save with the current version', () => {
    const { store } = createStore();
    const current = createVersionedDraft(store);
    const saved = store.updateDocument(current.id, {}, { expectedVersion: current.version });

    expect(saved.items).toEqual(current.items);
    expect(saved.version).toBe((current.version ?? 1) + 1);
  });

  it('6. keeps completed documents immutable even with a current version', () => {
    const { store } = createStore();
    const draft = createVersionedDraft(store);
    const completed = store.completeDocument(draft.id, { expectedVersion: draft.version });

    expect(() => store.updateDocument(completed.id, { items: [line(2)] }, { expectedVersion: completed.version }))
      .toThrow('COMPLETED_DOCUMENT_IMMUTABLE');
  });

  it('7. rejects a revision based on a stale completed-document version', () => {
    const { store } = createStore();
    const draft = createVersionedDraft(store);
    const completed = store.completeDocument(draft.id, { expectedVersion: draft.version });
    store.updateDocument(completed.id, { note: 'newer metadata' }, { expectedVersion: completed.version });

    expect(() => store.reviseDocument(completed.id, { items: [line(2)] }, {
      expectedVersion: completed.version,
      requireVersion: true
    })).toThrow('DOCUMENT_VERSION_CONFLICT');
  });

  it('8. preserves payment fields when a stale payload is rejected', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    const saved = store.updateDocument(v1.id, { receivedAmount: 75_000, paidAmount: 75_000 }, { expectedVersion: v1.version });
    expect(() => store.updateDocument(v1.id, { receivedAmount: 10_000, paidAmount: 10_000 }, { expectedVersion: v1.version })).toThrow();

    expect(store.getById(v1.id)).toMatchObject({ receivedAmount: saved.receivedAmount, paidAmount: saved.paidAmount });
  });

  it('9. leaves debt and credit ledgers unchanged on conflict', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    store.updateDocument(v1.id, { note: 'newer' }, { expectedVersion: v1.version });
    const before = structuredClone(store.customerDebtEntries);
    expect(() => store.updateDocument(v1.id, { note: 'stale' }, { expectedVersion: v1.version })).toThrow();

    expect(store.customerDebtEntries).toEqual(before);
  });

  it('10. leaves inventory unchanged on conflict', () => {
    const { store } = createStore();
    const v1 = createVersionedDraft(store);
    store.updateDocument(v1.id, { items: [line(5)] }, { expectedVersion: v1.version });
    const snapshotsBefore = structuredClone(Array.from(store.inventorySnapshots.entries()));
    const movementsBefore = structuredClone(store.inventoryMovements);
    expect(() => store.updateDocument(v1.id, { items: [line(3)] }, { expectedVersion: v1.version })).toThrow();

    expect(Array.from(store.inventorySnapshots.entries())).toEqual(snapshotsBefore);
    expect(store.inventoryMovements).toEqual(movementsBefore);
  });

  it('11. persists document version and newer content across reload', () => {
    const { store, runtimeFilePath } = createStore();
    const v1 = createVersionedDraft(store);
    const saved = store.updateDocument(v1.id, { items: [line(5)] }, { expectedVersion: v1.version });
    const reloadedStore = new PosDocumentsStore({ runtimeFilePath });

    expect(reloadedStore.getById(v1.id)).toMatchObject({ version: saved.version });
    expect(reloadedStore.getById(v1.id).items[0].quantity).toBe(5);
  });

  it('12. returns a clear 409 conflict contract and preserves the same-customer independent draft', async () => {
    const { store } = createStore();
    const draftA = createVersionedDraft(store);
    const draftForSameCustomer = createVersionedDraft(store, { customerId: draftA.customer.id });
    const independent = store.updateDocument(draftForSameCustomer.id, { note: 'independent' }, { expectedVersion: draftForSameCustomer.version });
    const origin = await startServer(store);

    const newerResponse = await fetch(`${origin}/api/pos/documents/${draftA.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [line(5)], expectedVersion: draftA.version })
    });
    expect(newerResponse.status).toBe(200);

    const staleResponse = await fetch(`${origin}/api/pos/documents/${draftA.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [line(3)], expectedVersion: draftA.version })
    });
    const payload = await staleResponse.json();

    expect(staleResponse.status).toBe(409);
    expect(payload).toMatchObject({ error: 'DOCUMENT_VERSION_CONFLICT' });
    expect(payload.message).toContain('tải lại');
    expect(store.getById(draftA.id).items[0].quantity).toBe(5);
    expect(store.getById(independent.id).note).toBe('independent');
  });
});
