import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '../App';
import { MobileTopBar } from '../components/mobile/MobileTopBar';
import { DraftCloseConfirmModal } from '../components/modals/DraftCloseConfirmModal';
import { OrderReturnsPage } from '../pages/OrderReturnsPage';
import { isUnmodifiedReturnDraft, isMeaningfulReturnDraft } from '../lib/pos';
import * as api from '../lib/api';
import type { Customer, InvoiceTab, PosDocumentState } from '../types/sales';

const defaultGuestCustomer: Customer = {
  id: 'guest-new',
  code: 'KH_LE',
  name: 'Khách lẻ',
  phone: '',
  debt: 0,
  creator: 'Quản trị viên',
  createdAt: '2026-11-01'
};

const realCustomer: Customer = {
  id: 'cust-01',
  code: 'KH0001',
  name: 'Anh Hùng - Thầu Xây Dựng',
  phone: '0909112233',
  debt: 500000,
  creator: 'Quản trị viên',
  createdAt: '2026-11-01'
};

function makeBaseReturnDoc(overrides: Partial<PosDocumentState> = {}): PosDocumentState {
  return {
    id: 'return-001',
    code: 'TH_TAM_001',
    kind: 'return',
    status: 'draft',
    customer: defaultGuestCustomer,
    items: [],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    changeAmount: 0,
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 0,
    createdAt: '2026-11-27T01:00:00.000Z',
    ...overrides
  };
}

