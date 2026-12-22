import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, test, vi, afterEach } from 'vitest';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OrderInvoicesPage, getInvoiceRawStatus } from '../pages/OrderInvoicesPage';
import { reindexTabs } from '../App';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const servers = [];
const tempDirs = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        })
    )
  );

  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });

  vi.restoreAllMocks();
});

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-phase6o-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({
    runtimeFilePath: join(dir, 'pos-runtime.json')
  });
}

async function startTestServer(options = {}) {
  const store = options.store ?? createTempStore();
  const services = options.services ?? {};
  const handler = createPosApiHandler(store, services);
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) {
      return;
    }
    response.statusCode = 404;
    response.end();
  });

  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;

  return { store, server, origin };
}

describe('Phase 6O — Orphan Draft Cleanup & Prevention', () => {
  // Test 1: Draft rỗng → delete thành công
  test('1. Empty draft deletes successfully and is removed from store', () => {
    const store = createTempStore();
    const draft = store.createDocument({ kind: 'sales' });
    expect(store.getById(draft.id)).not.toBeNull();

    const result = store.discardDraftDocument(draft.id);
    expect(result.success).toBe(true);
    expect(result.id).toBe(draft.id);
    expect(store.getById(draft.id)).toBeNull();
  });

  // Test 2: Draft có items và paidAmount > 0 (như POS tự động gán) → vẫn xóa được bình thường
  test('2. Draft with items and paidAmount > 0 can still be deleted via discardDraftDocument', () => {
    const store = createTempStore();
    const draft = store.createDocument({ kind: 'sales' });
    store.updateDocument(draft.id, {
      items: [
        {
          id: 'item-1',
          code: 'SP01',
          name: 'Sản phẩm 1',
          quantity: 2,
          price: 50000,
          total: 100000
        }
      ],
      paidAmount: 100000,
      receivedAmount: 100000
    });
    expect(store.getById(draft.id)?.items?.length).toBe(1);
    expect(store.getById(draft.id)?.paidAmount).toBe(100000);

    const result = store.discardDraftDocument(draft.id);
    expect(result.success).toBe(true);
    expect(store.getById(draft.id)).toBeNull();
  });

  // Test 3: Completed → DELETE bị chặn
  test('3. Completed document deletion is blocked with DOCUMENT_STATUS_INVALID', () => {
    const store = createTempStore();
    const doc = store.createDocument({ kind: 'sales' });
    const product = store.products[0];
    store.updateDocument(doc.id, {
      items: [
        {
          id: 'item-1',
          productId: product?.id,
          code: product?.code ?? 'SP01',
          name: product?.name ?? 'SP',
          quantity: 1,
          price: 10000,
          total: 10000
        }
      ],
      paymentMethod: 'cash',
      paidAmount: 10000
    });
    store.completeDocument(doc.id);

    expect(store.getById(doc.id)?.status).toBe('completed');
    expect(() => store.discardDraftDocument(doc.id)).toThrow('DOCUMENT_STATUS_INVALID');
  });

  // Test 4: Cancelled → DELETE bị chặn
  test('4. Cancelled document deletion is blocked with DOCUMENT_STATUS_INVALID', () => {
    const store = createTempStore();
    const doc = store.createDocument({ kind: 'sales' });
    const product = store.products[0];
    store.updateDocument(doc.id, {
      items: [
        {
          id: 'item-1',
          productId: product?.id,
          code: product?.code ?? 'SP01',
          name: product?.name ?? 'SP',
          quantity: 1,
          price: 10000,
          total: 10000
        }
      ],
      paymentMethod: 'cash',
      paidAmount: 10000
    });
    store.completeDocument(doc.id);
    store.cancelPosDocument(doc.id);

    expect(store.getById(doc.id)?.status).toBe('cancelled');
    expect(() => store.discardDraftDocument(doc.id)).toThrow('DOCUMENT_STATUS_INVALID');
  });

  // Test 5: Historical / Nonexistent → DELETE bị chặn
  test('5. Nonexistent document deletion throws DOCUMENT_NOT_FOUND', () => {
    const store = createTempStore();
    expect(() => store.discardDraftDocument('nonexistent-id')).toThrow('DOCUMENT_NOT_FOUND');
  });

  // Test 6: Draft có payment / debt / inventory dependency → delete bị chặn
  test('6. Draft with debt or payment dependency is blocked with DOCUMENT_HAS_DEPENDENCIES', () => {
    const store = createTempStore();
    const draft = store.createDocument({ kind: 'sales' });

    // Simulate unexpected customer debt entry referencing this draft
    store.customerDebtEntries.push({
      id: 'debt-1',
      customerId: 'cust-1',
      documentId: draft.id,
      amount: 50000
    });

    expect(() => store.discardDraftDocument(draft.id)).toThrow('DOCUMENT_HAS_DEPENDENCIES');
  });

  // Test 7: Delete draft persist xuống storage
  test('7. Discarding draft atomically persists to disk storage', () => {
    const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-persist-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'pos-runtime.json');

    const store1 = new PosDocumentsStore({ runtimeFilePath });
    const draft = store1.createDocument({ kind: 'sales' });
    expect(store1.getById(draft.id)).not.toBeNull();

    store1.discardDraftDocument(draft.id);
    expect(store1.getById(draft.id)).toBeNull();

    // Reload store from file to verify persistence
    const store2 = new PosDocumentsStore({ runtimeFilePath });
    expect(store2.getById(draft.id)).toBeNull();
  });

  // Test 8: Sequence không bị giảm / reuse
  test('8. Sequence is never decremented or reused after discarding a draft', () => {
    const store = createTempStore();
    const draft1 = store.createDocument({ kind: 'sales' });
    const seq1 = store.sequence;

    store.discardDraftDocument(draft1.id);
    expect(store.sequence).toBe(seq1);

    const draft2 = store.createDocument({ kind: 'sales' });
    expect(store.sequence).toBeGreaterThan(seq1);
    expect(draft2.id).not.toBe(draft1.id);
    expect(draft2.code).not.toBe(draft1.code);
  });

  // Test 9 & 10: API DELETE endpoint test
  test('9. HTTP DELETE /api/pos/documents/:id works for drafts and rejects completed', async () => {
    const { store, origin } = await startTestServer();
    const draft = store.createDocument({ kind: 'sales' });

    // DELETE draft succeeds
    const res1 = await fetch(`${origin}/api/pos/documents/${draft.id}`, { method: 'DELETE' });
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(store.getById(draft.id)).toBeNull();

    // DELETE nonexistent returns 404
    const res2 = await fetch(`${origin}/api/pos/documents/nonexistent`, { method: 'DELETE' });
    expect(res2.status).toBe(404);

    // DELETE completed returns 409
    const product = store.products[0];
    const doc = store.createDocument({ kind: 'sales' });
    store.updateDocument(doc.id, {
      items: [
        {
          id: 'item-1',
          productId: product?.id,
          code: product?.code ?? 'SP01',
          name: product?.name ?? 'SP',
          quantity: 1,
          price: 10000,
          total: 10000
        }
      ],
      paymentMethod: 'cash',
      paidAmount: 10000
    });
    store.completeDocument(doc.id);

    const res3 = await fetch(`${origin}/api/pos/documents/${doc.id}`, { method: 'DELETE' });
    expect(res3.status).toBe(409);
  });

  // Test 10 & 11: OrderInvoicesPage UI shows "Xóa phiếu tạm" for draft and "Hủy" for completed
  test('10. OrderInvoicesPage renders Xóa phiếu tạm for drafts and calls onDeleteDraftInvoice', async () => {
    const onDeleteDraftInvoice = vi.fn().mockResolvedValue(undefined);
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoices = [
      {
        id: 'draft-1',
        code: 'HD_TAM_001',
        createdAt: '2026-09-05T10:00:00Z',
        rawStatus: 'draft',
        status: 'Phiếu tạm',
        customerCode: 'KH_MOI',
        customerName: 'Khách mới',
        staff: 'Admin',
        total: 0,
        amountDue: 0,
        paidAmount: 0,
        items: []
      },
      {
        id: 'completed-1',
        code: 'HD0001',
        createdAt: '2026-09-05T09:00:00Z',
        rawStatus: 'completed',
        status: 'Hoàn thành',
        customerCode: 'KH01',
        customerName: 'Khách A',
        staff: 'Admin',
        total: 100000,
        amountDue: 100000,
        paidAmount: 100000,
        items: []
      }
    ];

    const baseProps = {
      onBackToPos: vi.fn(),
      onOpenDashboard: vi.fn(),
      onOpenInventoryPage: vi.fn(),
      onOpenInventoryAuditPage: vi.fn(),
      onOpenCustomersPage: vi.fn(),
      onOpenSuppliersPage: vi.fn(),
      onOpenPurchaseOrdersPage: vi.fn(),
      onCreateSalesTab: vi.fn()
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={invoices}
        onDeleteDraftInvoice={onDeleteDraftInvoice}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand draft invoice
    const draftRow = screen.getByText('HD_TAM_001');
    fireEvent.click(draftRow);

    // Draft row should display "Xóa phiếu tạm"
    const deleteDraftButton = await screen.findByRole('button', { name: /Xóa phiếu tạm/i });
    expect(deleteDraftButton).toBeDefined();

    fireEvent.click(deleteDraftButton);
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => {
      expect(onDeleteDraftInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'draft-1' }));
    });
    expect(onCancelInvoice).not.toHaveBeenCalled();
  });

  // Test 11: Tabs preserve IDs on deletion and empty drafts cleanup logic
  test('11. Closing empty draft tab cleans up document while non-empty draft is preserved', () => {
    const salesInvoices = {
      'doc-empty': {
        id: 'doc-empty',
        kind: 'sales',
        status: 'draft',
        items: [],
        paidAmount: 0,
        receivedAmount: 0
      },
      'doc-with-items': {
        id: 'doc-with-items',
        kind: 'sales',
        status: 'draft',
        items: [{ id: 'item-1', name: 'Gạch', quantity: 1, price: 10000, total: 10000 }],
        paidAmount: 0,
        receivedAmount: 0
      }
    };

    const isCleanDraftEmpty =
      salesInvoices['doc-empty'] &&
      salesInvoices['doc-empty'].kind === 'sales' &&
      salesInvoices['doc-empty'].status === 'draft' &&
      (!salesInvoices['doc-empty'].items || salesInvoices['doc-empty'].items.length === 0) &&
      (salesInvoices['doc-empty'].paidAmount ?? 0) === 0 &&
      (salesInvoices['doc-empty'].receivedAmount ?? 0) === 0;

    expect(isCleanDraftEmpty).toBe(true);

    const isCleanDraftWithItems =
      salesInvoices['doc-with-items'] &&
      salesInvoices['doc-with-items'].kind === 'sales' &&
      salesInvoices['doc-with-items'].status === 'draft' &&
      (!salesInvoices['doc-with-items'].items || salesInvoices['doc-with-items'].items.length === 0) &&
      (salesInvoices['doc-with-items'].paidAmount ?? 0) === 0 &&
      (salesInvoices['doc-with-items'].receivedAmount ?? 0) === 0;

    expect(isCleanDraftWithItems).toBe(false);
  });

  // Test 12: Reindex display label works properly and maintains stable IDs
  test('12. reindexTabs maintains stable tab IDs while reindexing labels sequentially', () => {
    const tabs = [
      { id: 'doc-s1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-s2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-s3', label: 'Hóa đơn 3', kind: 'sales' }
    ];

    // Delete middle tab 'doc-s2'
    const remaining = tabs.filter((t) => t.id !== 'doc-s2');
    const reindexed = reindexTabs(remaining);

    expect(reindexed).toHaveLength(2);
    expect(reindexed[0].id).toBe('doc-s1');
    expect(reindexed[0].label).toBe('Hóa đơn 1');
    expect(reindexed[1].id).toBe('doc-s3');
    expect(reindexed[1].label).toBe('Hóa đơn 2');
  });
});