import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';

// @ts-ignore
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-ignore
import { createPosApiHandler } from '../server/routes/posApi.js';
import { CashbookPage, type CashbookEntry } from '../pages/CashbookPage';
import { EditManualCashbookModal } from '../components/modals/EditManualCashbookModal';

const dummyNav = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseEntryPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn()
};

describe('Manual Cashbook Edit & Delete Regression Suite', () => {
  const tempDirs: string[] = [];
  const servers: any[] = [];

  const createTempStore = () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-manual-cashbook-test-'));
    tempDirs.push(dir);
    return new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json')
    });
  };

  async function startTestServer(options: any = {}) {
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

    if (!address || typeof address === 'string') {
      throw new Error('Failed to resolve test server address');
    }

    return { baseUrl: `http://127.0.0.1:${address.port}`, store };
  }

  afterEach(async () => {
    cleanup();
    while (servers.length) {
      const s = servers.pop();
      try {
        await new Promise((resolve) => s.close(resolve));
      } catch {}
    }
  });

  // =========================================================================
  // 1. BACKEND STORE UNIT TESTS
  // =========================================================================
  describe('PosDocumentsStore: Manual Cashbook CRUD', () => {
    it('1. createCashbookEntry creates manual entry and getCashbookEntries reflects it', () => {
      const store = createTempStore();
      const entry = store.createCashbookEntry({
        type: 'receipt',
        amount: 250000,
        category: 'Thu khác',
        partnerName: 'Anh Minh',
        paymentMethod: 'Tiền mặt',
        note: 'Tiền hoàn ứng'
      });

      expect(entry.id).toBeTruthy();
      expect(entry.code).toMatch(/^PT\d+/);
      expect(entry.amount).toBe(250000);

      const entries = store.getCashbookEntries();
      const found = entries.find((e: any) => e.id === entry.id || e.sourceId === entry.id);
      expect(found).toBeTruthy();
      expect(found.amount).toBe(250000);
      expect(found.partnerName).toBe('Anh Minh');
    });

    it('2. updateCashbookEntry updates amount, category, partnerName, and note', () => {
      const store = createTempStore();
      const created = store.createCashbookEntry({
        type: 'receipt',
        amount: 300000,
        category: 'Thu khác',
        partnerName: 'Chị Lan',
        paymentMethod: 'Tiền mặt',
        note: 'Ghi chú ban đầu'
      });

      const updated = store.updateCashbookEntry(created.id, {
        amount: 450000,
        category: 'Thu bán tài sản',
        partnerName: 'Chị Lan Hương',
        paymentMethod: 'Chuyển khoản',
        note: 'Ghi chú sau cập nhật'
      });

      expect(updated.amount).toBe(450000);
      expect(updated.category).toBe('Thu bán tài sản');
      expect(updated.partnerName).toBe('Chị Lan Hương');
      expect(updated.paymentMethod).toBe('Chuyển khoản');
      expect(updated.note).toBe('Ghi chú sau cập nhật');

      const reloaded = store.getCashbookEntries().find((e: any) => e.id === created.id);
      expect(reloaded.amount).toBe(450000);
      expect(reloaded.category).toBe('Thu bán tài sản');
    });

    it('3. updateCashbookEntry rejects zero or negative amounts', () => {
      const store = createTempStore();
      const created = store.createCashbookEntry({
        type: 'payment',
        amount: 200000,
        category: 'Chi khác'
      });

      expect(() => {
        store.updateCashbookEntry(created.id, { amount: 0 });
      }).toThrow('CASHBOOK_ENTRY_INVALID');

      expect(() => {
        store.updateCashbookEntry(created.id, { amount: -50000 });
      }).toThrow('CASHBOOK_ENTRY_INVALID');
    });

    it('4. updateCashbookEntry throws on non-existent entry id', () => {
      const store = createTempStore();
      expect(() => {
        store.updateCashbookEntry('non-existent-id', { amount: 100000 });
      }).toThrow('CASHBOOK_ENTRY_NOT_FOUND');
    });

    it('5. deleteCashbookEntry deletes manual entry and recalculates running balance', () => {
      const store = createTempStore();
      const e1 = store.createCashbookEntry({ type: 'receipt', amount: 500000 });
      const e2 = store.createCashbookEntry({ type: 'payment', amount: 200000 });

      expect(store.getCashbookEntries().length).toBe(2);

      const delResult = store.deleteCashbookEntry(e2.id);
      expect(delResult.deleted).toBe(true);

      const remaining = store.getCashbookEntries();
      expect(remaining.length).toBe(1);
      expect(remaining[0].id).toBe(e1.id);
      expect(remaining[0].balance).toBe(500000);
    });

    it('6. deleteCashbookEntry throws on non-existent entry id', () => {
      const store = createTempStore();
      expect(() => {
        store.deleteCashbookEntry('unknown-cash-id');
      }).toThrow('CASHBOOK_ENTRY_NOT_FOUND');
    });
  });

  // =========================================================================
  // 2. HTTP REST API HANDLER TESTS
  // =========================================================================
  describe('PosApi: PUT & DELETE /api/cashbook/entries/:id', () => {
    it('7. PUT /api/cashbook/entries/:id updates manual entry via HTTP', async () => {
      const { baseUrl, store } = await startTestServer();
      const created = store.createCashbookEntry({
        type: 'receipt',
        amount: 150000,
        partnerName: 'Người nộp 1'
      });

      const res = await fetch(`${baseUrl}/api/cashbook/entries/${created.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 250000,
          partnerName: 'Người nộp 1 đã sửa'
        })
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.amount).toBe(250000);
      expect(json.partnerName).toBe('Người nộp 1 đã sửa');
    });

    it('8. DELETE /api/cashbook/entries/:id deletes manual entry via HTTP', async () => {
      const { baseUrl, store } = await startTestServer();
      const created = store.createCashbookEntry({
        type: 'payment',
        amount: 80000,
        partnerName: 'Nhà sách'
      });

      const res = await fetch(`${baseUrl}/api/cashbook/entries/${created.id}`, {
        method: 'DELETE'
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.deleted).toBe(true);

      const remaining = store.getCashbookEntries();
      expect(remaining.find((e: any) => e.id === created.id)).toBeUndefined();
    });
  });

  // =========================================================================
  // 3. FRONTEND UI INTEGRATION TESTS (CashbookPage)
  // =========================================================================
  describe('CashbookPage: Manual Entry Action Buttons & Modals', () => {
    const manualReceipt: CashbookEntry = {
      id: 'cash-000001',
      code: 'PT000001',
      type: 'receipt',
      sourceType: 'manual-cashbook',
      sourceId: 'cash-000001',
      partnerName: 'Khách A',
      category: 'Thu khác',
      amount: 350000,
      balance: 350000,
      paymentMethod: 'Tiền mặt',
      note: 'Ghi chú thu',
      createdAt: '2026-11-08T10:00:00.000Z'
    };

    const manualPayment: CashbookEntry = {
      id: 'cash-000002',
      code: 'PC000001',
      type: 'payment',
      sourceType: 'manual',
      sourceId: 'cash-000002',
      partnerName: 'Bảo vệ',
      category: 'Lương nhân viên',
      amount: 150000,
      balance: 200000,
      paymentMethod: 'Chuyển khoản',
      note: 'Ứng lương',
      createdAt: '2026-11-08T11:00:00.000Z'
    };

    it('9. Renders "Chỉnh sửa" and "Xóa" buttons for manual receipt when handlers are provided', () => {
      render(
        <CashbookPage
          {...dummyNav}
          entries={[manualReceipt]}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onUpdateManualEntry={vi.fn()}
          onDeleteManualEntry={vi.fn()}
        />
      );

      const editBtn = screen.getByTitle('Chỉnh sửa phiếu thu');
      const deleteBtn = screen.getByTitle('Xóa phiếu thu');
      expect(editBtn).toBeTruthy();
      expect(deleteBtn).toBeTruthy();
    });

    it('10. Renders "Chỉnh sửa phiếu chi" and "Xóa phiếu chi" for manual payment', () => {
      render(
        <CashbookPage
          {...dummyNav}
          entries={[manualPayment]}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onUpdateManualEntry={vi.fn()}
          onDeleteManualEntry={vi.fn()}
        />
      );

      const editBtn = screen.getByTitle('Chỉnh sửa phiếu chi');
      const deleteBtn = screen.getByTitle('Xóa phiếu chi');
      expect(editBtn).toBeTruthy();
      expect(deleteBtn).toBeTruthy();
    });

    it('11. Clicking "Chỉnh sửa" opens EditManualCashbookModal and submits updated data', async () => {
      const updateSpy = vi.fn().mockResolvedValue(undefined);

      render(
        <CashbookPage
          {...dummyNav}
          entries={[manualReceipt]}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onUpdateManualEntry={updateSpy}
          onDeleteManualEntry={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTitle('Chỉnh sửa phiếu thu'));

      // Modal appears
      expect(screen.getByText(/Chỉnh sửa phiếu thu - PT000001/i)).toBeTruthy();

      // Change amount
      const amountInput = screen.getByLabelText(/Số tiền thu \(VNĐ\)/i);
      fireEvent.change(amountInput, { target: { value: '500000' } });

      // Click "Lưu thay đổi"
      const saveBtn = screen.getByRole('button', { name: /Lưu thay đổi/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith(
          'cash-000001',
          expect.objectContaining({
            amount: 500000,
            category: 'Thu khác',
            partnerName: 'Khách A'
          })
        );
      });
    });

    it('12. Clicking "Xóa" opens confirmation modal and confirming calls onDeleteManualEntry', async () => {
      const deleteSpy = vi.fn().mockResolvedValue(undefined);

      render(
        <CashbookPage
          {...dummyNav}
          entries={[manualPayment]}
          customers={[]}
          onReceivePayment={vi.fn()}
          onCreateManualEntry={vi.fn()}
          onUpdateManualEntry={vi.fn()}
          onDeleteManualEntry={deleteSpy}
        />
      );

      fireEvent.click(screen.getByTitle('Xóa phiếu chi'));

      // Modal appears
      expect(screen.getByText(/Xác nhận xóa phiếu chi/i)).toBeTruthy();
      expect(screen.getAllByText('PC000001').length).toBeGreaterThanOrEqual(1);

      // Click confirm delete button
      const confirmDeleteBtn = screen.getAllByRole('button', { name: 'Xóa phiếu chi' }).slice(-1)[0];
      fireEvent.click(confirmDeleteBtn);

      await waitFor(() => {
        expect(deleteSpy).toHaveBeenCalledWith('cash-000002');
      });
    });
  });
});
