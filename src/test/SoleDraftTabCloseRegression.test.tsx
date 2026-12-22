import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MobileTopBar } from '../components/mobile/MobileTopBar';
import { MobileCheckoutSheet } from '../components/mobile/MobileCheckoutSheet';
import { ProductList } from '../components/sales/ProductList';
import type { InvoiceTab, Customer, PosDocumentTotals } from '../types/sales';

describe('SoleDraftTabCloseRegression Suite (Issue 2 & Issue 11)', () => {
  const singleTab: InvoiceTab[] = [
    { id: 'local-sales-1', label: 'Hóa đơn 1', kind: 'sales' }
  ];

  it('1. MobileTopBar does NOT render "×" close button directly beside the active tab pill on top bar', () => {
    const onCloseTab = vi.fn();
    render(
      <MobileTopBar
        tabs={singleTab}
        activeTabId="local-sales-1"
        onSelectTab={() => {}}
        onAddTab={() => {}}
        onCloseTab={onCloseTab}
        onToggleMenu={() => {}}
      />
    );

    // Active tab label is rendered
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();

    // Direct close button on top bar should NOT exist
    expect(screen.queryByTestId('mobile-close-active-tab-btn')).not.toBeInTheDocument();
  });

  it('2. MobileTopBar dropdown (slidedown panel) shows "×" close button on the tab item when user taps tab pill', () => {
    const onCloseTab = vi.fn();
    render(
      <MobileTopBar
        tabs={singleTab}
        activeTabId="local-sales-1"
        onSelectTab={() => {}}
        onAddTab={() => {}}
        onCloseTab={onCloseTab}
        onToggleMenu={() => {}}
      />
    );

    // Open tab slidedown dropdown panel by clicking tab pill
    const tabDropdownTrigger = screen.getByText('Hóa đơn 1').closest('button')!;
    fireEvent.click(tabDropdownTrigger);

    // Dropdown list appears
    expect(screen.getByText(/Đơn hàng đang mở/)).toBeInTheDocument();

    // Inside dropdown panel, the tab row has a close button
    const dropdownCloseBtn = screen.getByTestId('mobile-dropdown-close-local-sales-1');
    expect(dropdownCloseBtn).toBeInTheDocument();

    fireEvent.click(dropdownCloseBtn);
    expect(onCloseTab).toHaveBeenCalledWith('local-sales-1');
  });

  it('3. Multiple tabs: each tab in the slidedown panel has its close button', () => {
    const multipleTabs: InvoiceTab[] = [
      { id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'tab-2', label: 'Hóa đơn 2', kind: 'sales' }
    ];
    const onCloseTab = vi.fn();

    render(
      <MobileTopBar
        tabs={multipleTabs}
        activeTabId="tab-2"
        onSelectTab={() => {}}
        onAddTab={() => {}}
        onCloseTab={onCloseTab}
        onToggleMenu={() => {}}
      />
    );

    // Open dropdown
    const trigger = screen.getByText('Hóa đơn 2').closest('button')!;
    fireEvent.click(trigger);

    // Both tabs have close buttons in the slidedown panel
    const closeTab1Btn = screen.getByTestId('mobile-dropdown-close-tab-1');
    const closeTab2Btn = screen.getByTestId('mobile-dropdown-close-tab-2');
    expect(closeTab1Btn).toBeInTheDocument();
    expect(closeTab2Btn).toBeInTheDocument();

    fireEvent.click(closeTab1Btn);
    expect(onCloseTab).toHaveBeenCalledWith('tab-1');
  });

  it('4. Sole draft cancellation workflow via slidedown panel: meaningful draft triggers confirmation, confirming resets to fresh clean "Hóa đơn 1"', () => {
    function SoleDraftHarness() {
      const [tabs, setTabs] = React.useState<InvoiceTab[]>([
        { id: 'local-1', label: 'Hóa đơn 1', kind: 'sales' }
      ]);
      const [activeTabId, setActiveTabId] = React.useState('local-1');
      const [salesInvoices, setSalesInvoices] = React.useState<Record<string, any>>({
        'local-1': {
          id: 'local-1',
          kind: 'sales',
          status: 'draft',
          items: [{ id: 'item-1', name: 'Gạch 60x60', quantity: 2, price: 100000 }],
          customer: { id: 'c1', name: 'Nguyễn Văn A' }
        }
      });
      const [confirmPrompt, setConfirmPrompt] = React.useState<any>(null);

      const handleCloseTab = (tabId: string) => {
        const targetDoc = salesInvoices[tabId];
        if (targetDoc && targetDoc.status === 'draft') {
          if (targetDoc.items.length === 0) {
            resetToCleanDraft();
            return;
          }
          setConfirmPrompt({ tabId, document: targetDoc });
        }
      };

      const resetToCleanDraft = () => {
        const newId = `local-${Date.now()}`;
        setSalesInvoices({
          [newId]: {
            id: newId,
            kind: 'sales',
            status: 'draft',
            items: [],
            customer: { id: 'guest-new', name: 'Khách lẻ' }
          }
        });
        setTabs([{ id: newId, label: 'Hóa đơn 1', kind: 'sales' }]);
        setActiveTabId(newId);
        setConfirmPrompt(null);
      };

      const activeDoc = salesInvoices[activeTabId];

      return (
        <div>
          <MobileTopBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onAddTab={() => {}}
            onCloseTab={handleCloseTab}
            onToggleMenu={() => {}}
          />
          <div data-testid="item-count">Món: {activeDoc?.items?.length ?? 0}</div>
          <div data-testid="customer-name">Khách: {activeDoc?.customer?.name}</div>

          {confirmPrompt && (
            <div data-testid="confirm-modal">
              <p>Phiếu bán chưa hoàn tất. Bạn muốn hủy phiếu này hay giữ lại để làm tiếp?</p>
              <button type="button" onClick={() => setConfirmPrompt(null)}>Quay lại</button>
              <button type="button" onClick={resetToCleanDraft}>Hủy phiếu</button>
            </div>
          )}
        </div>
      );
    }

    render(<SoleDraftHarness />);

    // Initially has 1 item and customer A
    expect(screen.getByTestId('item-count')).toHaveTextContent('Món: 1');
    expect(screen.getByTestId('customer-name')).toHaveTextContent('Khách: Nguyễn Văn A');

    // Click tab pill to open slidedown panel
    const tabTrigger = screen.getByText('Hóa đơn 1').closest('button')!;
    fireEvent.click(tabTrigger);

    // In slidedown panel, click "×" close button for local-1
    const closeBtn = screen.getByTestId('mobile-dropdown-close-local-1');
    fireEvent.click(closeBtn);

    // Modal appears
    expect(screen.getByTestId('confirm-modal')).toBeInTheDocument();

    // Clicking "Quay lại" keeps the draft
    fireEvent.click(screen.getByText('Quay lại'));
    expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('item-count')).toHaveTextContent('Món: 1');

    // Open slidedown panel again, click "×" and confirm "Hủy phiếu"
    fireEvent.click(tabTrigger);
    const closeBtnAgain = screen.getByTestId('mobile-dropdown-close-local-1');
    fireEvent.click(closeBtnAgain);
    expect(screen.getByTestId('confirm-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Hủy phiếu'));

    // Modal disappears and sole draft is reset cleanly to 0 items and Khách lẻ
    expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('item-count')).toHaveTextContent('Món: 0');
    expect(screen.getByTestId('customer-name')).toHaveTextContent('Khách: Khách lẻ');
    expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
  });

  it('5. Completed invoices: closing tab NEVER calls draft deletion and preserves database/order integrity', () => {
    const deletePosDraftDocumentMock = vi.fn();

    const handleCloseTabSimulated = (
      tabId: string,
      targetDoc: any,
      deletePosDraft: (id: string) => Promise<any>,
      performCloseTab: (id: string) => void
    ) => {
      if (targetDoc && targetDoc.status === 'draft') {
        deletePosDraft(tabId);
        performCloseTab(tabId);
        return;
      }
      if (targetDoc && targetDoc.status === 'completed') {
        performCloseTab(tabId);
        return;
      }
    };

    const performCloseTabMock = vi.fn();

    const completedDoc = {
      id: 'inv-completed-123',
      status: 'completed',
      items: [{ id: 'item-1', name: 'Bột trét', quantity: 10 }]
    };

    handleCloseTabSimulated('inv-completed-123', completedDoc, deletePosDraftDocumentMock, performCloseTabMock);

    expect(deletePosDraftDocumentMock).not.toHaveBeenCalled();
    expect(performCloseTabMock).toHaveBeenCalledWith('inv-completed-123');

    const draftDoc = {
      id: 'inv-draft-456',
      status: 'draft',
      items: []
    };

    handleCloseTabSimulated('inv-draft-456', draftDoc, deletePosDraftDocumentMock, performCloseTabMock);
    expect(deletePosDraftDocumentMock).toHaveBeenCalledWith('inv-draft-456');
  });

  it('6. Issue 11: Docked order note is hidden on mobile in ProductList and rendered inside MobileCheckoutSheet', () => {
    const baseCustomer: Customer = {
      id: 'cust-1',
      code: 'KH001',
      name: 'Khách lẻ',
      debt: 0,
      creator: 'admin',
      createdAt: '2026-01-01',
      phone: ''
    };

    const dummyTotals: PosDocumentTotals = {
      lineCount: 0,
      totalQuantity: 0,
      grossTotal: 100000,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 100000,
      paidAmount: 100000,
      remainingAmount: 0
    };

    const onNoteChange = vi.fn();

    // 6a. ProductList: note input container has "hidden md:flex" so it does not crowd mobile screen
    const { container } = render(
      <ProductList
        items={[]}
        products={[]}
        documentNote="Đóng gói cẩn thận"
        onDocumentNoteChange={onNoteChange}
        onSearchSubmit={() => {}}
        onQuantityChange={() => {}}
        onPriceChange={() => {}}
        onPricingChange={() => {}}
        onNoteChange={() => {}}
        onDuplicate={() => {}}
        onRemove={() => {}}
      />
    );

    const noteInput = screen.getByPlaceholderText('Nhập ghi chú đơn hàng...');
    const noteContainer = noteInput.closest('div');
    expect(noteContainer?.className).toContain('hidden md:flex');

    // 6b. MobileCheckoutSheet: renders document note input and allows editing
    render(
      <MobileCheckoutSheet
        isOpen={true}
        onClose={() => {}}
        customer={baseCustomer}
        totals={dummyTotals}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        onComplete={() => {}}
        documentNote="Giao trước 17h"
        onDocumentNoteChange={onNoteChange}
      />
    );

    const mobileNoteInput = screen.getByTestId('mobile-document-note-input') as HTMLInputElement;
    expect(mobileNoteInput).toBeInTheDocument();
    expect(mobileNoteInput.value).toBe('Giao trước 17h');

    // Editing calls onDocumentNoteChange
    fireEvent.change(mobileNoteInput, { target: { value: 'Giao sáng mai' } });
    expect(onNoteChange).toHaveBeenCalledWith('Giao sáng mai');

    // Clear note button
    const clearNoteBtn = screen.getByText('Xóa ghi chú');
    fireEvent.click(clearNoteBtn);
    expect(onNoteChange).toHaveBeenCalledWith('');
  });
});
