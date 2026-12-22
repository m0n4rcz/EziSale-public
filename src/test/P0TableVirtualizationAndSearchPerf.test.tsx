import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OrderInvoicesPage, type OrderInvoiceRow } from '../pages/OrderInvoicesPage';
import { InventoryPage } from '../pages/InventoryPage';
import { CashbookPage, type CashbookEntry } from '../pages/CashbookPage';
import { CustomersPage } from '../pages/CustomersPage';
import { createWeakSearchIndex, normalizeSearchText } from '../lib/text';
import { formatDateTime, formatMoney, formatQty, formatSplitDateTimeParts } from '../lib/format';
import type { Customer, Product } from '../types/sales';

const navHandlers = {
  onBackToPos: vi.fn(),
  onOpenDashboard: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryAuditPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenPrintTemplatesPage: vi.fn()
};

describe('P0 Table Virtualization, Memoized Formatters & Search Index', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes ASCII & Vietnamese search text accurately and caches per reference via WeakMap', () => {
    let calls = 0;
    const indexer = createWeakSearchIndex<{ code: string; name: string }>((item) => {
      calls += 1;
      return `${item.code} ${item.name}`;
    });

    const p1 = { code: '4040 DIEM', name: 'Đá Granite Đen' };
    expect(indexer(p1)).toBe('4040 diem da granite den');
    expect(indexer(p1)).toBe('4040 diem da granite den');
    expect(calls).toBe(1);

    expect(normalizeSearchText('  HD1010   SP01 ')).toBe('hd1010 sp01');
    expect(normalizeSearchText('Đường ống nước')).toBe('duong ong nuoc');
  });

  it('formats date/time/money consistently with cached Intl formatters', () => {
    const parts = formatSplitDateTimeParts('2026-11-28T09:05:00');
    expect(parts.time).toBe('09:05');
    expect(parts.date).toBe('28/11/2026');
    expect(formatDateTime('2026-11-28T09:05:00')).toContain('28/11/2026');
    expect(formatMoney(1500000)).toBe('1.500.000');
    expect(formatQty(12.5)).toBe('12,5');
  });

  it('virtualizes OrderInvoicesPage (600 rows) to bounded DOM nodes while preserving totals and filtering', () => {
    const invoices: OrderInvoiceRow[] = Array.from({ length: 600 }, (_, i) => ({
      id: `inv-${i + 1}`,
      code: `HD${String(i + 1).padStart(4, '0')}`,
      createdAt: '2026-11-28T08:00:00.000Z',
      customerCode: `KH${String(i + 1).padStart(4, '0')}`,
      customerName: `Khách hàng ${i + 1}`,
      staff: 'Admin',
      total: 100000,
      amountDue: 100000,
      paidAmount: 100000,
      rawStatus: 'completed',
      status: 'Hoàn thành',
      items: []
    }));

    const { container } = render(
      <OrderInvoicesPage
        invoices={invoices}
        onCreateSalesTab={vi.fn()}
        {...navHandlers}
      />
    );

    const renderedDataRows = container.querySelectorAll('tbody tr:not([data-virtual-spacer])');
    expect(renderedDataRows.length).toBeGreaterThan(0);
    expect(renderedDataRows.length).toBeLessThan(60);
    expect(container.querySelector('tbody tr[data-virtual-spacer="bottom"]')).toBeInTheDocument();
    expect(screen.getByText('600 hóa đơn')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Tìm theo mã HĐ/i);
    fireEvent.change(searchInput, { target: { value: 'HD0550' } });

    const filteredDataRows = container.querySelectorAll('tbody tr:not([data-virtual-spacer])');
    expect(filteredDataRows.length).toBe(1);
    expect(screen.getByText('HD0550')).toBeInTheDocument();
    expect(screen.getByText('1 hóa đơn')).toBeInTheDocument();

    fireEvent.click(screen.getByText('HD0550'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('virtualizes InventoryPage (300 products) and filters cleanly down to 1 matching row', () => {
    const products: Product[] = Array.from({ length: 300 }, (_, i) => ({
      id: `prod-${i + 1}`,
      code: `SP${String(i + 1).padStart(4, '0')}`,
      name: `Sản phẩm mẫu số ${i + 1}`,
      productType: 'goods',
      category: 'Nhóm A',
      unit: 'Cái',
      basePrice: 50000,
      stockOnHand: 20,
      averageCost: 30000,
      active: true
    }));

    const { container } = render(
      <InventoryPage
        products={products}
        onCreateProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
        {...navHandlers}
      />
    );

    const renderedDataRows = container.querySelectorAll('tbody tr:not([data-virtual-spacer])');
    expect(renderedDataRows.length).toBeGreaterThan(0);
    expect(renderedDataRows.length).toBeLessThan(60);
    expect(screen.getByText('300 mặt hàng')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Theo mã, tên hàng...'), { target: { value: 'SP0250' } });
    expect(container.querySelectorAll('tbody tr:not([data-virtual-spacer])').length).toBe(1);
    expect(screen.getByText('SP0250')).toBeInTheDocument();
  });

  it('virtualizes CashbookPage (450 entries) with memoized rows and filters cleanly', () => {
    const entries: CashbookEntry[] = Array.from({ length: 450 }, (_, i) => ({
      id: `cb-${i + 1}`,
      code: `PT${String(i + 1).padStart(4, '0')}`,
      createdAt: '2026-11-28T08:00:00.000Z',
      partnerName: `Đối tác ${i + 1}`,
      type: 'receipt',
      amount: 100000,
      balance: 1000000,
      category: 'Thu tiền hàng',
      paymentMethod: 'Tiền mặt'
    }));

    const { container } = render(
      <CashbookPage
        entries={entries}
        customers={[]}
        onReceivePayment={vi.fn()}
        onCreateManualEntry={vi.fn()}
        {...navHandlers}
      />
    );

    const renderedDataRows = container.querySelectorAll('#cashTableBody tr:not([data-virtual-spacer])');
    expect(renderedDataRows.length).toBeGreaterThan(0);
    expect(renderedDataRows.length).toBeLessThan(60);
    expect(container.querySelector('#totalCashRecords')?.textContent).toContain('450 chứng từ');

    fireEvent.change(screen.getByPlaceholderText(/Theo mã chứng từ/i), { target: { value: 'PT0400' } });
    expect(container.querySelectorAll('#cashTableBody tr:not([data-virtual-spacer])').length).toBe(1);
    expect(screen.getByText('PT0400')).toBeInTheDocument();
  });

  it('virtualizes CustomersPage (250 customers) and filters cleanly', () => {
    const customers: Customer[] = Array.from({ length: 250 }, (_, i) => ({
      id: `kh-${i + 1}`,
      code: `KH${String(i + 1).padStart(4, '0')}`,
      name: `Khách Hàng ${i + 1}`,
      phone: `090000${String(i + 1).padStart(4, '0')}`,
      debt: i % 2 === 0 ? 100000 : 0,
      creator: 'admin',
      createdAt: '2026-11-28T08:00:00.000Z',
      active: true
    }));

    const { container } = render(
      <CustomersPage
        customers={customers}
        ledgerByCustomerId={{}}
        onCreateCustomer={vi.fn()}
        onLoadCustomerLedger={vi.fn()}
        {...navHandlers}
      />
    );

    const renderedDataRows = container.querySelectorAll('#customerTableBody tr:not([data-virtual-spacer])');
    expect(renderedDataRows.length).toBeGreaterThan(0);
    expect(renderedDataRows.length).toBeLessThan(60);
    expect(container.querySelector('#totalCustomerCount')?.textContent).toBe('250');

    fireEvent.change(screen.getByPlaceholderText(/Theo mã, tên, số điện thoại/i), { target: { value: 'KH0220' } });
    expect(container.querySelectorAll('#customerTableBody tr:not([data-virtual-spacer])').length).toBe(1);
    expect(screen.getByText('KH0220')).toBeInTheDocument();
  });
});
