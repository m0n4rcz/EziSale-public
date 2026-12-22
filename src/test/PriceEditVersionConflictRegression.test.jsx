import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import App from '../App';
import * as api from '../lib/api';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const customer = {
  id: 'guest-new', code: 'KH_MOI', name: 'Khách mới', debt: 0,
  creator: 'Quản trị viên', createdAt: '2026-09-15'
};

const initialDraft = {
  id: 'price-race-draft', code: 'HD_PRICE_RACE', kind: 'sales', status: 'draft', version: 5,
  customer,
  items: [{
    id: 'price-line-1', productId: 'product-1', index: 1, code: 'SP-RACE',
    name: 'Race product', unit: 'Cái', quantity: 1, basePrice: 100_000,
    price: 100_000, discountType: 'amount', discountValue: 0, total: 100_000,
    lineKind: 'sales'
  }],
  discount: 0, fee: 0, paidAmount: 0, receivedAmount: 0,
  paymentMethod: 'cash', createdAt: '2026-09-15T08:00:00.000Z'
};

const tempDirs = [];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mockBootstrap(documentGetter) {
  vi.spyOn(api, 'listPosDocumentDetails').mockImplementation(async () => [structuredClone(documentGetter())]);
  vi.spyOn(api, 'listCustomers').mockResolvedValue([customer]);
  vi.spyOn(api, 'listProducts').mockResolvedValue([]);
  vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
  vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
  vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
  vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
  vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
  vi.spyOn(api, 'listStaff').mockResolvedValue([{ id: 'staff-1', name: 'Quản trị viên', status: 'active' }]);
  vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
  vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
  vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
  vi.spyOn(api, 'getDashboardReport').mockResolvedValue({});
  vi.spyOn(api, 'getReportSummary').mockResolvedValue({});
  vi.spyOn(api, 'getCustomerLedger').mockResolvedValue({
    customer,
    summary: { outstandingDebt: 0, receivableDebt: 0, availableCredit: 0, refundableCredit: 0, netBalance: 0 },
    debtSummary: { receivableDebt: 0, availableCredit: 0, refundableCredit: 0, netBalance: 0 },
    entries: []
  });
}

