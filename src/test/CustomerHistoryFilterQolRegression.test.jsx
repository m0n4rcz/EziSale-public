import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomersPage } from '../pages/CustomersPage';
import * as api from '../lib/api';
import {
  buildCustomerHistoryPrintPayload,
  createCustomerHistoryWorkbookBuffer
} from '../server/services/printPayloadService';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return {
    ...actual,
    printCustomerHistory: vi.fn().mockResolvedValue(undefined),
    getPosDocument: vi.fn().mockResolvedValue({
      id: 'doc-ret-1',
      code: 'TH_TAM_609',
      kind: 'return',
      status: 'completed',
      items: [
        {
          id: 'item-1',
          code: 'SP001',
          name: 'KEO CHÀ RON',
          quantity: 1,
          price: 100000,
          total: 100000
        }
      ]
    })
  };
});

const sampleCustomer = {
  id: 'cust-qol',
  code: 'KH000135',
  name: 'ANH TEST',
  phone: '0901234567',
  address: '123 Đường ABC',
  debt: 0,
  createdAt: '2026-09-01'
};

const dummyNav = {
  onOpenSalesPage: vi.fn(),
  onOpenOrderInvoicesPage: vi.fn(),
  onOpenOrderReturnsPage: vi.fn(),
  onOpenInventoryPage: vi.fn(),
  onOpenInventoryChecksPage: vi.fn(),
  onOpenCustomersPage: vi.fn(),
  onOpenSuppliersPage: vi.fn(),
  onOpenPurchasesPage: vi.fn(),
  onOpenPurchaseReturnsPage: vi.fn(),
  onOpenPurchaseOrdersPage: vi.fn(),
  onOpenOrdersPage: vi.fn(),
  onOpenStaffPage: vi.fn(),
  onOpenCashbookPage: vi.fn(),
  onOpenReportsPage: vi.fn(),
  onOpenSettingsPage: vi.fn(),
  onOpenPriceBookPage: vi.fn(),
  onOpenWarrantyPage: vi.fn(),
  onOpenPromotionPage: vi.fn()
};

