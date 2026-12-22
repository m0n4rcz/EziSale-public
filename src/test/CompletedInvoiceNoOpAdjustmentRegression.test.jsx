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
  id: 'cust-999',
  code: 'KH-999',
  name: 'Khách hàng VIP 999',
  debt: 0,
  credit: 0,
  netBalance: 0
};

const invoiceHdTam999 = {
  id: 'sales-999',
  code: 'HD_TAM_999',
  kind: 'sales',
  status: 'completed',
  version: 1,
  customer,
  items: [
    {
      id: 'line-999',
      productId: 'prod-001',
      code: 'SP001',
      name: 'Nước ngọt Coca',
      unit: 'Lon',
      quantity: 5,
      price: 10000,
      total: 50000
    }
  ],
  discount: 0,
  fee: 0,
  paymentMethod: 'cash',
  receivedAmount: 50000,
  paidAmount: 50000,
  changeAmount: 0,
  useCredit: false,
  creditUsed: 0,
  orderDepositAmount: 0,
  note: undefined,
  invoiceDate: undefined,
  createdAt: '2026-10-17T12:00:00.000Z',
  completedAt: '2026-10-17T12:00:00.000Z'
};

const returnDocTam999 = {
  id: 'return-999',
  code: 'TH_TAM_999',
  kind: 'return',
  status: 'completed',
  version: 1,
  customer,
  items: [
    {
      id: 'line-ret-999',
      productId: 'prod-001',
      code: 'SP001',
      name: 'Nước ngọt Coca',
      unit: 'Lon',
      quantity: 1,
      price: 10000,
      total: 10000
    }
  ],
  discount: 0,
  fee: 0,
  paymentMethod: 'cash',
  receivedAmount: 0,
  paidAmount: 0,
  refundAmount: 10000,
  debtOffsetAmount: 0,
  allocationMode: 'refund',
  note: undefined,
  invoiceDate: undefined,
  createdAt: '2026-10-17T12:00:00.000Z',
  completedAt: '2026-10-17T12:00:00.000Z'
};

function mockBootstrap(source = invoiceHdTam999) {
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
    customer,
    summary: { outstandingDebt: 0 },
    debtSummary: { receivableDebt: 0, availableCredit: 0, netBalance: 0 },
    debtLedger: [],
    history: []
  });
}

