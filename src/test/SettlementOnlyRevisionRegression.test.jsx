import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import * as api from '../lib/api';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

const customer = {
  id: 'customer-settlement-revision', code: 'KH-SR', name: 'Khach settlement revision',
  debt: 0, credit: 100000, netBalance: -100000
};

const original = {
  id: 'sales-settlement-revision', code: 'HD-SR', kind: 'sales', status: 'completed',
  customer,
  items: [{ id: 'line-1', productId: 'product-1', code: 'SP-1', name: 'San pham', unit: 'Cai', quantity: 1, price: 100000, total: 100000 }],
  discount: 0, fee: 0, paymentMethod: 'cash', receivedAmount: 0, paidAmount: 0,
  changeAmount: 0, useCredit: false, creditUsed: 0, orderDepositAmount: 0,
  createdAt: '2026-09-14T01:00:00.000Z', completedAt: '2026-09-14T01:00:00.000Z'
};

function mockBootstrap(source = original) {
  vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([structuredClone(source)]);
  vi.spyOn(api, 'listCustomers').mockResolvedValue([structuredClone(customer)]);
  vi.spyOn(api, 'listProducts').mockResolvedValue([]);
  vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
  vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
  vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
  vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
  vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
  vi.spyOn(api, 'listStaff').mockResolvedValue([]);
  vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
  vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
  vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
  vi.spyOn(api, 'getDashboardReport').mockResolvedValue({});
  vi.spyOn(api, 'getReportSummary').mockResolvedValue({});
  vi.spyOn(api, 'getCustomerLedger').mockResolvedValue({
    customer, summary: { outstandingDebt: 0 },
    debtSummary: { receivableDebt: 0, availableCredit: 100000, netBalance: -100000 }, debtLedger: [], history: []
  });
  vi.spyOn(api, 'patchPosDocument').mockImplementation(async (_id, patch) => ({ ...source, ...patch }));
}

function openUpdateTab(draft = original, source = original) {
  sessionStorage.setItem('pos_session_state', JSON.stringify({
    tabs: [{ id: `update-${source.id}`, documentId: source.id, label: `Update ${source.code}`, kind: 'sales' }],
    activeTabId: `update-${source.id}`,
    screenMode: 'sales', currentPage: 'pos',
    updateDrafts: { [`update-${source.id}`]: structuredClone(draft) }
  }));
}

function spyRevision(source = original) {
  return vi.spyOn(api, 'revisePosDocument').mockImplementation(async (_id, patch) => ({
    ...source, ...patch, id: `${source.id}-rev-1`, code: `${source.code}-DC1`, adjustedFromId: source.id
  }));
}

async function saveAdjustment() {
  fireEvent.click(await screen.findByRole('button', { name: 'LƯU ĐIỀU CHỈNH' }));
}

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('SettlementOnlyRevisionRegression UI dispatch', () => {
  it('CASE A: enabling credit with unchanged items sends useCredit=true and creditUsed=100000 to revision API', async () => {
    mockBootstrap();
    openUpdateTab();
    const revise = spyRevision();

    render(<App />);
    const checkbox = await screen.findByTestId('use-credit-checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'LƯU ĐIỀU CHỈNH' }));

    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1]).toMatchObject({ useCredit: true, creditUsed: 100000 });
  });

  it('CASE B: removing credit with unchanged items sends useCredit=false and creditUsed=0', async () => {
    const source = { ...structuredClone(original), useCredit: true, creditUsed: 100000 };
    mockBootstrap(source);
    openUpdateTab(source, source);
    const revise = spyRevision(source);

    render(<App />);
    fireEvent.click(await screen.findByTestId('use-credit-checkbox'));
    await saveAdjustment();

    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1]).toMatchObject({ useCredit: false, creditUsed: 0 });
  });

  it('CASE C1: receivedAmount-only state change dispatches revision', async () => {
    mockBootstrap();
    openUpdateTab({ ...structuredClone(original), receivedAmount: 50000 });
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1].receivedAmount).toBe(50000);
  });

  it('CASE C2: paidAmount-only state change dispatches revision', async () => {
    mockBootstrap();
    openUpdateTab({ ...structuredClone(original), paidAmount: 50000 });
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1].paidAmount).toBe(50000);
  });

  it('CASE C3: changeAmount-only state change dispatches revision', async () => {
    const source = { ...structuredClone(original), receivedAmount: 150000, paidAmount: 100000, changeAmount: 50000 };
    mockBootstrap(source);
    openUpdateTab({ ...source, changeAmount: 20000 }, source);
    const revise = spyRevision(source);
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1].changeAmount).toBe(20000);
  });

  it('CASE D: orderDepositAmount-only state change dispatches revision', async () => {
    mockBootstrap();
    openUpdateTab({ ...structuredClone(original), orderDepositAmount: 20000 });
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1].orderDepositAmount).toBe(20000);
  });

  it('CASE E: no-op update does not create a revision', async () => {
    mockBootstrap();
    openUpdateTab();
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(api.patchPosDocument).toHaveBeenCalledTimes(1));
    expect(revise).not.toHaveBeenCalled();
  });

  it('CASE F: UI-only line metadata does not create a revision', async () => {
    mockBootstrap();
    const draft = structuredClone(original);
    draft.items[0].stockWarning = 'client-only warning';
    openUpdateTab(draft);
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(api.patchPosDocument).toHaveBeenCalledTimes(1));
    expect(revise).not.toHaveBeenCalled();
  });

  it('mixed item and settlement changes dispatch one revision with both changes', async () => {
    mockBootstrap();
    const draft = structuredClone(original);
    draft.items[0] = { ...draft.items[0], quantity: 2, total: 200000 };
    draft.receivedAmount = 150000;
    draft.paidAmount = 150000;
    openUpdateTab(draft);
    const revise = spyRevision();
    render(<App />);
    await saveAdjustment();
    await waitFor(() => expect(revise).toHaveBeenCalledTimes(1));
    expect(revise.mock.calls[0][1]).toMatchObject({ receivedAmount: 150000, paidAmount: 150000 });
    expect(revise.mock.calls[0][1].items[0].quantity).toBe(2);
  });
});