describe('Customer History Filter QOL Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ==========================================
  // SECTION 1: UI INLINE TESTS
  // ==========================================

  it('UI Case 1: renders 3 filters [ Phiếu mua ] [ Phiếu trả ] [ Tất cả ] and NO tfoot footer on UI', async () => {
    const ledger = {
      summary: { totalSales: 300000, totalReturns: 50000, netRevenue: 250000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 100000, status: 'completed' },
        { id: 'sale-2', code: 'HD002', invoiceDate: '2026-09-02', entryKind: 'sales', total: 200000, status: 'completed' },
        { id: 'ret-1', code: 'TH001', invoiceDate: '2026-09-03', entryKind: 'return', total: 50000, status: 'completed' }
      ]
    };

    render(<CustomerInlinePanel customer={sampleCustomer} ledger={ledger} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    // 3 filter buttons must exist
    expect(screen.getByRole('button', { name: 'Phiếu mua' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Phiếu trả' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tất cả' })).toBeInTheDocument();

    // CRITICAL REQUIREMENT: NO CỘNG / TỔNG HÀNG TRẢ / MUA RÒNG footer on UI inline
    const tfoot = document.querySelector('tfoot');
    expect(tfoot).toBeNull();
  });

  it('UI Case 2: selecting [ Phiếu mua ] shows only sales, hides returns', async () => {
    const ledger = {
      summary: { totalSales: 300000, totalReturns: 50000, netRevenue: 250000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 100000, status: 'completed' },
        { id: 'sale-2', code: 'HD002', invoiceDate: '2026-09-02', entryKind: 'sales', total: 200000, status: 'completed' },
        { id: 'ret-1', code: 'TH001', invoiceDate: '2026-09-03', entryKind: 'return', total: 50000, status: 'completed' }
      ]
    };

    render(<CustomerInlinePanel customer={sampleCustomer} ledger={ledger} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    fireEvent.click(screen.getByRole('button', { name: 'Phiếu mua' }));
    expect(screen.getByText('HD001')).toBeInTheDocument();
    expect(screen.getByText('HD002')).toBeInTheDocument();
    expect(screen.queryByText('TH001')).not.toBeInTheDocument();
    expect(document.querySelector('tfoot')).toBeNull();
  });

  it('UI Case 3: selecting [ Phiếu trả ] shows only returns, hides sales', async () => {
    const ledger = {
      summary: { totalSales: 300000, totalReturns: 50000, netRevenue: 250000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 100000, status: 'completed' },
        { id: 'ret-1', code: 'TH001', invoiceDate: '2026-09-03', entryKind: 'return', total: 50000, status: 'completed' }
      ]
    };

    render(<CustomerInlinePanel customer={sampleCustomer} ledger={ledger} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    fireEvent.click(screen.getByRole('button', { name: 'Phiếu trả' }));
    expect(screen.getByText('TH001')).toBeInTheDocument();
    expect(screen.queryByText('HD001')).not.toBeInTheDocument();
    expect(document.querySelector('tfoot')).toBeNull();
  });

  it('UI Case 4: selecting [ Tất cả ] shows both sales and returns', async () => {
    const ledger = {
      summary: { totalSales: 300000, totalReturns: 50000, netRevenue: 250000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 100000, status: 'completed' },
        { id: 'ret-1', code: 'TH001', invoiceDate: '2026-09-03', entryKind: 'return', total: 50000, status: 'completed' }
      ]
    };

    render(<CustomerInlinePanel customer={sampleCustomer} ledger={ledger} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
    expect(screen.getByText('HD001')).toBeInTheDocument();
    expect(screen.getByText('TH001')).toBeInTheDocument();
    expect(document.querySelector('tfoot')).toBeNull();
  });

  it('UI Case 5: shows appropriate empty messages for empty filters', async () => {
    const ledgerOnlySales = {
      summary: { totalSales: 100000, totalReturns: 0, netRevenue: 100000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 100000, status: 'completed' }
      ]
    };

    render(<CustomerInlinePanel customer={sampleCustomer} ledger={ledgerOnlySales} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    // Click [ Phiếu trả ] -> should show 'Không có phiếu trả'
    fireEvent.click(screen.getByRole('button', { name: 'Phiếu trả' }));
    expect(screen.getByText('Không có phiếu trả')).toBeInTheDocument();
  });

  it('UI Case 6: CustomersPage inline history panel also supports Phiếu mua, Phiếu trả, Tất cả without tfoot', async () => {
    const customerLedger = {
      summary: { totalSales: 200000, totalReturns: 50000, netRevenue: 150000, outstandingDebt: 0 },
      history: [
        { id: 's1', code: 'HD_CP_1', invoiceDate: '2026-09-01', entryKind: 'sales', total: 200000, status: 'completed' },
        { id: 'r1', code: 'TH_CP_1', invoiceDate: '2026-09-02', entryKind: 'return', total: 50000, status: 'completed' }
      ]
    };

    render(
      <CustomersPage
        {...dummyNav}
        customers={[sampleCustomer]}
        ledgerByCustomerId={{ [sampleCustomer.id]: customerLedger }}
        onSelectReturnInvoice={vi.fn()}
      />
    );

    // Expand customer row
    fireEvent.click(screen.getByText('ANH TEST'));

    // Click tab Lịch sử bán/trả hàng
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    const historyHeading = screen.getByText('Lịch sử giao dịch');
    const historyContainer = historyHeading.closest('.space-y-3');

    const salesFilterBtn = within(historyContainer).getByRole('button', { name: 'Phiếu mua' });
    const returnFilterBtn = within(historyContainer).getByRole('button', { name: 'Phiếu trả' });
    const allFilterBtn = within(historyContainer).getByRole('button', { name: 'Tất cả' });

    expect(salesFilterBtn).toBeInTheDocument();
    expect(returnFilterBtn).toBeInTheDocument();
    expect(allFilterBtn).toBeInTheDocument();
    expect(document.querySelector('tfoot')).toBeNull();

    // Click [ Phiếu mua ]
    fireEvent.click(salesFilterBtn);
    expect(screen.getByText('HD_CP_1')).toBeInTheDocument();
    expect(screen.queryByText('TH_CP_1')).not.toBeInTheDocument();

    // Click [ Phiếu trả ]
    fireEvent.click(returnFilterBtn);
    expect(screen.getByText('TH_CP_1')).toBeInTheDocument();
    expect(screen.queryByText('HD_CP_1')).not.toBeInTheDocument();
  });

  it('UI Case 7: clicking In lịch sử passes the active filter to printCustomerHistory', async () => {
    const mockPrint = vi.fn().mockResolvedValue(undefined);
    const ledger = {
      summary: { totalSales: 200000, totalReturns: 50000, netRevenue: 150000, outstandingDebt: 0 },
      history: [
        { id: 'sale-1', code: 'HD001', invoiceDate: '2026-09-01', entryKind: 'sales', total: 200000, status: 'completed' }
      ]
    };

    render(
      <CustomerInlinePanel
        customer={sampleCustomer}
        ledger={ledger}
        onPrintCustomerHistory={mockPrint}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử bán/trả hàng' }));

    // Select [ Phiếu mua ] and click In lịch sử
    fireEvent.click(screen.getByRole('button', { name: 'Phiếu mua' }));
    fireEvent.click(screen.getByRole('button', { name: /In lịch sử/i }));

    // Modal opens, submit
    const submitBtn = screen.getByRole('button', { name: 'In lịch sử' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockPrint).toHaveBeenCalledTimes(1);
    });
    expect(mockPrint).toHaveBeenCalledWith(sampleCustomer.id, expect.any(String), expect.any(String), 'sales');
  });

  // ==========================================
  // SECTION 2: PRINT PAYLOAD & CALCULATION TESTS
  // ==========================================

  // CASE 1: Phiếu mua -> Excel label = CỘNG, only sales lines appear, linesTotal = sum of sales
  it('PRINT Case 1: Phiếu mua -> Excel label = CỘNG, lines include only sales, linesTotal = tổng mua', () => {
    const customer = { name: 'ANH TEST', address: 'Bến Lức', phone: '0901234567' };
    const allLines = [
      { productName: 'Xi Măng 1', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: false },
      { productName: 'Xi Măng 2', quantity: 2, unitPrice: 100000, lineTotal: 200000, isReturn: false },
      { productName: '[Trả hàng] Keo', quantity: 1, unitPrice: 50000, lineTotal: 50000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, allLines, { filter: 'sales' });

    expect(payload.summary.totalLabel).toBe('CỘNG');
    expect(payload.summary.linesTotal).toBe(300000); // 100k + 200k
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines[0].productName).toBe('Xi Măng 1');
    expect(payload.lines[0].lineTotal).toBe(100000);
    expect(payload.lines[1].productName).toBe('Xi Măng 2');
    expect(payload.lines[1].lineTotal).toBe(200000);
  });

  // CASE 2: Phiếu trả -> Excel label = TỔNG HÀNG TRẢ, only return lines appear, linesTotal = sum of returns
  it('PRINT Case 2: Phiếu trả -> Excel label = TỔNG HÀNG TRẢ, lines include only returns, lineTotal is POSITIVE, linesTotal = 400.000', () => {
    const customer = { name: 'ANH TEST' };
    const allLines = [
      { productName: 'Hàng Mua', quantity: 1, unitPrice: 500000, lineTotal: 500000, isReturn: false },
      { productName: '[Trả hàng] A', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true },
      { productName: '[Trả hàng] B', quantity: 3, unitPrice: 100000, lineTotal: 300000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, allLines, { filter: 'return' });

    expect(payload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(payload.summary.linesTotal).toBe(400000); // 100k + 300k
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines[0].productName).toBe('[Trả hàng] A');
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[0].lineTotal).toBe(100000); // Positive lineTotal for return filter
    expect(payload.lines[1].productName).toBe('[Trả hàng] B');
    expect(payload.lines[1].quantity).toBe(3);
    expect(payload.lines[1].lineTotal).toBe(300000);
  });

  // CASE 3: Tất cả -> Excel label = MUA RÒNG, both sales and return lines appear, MUA RÒNG = tổng mua - tổng trả
  it('PRINT Case 3: Tất cả -> Excel label = MUA RÒNG, lines include both sales & return, linesTotal = tổng mua - tổng trả', () => {
    const customer = { name: 'ANH TEST' };
    const allLines = [
      { productName: 'Hàng Mua 1', quantity: 2, unitPrice: 150000, lineTotal: 300000, isReturn: false },
      { productName: '[Trả hàng] A', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, allLines, { filter: 'all' });

    expect(payload.summary.totalLabel).toBe('MUA RÒNG');
    expect(payload.summary.linesTotal).toBe(200000); // 300k - 100k
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines[0].productName).toBe('Hàng Mua 1');
    expect(payload.lines[0].lineTotal).toBe(300000);
    expect(payload.lines[1].productName).toBe('[Trả hàng] A');
    expect(payload.lines[1].lineTotal).toBe(-100000);
  });

  // CASE 4: Mua 100.000 + Trả 100.000 -> MUA RÒNG = 0 (STRICTLY NOT 200.000)
  it('PRINT Case 4: Mua 100.000 + Trả 100.000 -> MUA RÒNG = 0 (STRICTLY NOT 200.000)', () => {
    const customer = { name: 'ANH TEST' };
    const allLines = [
      { productName: 'Mua Hàng', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: false },
      { productName: '[Trả hàng] Trả Hàng', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, allLines, { filter: 'all' });

    expect(payload.summary.totalLabel).toBe('MUA RÒNG');
    expect(payload.summary.linesTotal).toBe(0); // 100k - 100k = 0
    expect(payload.summary.linesTotal).not.toBe(200000);
    expect(payload.summary.amountInWords).toBe('Không đồng');
  });

  // CASE 5: Return quantity 1 -> printed quantity = 1 (positive), printed line total = 100.000 (positive for return filter)
  it('PRINT Case 5: Return quantity 1 in return filter -> printed quantity = 1, printed line total = +100.000', () => {
    const customer = { name: 'ANH TEST' };
    const returnLine = [
      { productName: '[Trả hàng] Keo chà ron', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, returnLine, { filter: 'return' });

    // Physical quantity is strictly positive
    expect(payload.lines[0].quantity).toBe(1);
    expect(payload.lines[0].quantity).not.toBe(-1);
    expect(payload.lines[0].quantity).not.toBe(0);

    // Printed line total in return filter is positive
    expect(payload.lines[0].lineTotal).toBe(100000);
    expect(payload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(payload.summary.linesTotal).toBe(100000);
  });

  // CASE 6: Decimal return 0.72 -> printed quantity = 0.72 (positive), printed line total = +72.000 in return filter
  it('PRINT Case 6: Decimal return 0.72 in return filter -> printed quantity = 0.72, printed line total = +72.000', () => {
    const customer = { name: 'Khách Thập Phân' };
    const decimalLine = [
      { productName: '[Trả hàng] Cát Xây Tô', quantity: 0.72, unitPrice: 100000, lineTotal: 72000, isReturn: true }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, decimalLine, { filter: 'return' });

    expect(payload.lines[0].quantity).toBe(0.72);
    expect(payload.lines[0].lineTotal).toBe(72000);
    expect(payload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');
    expect(payload.summary.linesTotal).toBe(72000);
  });

  // MANDATORY USER REGRESSION: Mua 100k / Trả 100k
  // return filter: lineTotal = +100k, summary = +100k, label = TỔNG HÀNG TRẢ
  // all filter: sale lineTotal = +100k, return lineTotal = -100k, summary = 0, label = MUA RÒNG
  it('MANDATORY REGRESSION: Mua 100k / Trả 100k semantics for return filter and all filter', () => {
    const customer = { name: 'KHÁCH TEST SEMANTICS' };
    const items = [
      { productName: 'Hàng Mua', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: false },
      { productName: '[Trả hàng] Hàng Trả', quantity: 1, unitPrice: 100000, lineTotal: 100000, isReturn: true }
    ];

    // 1. return filter
    const returnPayload = buildCustomerHistoryPrintPayload(customer, items, { filter: 'return' });
    expect(returnPayload.lines).toHaveLength(1);
    expect(returnPayload.lines[0].quantity).toBe(1);
    expect(returnPayload.lines[0].lineTotal).toBe(100000); // +100k
    expect(returnPayload.summary.linesTotal).toBe(100000); // +100k
    expect(returnPayload.summary.totalLabel).toBe('TỔNG HÀNG TRẢ');

    // 2. all filter
    const allPayload = buildCustomerHistoryPrintPayload(customer, items, { filter: 'all' });
    expect(allPayload.lines).toHaveLength(2);
    expect(allPayload.lines[0].quantity).toBe(1);
    expect(allPayload.lines[0].lineTotal).toBe(100000); // sale lineTotal = +100k
    expect(allPayload.lines[1].quantity).toBe(1);
    expect(allPayload.lines[1].lineTotal).toBe(-100000); // return lineTotal = -100k
    expect(allPayload.summary.linesTotal).toBe(0); // summary = 0
    expect(allPayload.summary.totalLabel).toBe('MUA RÒNG'); // label = MUA RÒNG

    // 3. sales filter
    const salesPayload = buildCustomerHistoryPrintPayload(customer, items, { filter: 'sales' });
    expect(salesPayload.lines).toHaveLength(1);
    expect(salesPayload.lines[0].quantity).toBe(1);
    expect(salesPayload.lines[0].lineTotal).toBe(100000); // lineTotal mua dương
    expect(salesPayload.summary.linesTotal).toBe(100000); // summary dương
    expect(salesPayload.summary.totalLabel).toBe('CỘNG');
  });

  // CASE 7: Empty / dirty quantity fallback
  it('PRINT Case 7: null, undefined, empty string quantities fall back safely', () => {
    const customer = { name: 'Khách Fallback' };
    const dirtyLines = [
      { productName: 'Item Null', quantity: null, unitPrice: 10000, lineTotal: null },
      { productName: 'Item Undefined', quantity: undefined, unitPrice: 20000, lineTotal: undefined },
      { productName: 'Item EmptyStr', quantity: '', unitPrice: 30000, lineTotal: '' }
    ];

    const payload = buildCustomerHistoryPrintPayload(customer, dirtyLines);
    expect(payload.lines[0].quantity).toBe(0);
    expect(payload.lines[1].quantity).toBe(0);
    expect(payload.lines[2].quantity).toBe(0);
  });
});
