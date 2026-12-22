import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, test, vi, afterEach } from 'vitest';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OrderInvoicesPage, getInvoiceRawStatus } from '../pages/OrderInvoicesPage';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('D030 — OrderInvoicesPage cancel invoice flow unification', () => {
  test('getInvoiceRawStatus maps rawStatus and string status correctly, including Đã bán', () => {
    expect(getInvoiceRawStatus({ rawStatus: 'completed', status: 'Anything' })).toBe('completed');
    expect(getInvoiceRawStatus({ rawStatus: 'cancelled', status: 'Anything' })).toBe('cancelled');
    expect(getInvoiceRawStatus({ rawStatus: 'draft', status: 'Anything' })).toBe('draft');

    expect(getInvoiceRawStatus({ status: 'Hoàn thành' })).toBe('completed');
    expect(getInvoiceRawStatus({ status: 'completed' })).toBe('completed');
    expect(getInvoiceRawStatus({ status: 'Đã bán' })).toBe('completed');

    expect(getInvoiceRawStatus({ status: 'Đã hủy' })).toBe('cancelled');
    expect(getInvoiceRawStatus({ status: 'cancelled' })).toBe('cancelled');

    expect(getInvoiceRawStatus({ status: 'Phiếu tạm' })).toBe('draft');
    expect(getInvoiceRawStatus({ status: 'draft' })).toBe('draft');
    expect(getInvoiceRawStatus({})).toBe('draft');
  });

  const baseProps = {
    onBackToPos: vi.fn(),
    onOpenDashboard: vi.fn(),
    onOpenInventoryPage: vi.fn(),
    onOpenInventoryAuditPage: vi.fn(),
    onOpenCustomersPage: vi.fn(),
    onOpenSuppliersPage: vi.fn(),
    onOpenPurchaseOrdersPage: vi.fn(),
    onCreateSalesTab: vi.fn(),
    onLoadInvoiceDetails: vi.fn().mockResolvedValue({}),
    onUpdateInvoiceNote: vi.fn().mockResolvedValue(undefined),
    onDuplicateInvoice: vi.fn().mockResolvedValue(undefined),
    onPrintInvoice: vi.fn().mockResolvedValue(undefined),
    onExportPdf: vi.fn().mockResolvedValue(undefined)
  };

  test('cancels invoice when rawStatus is completed and user confirms', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoice = {
      id: 'inv-1',
      code: 'HD0001',
      date: '2026-09-01',
      rawStatus: 'completed',
      status: 'Hoàn thành',
      customerName: 'Khách A',
      salespersonName: 'Admin',
      total: 100000,
      paidAmount: 100000,
      paymentMethod: 'Tiền mặt',
      linesCount: 1
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0001'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Hủy hóa đơn HD0001?')
    );
    expect(onCancelInvoice).toHaveBeenCalledWith(invoice);

    await waitFor(() => {
      expect(screen.getByText('Đã hủy hóa đơn HD0001.')).toBeInTheDocument();
    });
  });

  test('cancels invoice when rawStatus is undefined and status is "Đã bán"', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoice = {
      id: 'inv-2',
      code: 'HD0002',
      date: '2026-09-01',
      status: 'Đã bán',
      customerName: 'Khách B',
      salespersonName: 'Admin',
      total: 200000,
      paidAmount: 200000,
      paymentMethod: 'Tiền mặt',
      linesCount: 2
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0002'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Hủy hóa đơn HD0002?')
    );
    expect(onCancelInvoice).toHaveBeenCalledWith(invoice);

    await waitFor(() => {
      expect(screen.getByText('Đã hủy hóa đơn HD0002.')).toBeInTheDocument();
    });
  });

  test('cancels invoice when rawStatus is undefined and status is "Hoàn thành"', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoice = {
      id: 'inv-3',
      code: 'HD0003',
      date: '2026-09-01',
      status: 'Hoàn thành',
      customerName: 'Khách C',
      salespersonName: 'Admin',
      total: 300000,
      paidAmount: 300000,
      paymentMethod: 'Chuyển khoản',
      linesCount: 1
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0003'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Hủy hóa đơn HD0003?')
    );
    expect(onCancelInvoice).toHaveBeenCalledWith(invoice);

    await waitFor(() => {
      expect(screen.getByText('Đã hủy hóa đơn HD0003.')).toBeInTheDocument();
    });
  });

  test('disables cancel button and blocks cancellation if invoice is already cancelled', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoice = {
      id: 'inv-4',
      code: 'HD0004',
      date: '2026-09-01',
      rawStatus: 'cancelled',
      status: 'Đã hủy',
      customerName: 'Khách D',
      salespersonName: 'Admin',
      total: 100000,
      paidAmount: 0,
      paymentMethod: 'Tiền mặt',
      linesCount: 1
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Enable 'Đã hủy' filter checkbox so cancelled invoices are displayed
    fireEvent.click(screen.getByRole('checkbox', { name: 'Đã hủy' }));

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0004'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    expect(cancelBtn).toBeDisabled();

    fireEvent.click(cancelBtn);

    expect(window.confirm).not.toHaveBeenCalled();
    expect(onCancelInvoice).not.toHaveBeenCalled();
  });

  test('blocks cancellation if invoice is draft', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const invoice = {
      id: 'inv-5',
      code: 'HD0005',
      date: '2026-09-01',
      rawStatus: 'draft',
      status: 'Phiếu tạm',
      customerName: 'Khách E',
      salespersonName: 'Admin',
      total: 100000,
      paidAmount: 0,
      paymentMethod: 'Tiền mặt',
      linesCount: 1
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0005'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    expect(window.confirm).not.toHaveBeenCalled();
    expect(onCancelInvoice).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chỉ hủy hóa đơn đã hoàn thành. Hóa đơn HD0005 đang ở trạng thái Phiếu tạm.')
    ).toBeInTheDocument();
  });

  test('blocks cancellation if invoice is historical data', async () => {
    const onCancelInvoice = vi.fn().mockResolvedValue(undefined);

    const invoice = {
      id: 'inv-6',
      code: 'HD0006',
      date: '2026-09-01',
      isHistorical: true,
      rawStatus: 'completed',
      status: 'Hoàn thành',
      customerName: 'Khách F',
      salespersonName: 'Admin',
      total: 100000,
      paidAmount: 100000,
      paymentMethod: 'Tiền mặt',
      linesCount: 1
    };

    render(
      <OrderInvoicesPage
        {...baseProps}
        invoices={[invoice]}
        onCancelInvoice={onCancelInvoice}
      />
    );

    // Expand the invoice details
    fireEvent.click(screen.getByText('HD0006'));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    expect(onCancelInvoice).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Hóa đơn HD0006 là dữ liệu lịch sử, chưa thể hủy trực tiếp vì không có movement runtime để đảo tồn kho an toàn.'
      )
    ).toBeInTheDocument();
  });
});

