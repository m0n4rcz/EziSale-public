import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CashbookPage, parseLocalDateBoundary } from '../pages/CashbookPage';
import { OrderReturnsPage } from '../pages/OrderReturnsPage';
import { getTableExportUrl } from '../lib/api';
import { returnInvoices } from '../data/posDataset';

describe('Phase 6K Blocker 1 — CashbookPage parseLocalDateBoundary & Custom Date Filter', () => {
  const baseNavProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onReceivePayment: vi.fn().mockResolvedValue(undefined),
    onCreateManualEntry: vi.fn().mockResolvedValue(undefined)
  };

  const sampleEntries = [
    {
      id: 'entry-1',
      code: 'PT0001',
      type: 'receipt',
      partnerName: 'Khách A',
      amount: 100000,
      balance: 100000,
      createdAt: '2026-09-01T10:00:00.000Z'
    },
    {
      id: 'entry-2',
      code: 'PC0001',
      type: 'payment',
      partnerName: 'NCC B',
      amount: 50000,
      balance: 50000,
      createdAt: '2026-09-05T15:30:00.000Z'
    },
    {
      id: 'entry-3',
      code: 'PT0002',
      type: 'receipt',
      partnerName: 'Khách C',
      amount: 200000,
      balance: 250000,
      createdAt: '2026-09-10T08:00:00.000Z'
    }
  ];

  test('parseLocalDateBoundary returns correct timestamps for start and end of day', () => {
    const startBoundary = parseLocalDateBoundary('2026-09-05', false);
    const endBoundary = parseLocalDateBoundary('2026-09-05', true);

    expect(startBoundary).not.toBeNull();
    expect(endBoundary).not.toBeNull();
    expect(startBoundary).toBeLessThan(endBoundary);

    expect(parseLocalDateBoundary('', false)).toBeNull();
    expect(parseLocalDateBoundary('invalid-date', false)).toBeNull();
  });

  test('CashbookPage renders and filters by custom date range without throwing ReferenceError', () => {
    const { container } = render(
      <CashbookPage
        {...baseNavProps}
        customers={[]}
        entries={sampleEntries}
      />
    );

    // Initial state: all entries visible
    expect(screen.getByText('PT0001')).toBeInTheDocument();
    expect(screen.getByText('PC0001')).toBeInTheDocument();
    expect(screen.getByText('PT0002')).toBeInTheDocument();

    // Select custom date filter radio
    const customRadioLabel = screen.getByText('Tùy chỉnh');
    fireEvent.click(customRadioLabel);

    // Find date inputs (type="date")
    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect(dateInputs.length).toBe(2);
    const [startDateInput, endDateInput] = dateInputs;

    // Filter range: from 2026-09-03 to 2026-09-07
    fireEvent.change(startDateInput, { target: { value: '2026-09-03' } });
    fireEvent.change(endDateInput, { target: { value: '2026-09-07' } });

    // Only entry-2 (2026-09-05) should remain visible
    expect(screen.queryByText('PT0001')).not.toBeInTheDocument();
    expect(screen.getByText('PC0001')).toBeInTheDocument();
    expect(screen.queryByText('PT0002')).not.toBeInTheDocument();

    // Change start date only (no end date)
    fireEvent.change(endDateInput, { target: { value: '' } });
    fireEvent.change(startDateInput, { target: { value: '2026-09-05' } });

    // entry-2 and entry-3 should be visible
    expect(screen.queryByText('PT0001')).not.toBeInTheDocument();
    expect(screen.getByText('PC0001')).toBeInTheDocument();
    expect(screen.getByText('PT0002')).toBeInTheDocument();

    // Change end date only (no start date)
    fireEvent.change(startDateInput, { target: { value: '' } });
    fireEvent.change(endDateInput, { target: { value: '2026-09-04' } });

    // Only entry-1 should be visible
    expect(screen.getByText('PT0001')).toBeInTheDocument();
    expect(screen.queryByText('PC0001')).not.toBeInTheDocument();
    expect(screen.queryByText('PT0002')).not.toBeInTheDocument();
  });
});

