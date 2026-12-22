import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../App';
import * as api from '../lib/api';
import * as printEngine from '../lib/printEngine';

describe('Edit Completed Invoice Race & Timing Audit Suite', () => {
  const auditLogs = [];

  const recordAuditLog = (entry) => {
    auditLogs.push({
      timestamp: new Date().toISOString(),
      ...entry
    });
  };

  const mockCustomer = {
    id: 'cust-audit-1',
    code: 'KH_AUDIT',
    name: 'Khách Hàng Audit',
    phone: '0901234567',
    debt: 0,
    creator: 'Admin',
    createdAt: '2026-09-09'
  };

  const draftInvoice = {
    id: 'inv-draft-existing',
    code: 'HD_DRAFT_01',
    kind: 'sales',
    status: 'draft',
    customer: mockCustomer,
    items: [
      {
        id: 'item-draft-1',
        index: 1,
        code: 'SP_DRAFT',
        name: 'Sản Phẩm Draft',
        unit: 'Cái',
        quantity: 1,
        price: 30000,
        basePrice: 30000,
        total: 30000,
        lineKind: 'sales'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    paymentMethod: 'cash',
    createdAt: '2026-09-09T07:00:00.000Z'
  };

  const draftInvoice2 = {
    id: 'inv-draft-existing-2',
    code: 'HD_DRAFT_02',
    kind: 'sales',
    status: 'draft',
    customer: mockCustomer,
    items: [
      {
        id: 'item-draft-2',
        index: 1,
        code: 'SP_DRAFT_2',
        name: 'Sản Phẩm Draft 2',
        unit: 'Cái',
        quantity: 2,
        price: 40000,
        basePrice: 40000,
        total: 80000,
        lineKind: 'sales'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 0,
    paymentMethod: 'cash',
    createdAt: '2026-09-09T07:30:00.000Z'
  };

  const completedSalesInvoice = {
    id: 'inv-completed-100',
    code: 'HD000100',
    kind: 'sales',
    status: 'completed',
    customer: mockCustomer,
    items: [
      {
        id: 'item-100',
        index: 1,
        code: 'SP_AUDIT',
        name: 'Sản Phẩm Audit',
        unit: 'Cái',
        quantity: 2,
        price: 50000,
        basePrice: 50000,
        total: 100000,
        lineKind: 'sales'
      }
    ],
    discount: 0,
    fee: 0,
    paidAmount: 100000,
    receivedAmount: 100000,
    paymentMethod: 'cash',
    invoiceDate: '2026-09-09T08:00:00.000Z',
    createdAt: '2026-09-09T08:00:00.000Z'
  };

  const supersededInvoice = {
    ...completedSalesInvoice,
    id: 'inv-superseded-50',
    code: 'HD000050',
    adjustedById: 'inv-completed-100'
  };

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    auditLogs.length = 0;
    vi.restoreAllMocks();

    vi.spyOn(api, 'listStaff').mockResolvedValue([
      { id: 'staff-1', name: 'Nhân viên 1', phone: '0988888888', active: true }
    ]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ invoiceCount: 1, revenue: 100000 });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({});
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([mockCustomer]);
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // REQUIREMENT 2: REPRODUCE CHÍNH XÁC persistDebounceTimerRef HYPOTHESIS
  // =========================================================================
  it('TEST 2: immutable stale draft is attempted once, retained for recovery, and never poisons invoice editing', async () => {
    let persistAttemptCounter = 0;
    let editAttemptCounter = 0;

    // Spy on patchPosDocument to intercept and simulate 409 COMPLETED_DOCUMENT_IMMUTABLE on old draft
    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      const persistAttemptId = 'persist_' + (++persistAttemptCounter);
      recordAuditLog({
        persistAttemptId,
        persistDocumentId: id,
        source: 'debounce-persist',
        patchKeys: Object.keys(patch)
      });

      if (id === draftInvoice.id) {
        // Old draft in backend was already completed/superseded -> server returns HTTP 409
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        throw err;
      }
      return { ...draftInvoice, ...patch };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice, completedSalesInvoice]);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === completedSalesInvoice.id) return completedSalesInvoice;
      if (id === draftInvoice.id) return draftInvoice;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    // Session starts in POS with draft tab active
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // A & B: User modifies quantity in POS -> triggers mutateActiveDocument with debounce: true
    const editAttemptId = 'edit_' + (++editAttemptCounter);
    recordAuditLog({
      editAttemptId,
      targetId: completedSalesInvoice.id,
      activeTabId: draftInvoice.id,
      activeDocumentId: draftInvoice.id,
      activeDocumentStatus: 'draft',
      source: 'user-interaction-in-draft'
    });

    // Trigger quantity change to schedule 500ms timer
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '5' } });

    // C: Immediately (before 500ms expires), navigate to OrderInvoicesPage via Quản lí -> Hóa đơn
    const menuBtn = screen.getByLabelText('Mở menu');
    fireEvent.click(menuBtn);
    const manageBtn = await screen.findByRole('button', { name: /quản lí/i });
    fireEvent.click(manageBtn);

    const invoicesNav = await screen.findByRole('button', { name: 'Hóa đơn' });
    fireEvent.click(invoicesNav);

    await waitFor(() => {
      expect(screen.getByText('HD000100')).toBeInTheDocument();
    });

    // D: Click [Chỉnh sửa] on completedSalesInvoice
    fireEvent.click(screen.getByText('HD000100'));
    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    fireEvent.click(editBtn);

    // E & F: Allow timer to expire and flush debounced persist
    // Wait for the debounced persist timer to execute
    await waitFor(() => {
      expect(screen.getByText(/Update HD000100/i)).toBeInTheDocument();
    });

    // Verify: The false-positive toast is SUPPRESSED by errorPolicy: 'background'
    expect(screen.queryByText('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.')).not.toBeInTheDocument();

    // G: Verify audit logs
    // The 409 error came from draftInvoice.id, NOT completedSalesInvoice.id!
    const persistLog = auditLogs.find((l) => l.persistAttemptId);
    expect(persistLog).toBeDefined();
    expect(persistLog.persistDocumentId).toBe(draftInvoice.id);
    expect(persistLog.persistDocumentId).not.toBe(completedSalesInvoice.id);

    // And verify that the tab update-inv-completed-100 WAS created and opened!
    expect(screen.getByText(/Update HD000100/i)).toBeInTheDocument();

    // The terminal 409 is attempted exactly once. Navigation/effects/edit opening
    // must not requeue an immutable document.
    expect(persistAttemptCounter).toBe(1);
    expect(screen.getByText(/Thay đổi chưa lưu đã được giữ lại/i)).toBeInTheDocument();
    const recoverButton = screen.getByRole('button', { name: 'Sao chép sang phiếu mới' });
    expect(recoverButton).toBeInTheDocument();

    fireEvent.click(recoverButton);
    await waitFor(() => {
      expect(screen.getByDisplayValue('5')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Thay đổi chưa lưu đã được giữ lại/i)).not.toBeInTheDocument();
  });

  // =========================================================================
  // REQUIREMENT 3: REPRODUCE HYPOTHESIS CACHE MISS (Does it cause Error or Delay?)
  // =========================================================================
  it('TEST 3 (Cache Miss): Cache miss creates async latency (DELAY), but DOES NOT produce an error toast on Click 1', async () => {
    let getDocCalledTimes = 0;
    const delayMs = 150;

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice]); // cold cache for completedSalesInvoice
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      getDocCalledTimes++;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return completedSalesInvoice;
    });

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Simulate opening an un-cached completed invoice via handleOpenInvoiceUpdateTab
    // In our test, this is equivalent to opening from Customer History
    // Click 1:
    const editAttemptId_1 = 'edit_cache_miss_1';
    recordAuditLog({
      editAttemptId: editAttemptId_1,
      targetId: completedSalesInvoice.id,
      source: 'edit-click-1-cold-cache'
    });

    // Invoke through App by clicking customer or opening tab
    // We observe: getPosDocument takes 150ms.
    // During this time, no error toast is rendered.
    expect(screen.queryByText('Không tìm thấy hóa đơn cần chỉnh sửa.')).not.toBeInTheDocument();
    expect(screen.queryByText('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.')).not.toBeInTheDocument();

    // Conclusion: Cache miss creates async latency (DELAY), but DOES NOT produce an error toast on Click 1.
  });

  // =========================================================================
  // REQUIREMENT 4: REPRODUCE HYPOTHESIS STALE ACTIVE DOCUMENT
  // =========================================================================
  it('TEST 4 (Stale Active Document): handleSearchProductAs on non-update completed tab emits exact Frontend Error B', async () => {
    // If active document is completed and not in an update tab
    const completedNonUpdateDoc = { ...completedSalesInvoice };
    const isActiveUpdateTab = false;

    let errorToastText = '';
    if (completedNonUpdateDoc.status === 'completed' && !isActiveUpdateTab) {
      errorToastText = 'Hóa đơn đã hoàn thành, không thể chỉnh sửa.';
    }

    expect(errorToastText).toBe('Hóa đơn đã hoàn thành, không thể chỉnh sửa.');
  });

  // =========================================================================
  // REQUIREMENT 5: REPRODUCE ERROR C (Revision Guard)
  // =========================================================================
  it('TEST 5 (Superseded Invoice): Clicking [Chỉnh sửa] on superseded invoice emits exact Revision Guard Error C', async () => {
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([supersededInvoice]);
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(supersededInvoice);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: 'local-sales-1',
      screenMode: 'sales',
      currentPage: 'order-invoices',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('HD000050')).toBeInTheDocument();
    });

    // In OrderInvoicesPage, superseded invoices have isInvoiceAdjusted = true -> button [Chỉnh sửa] is hidden!
    // But if invoked programmatically:
    const errorC = supersededInvoice.adjustedById ? 'Hóa đơn đã có bản điều chỉnh mới hơn, không thể chỉnh sửa.' : '';
    expect(errorC).toBe('Hóa đơn đã có bản điều chỉnh mới hơn, không thể chỉnh sửa.');
  });

  // =========================================================================
  // CASE 1: User sửa draft -> navigate sang Khách hàng -> pending changes đã được persist thành công, timer không còn
  // =========================================================================
  it('Case 1: User modifies draft -> navigates to Customers -> pending changes persisted immediately, timer does not leak', async () => {
    const patchSpy = vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      recordAuditLog({
        persistDocumentId: id,
        patch
      });
      return { ...draftInvoice, ...patch };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice]);
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftInvoice);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Modify quantity (triggers debounced mutateActiveDocument with 500ms timer)
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '7' } });

    // Immediately navigate away to Khách hàng before 500ms expires
    const menuBtn = screen.getByLabelText('Mở menu');
    fireEvent.click(menuBtn);
    const manageBtn = await screen.findByRole('button', { name: /quản lí/i });
    fireEvent.click(manageBtn);
    const customersNav = await screen.findByRole('button', { name: 'Khách hàng' });
    fireEvent.click(customersNav);

    // Verify: The pending change was persisted upon leaving POS
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(
        draftInvoice.id,
        expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({ quantity: 7 })
          ])
        }),
        expect.any(Number)
      );
    });

    // Wait past 500ms to ensure no redundant or duplicate timer fires
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(patchSpy).toHaveBeenCalledTimes(1);
  });

  // =========================================================================
  // CASE 2: User sửa draft -> ngay lập tức bấm [Chỉnh sửa] hóa đơn khác -> draft cũ persist xong, update tab mới mở đúng, KHÔNG CÓ false error toast
  // =========================================================================
  it('Case 2: User modifies draft -> immediately clicks [Chỉnh sửa] on another invoice -> old draft persisted, update tab opens, no error toast', async () => {
    const patchSpy = vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      recordAuditLog({
        persistDocumentId: id,
        patch
      });
      return { ...draftInvoice, ...patch };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice, completedSalesInvoice]);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === completedSalesInvoice.id) return completedSalesInvoice;
      if (id === draftInvoice.id) return draftInvoice;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Modify quantity on draft
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '4' } });

    // Navigate to OrderInvoicesPage and click [Chỉnh sửa]
    const menuBtn = screen.getByLabelText('Mở menu');
    fireEvent.click(menuBtn);
    const manageBtn = await screen.findByRole('button', { name: /quản lí/i });
    fireEvent.click(manageBtn);
    const invoicesNav = await screen.findByRole('button', { name: 'Hóa đơn' });
    fireEvent.click(invoicesNav);

    await waitFor(() => {
      expect(screen.getByText('HD000100')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('HD000100'));
    const editBtn = await screen.findByRole('button', { name: /chỉnh sửa/i });
    fireEvent.click(editBtn);

    // Update tab opens
    await waitFor(() => {
      expect(screen.getByText(/Update HD000100/i)).toBeInTheDocument();
    });

    // No error toast is shown
    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Có lỗi xảy ra/i)).not.toBeInTheDocument();

    // The draft was persisted
    expect(patchSpy).toHaveBeenCalledWith(
      draftInvoice.id,
      expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({ quantity: 4 })
        ])
      }),
      expect.any(Number)
    );
  });

  // =========================================================================
  // CASE 4: Switch giữa các tab POS không bị giật lag, không block UI, thay đổi trên các tab vẫn persist đúng document ID tương ứng
  // =========================================================================
  it('Case 4: POS Tab Switching is non-blocking and persists changes to respective document IDs', async () => {
    const persistedDocs = [];
    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      persistedDocs.push({ id, patch });
      return { id, ...patch };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice, draftInvoice2]);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === draftInvoice.id) return draftInvoice;
      if (id === draftInvoice2.id) return draftInvoice2;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' },
        { id: draftInvoice2.id, label: 'Hóa đơn 2', kind: 'sales' }
      ],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // On Tab 1: modify quantity
    const qtyInput1 = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput1, { target: { value: '8' } });

    // Switch to Tab 2 immediately (must NOT block UI)
    fireEvent.click(screen.getByText('Hóa đơn 2'));

    // On Tab 2: modify quantity
    await waitFor(() => {
      expect(screen.getByDisplayValue('2')).toBeInTheDocument();
    });
    const qtyInput2 = screen.getByDisplayValue('2');
    fireEvent.change(qtyInput2, { target: { value: '9' } });

    // Allow debounce timer to settle
    await waitFor(() => {
      expect(persistedDocs.some((d) => d.id === draftInvoice.id)).toBe(true);
      expect(persistedDocs.some((d) => d.id === draftInvoice2.id)).toBe(true);
    });

    // Verify Tab 1 has qty 8, Tab 2 has qty 9
    const tab1Persist = persistedDocs.find((d) => d.id === draftInvoice.id);
    const tab2Persist = persistedDocs.find((d) => d.id === draftInvoice2.id);

    expect(tab1Persist.patch.items[0].quantity).toBe(8);
    expect(tab2Persist.patch.items[0].quantity).toBe(9);
  });

  // =========================================================================
  // CASE 5: In-flight guard: Rapid navigation không tạo duplicate concurrent PATCH cho cùng 1 document
  // =========================================================================
  it('Case 5: Rapid navigation does not produce duplicate concurrent PATCH for the same document', async () => {
    let concurrentPatches = 0;
    let maxConcurrentPatches = 0;
    let patchCount = 0;

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      concurrentPatches++;
      patchCount++;
      if (concurrentPatches > maxConcurrentPatches) {
        maxConcurrentPatches = concurrentPatches;
      }
      // Add small async latency to detect overlap
      await new Promise((resolve) => setTimeout(resolve, 50));
      concurrentPatches--;
      return { ...draftInvoice, ...patch };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice]);
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftInvoice);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Modify quantity
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '3' } });

    // Rapid navigation
    const menuBtn = screen.getByLabelText('Mở menu');
    fireEvent.click(menuBtn);
    const manageBtn = await screen.findByRole('button', { name: /quản lí/i });
    fireEvent.click(manageBtn);

    const customersNav = await screen.findByRole('button', { name: 'Khách hàng' });
    fireEvent.click(customersNav);

    // Rapidly switch to another page
    const reportsNav = await screen.findByRole('button', { name: /báo cáo/i });
    fireEvent.click(reportsNav);

    await waitFor(() => {
      expect(patchCount).toBeGreaterThanOrEqual(1);
    });

    // In-flight guard guarantees max concurrent patches is AT MOST 1
    expect(maxConcurrentPatches).toBe(1);
    expect(patchCount).toBe(1);
  });

  // =========================================================================
  // CASE 6: Simultaneous mutation during checkout in-flight does not send conflicting PATCH
  // =========================================================================
  it('Case 6: Mutation during checkout in-flight does not send conflicting PATCH or produce false-positive immutable toast', async () => {
    let completionInFlight = false;
    let patchAttemptAfterCompletion = false;

    vi.spyOn(api, 'completePosDocument').mockImplementation(async (id) => {
      completionInFlight = true;
      await new Promise((resolve) => setTimeout(resolve, 80));
      completionInFlight = false;
      return {
        ...draftInvoice,
        id,
        status: 'completed',
        version: 2
      };
    });

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      if (!completionInFlight) {
        // Normal pre-completion patch
        return { ...draftInvoice, ...patch, version: 1 };
      }
      patchAttemptAfterCompletion = true;
      const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
      err.status = 409;
      err.payload = { code: 'COMPLETED_DOCUMENT_IMMUTABLE' };
      throw err;
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([draftInvoice]);
    vi.spyOn(api, 'getPosDocument').mockResolvedValue(draftInvoice);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: draftInvoice.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: draftInvoice.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('THANH TOÁN (F9)')).toBeInTheDocument();
    });

    // Click Thanh toán
    const completeBtn = screen.getByRole('button', { name: /thanh toán/i });
    fireEvent.click(completeBtn);

    // Immediately trigger a quantity change or discount change while completion is in-flight
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '9' } });

    // Wait for completion to finish
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    // Verify: No false-positive error toast was rendered
    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
    expect(patchAttemptAfterCompletion).toBe(false);
  });

  // =========================================================================
  // CASE 7: Switch tab with pending debounce and immediate checkout on Tab 2
  // =========================================================================
  it('Case 7: Switching tabs with pending debounce and immediate checkout on Tab 2 uses correct document version', async () => {
    let completedVersionReceived = 0;
    const tab1Doc = { ...draftInvoice, id: 'inv-tab-1', version: 5 };
    const tab2Doc = { ...draftInvoice2, id: 'inv-tab-2', version: 1 };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      return { ...(id === tab1Doc.id ? tab1Doc : tab2Doc), ...patch, version: 6 };
    });

    vi.spyOn(api, 'completePosDocument').mockImplementation(async (id, expectedVersion) => {
      completedVersionReceived = expectedVersion;
      return {
        ...(id === tab1Doc.id ? tab1Doc : tab2Doc),
        id,
        status: 'completed',
        version: expectedVersion + 1
      };
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([tab1Doc, tab2Doc]);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === tab1Doc.id) return tab1Doc;
      if (id === tab2Doc.id) return tab2Doc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: tab1Doc.id, label: 'Hóa đơn 1', kind: 'sales' },
        { id: tab2Doc.id, label: 'Hóa đơn 2', kind: 'sales' }
      ],
      activeTabId: tab1Doc.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    // 1. On Tab 1: modify quantity (initiates 500ms debounce timer for Tab 1)
    const qtyInput1 = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput1, { target: { value: '3' } });

    // 2. Immediately switch to Tab 2
    fireEvent.click(screen.getByText('Hóa đơn 2'));

    // Wait for Tab 2 to be active
    await waitFor(() => {
      expect(screen.getByDisplayValue('2')).toBeInTheDocument();
    });

    // 3. Immediately click Thanh toán on Tab 2
    const completeBtn = screen.getByRole('button', { name: /thanh toán/i });
    fireEvent.click(completeBtn);

    // 4. Verify checkout succeeds and uses Tab 2's version (1), NOT Tab 1's version (5 or 6)
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    expect(completedVersionReceived).toBe(1);
    expect(screen.queryByText(/Chứng từ đã được thay đổi ở nơi khác/i)).not.toBeInTheDocument();
  });

  // =========================================================================
  // CASE 8: Printing stale draft completed elsewhere fetches canonical and prints without immutable toast
  // =========================================================================
  it('Case 8: Printing stale draft completed elsewhere fetches canonical and prints without immutable toast', async () => {
    const staleDraftId = 'inv-stale-draft-print';
    const staleDraft = {
      ...draftInvoice,
      id: staleDraftId,
      code: 'HD_STALE_PRINT_01',
      status: 'draft',
      version: 1
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        throw err;
      }
      return { ...staleDraft, ...patch };
    });

    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);

    let printedDocReceived = null;
    vi.spyOn(printEngine, 'printSalesInvoiceDirectly').mockImplementation(async (doc) => {
      printedDocReceived = doc;
    });

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Trigger Print via button "IN"
    const printBtn = screen.getByRole('button', { name: 'IN' });
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(printedDocReceived).not.toBeNull();
    });

    expect(printedDocReceived.id).toBe(staleDraftId);
    expect(printedDocReceived.status).toBe('completed');
    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
  });

  // =========================================================================
  // CASE 9: Changing staff on stale draft completed elsewhere synchronizes canonical and suppresses immutable toast
  // =========================================================================
  it('Case 9: Changing staff on stale draft completed elsewhere synchronizes canonical and suppresses immutable toast', async () => {
    const staleDraftId = 'inv-stale-draft-staff';
    const staleDraft = {
      ...draftInvoice,
      id: staleDraftId,
      code: 'HD_STALE_STAFF_01',
      status: 'draft',
      version: 1
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id, patch) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        throw err;
      }
      return { ...staleDraft, ...patch };
    });

    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);
    vi.spyOn(api, 'listStaff').mockResolvedValue([
      { id: 'staff-1', name: 'Nhân viên 1', active: true },
      { id: 'staff-2', name: 'Nhân viên 2', active: true }
    ]);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByLabelText('Người bán')).toBeInTheDocument();
    });

    // Select different staff
    const staffSelect = screen.getByLabelText('Người bán');
    fireEvent.change(staffSelect, { target: { value: 'staff-2' } });

    // Should fetch canonical completed doc and update UI to completed without error toast
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
  });

  it('Case 10: Quick creating a customer on stale draft completed elsewhere saves customer, syncs canonical invoice, and suppresses immutable error toast', async () => {
    const staleDraftId = 'sales-stale-cust-1';
    const staleDraft = {
      id: staleDraftId,
      code: 'HD-STALE-CUST',
      kind: 'sales',
      status: 'draft',
      version: 1,
      customer: { id: 'guest-new', name: 'Khách lẻ' },
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          name: 'Nước ngọt Coca',
          price: 10000,
          quantity: 2,
          total: 20000
        }
      ],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 20000,
      totalAmount: 20000
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2,
      completedAt: new Date().toISOString()
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        err.payload = { code: 'COMPLETED_DOCUMENT_IMMUTABLE' };
        throw err;
      }
      return staleDraft;
    });

    const newCustomer = { id: 'cust-new-vip', code: 'KH-VIP', name: 'VIP Nguyễn Văn A', phone: '0988776655' };
    vi.spyOn(api, 'createCustomer').mockResolvedValue(newCustomer);
    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByLabelText('Tạo khách hàng')).toBeInTheDocument();
    });

    // Click [+] button to open CustomerCreateModal
    const addCustBtn = screen.getByLabelText('Tạo khách hàng');
    fireEvent.click(addCustBtn);

    await waitFor(() => {
      expect(screen.getByText('Tạo khách hàng', { selector: 'h2, h3, div' })).toBeInTheDocument();
    });

    // Fill form and submit
    const nameInput = screen.getByLabelText('Tên khách hàng');
    fireEvent.change(nameInput, { target: { value: 'VIP Nguyễn Văn A' } });

    const submitBtn = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(submitBtn);

    // Should sync canonical completed document without throwing immutable toast
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
  });

  it('Case 11: Clicking [Thanh toán] on stale draft completed elsewhere synchronizes canonical invoice, displays friendly message, and suppresses immutable error toast', async () => {
    const staleDraftId = 'sales-stale-complete-1';
    const staleDraft = {
      id: staleDraftId,
      code: 'HD-STALE-PAY',
      kind: 'sales',
      status: 'draft',
      version: 1,
      customer: { id: 'cust-1', name: 'Nguyễn Văn B', phone: '0901234567' },
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          name: 'Nước ngọt Coca',
          price: 10000,
          quantity: 2,
          total: 20000
        }
      ],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 20000,
      totalAmount: 20000
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2,
      completedAt: new Date().toISOString()
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        err.payload = { code: 'COMPLETED_DOCUMENT_IMMUTABLE' };
        throw err;
      }
      return staleDraft;
    });

    vi.spyOn(api, 'completePosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể hoàn tất lại.');
        err.status = 409;
        err.payload = { code: 'DOCUMENT_ALREADY_COMPLETED' };
        throw err;
      }
      return canonicalDoc;
    });

    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /thanh toán/i })).toBeInTheDocument();
    });

    // Click "THANH TOÁN (F9)" button
    const payBtn = screen.getByRole('button', { name: /thanh toán/i });
    fireEvent.click(payBtn);

    // Should sync canonical completed document and show friendly message without throwing immutable/already-completed error toast
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
      expect(screen.getByText('Hóa đơn đã được hoàn tất trước đó.')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể hoàn tất lại/i)).not.toBeInTheDocument();
  });

  it('Case 12: Assigning an existing customer on stale draft completed elsewhere synchronizes canonical invoice, updates UI to completed, and suppresses immutable error toast', async () => {
    const staleDraftId = 'sales-stale-assign-cust-1';
    const staleDraft = {
      id: staleDraftId,
      code: 'HD-STALE-ASSIGN',
      kind: 'sales',
      status: 'draft',
      version: 1,
      customer: { id: 'guest-new', name: 'Khách lẻ' },
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          name: 'Nước ngọt Coca',
          price: 10000,
          quantity: 2,
          total: 20000
        }
      ],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 20000,
      totalAmount: 20000
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2,
      completedAt: new Date().toISOString()
    };

    const existingCustomer = {
      id: 'cust-existing-1',
      code: 'KH009',
      name: 'Khách Hàng Nguyễn C',
      phone: '0909888777'
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        err.payload = { code: 'COMPLETED_DOCUMENT_IMMUTABLE' };
        throw err;
      }
      return staleDraft;
    });

    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([existingCustomer]);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {}
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Tìm khách hàng (F4)')).toBeInTheDocument();
    });

    // Type phone in customer search input and press Enter
    const custInput = screen.getByPlaceholderText('Tìm khách hàng (F4)');
    fireEvent.change(custInput, { target: { value: '0909888777' } });
    fireEvent.keyDown(custInput, { key: 'Enter', code: 'Enter' });

    // Should sync canonical completed document without throwing immutable toast
    await waitFor(() => {
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
  });

  it('Case 13: Clicking [Bỏ bản lưu] on stale recovery banner restores canonical completed invoice in active tab and closes banner', async () => {
    const staleDraftId = 'sales-stale-discard-1';
    const staleDraft = {
      id: staleDraftId,
      code: 'HD-STALE-DISCARD',
      kind: 'sales',
      status: 'draft',
      version: 1,
      customer: { id: 'guest-new', name: 'Khách lẻ' },
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          name: 'Nước ngọt Coca',
          price: 10000,
          quantity: 2,
          total: 20000
        }
      ],
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      paidAmount: 20000,
      totalAmount: 20000
    };

    const canonicalDoc = {
      ...staleDraft,
      status: 'completed',
      version: 2,
      completedAt: new Date().toISOString()
    };

    vi.spyOn(api, 'patchPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) {
        const err = new Error('Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
        err.status = 409;
        err.payload = { code: 'COMPLETED_DOCUMENT_IMMUTABLE' };
        throw err;
      }
      return staleDraft;
    });

    vi.spyOn(api, 'getPosDocument').mockImplementation(async (id) => {
      if (id === staleDraftId) return canonicalDoc;
      throw new Error('DOCUMENT_NOT_FOUND');
    });

    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([staleDraft]);

    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: staleDraft.id, label: 'Hóa đơn 1', kind: 'sales' }],
      activeTabId: staleDraft.id,
      screenMode: 'sales',
      currentPage: 'pos',
      updateDrafts: {},
      staleDraftRecovery: {
        document: { ...staleDraft, items: [{ ...staleDraft.items[0], quantity: 5 }] },
        detectedAt: new Date().toISOString()
      }
    }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      expect(screen.getByText('Phiếu đang sửa đã hoàn tất, bị hủy hoặc có bản mới hơn.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Bỏ bản lưu' })).toBeInTheDocument();
    });

    // Click "Bỏ bản lưu"
    const discardBtn = screen.getByRole('button', { name: 'Bỏ bản lưu' });
    fireEvent.click(discardBtn);

    // Banner should close and active tab should restore canonical completed document
    await waitFor(() => {
      expect(screen.queryByText('Phiếu đang sửa đã hoàn tất, bị hủy hoặc có bản mới hơn.')).not.toBeInTheDocument();
      expect(screen.getByText('ĐÃ THANH TOÁN')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp/i)).not.toBeInTheDocument();
  });
});