describe('API-001 — Malformed JSON returns HTTP 400 INVALID_JSON', () => {
  const servers = [];
  const tempDirs = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve, reject) => {
            server.close((error) => {
              if (error) {
                reject(error);
                return;
              }
              resolve();
            });
          })
      )
    );

    tempDirs.splice(0).forEach((dir) => {
      rmSync(dir, { recursive: true, force: true });
    });
  });

  async function startTestServer() {
    const dir = mkdtempSync(join(tmpdir(), 'api001-test-'));
    tempDirs.push(dir);
    const store = new PosDocumentsStore({
      runtimeFilePath: join(dir, 'pos-runtime.json')
    });
    const handler = createPosApiHandler(store);

    const server = createServer(async (request, response) => {
      try {
        if (await handler(request, response)) {
          return;
        }
        response.statusCode = 404;
        response.end();
      } catch (error) {
        response.statusCode = 500;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({ error: 'INTERNAL_SERVER_ERROR', message: error.message }));
      }
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    return `http://127.0.0.1:${address.port}`;
  }

  test('POST /api/cashbook/entries with malformed JSON returns HTTP 400 and code INVALID_JSON', async () => {
    const baseUrl = await startTestServer();
    const res = await fetch(`${baseUrl}/api/cashbook/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"type": "receipt", "amount": 1000' // missing closing brace
    });

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_JSON');
    expect(data.message).toMatch(/không hợp lệ/i);
  });

  test('POST /api/pos/documents with non-JSON text body returns HTTP 400 and code INVALID_JSON', async () => {
    const baseUrl = await startTestServer();
    const res = await fetch(`${baseUrl}/api/pos/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'hello not json'
    });

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_JSON');
    expect(data.message).toMatch(/không hợp lệ/i);
  });

  test('POST /api/cashbook/entries with valid JSON body processes normally (returns 201)', async () => {
    const baseUrl = await startTestServer();
    const res = await fetch(`${baseUrl}/api/cashbook/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'receipt',
        amount: 50000,
        category: 'Thu nợ',
        partnerName: 'Khách A',
        paymentMethod: 'cash',
        note: 'Ghi chú test'
      })
    });

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeDefined();
    expect(data.amount).toBe(50000);
  });

  test('POST /api/cashbook/entries with invalid business logic returns domain 400, not INVALID_JSON', async () => {
    const baseUrl = await startTestServer();
    const res = await fetch(`${baseUrl}/api/cashbook/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'receipt',
        amount: 0 // invalid amount
      })
    });

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('CASHBOOK_ENTRY_INVALID');
  });
});

describe('ZAL-002 — PowerShell Set-Clipboard error immunity in printExcelTemplate.ps1', () => {
  test('printExcelTemplate.ps1 guards Set-Clipboard in a try/catch block with -ErrorAction SilentlyContinue', () => {
    const scriptPath = join(process.cwd(), 'src', 'server', 'scripts', 'printExcelTemplate.ps1');
    const content = readFileSync(scriptPath, 'utf8');

    // Verify $ErrorActionPreference = "Stop" is preserved
    expect(content).toMatch(/\$ErrorActionPreference\s*=\s*["']Stop["']/);

    // Verify ExportAsFixedFormat is called
    expect(content).toMatch(/\$worksheet\.ExportAsFixedFormat\(0,\s*\$payload\.pdfOutputPath\)/);

    // Verify Set-Clipboard is wrapped in try/catch and has SilentlyContinue
    const clipboardMatch = content.match(/try\s*\{\s*Set-Clipboard\s+-Path\s+\$payload\.pdfOutputPath\s+-ErrorAction\s+SilentlyContinue\s*\}\s*catch\s*\{\s*\}/);
    expect(clipboardMatch).not.toBeNull();
  });
});