async function renderVersionedDraft({ patchDelay = 20, startingDocument = initialDraft } = {}) {
  let serverDocument = structuredClone(startingDocument);
  const patchTrace = [];
  const completeTrace = [];
  mockBootstrap(() => serverDocument);

  vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch, expectedVersion) => {
    patchTrace.push({ id, expectedVersion, serverVersionBefore: serverDocument.version, patch: structuredClone(patch) });
    await delay(patchDelay);
    if (expectedVersion !== serverDocument.version) {
      throw new Error('DOCUMENT_VERSION_CONFLICT');
    }
    serverDocument = {
      ...serverDocument,
      ...patch,
      id,
      customer: patch.customer ?? serverDocument.customer,
      items: patch.items ?? serverDocument.items,
      version: serverDocument.version + 1
    };
    return structuredClone(serverDocument);
  });

  vi.spyOn(api, 'completePosDocument').mockImplementation(async (id, expectedVersion) => {
    completeTrace.push({ id, expectedVersion, serverVersionBefore: serverDocument.version });
    if (expectedVersion !== serverDocument.version) throw new Error('DOCUMENT_VERSION_CONFLICT');
    serverDocument = { ...serverDocument, status: 'completed', version: serverDocument.version + 1 };
    return structuredClone(serverDocument);
  });

  sessionStorage.setItem('pos_session_state', JSON.stringify({
    tabs: [{ id: initialDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
    activeTabId: initialDraft.id,
    screenMode: 'sales',
    currentPage: 'pos',
    updateDrafts: {}
  }));

  const view = render(<App />);
  await screen.findByText('Race product');
  fireEvent.click(screen.getByRole('button', { name: 'Mở giá bán Race product' }));
  return {
    ...view,
    patchTrace,
    completeTrace,
    getServerDocument: () => serverDocument,
    salePriceInput: () => screen.getByLabelText('Giá bán'),
    basePriceInput: () => screen.getByLabelText('Đơn giá')
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('PriceEditVersionConflictRegression', () => {
  it('1. saves one price change with the current version', async () => {
    const h = await renderVersionedDraft();
    fireEvent.change(h.salePriceInput(), { target: { value: '90.000' } });
    await waitFor(() => expect(h.getServerDocument().items[0].price).toBe(90_000));
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5]);
  });

  it('2. serializes repeated price changes and propagates each returned version', async () => {
    const h = await renderVersionedDraft({ patchDelay: 30 });
    fireEvent.change(h.salePriceInput(), { target: { value: '1' } });
    fireEvent.change(h.salePriceInput(), { target: { value: '12' } });
    fireEvent.change(h.salePriceInput(), { target: { value: '95.000' } });
    await waitFor(() => expect(h.getServerDocument().items[0].price).toBe(95_000));
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5, 6, 7]);
    expect(screen.queryByText(/được thay đổi ở nơi khác/i)).not.toBeInTheDocument();
  });

  it('3. onChange followed by Enter, Tab and blur does not emit a duplicate PATCH', async () => {
    const h = await renderVersionedDraft();
    const input = h.salePriceInput();
    fireEvent.change(input, { target: { value: '80.000' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.blur(input);
    await waitFor(() => expect(h.getServerDocument().items[0].price).toBe(80_000));
    expect(h.patchTrace).toHaveLength(1);
  });

  it('4. price then quantity persists sequentially without a false conflict', async () => {
    const h = await renderVersionedDraft({ patchDelay: 40 });
    fireEvent.change(h.salePriceInput(), { target: { value: '85.000' } });
    fireEvent.change(screen.getByDisplayValue('1'), { target: { value: '3' } });
    await waitFor(() => expect(h.getServerDocument().items[0].quantity).toBe(3), { timeout: 1500 });
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5, 6]);
  });

  it('5. quantity then price coalesces the pending input state without conflict', async () => {
    const h = await renderVersionedDraft();
    fireEvent.change(screen.getByDisplayValue('1'), { target: { value: '4' } });
    fireEvent.change(h.salePriceInput(), { target: { value: '75.000' } });
    await waitFor(() => expect(h.getServerDocument().items[0]).toMatchObject({ quantity: 4, price: 75_000 }));
    expect(h.patchTrace).toHaveLength(1);
  });

  it('6. preserves real stale-client rejection in the TEMP DB store', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-price-version-'));
    tempDirs.push(dir);
    const store = new PosDocumentsStore({ runtimeFilePath: join(dir, 'test.sqlite') });
    const created = store.createDocument({ kind: 'sales' });
    const clientA = store.updateDocument(created.id, { items: initialDraft.items }, { expectedVersion: created.version });
    const clientB = structuredClone(clientA);
    store.updateDocument(clientB.id, { note: 'newer client B' }, { expectedVersion: clientB.version });
    expect(() => store.updateDocument(clientA.id, { note: 'stale client A' }, { expectedVersion: clientA.version }))
      .toThrow('DOCUMENT_VERSION_CONFLICT');
  });

  it('7. reloads the current server version and then accepts a price edit', async () => {
    const h = await renderVersionedDraft();
    fireEvent.change(h.salePriceInput(), { target: { value: '70.000' } });
    await waitFor(() => expect(h.getServerDocument().version).toBe(6));
    const currentServerDocument = structuredClone(h.getServerDocument());
    h.unmount();
    vi.restoreAllMocks();
    sessionStorage.clear();
    const reloaded = await renderVersionedDraft({ startingDocument: currentServerDocument });
    fireEvent.change(reloaded.salePriceInput(), { target: { value: '60.000' } });
    await waitFor(() => expect(reloaded.getServerDocument().items[0].price).toBe(60_000));
    expect(reloaded.patchTrace[0].expectedVersion).toBe(6);
  });

  it('8. quantity autosave completes without a false version conflict', async () => {
    const h = await renderVersionedDraft();
    fireEvent.change(screen.getByDisplayValue('1'), { target: { value: '2' } });
    await waitFor(() => expect(h.getServerDocument().items[0].quantity).toBe(2), { timeout: 1500 });
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5]);
  });

  it('9. confirm immediately after a price edit waits for PATCH and completes with its returned version', async () => {
    const h = await renderVersionedDraft({ patchDelay: 50 });
    fireEvent.change(h.salePriceInput(), { target: { value: '65.000' } });
    fireEvent.click(screen.getByRole('button', { name: 'THANH TOÁN' }));
    await waitFor(() => expect(h.getServerDocument().status).toBe('completed'));
    expect(h.completeTrace).toEqual([{ id: initialDraft.id, expectedVersion: 6, serverVersionBefore: 6 }]);
  });

  it('10. sequential base-price and discount mutations use increasing versions without duplicate side effects', async () => {
    const h = await renderVersionedDraft({ patchDelay: 30 });
    fireEvent.change(h.basePriceInput(), { target: { value: '200.000' } });
    fireEvent.change(screen.getByLabelText('Giảm giá', { selector: '#discount-value-price-line-1' }), { target: { value: '10.000' } });
    await waitFor(() => expect(h.patchTrace).toHaveLength(2));
    await waitFor(() => expect(h.getServerDocument().version).toBe(7));
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5, 6]);
    expect(screen.queryByText(/được thay đổi ở nơi khác/i)).not.toBeInTheDocument();
  });

  it('11. Copy all then Paste into the same order propagates returned version and allows subsequent editing without conflict', async () => {
    const h = await renderVersionedDraft({ patchDelay: 20 });
    
    // 1. Click Copy toàn đơn
    const copyAllBtn = screen.getByRole('button', { name: /Copy toàn đơn/i });
    fireEvent.click(copyAllBtn);

    // 2. Click Paste
    const pasteBtn = screen.getByRole('button', { name: /Paste hàng/i });
    fireEvent.click(pasteBtn);

    // 3. Wait for paste to persist to server with expectedVersion 5 -> serverVersion 6
    await waitFor(() => expect(h.getServerDocument().items).toHaveLength(2));
    await waitFor(() => expect(h.getServerDocument().version).toBe(6));

    // 4. Now modify price of item 0 (should use expectedVersion 6, NOT stale 5)
    fireEvent.change(h.salePriceInput(), { target: { value: '88.000' } });
    await waitFor(() => expect(h.getServerDocument().items[0].price).toBe(88_000));
    await waitFor(() => expect(h.getServerDocument().version).toBe(7));

    // 5. Verify the patch trace serialized [5, 6] correctly
    expect(h.patchTrace.map((entry) => entry.expectedVersion)).toEqual([5, 6]);
    expect(screen.queryByText(/được thay đổi ở nơi khác/i)).not.toBeInTheDocument();
  });
});