function createHarness(initialCredit = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-settlement-only-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const testCustomer = store.createCustomer({ code: `KH-SO-${Date.now()}-${Math.random()}`, name: 'Khach backend settlement' });
  const product = store.createProduct({ code: `SP-SO-${Date.now()}-${Math.random()}`, name: 'San pham', unit: 'Cai', productType: 'goods', basePrice: 100000, price: 100000, stockOnHand: 100 });
  if (initialCredit > 0) store.createCustomerPayment({ customerId: testCustomer.id, amount: initialCredit, paymentMethod: 'cash' });
  return { runtimeFilePath, store, customer: testCustomer, product };
}

function completeSale(store, testCustomer, product, patch = {}) {
  const draft = store.createDocument({ kind: 'sales', customerId: testCustomer.id });
  store.updateDocument(draft.id, {
    items: [{ id: `${draft.id}-line`, productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 100000, total: 100000 }],
    useCredit: false, creditUsed: 0, receivedAmount: 0, paidAmount: 0, changeAmount: 0,
    ...patch
  });
  return store.completeDocument(draft.id);
}

describe('SettlementOnlyRevisionRegression backend contract', () => {
  it('persists a credit-only revision and reloads it', () => {
    const { runtimeFilePath, store, customer: c, product } = createHarness(100000);
    const completed = completeSale(store, c, product);
    const revised = store.reviseDocument(completed.id, { useCredit: true, creditUsed: 100000 });
    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] }).getById(revised.id);
    expect(reloaded).toMatchObject({ useCredit: true, creditUsed: 100000, receivedAmount: 0, paidAmount: 0 });
  });

  it('keeps an exact settlement-only revision chain without duplicate cash, debt, or credit', () => {
    const { store, customer: c, product } = createHarness(100000);
    const a = completeSale(store, c, product, { useCredit: true, creditUsed: 50000 });
    const b = store.reviseDocument(a.id, { useCredit: false, creditUsed: 0, receivedAmount: 100000, paidAmount: 100000 });
    const cRevision = store.reviseDocument(b.id, { useCredit: true, creditUsed: 100000, receivedAmount: 0, paidAmount: 0 });
    const summary = store.getCustomerDebtSummary(c.id);
    const cashbook = store.getCashbookEntries();

    expect(store.getById(a.id).adjustedById).toBe(b.id);
    expect(store.getById(b.id).adjustedById).toBe(cRevision.id);
    expect(summary).toMatchObject({ receivableDebt: 0, availableCredit: 0, netBalance: 0 });
    expect(cashbook.reduce((sum, entry) => sum + (entry.type === 'receipt' ? entry.amount : -entry.amount), 0)).toBe(100000);
  });

  it('cancellation and superseded-original guards preserve the settlement audit chain', () => {
    const { store, customer: c, product } = createHarness();
    const originalSale = completeSale(store, c, product, { receivedAmount: 100000, paidAmount: 100000 });
    const revised = store.reviseDocument(originalSale.id, { receivedAmount: 50000, paidAmount: 50000 });

    expect(() => store.reviseDocument(originalSale.id, { receivedAmount: 0, paidAmount: 0 })).toThrow('DOCUMENT_ALREADY_ADJUSTED');
    store.cancelPosDocument(revised.id);
    expect(() => store.reviseDocument(revised.id, { receivedAmount: 0, paidAmount: 0 })).toThrow('DOCUMENT_STATUS_INVALID');
    expect(store.getCashbookEntries().reduce((sum, entry) => sum + (entry.type === 'receipt' ? entry.amount : -entry.amount), 0)).toBe(0);
  });
});