describe('Return Draft Close Flow & Mobile Modal Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem('ezisale_token', 'test-token');
    localStorage.setItem(
      'ezisale_user',
      JSON.stringify({
        id: 'cs01-admin',
        username: 'admin_cs01',
        name: 'Quản trị viên (Chi nhánh Trung tâm)',
        role: 'admin',
        storeCode: 'CS01',
        storeName: 'Chi nhánh Trung tâm'
      })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. PURE DIRTY-CHECK LOGIC (isUnmodifiedReturnDraft)
  // =========================================================================
  describe('1. isUnmodifiedReturnDraft / isMeaningfulReturnDraft', () => {
    it('treats freshly opened invoice-linked return (all items quantity=0) as unmodified', () => {
      const doc = makeBaseReturnDoc({
        referenceDocumentId: 'sales-001',
        customer: realCustomer,
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP0001',
            name: 'Vòi Lavabo Lạnh',
            unit: 'Cái',
            quantity: 0,
            originQuantity: 3,
            price: 245000,
            total: 0,
            lineKind: 'return',
            note: 'Ghi chú copy từ hóa đơn gốc'
          }
        ]
      });

      expect(isUnmodifiedReturnDraft(doc)).toBe(true);
      expect(isMeaningfulReturnDraft(doc)).toBe(false);
    });

    it('treats invoice-linked return with quantity > 0, exchange item, note, fee, or discount as modified', () => {
      const withQty = makeBaseReturnDoc({
        referenceDocumentId: 'sales-001',
        customer: realCustomer,
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP0001',
            name: 'Vòi Lavabo Lạnh',
            unit: 'Cái',
            quantity: 1,
            originQuantity: 3,
            price: 245000,
            total: 245000,
            lineKind: 'return'
          }
        ]
      });
      expect(isUnmodifiedReturnDraft(withQty)).toBe(false);

      const withExchange = makeBaseReturnDoc({
        referenceDocumentId: 'sales-001',
        customer: realCustomer,
        items: [
          {
            id: 'line-ex',
            index: 1,
            code: 'SP0002',
            name: 'Sen cây tắm',
            unit: 'Bộ',
            quantity: 1,
            price: 1590000,
            total: 1590000,
            lineKind: 'exchange'
          }
        ]
      });
      expect(isUnmodifiedReturnDraft(withExchange)).toBe(false);

      const withNote = makeBaseReturnDoc({
        referenceDocumentId: 'sales-001',
        customer: realCustomer,
        note: 'Khách đổi mẫu'
      });
      expect(isUnmodifiedReturnDraft(withNote)).toBe(false);

      const withFee = makeBaseReturnDoc({
        referenceDocumentId: 'sales-001',
        customer: realCustomer,
        fee: 50000
      });
      expect(isUnmodifiedReturnDraft(withFee)).toBe(false);
    });

    it('treats empty quick return as unmodified, and quick return with item or customer as modified', () => {
      const emptyQuick = makeBaseReturnDoc({
        id: 'local-return-1',
        code: '',
        customer: defaultGuestCustomer,
        items: []
      });
      expect(isUnmodifiedReturnDraft(emptyQuick)).toBe(true);

      const quickWithCustomer = makeBaseReturnDoc({
        id: 'local-return-1',
        customer: realCustomer,
        items: []
      });
      expect(isUnmodifiedReturnDraft(quickWithCustomer)).toBe(false);

      const quickWithItem = makeBaseReturnDoc({
        id: 'local-return-1',
        customer: defaultGuestCustomer,
        items: [
          {
            id: 'line-1',
            index: 1,
            code: 'SP0001',
            name: 'Đèn LED 9W',
            unit: 'Cái',
            quantity: 1,
            price: 75000,
            total: 75000,
            lineKind: 'return'
          }
        ]
      });
      expect(isUnmodifiedReturnDraft(quickWithItem)).toBe(false);
    });
  });

  // =========================================================================
  // 2. MOBILE MODAL OPACITY & NO BLEED-THROUGH
  // =========================================================================
  describe('2. MobileTopBar & DraftCloseConfirmModal opacity and return copy', () => {
    it('MobileTopBar hides tab sheet behind confirmation dialog and uses opaque bg-white (no bleed-through)', () => {
      const tabs: InvoiceTab[] = [
        { id: 'sales-1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 'return-1', label: 'Trả hàng 1', kind: 'return', hasItems: true }
      ];
      const onCloseTab = vi.fn();

      render(
        <MobileTopBar
          mode="return"
          tabs={tabs}
          activeTabId="return-1"
          activeItemCount={1}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={onCloseTab}
        />
      );

      // Open dropdown
      fireEvent.click(screen.getByText('Trả hàng 1').closest('button')!);
      expect(screen.getByText('Đơn hàng đang mở (2)')).toBeInTheDocument();

      // Click close on return tab
      fireEvent.click(screen.getByTestId('mobile-dropdown-close-return-1'));

      // Confirmation modal opens with solid bg-white and return copy
      const confirmWrapper = screen.getByTestId('mobile-confirm-close-tab-modal');
      const dialog = within(confirmWrapper).getByRole('dialog');
      expect(dialog.className).toContain('bg-white');
      expect(dialog.className).not.toContain('bg-white/98');
      expect(screen.getByText(/Phiếu trả hàng đang có thay đổi chưa hoàn tất/i)).toBeInTheDocument();

      // Underlying tab sheet is hidden while confirm dialog is visible -> zero bleed-through!
      expect(screen.queryByText('Đơn hàng đang mở (2)')).not.toBeInTheDocument();
    });

    it('MobileTopBar with confirmCloseExternally delegates directly to onCloseTab without duplicate modal', () => {
      const tabs: InvoiceTab[] = [
        { id: 'return-1', label: 'Trả hàng 1', kind: 'return', hasItems: true }
      ];
      const onCloseTab = vi.fn();

      render(
        <MobileTopBar
          mode="return"
          tabs={tabs}
          activeTabId="return-1"
          activeItemCount={2}
          confirmCloseExternally={true}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={onCloseTab}
        />
      );

      fireEvent.click(screen.getByText('Trả hàng 1').closest('button')!);
      fireEvent.click(screen.getByTestId('mobile-dropdown-close-return-1'));

      expect(screen.queryByTestId('mobile-confirm-close-tab-modal')).not.toBeInTheDocument();
      expect(onCloseTab).toHaveBeenCalledWith('return-1');
    });

    it('DraftCloseConfirmModal renders opaque bg-white and return-specific copy when documentKind="return"', () => {
      const onClose = vi.fn();
      const onConfirmDiscard = vi.fn();

      render(
        <DraftCloseConfirmModal
          invoiceCode="TH_TAM_019"
          customerName="Anh Hùng"
          documentKind="return"
          onClose={onClose}
          onConfirmDiscard={onConfirmDiscard}
        />
      );

      const dialog = screen.getByRole('dialog');
      expect(dialog.className).toContain('bg-white');
      expect(dialog.className).not.toContain('bg-white/95');
      expect(screen.getByText('Đóng phiếu trả hàng chưa hoàn tất?')).toBeInTheDocument();
      expect(screen.getByText('MÃ PHIẾU TRẢ HÀNG')).toBeInTheDocument();
      expect(screen.getByText('TH_TAM_019')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /hủy phiếu trả hàng/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /quay lại làm tiếp/i })).toBeInTheDocument();
    });
  });

  // =========================================================================
  // 3. END-TO-END DESKTOP FLOW IN App.tsx
  // =========================================================================
  describe('3. App Desktop Return Tab Close & No Orphan Draft Flow', () => {
    function setupAppApiMocks(extraDocs: PosDocumentState[] = []) {
      vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue(extraDocs);
      vi.spyOn(api, 'listCustomers').mockResolvedValue([defaultGuestCustomer, realCustomer]);
      vi.spyOn(api, 'listProducts').mockResolvedValue([
        {
          id: 'prod-1',
          code: 'SP0001',
          name: 'Vòi Lavabo Lạnh',
          unit: 'Cái',
          basePrice: 245000,
          category: 'Thiết bị vệ sinh',
          stockOnHand: 20
        }
      ]);
      vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([
        {
          id: 'sales-src-1',
          code: 'HD000010',
          customerId: realCustomer.id,
          customerName: realCustomer.name,
          createdAt: '2026-11-26T09:00:00.000Z',
          total: 735000,
          paidAmount: 735000,
          status: 'completed',
          items: [
            {
              id: 'src-line-1',
              index: 1,
              productId: 'prod-1',
              code: 'SP0001',
              name: 'Vòi Lavabo Lạnh',
              unit: 'Cái',
              quantity: 3,
              originQuantity: 3,
              price: 245000,
              total: 735000
            }
          ]
        } as any
      ]);
      vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
      vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
      vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
      vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
      vi.spyOn(api, 'listStaff').mockResolvedValue([
        { id: 'staff-1', code: 'admin_cs01', name: 'Quản trị viên (Chi nhánh Trung tâm)', role: 'admin', status: 'active' } as any
      ]);
      vi.spyOn(api, 'listWarehouses').mockResolvedValue([
        { code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true }
      ]);
      vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
      vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
      vi.spyOn(api, 'getDashboardReport').mockResolvedValue({
        revenue: 0,
        invoiceCount: 0,
        newCustomerCount: 0,
        returnTotal: 0,
        recentRevenue: [],
        topProducts: []
      } as any);
      vi.spyOn(api, 'getReportSummary').mockResolvedValue({
        totalRevenue: 0,
        totalProfit: 0,
        orderCount: 0,
        returnCount: 0
      } as any);
      vi.spyOn(api, 'getCustomerLedger').mockResolvedValue({
        customer: realCustomer,
        summary: { totalSales: 0, totalReturns: 0, outstandingDebt: 0, netRevenue: 0 },
        debtSummary: { receivableDebt: 0, availableCredit: 0, netBalance: 0 },
        debtLedger: [],
        history: []
      } as any);
    }

    it('Untouched invoice-linked return closes WITHOUT modal and deletes server draft (no orphan draft)', async () => {
      const untouchedReturnDraft = makeBaseReturnDoc({
        id: 'return-untouched-1',
        code: 'TH_TAM_101',
        referenceDocumentId: 'sales-src-1',
        customer: realCustomer,
        items: [
          {
            id: 'line-1',
            index: 1,
            productId: 'prod-1',
            code: 'SP0001',
            name: 'Vòi Lavabo Lạnh',
            unit: 'Cái',
            quantity: 0,
            originQuantity: 3,
            price: 245000,
            total: 0,
            lineKind: 'return'
          }
        ]
      });

      setupAppApiMocks([]);
      vi.spyOn(api, 'createPosDocument').mockResolvedValue(untouchedReturnDraft as any);
      const deleteSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: 'return-untouched-1' });

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      });

      // Open Return Invoice Modal and select invoice HD000010
      const openReturnBtns = screen.getAllByRole('button', { name: /trả hàng/i });
      fireEvent.click(openReturnBtns[0]);

      await waitFor(() => {
        expect(screen.getByText('HD000010')).toBeInTheDocument();
      });
      const selectBtn = screen.getByRole('button', { name: /^Chọn$/i });
      fireEvent.click(selectBtn);

      await waitFor(() => {
        expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
      });

      // Click close on untouched Trả hàng 1
      const closeButtons = screen.getAllByLabelText('Đóng tab');
      fireEvent.click(closeButtons[closeButtons.length - 1]);

      // Should NOT show confirmation modal
      expect(screen.queryByText('Đóng phiếu trả hàng chưa hoàn tất?')).not.toBeInTheDocument();

      // Should immediately delete server draft and remove tab (no orphan draft)
      await waitFor(() => {
        expect(deleteSpy).toHaveBeenCalledWith('return-untouched-1');
        expect(screen.queryByText('Trả hàng 1')).not.toBeInTheDocument();
      });
    });

    it('Edited invoice-linked return SHOWS confirmation modal on close; confirming deletes draft cleanly', async () => {
      const createdReturnDraft = makeBaseReturnDoc({
        id: 'return-edited-1',
        code: 'TH_TAM_102',
        referenceDocumentId: 'sales-src-1',
        customer: realCustomer,
        items: [
          {
            id: 'line-1',
            index: 1,
            productId: 'prod-1',
            code: 'SP0001',
            name: 'Vòi Lavabo Lạnh',
            unit: 'Cái',
            quantity: 0,
            originQuantity: 3,
            price: 245000,
            total: 0,
            lineKind: 'return'
          }
        ]
      });

      setupAppApiMocks([]);
      vi.spyOn(api, 'createPosDocument').mockResolvedValue(createdReturnDraft as any);
      vi.spyOn(api, 'patchPosDocument').mockImplementation(async (_id, patch) => ({
        ...createdReturnDraft,
        ...patch
      }) as any);
      const deleteSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: 'return-edited-1' });

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      });

      // Open Return Invoice Modal and select invoice HD000010
      const openReturnBtns = screen.getAllByRole('button', { name: /trả hàng/i });
      fireEvent.click(openReturnBtns[0]);

      await waitFor(() => {
        expect(screen.getByText('HD000010')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /^Chọn$/i }));

      await waitFor(() => {
        expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
      });

      // Edit return draft: increase quantity on line 1 (click "+" button)
      const plusBtns = screen.getAllByRole('button', { name: /tăng số lượng|\+/i });
      fireEvent.click(plusBtns[0]);

      // Now click close on Trả hàng 1
      const closeButtons = screen.getAllByLabelText('Đóng tab');
      fireEvent.click(closeButtons[closeButtons.length - 1]);

      // Confirmation modal MUST appear
      await waitFor(() => {
        expect(screen.getByText('Đóng phiếu trả hàng chưa hoàn tất?')).toBeInTheDocument();
        expect(screen.getByText('TH_TAM_102')).toBeInTheDocument();
      });
      expect(deleteSpy).not.toHaveBeenCalled();

      // Click "Quay lại làm tiếp" -> keeps tab open
      fireEvent.click(screen.getByRole('button', { name: /quay lại làm tiếp/i }));
      await waitFor(() => {
        expect(screen.queryByText('Đóng phiếu trả hàng chưa hoàn tất?')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
      expect(deleteSpy).not.toHaveBeenCalled();

      // Click close again and confirm discard
      const closeButtonsAgain = screen.getAllByLabelText('Đóng tab');
      fireEvent.click(closeButtonsAgain[closeButtonsAgain.length - 1]);
      await waitFor(() => {
        expect(screen.getByText('Đóng phiếu trả hàng chưa hoàn tất?')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /hủy phiếu trả hàng/i }));

      await waitFor(() => {
        expect(deleteSpy).toHaveBeenCalledWith('return-edited-1');
        expect(screen.queryByText('Trả hàng 1')).not.toBeInTheDocument();
      });
    });

    it('Quick return (untouched) never calls createPosDocument and closes immediately without modal or orphan draft', async () => {
      setupAppApiMocks([]);
      const createSpy = vi.spyOn(api, 'createPosDocument');
      const deleteSpy = vi.spyOn(api, 'deletePosDraftDocument').mockResolvedValue({ success: true, id: '' });

      render(<App />);

      await waitFor(() => {
        expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
      });

      // Open Return Invoice Modal and click "Trả nhanh"
      const openReturnBtns = screen.getAllByRole('button', { name: /trả hàng/i });
      fireEvent.click(openReturnBtns[0]);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /trả nhanh/i })).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /trả nhanh/i }));

      await waitFor(() => {
        expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
      });

      // Zero server draft created while untouched!
      expect(createSpy).not.toHaveBeenCalled();

      // Close untouched quick return tab
      const closeButtons = screen.getAllByLabelText('Đóng tab');
      fireEvent.click(closeButtons[closeButtons.length - 1]);

      // No confirmation modal, no server draft created or orphaned
      expect(screen.queryByText('Đóng phiếu trả hàng chưa hoàn tất?')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByText('Trả hàng 1')).not.toBeInTheDocument();
      });
      expect(createSpy).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. DESKTOP MANAGEMENT: RETURN DELETE CONFIRM MODAL STACKING ABOVE DETAIL MODAL
  // =========================================================================
  describe('4. OrderReturnsPage Delete Confirmation Modal Z-Index Layering', () => {
    it('renders delete confirmation modal at z-[200] above ReturnDetailSheetModal (z-[180]) and Escape closes only confirm modal', async () => {
      render(
        <OrderReturnsPage
          returns={[
            {
              id: 'ret-1',
              code: 'TH000011',
              createdAt: '2026-11-26T10:00:00.000Z',
              customerCode: 'KH0001',
              customerName: 'Anh Hùng',
              staff: 'Quản trị viên',
              total: 245000,
              paidAmount: 245000,
              rawStatus: 'completed',
              status: 'Đã trả',
              items: []
            }
          ]}
          onBackToPos={vi.fn()}
          onOpenDashboard={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onOpenInventoryAuditPage={vi.fn()}
          onOpenOrdersPage={vi.fn()}
          onOpenCustomersPage={vi.fn()}
          onOpenSuppliersPage={vi.fn()}
          onOpenPurchaseOrdersPage={vi.fn()}
          onOpenCashbookPage={vi.fn()}
          onOpenReportsPage={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onDeleteReturn={vi.fn()}
        />
      );

      // Click row to open ReturnDetailSheetModal (z-[180])
      fireEvent.click(screen.getByText('TH000011'));
      const detailDialog = await screen.findByRole('dialog');
      expect(detailDialog.className).toContain('z-[180]');

      // Click "Xóa" button inside ReturnDetailSheetModal
      const deleteBtn = within(detailDialog).getByRole('button', { name: /xóa/i });
      fireEvent.click(deleteBtn);

      // Delete confirmation modal backdrop MUST be above z-[180] (at z-[200])
      const confirmDialog = await screen.findByRole('dialog', { name: 'Xác nhận xóa phiếu trả hàng' });
      const confirmBackdrop = confirmDialog.parentElement as HTMLElement;
      expect(confirmBackdrop.className).toContain('z-[200]');

      // Pressing Escape closes ONLY the delete confirmation modal, keeping detail modal open
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Xác nhận xóa phiếu trả hàng' })).not.toBeInTheDocument();
      });
      const remainingDialogs = screen.getAllByRole('dialog');
      expect(remainingDialogs.length).toBe(1);
      expect(within(remainingDialogs[0]).getByText('TH000011')).toBeInTheDocument();
    });
  });
});