function openUpdateTab(draft = invoiceHdTam999, source = invoiceHdTam999) {
  sessionStorage.setItem(
    'pos_session_state',
    JSON.stringify({
      tabs: [{ id: `update-${source.id}`, documentId: source.id, label: `Update ${source.code}`, kind: source.kind }],
      activeTabId: `update-${source.id}`,
      screenMode: source.kind,
      currentPage: 'pos',
      updateDrafts: { [`update-${source.id}`]: structuredClone(draft) }
    })
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

describe('Completed Document No-Op Adjustment Regression Tests (HD_TAM_999)', () => {
  describe('1. Backend PosDocumentsStore: Immutability & No-Op patch validation', () => {
    it('1.1. Allows no-op patch on completed invoice HD_TAM_999 without throwing COMPLETED_DOCUMENT_IMMUTABLE', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-noop-test-'));
      tempDirs.push(tempDir);
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });
      const prod = store.createProduct({ id: 'p1', code: 'SP1', name: 'Bia', basePrice: 300000, stockOnHand: 100 });

      const doc = store.createDocument({ kind: 'sales', customer });
      store.updateDocument(doc.id, {
        items: [{ id: 'line-1', productId: prod.id, code: prod.code, name: prod.name, unit: 'Thùng', quantity: 1, price: 300000 }]
      });
      const completed = store.completeDocument(doc.id);
      expect(completed.status).toBe('completed');
      expect(completed.note).toBeUndefined();
      expect(completed.invoiceDate).toBeUndefined();

      // No-op patch with empty object must NOT throw
      const noOpPatched = store.updateDocument(completed.id, {}, { expectedVersion: completed.version });
      expect(noOpPatched.id).toBe(completed.id);
      expect(noOpPatched.status).toBe('completed');
      expect(noOpPatched.version).toBe(completed.version + 1);

      // No-op patch with undefined note & invoiceDate must NOT throw
      const undefinedPatched = store.updateDocument(completed.id, { note: undefined, invoiceDate: undefined }, { expectedVersion: noOpPatched.version });
      expect(undefinedPatched.id).toBe(completed.id);
      expect(undefinedPatched.version).toBe(noOpPatched.version + 1);
    });

    it('1.2. Allows updating note or invoiceDate on completed document in-place', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-note-test-'));
      tempDirs.push(tempDir);
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });
      const prod = store.createProduct({ id: 'p1', code: 'SP1', name: 'Bia', basePrice: 300000, stockOnHand: 100 });

      const doc = store.createDocument({ kind: 'sales', customer });
      store.updateDocument(doc.id, {
        items: [{ id: 'line-1', productId: prod.id, code: prod.code, name: prod.name, unit: 'Thùng', quantity: 1, price: 300000 }]
      });
      const completed = store.completeDocument(doc.id);

      const notePatched = store.updateDocument(completed.id, { note: 'Giao sau 17h' }, { expectedVersion: completed.version });
      expect(notePatched.note).toBe('Giao sau 17h');

      const datePatched = store.updateDocument(completed.id, { invoiceDate: '2026-10-18T08:00:00.000Z' }, { expectedVersion: notePatched.version });
      expect(datePatched.invoiceDate).toBe('2026-10-18T08:00:00.000Z');
      expect(datePatched.note).toBe('Giao sau 17h');
    });

    it('1.3. Strictly preserves immutability: Rejects direct modifications of items, customer, staff, or payments', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-immut-test-'));
      tempDirs.push(tempDir);
      const runtimePath = join(tempDir, 'pos-runtime.json');
      const store = new PosDocumentsStore({ runtimeFilePath: runtimePath });
      const prod = store.createProduct({ id: 'p1', code: 'SP1', name: 'Bia', basePrice: 300000, stockOnHand: 100 });

      const doc = store.createDocument({ kind: 'sales', customer });
      store.updateDocument(doc.id, {
        items: [{ id: 'line-1', productId: prod.id, code: prod.code, name: prod.name, unit: 'Thùng', quantity: 1, price: 300000 }]
      });
      const completed = store.completeDocument(doc.id);

      expect(() => {
        store.updateDocument(completed.id, { items: [{ id: 'line-1', productId: prod.id, quantity: 10, price: 300000 }] });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

      expect(() => {
        store.updateDocument(completed.id, { customerId: 'other-cust' });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

      expect(() => {
        store.updateDocument(completed.id, { paidAmount: 0 });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');

      expect(() => {
        store.updateDocument(completed.id, { staff: 'Người khác' });
      }).toThrow('COMPLETED_DOCUMENT_IMMUTABLE');
    });
  });

  describe('2. Frontend UI Workflow: HD_TAM_999 adjustment behavior', () => {
    it('2.1. Không sửa gì -> Lưu điều chỉnh: thành công, không báo lỗi "Chứng từ đã hoàn tất hoặc đã hủy", tab đóng lại', async () => {
      mockBootstrap(invoiceHdTam999);
      openUpdateTab(invoiceHdTam999, invoiceHdTam999);

      const patchSpy = vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => ({
        ...invoiceHdTam999,
        ...patch,
        version: invoiceHdTam999.version + 1
      }));
      const reviseSpy = vi.spyOn(api, 'revisePosDocument');

      render(<App />);

      // Verify Update tab is currently open
      expect(await screen.findByRole('button', { name: 'LƯU ĐIỀU CHỈNH' })).toBeInTheDocument();

      // Click Lưu điều chỉnh without making any changes
      fireEvent.click(screen.getByRole('button', { name: 'LƯU ĐIỀU CHỈNH' }));

      // Wait for save to complete
      await waitFor(() => {
        expect(patchSpy).toHaveBeenCalledTimes(1);
      });

      // Crucial: Must NOT call revisePosDocument (does not pollute history with empty revision)
      expect(reviseSpy).not.toHaveBeenCalled();

      // Crucial: Must NOT display the misleading error
      expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();

      // Informative feedback must be displayed
      expect(await screen.findByText(/Hóa đơn HD_TAM_999 không có thay đổi/i)).toBeInTheDocument();
    });

    it('2.2. Có sửa thông tin (items/giá/số lượng) -> Lưu điều chỉnh: tạo bản điều chỉnh mới qua revisePosDocument', async () => {
      mockBootstrap(invoiceHdTam999);
      const modifiedDraft = structuredClone(invoiceHdTam999);
      modifiedDraft.items[0].quantity = 10;
      modifiedDraft.items[0].total = 100000;
      modifiedDraft.receivedAmount = 100000;
      modifiedDraft.paidAmount = 100000;

      openUpdateTab(modifiedDraft, invoiceHdTam999);

      const patchSpy = vi.spyOn(api, 'patchPosDocument');
      const reviseSpy = vi.spyOn(api, 'revisePosDocument').mockImplementation(async (id, patch) => ({
        ...invoiceHdTam999,
        ...patch,
        id: 'sales-999-rev-1',
        code: 'HD_TAM_999-DC1',
        revisionOfId: invoiceHdTam999.id
      }));

      render(<App />);

      fireEvent.click(await screen.findByRole('button', { name: 'LƯU ĐIỀU CHỈNH' }));

      await waitFor(() => {
        expect(reviseSpy).toHaveBeenCalledTimes(1);
      });

      expect(patchSpy).not.toHaveBeenCalled();
      expect(reviseSpy.mock.calls[0][1].items[0].quantity).toBe(10);
      expect(await screen.findByText(/Đã lưu điều chỉnh HD_TAM_999-DC1/i)).toBeInTheDocument();
    });

    it('2.3. Phiếu trả hàng TH_TAM_999: Không sửa gì -> Lưu điều chỉnh: không báo lỗi, thông báo đúng', async () => {
      mockBootstrap(returnDocTam999);
      openUpdateTab(returnDocTam999, returnDocTam999);

      const patchSpy = vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => ({
        ...returnDocTam999,
        ...patch,
        version: returnDocTam999.version + 1
      }));
      const reviseSpy = vi.spyOn(api, 'revisePosDocument');

      render(<App />);

      fireEvent.click(await screen.findByRole('button', { name: 'LƯU ĐIỀU CHỈNH' }));

      await waitFor(() => {
        expect(patchSpy).toHaveBeenCalledTimes(1);
      });

      expect(reviseSpy).not.toHaveBeenCalled();
      expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
      expect(await screen.findByText(/Phiếu trả TH_TAM_999 không có thay đổi/i)).toBeInTheDocument();
    });
  });
});