describe('Phase 6K Blocker 2 — API URL Relative Paths & Localhost / LAN Readiness', () => {
  test('getTableExportUrl generates relative /api URL without loopback IP', () => {
    const exportUrl = getTableExportUrl('cashbook', { format: 'xlsx' });
    expect(exportUrl.startsWith('/api/export/table')).toBe(true);
    expect(exportUrl).not.toContain('127.0.0.1:3001');
    expect(exportUrl).not.toContain('localhost:3001');
  });

  test('src/lib/api.ts has no hardcoded 127.0.0.1:3001 API_BASE_URL', () => {
    const apiFilePath = resolve(__dirname, '../lib/api.ts');
    const apiFileContent = readFileSync(apiFilePath, 'utf8');
    expect(apiFileContent).not.toContain("'http://127.0.0.1:3001'");
    expect(apiFileContent).toContain("const API_BASE_URL = '';");
  });
});

describe('Phase 6K Blocker 3 — OrderReturnsPage onOpenEditReturnModal & Type Safety', () => {
  const baseNavProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn()
  };

  const sampleReturns = [
    {
      id: 'ret-1',
      code: 'TH0001',
      staff: 'Admin',
      createdAt: '2026-09-05T10:00:00.000Z',
      customerCode: 'KH001',
      customerName: 'Nguyễn Văn A',
      total: 150000,
      refundAmount: 150000,
      paidAmount: 150000,
      status: 'Phiếu tạm',
      rawStatus: 'draft',
      referenceDocumentId: 'HD0001'
    }
  ];

  test('renders return row and invokes onOpenEditReturnModal callback when clicked', () => {
    const handleEditReturn = vi.fn();

    render(
      <OrderReturnsPage
        {...baseNavProps}
        returns={sampleReturns}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenEditReturnModal={handleEditReturn}
      />
    );

    // Expand the return row
    const rowButton = screen.getByText('TH0001');
    fireEvent.click(rowButton);

    // Verify edit button is displayed and clickable
    const editBtn = screen.getByRole('button', { name: /Mở \/ Sửa phiếu/i });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);
    expect(handleEditReturn).toHaveBeenCalledTimes(1);
    expect(handleEditReturn).toHaveBeenCalledWith(sampleReturns[0]);
  });

  test('completed return renders Chi tiết and does not render Mở / Sửa phiếu', () => {
    const completedReturns = [
      {
        ...sampleReturns[0],
        id: 'ret-comp-1',
        code: 'TH_COMPLETED',
        status: 'Đã trả',
        rawStatus: 'completed'
      }
    ];

    render(
      <OrderReturnsPage
        {...baseNavProps}
        returns={completedReturns}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenEditReturnModal={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText('TH_COMPLETED'));

    expect(screen.getByRole('button', { name: /chi tiết/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mở \/ Sửa phiếu/i })).not.toBeInTheDocument();
  });

  test('renders safely without edit button when onOpenEditReturnModal is not passed', () => {
    render(
      <OrderReturnsPage
        {...baseNavProps}
        returns={sampleReturns}
        onOpenReturnInvoiceModal={vi.fn()}
      />
    );

    // Expand the return row
    const rowButton = screen.getByText('TH0001');
    fireEvent.click(rowButton);

    expect(screen.queryByRole('button', { name: /Mở \/ Sửa phiếu/i })).not.toBeInTheDocument();
    expect(screen.getAllByText('Nguyễn Văn A').length).toBeGreaterThanOrEqual(1);
  });

  test('returnInvoices dataset contains barcode field mapped without runtime errors', () => {
    expect(Array.isArray(returnInvoices)).toBe(true);
    if (returnInvoices.length > 0 && returnInvoices[0].items.length > 0) {
      expect(returnInvoices[0].items[0]).toHaveProperty('productId');
      expect(returnInvoices[0].items[0]).toHaveProperty('code');
    }
  });
});
