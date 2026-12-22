import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { SalesPage } from '../pages/SalesPage';
import type { Customer, PosDocumentTotals } from '../types/sales';

describe('POS Customer Search Select-All QoL Regression Tests', () => {
  const dummyCustomer: Customer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Công ty Nam Hải',
    phone: '0901234567',
    debt: 500000,
    credit: 0,
    creator: 'Admin',
    createdAt: '2026-10-02'
  };

  const dummyTotals: PosDocumentTotals = {
    lineCount: 1,
    totalQuantity: 1,
    grossTotal: 1000000,
    discountTotal: 0,
    feeTotal: 0,
    netTotal: 1000000,
    paidAmount: 1000000,
    remainingAmount: 0
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Clicking on customer search input calls select() to select all text', () => {
    const selectSpy = vi.spyOn(HTMLInputElement.prototype, 'select');

    render(
      <PaymentSidebar
        mode="sales"
        customer={dummyCustomer}
        totals={dummyTotals}
        customers={[dummyCustomer]}
        onAssignCustomer={vi.fn()}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)') as HTMLInputElement;
    expect(searchInput.value).toBe('Công ty Nam Hải');

    fireEvent.click(searchInput);
    expect(selectSpy).toHaveBeenCalled();
  });

  it('2. Focusing customer search input calls select() to select all text', () => {
    const selectSpy = vi.spyOn(HTMLInputElement.prototype, 'select');

    render(
      <PaymentSidebar
        mode="sales"
        customer={dummyCustomer}
        totals={dummyTotals}
        customers={[dummyCustomer]}
        onAssignCustomer={vi.fn()}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)') as HTMLInputElement;
    fireEvent.focus(searchInput);
    expect(selectSpy).toHaveBeenCalled();
  });

  it('3. Typing replaces the selected customer name and updates search suggestions', () => {
    const onAssignCustomer = vi.fn();

    render(
      <PaymentSidebar
        mode="sales"
        customer={dummyCustomer}
        totals={dummyTotals}
        customers={[
          dummyCustomer,
          {
            id: 'cust-2',
            code: 'KH002',
            name: 'Đại lý Minh Phát',
            phone: '0987654321',
            debt: 0,
            creator: 'Admin',
            createdAt: '2026-10-02'
          }
        ]}
        onAssignCustomer={onAssignCustomer}
      />
    );

    const searchInput = screen.getByPlaceholderText('Tìm khách hàng (F4)') as HTMLInputElement;
    expect(searchInput.value).toBe('Công ty Nam Hải');

    // User clicks input (selects all) and types new search
    fireEvent.click(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Minh Phát' } });

    expect(searchInput.value).toBe('Minh Phát');
    expect(screen.getByText('Đại lý Minh Phát')).toBeInTheDocument();
  });

  it('4. Global F4 shortcut in SalesPage opens customer chooser and focuses search input', () => {
    render(
      <SalesPage
        {...({
          tabs: [{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }],
          activeTabId: 'tab-1',
          items: [],
          customer: dummyCustomer,
          customers: [dummyCustomer],
          products: [],
          totals: dummyTotals,
          status: 'draft',
          paymentMethod: 'cash',
          invoiceDate: '2026-10-02',
          onAssignCustomer: vi.fn(),
          onSelectTab: vi.fn(),
          onAddTab: vi.fn(),
          onCloseTab: vi.fn(),
          onQuantityChange: vi.fn(),
          onPriceChange: vi.fn(),
          onUnitChange: vi.fn(),
          onPriceBookChange: vi.fn(),
          onPricingChange: vi.fn(),
          onNoteChange: vi.fn(),
          onDuplicateItem: vi.fn(),
          onRemoveItem: vi.fn()
        } as any)}
      />
    );

    fireEvent.keyDown(window, { key: 'F4' });
    const searchInput = screen.getByPlaceholderText(/Tìm theo tên, số điện thoại, mã khách/i) as HTMLInputElement;

    expect(document.activeElement).toBe(searchInput);
  });
});
