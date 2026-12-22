import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PosDocumentViewModal } from '../components/modals/PosDocumentViewModal';
import { OrderReturnsPage } from '../pages/OrderReturnsPage';
import {
  CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE,
  promptConfirmCompletedReturnAdjustment
} from '../lib/pos';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createHarness() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-fg001-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-FG001-${Date.now()}-${Math.random()}`, name: 'Khách FG-001' });
  const product = store.createProduct({
    code: `SP-FG001-${Date.now()}-${Math.random()}`,
    name: 'Sản phẩm FG-001',
    productType: 'goods',
    unit: 'Cái',
    basePrice: 100000,
    price: 100000,
    stockOnHand: 10
  });
  return { dir, runtimeFilePath, store, customer, product };
}

function line(product, quantity = 1) {
  return {
    id: `line-${quantity}`,
    productId: product.id,
    code: product.code,
    name: product.name,
    productType: 'goods',
    unit: product.unit,
    quantity,
    price: 100000,
    total: quantity * 100000,
    lineKind: 'return'
  };
}

function createDebt(store, customer, product, amount = 300000) {
  const draft = store.createDocument({ kind: 'sales', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [{ ...line(product, amount / 100000), lineKind: 'sales' }],
    receivedAmount: 0,
    paidAmount: 0,
    paymentMethod: 'debt',
    useCredit: false
  });
  return store.completeDocument(draft.id);
}

function completeReturn(store, customer, product, {
  quantity = 1,
  allocationMode = 'refund',
  debtOffsetAmount = 0,
  refundAmount = quantity * 100000
} = {}) {
  const draft = store.createDocument({ kind: 'return', customerId: customer.id });
  store.updateDocument(draft.id, {
    items: [line(product, quantity)],
    allocationMode,
    debtOffsetAmount,
    refundAmount,
    receivedAmount: 0,
    paidAmount: 0,
    paymentMethod: 'cash'
  });
  return store.completeDocument(draft.id);
}

function reviseReturn(store, document, patch = {}, options = {}) {
  return store.reviseDocument(document.id, {
    allocationMode: document.allocationMode,
    debtOffsetAmount: document.debtOffsetAmount,
    refundAmount: document.refundAmount,
    adjustmentReason: `Điều chỉnh ${document.code}`,
    ...patch
  }, options);
}

function stock(store, productId) {
  return store.getInventorySnapshots().find((entry) => entry.productId === productId)?.stockOnHand;
}

function netCash(store) {
  return store.getCashbookEntries().reduce(
    (sum, entry) => sum + (entry.type === 'receipt' ? entry.amount : -entry.amount),
    0
  );
}

const navProps = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn()
};

function completedRow(overrides = {}) {
  return {
    id: 'return-ui-1',
    code: 'TH_UI_001',
    staff: 'Admin',
    createdAt: '2026-09-15T01:00:00.000Z',
    customerCode: 'KH_UI',
    customerName: 'Khách UI',
    total: 100000,
    paidAmount: 100000,
    refundAmount: 100000,
    status: 'Đã trả',
    rawStatus: 'completed',
    ...overrides
  };
}

function completedDocument(overrides = {}) {
  return {
    id: 'return-ui-1',
    version: 2,
    code: 'TH_UI_001',
    kind: 'return',
    status: 'completed',
    customer: { id: 'customer-ui', code: 'KH_UI', name: 'Khách UI', debt: 0 },
    items: [],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    paymentMethod: 'cash',
    ...overrides
  };
}

describe('CompletedReturnAdjustmentRegression — UI contract', () => {
  it('1. exposes Điều chỉnh for an effective completed return', () => {
    const onAdjust = vi.fn();
    render(<OrderReturnsPage {...navProps} returns={[completedRow()]} onOpenReturnInvoiceModal={vi.fn()} onOpenEditReturnModal={onAdjust} />);
    fireEvent.click(screen.getByText('TH_UI_001'));
    fireEvent.click(screen.getByRole('button', { name: 'Điều chỉnh' }));
    expect(onAdjust).toHaveBeenCalledWith(expect.objectContaining({ id: 'return-ui-1', rawStatus: 'completed' }));
  });

  it('2. opens the same adjustment callback from completed return detail', () => {
    const onAdjust = vi.fn();
    const document = completedDocument();
    render(<PosDocumentViewModal document={document} onClose={vi.fn()} onOpenEditReturn={onAdjust} />);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Điều chỉnh' }));
    expect(onAdjust).toHaveBeenCalledWith(document);
  });

  it('3. asks for explicit confirmation with revision semantics', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(promptConfirmCompletedReturnAdjustment()).toBe(true);
    expect(confirm).toHaveBeenCalledWith(CONFIRM_ADJUST_COMPLETED_RETURN_MESSAGE);
  });

  it('4. confirmation cancellation is a no-op', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(promptConfirmCompletedReturnAdjustment()).toBe(false);
  });

  it('5. hides adjustment for superseded, historical, and cancelled returns', () => {
    const onAdjust = vi.fn();
    const cases = [
      completedDocument({ adjustedById: 'return-ui-2' }),
      completedDocument({ isHistorical: true }),
      completedDocument({ status: 'cancelled' })
    ];
    for (const document of cases) {
      const view = render(<PosDocumentViewModal document={document} onClose={vi.fn()} onOpenEditReturn={onAdjust} />);
      expect(screen.queryByRole('button', { name: 'Điều chỉnh' })).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('CompletedReturnAdjustmentRegression — temp SQLite business contract', () => {
  it('6. revises quantity by reversing the old movement before applying the new movement', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product, { quantity: 1, refundAmount: 100000 });
    const revised = reviseReturn(store, original, {
      items: [line(product, 2)], allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 200000
    });
    expect(revised.items[0].quantity).toBe(2);
    expect(stock(store, product.id)).toBe(12);
  });

  it('7. revises to full refund without changing debt or credit', () => {
    const { store, customer, product } = createHarness();
    createDebt(store, customer, product);
    const original = completeReturn(store, customer, product, { allocationMode: 'split', debtOffsetAmount: 100000, refundAmount: 0 });
    const creditBefore = store.getCustomerDebtSummary(customer.id).availableCredit;
    const revised = reviseReturn(store, original, { allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 100000 });
    expect(revised).toMatchObject({ debtOffsetAmount: 0, refundAmount: 100000 });
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 300000, availableCredit: creditBefore });
  });

  it('8. revises to full debt offset', () => {
    const { store, customer, product } = createHarness();
    createDebt(store, customer, product);
    const original = completeReturn(store, customer, product, { allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 100000 });
    const revised = reviseReturn(store, original, { allocationMode: 'debt_offset', debtOffsetAmount: 100000, refundAmount: 0 });
    expect(revised).toMatchObject({ debtOffsetAmount: 100000, refundAmount: 0 });
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(200000);
  });

  it('9. revises to split allocation', () => {
    const { store, customer, product } = createHarness();
    createDebt(store, customer, product);
    const original = completeReturn(store, customer, product, { allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 100000 });
    const revised = reviseReturn(store, original, { allocationMode: 'split', debtOffsetAmount: 40000, refundAmount: 60000 });
    expect(revised).toMatchObject({ allocationMode: 'split', debtOffsetAmount: 40000, refundAmount: 60000 });
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(260000);
  });

  it('10. leaves exactly one effective inventory and financial result', () => {
    const { store, customer, product } = createHarness();
    createDebt(store, customer, product);
    const original = completeReturn(store, customer, product, { allocationMode: 'split', debtOffsetAmount: 60000, refundAmount: 40000 });
    const revised = reviseReturn(store, original, { allocationMode: 'split', debtOffsetAmount: 20000, refundAmount: 80000 });
    expect(stock(store, product.id)).toBe(8);
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({ receivableDebt: 280000, availableCredit: 0 });
    expect(netCash(store)).toBe(-80000);
    expect(store.getCashbookEntries()).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: original.id, sourceType: 'pos-revision-reversal', type: 'receipt', amount: 40000, referenceId: revised.id }),
      expect.objectContaining({ sourceId: revised.id, sourceType: 'return-refund', type: 'payment', amount: 80000 })
    ]));
  });

  it('11. preserves original history and links the effective revision', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    const revised = reviseReturn(store, original);
    expect(store.getById(original.id)).toMatchObject({ adjustedById: revised.id });
    expect(revised).toMatchObject({ revisionOfId: original.id, adjustedFromId: original.id, status: 'completed' });
    expect(Array.from(store.documents.values()).map((document) => document.id)).toEqual(expect.arrayContaining([original.id, revised.id]));
  });

  it('12. supports multiple revisions only from the latest effective return', () => {
    const { store, customer, product } = createHarness();
    const first = completeReturn(store, customer, product);
    const second = reviseReturn(store, first);
    const third = reviseReturn(store, second);
    expect(() => reviseReturn(store, first)).toThrow('DOCUMENT_ALREADY_ADJUSTED');
    expect(store.getById(second.id).adjustedById).toBe(third.id);
    expect(third.revisionOfId).toBe(first.id);
  });

  it('13. cancellation reverses only the effective revision', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    const revised = reviseReturn(store, original);
    store.cancelPosDocument(revised.id);
    expect(store.getById(revised.id).status).toBe('cancelled');
    expect(stock(store, product.id)).toBe(10);
    expect(netCash(store)).toBe(0);
  });

  it('14. rejects a stale completed-return version without side effects', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    const staleVersion = original.version;
    store.updateDocument(original.id, { note: 'newer metadata' }, { expectedVersion: original.version });
    const before = { stock: stock(store, product.id), cash: store.getCashbookEntries(), debt: store.getCustomerDebtLedger(customer.id) };
    expect(() => reviseReturn(store, original, {}, { expectedVersion: staleVersion, requireVersion: true })).toThrow('DOCUMENT_VERSION_CONFLICT');
    expect({ stock: stock(store, product.id), cash: store.getCashbookEntries(), debt: store.getCustomerDebtLedger(customer.id) }).toEqual(before);
  });

  it('15. retrying the original revision is idempotently rejected with no duplicate effects', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    reviseReturn(store, original);
    const before = { stock: stock(store, product.id), cash: store.getCashbookEntries().length, debt: store.getCustomerDebtLedger(customer.id).length };
    expect(() => reviseReturn(store, original)).toThrow('DOCUMENT_ALREADY_ADJUSTED');
    expect({ stock: stock(store, product.id), cash: store.getCashbookEntries().length, debt: store.getCustomerDebtLedger(customer.id).length }).toEqual(before);
  });

  it('16. persists revision lineage, inventory, debt, credit, and cashbook across reload', () => {
    const { runtimeFilePath, store, customer, product } = createHarness();
    createDebt(store, customer, product);
    const original = completeReturn(store, customer, product, { allocationMode: 'refund', refundAmount: 100000 });
    const revised = reviseReturn(store, original, { allocationMode: 'split', debtOffsetAmount: 25000, refundAmount: 75000 });
    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getById(original.id).adjustedById).toBe(revised.id);
    expect(reloaded.getById(revised.id)).toMatchObject({ debtOffsetAmount: 25000, refundAmount: 75000 });
    expect(stock(reloaded, product.id)).toBe(stock(store, product.id));
    expect(reloaded.getCustomerDebtSummary(customer.id)).toEqual(store.getCustomerDebtSummary(customer.id));
    expect(reloaded.getCashbookEntries()).toEqual(store.getCashbookEntries());
  });

  it('17. API returns 409 for a stale revision and a retry cannot duplicate effects', async () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    store.updateDocument(original.id, { note: 'newer metadata' }, { expectedVersion: original.version });
    const handler = createPosApiHandler(store, {});
    const server = createServer(async (request, response) => {
      if (!(await handler(request, response))) {
        response.statusCode = 404;
        response.end();
      }
    });
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/pos/documents/${original.id}/revise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: original.version, allocationMode: 'refund', debtOffsetAmount: 0, refundAmount: 100000 })
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: 'DOCUMENT_VERSION_CONFLICT' });
    expect(store.getById(original.id).adjustedById).toBeUndefined();
  });

  it('18. backend rejects unsupported historical revision with the UI-facing typed error', () => {
    const { store, customer, product } = createHarness();
    const original = completeReturn(store, customer, product);
    store.documents.set(original.id, { ...store.documents.get(original.id), isHistorical: true });
    expect(() => reviseReturn(store, store.getById(original.id))).toThrow('HISTORICAL_DOCUMENT_REVISION_UNSUPPORTED');
  });

  it('19. source sale cancellation reverses only the effective revised return', () => {
    const { store, customer, product } = createHarness();
    const sale = createDebt(store, customer, product, 300000);
    let returnDraft = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id
    });
    returnDraft = store.updateDocument(returnDraft.id, {
      items: returnDraft.items.map((item) => ({ ...item, quantity: 1 })),
      allocationMode: 'debt_offset',
      debtOffsetAmount: 100000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0
    });
    const originalReturn = store.completeDocument(returnDraft.id);
    const revisedReturn = reviseReturn(store, originalReturn, {
      items: originalReturn.items.map((item) => ({ ...item, quantity: 2 })),
      allocationMode: 'debt_offset',
      debtOffsetAmount: 200000,
      refundAmount: 0
    });

    expect(store.getCompletedReturnsForLineage(sale.id).map((item) => item.id)).toEqual([revisedReturn.id]);
    const cancelledSale = store.cancelPosDocument(sale.id);

    expect(cancelledSale.status).toBe('cancelled');
    expect(store.getById(originalReturn.id)).toMatchObject({ status: 'completed', adjustedById: revisedReturn.id });
    expect(store.getById(revisedReturn.id).status).toBe('cancelled');
    expect(store.hasCompletedReturnForDocument(sale.id)).toBe(false);
    expect(stock(store, product.id)).toBe(10);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(0);
  });

  it('20. cancelled effective return no longer blocks revising its source sale', () => {
    const { store, customer, product } = createHarness();
    const sale = createDebt(store, customer, product, 300000);
    let returnDraft = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: sale.id
    });
    returnDraft = store.updateDocument(returnDraft.id, {
      items: returnDraft.items.map((item) => ({ ...item, quantity: 1 })),
      allocationMode: 'debt_offset',
      debtOffsetAmount: 100000,
      refundAmount: 0,
      receivedAmount: 0,
      paidAmount: 0
    });
    const originalReturn = store.completeDocument(returnDraft.id);
    const revisedReturn = reviseReturn(store, originalReturn);
    store.cancelPosDocument(revisedReturn.id);

    expect(store.getCompletedReturnsForLineage(sale.id)).toEqual([]);
    expect(store.hasCompletedReturnForDocument(sale.id)).toBe(false);

    const revisedSale = store.reviseDocument(sale.id, {
      items: sale.items.map((item) => ({ ...item, quantity: 2 })),
      receivedAmount: 0,
      paidAmount: 0,
      useCredit: false,
      adjustmentReason: 'Điều chỉnh sau khi hủy phiếu trả hiệu lực'
    });

    expect(revisedSale).toMatchObject({ status: 'completed', revisionOfId: sale.id });
    expect(store.getById(sale.id).adjustedById).toBe(revisedSale.id);
    expect(stock(store, product.id)).toBe(8);
    expect(store.getCustomerDebtSummary(customer.id).receivableDebt).toBe(200000);
  });
});
