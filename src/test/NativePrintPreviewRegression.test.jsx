import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getOrCreatePrintIframe, printHtmlDirectly } from '../lib/printEngine/directPrinter';

afterEach(() => {
  vi.useRealTimers();
  document.getElementById('ezisale-direct-print-frame')?.remove();
});

describe('Native Chrome print preview regression', () => {
  it('removes both app-controlled preview modal implementations', () => {
    expect(existsSync(resolve(process.cwd(), 'src/components/modals/PrintPreviewModal.tsx'))).toBe(false);
    expect(existsSync(resolve(process.cwd(), 'src/components/modals/InstantCustomerHistoryPreviewModal.tsx'))).toBe(false);
  });

  it('directPrinter still invokes native browser print exactly once', async () => {
    vi.useFakeTimers();
    const iframe = getOrCreatePrintIframe();
    const nativePrint = vi.fn();
    Object.defineProperty(iframe.contentWindow, 'focus', { configurable: true, value: vi.fn() });
    Object.defineProperty(iframe.contentWindow, 'print', { configurable: true, value: nativePrint });

    const pending = printHtmlDirectly('<!doctype html><html><body>Test</body></html>');
    await vi.runAllTimersAsync();
    await pending;

    expect(nativePrint).toHaveBeenCalledTimes(1);
  });

  it('serializes rapid print requests without overwriting the first document', async () => {
    vi.useFakeTimers();
    const iframe = getOrCreatePrintIframe();
    const printedBodies = [];
    Object.defineProperty(iframe.contentWindow, 'focus', { configurable: true, value: vi.fn() });
    Object.defineProperty(iframe.contentWindow, 'print', {
      configurable: true,
      value: vi.fn(() => printedBodies.push(iframe.contentDocument?.body.textContent?.trim()))
    });

    const first = printHtmlDirectly('<!doctype html><html><body>Phiếu thứ nhất</body></html>');
    const second = printHtmlDirectly('<!doctype html><html><body>Phiếu thứ hai</body></html>');
    await vi.runAllTimersAsync();
    await Promise.all([first, second]);

    expect(printedBodies).toEqual(['Phiếu thứ nhất', 'Phiếu thứ hai']);
  });

  it('keeps the hidden iframe content owner without app CSS positioning hacks', () => {
    const iframe = getOrCreatePrintIframe();
    expect(iframe.style.width).toBe('0px');
    expect(iframe.style.height).toBe('0px');
    expect(iframe.style.left).toBe('');
    expect(iframe.style.top).toBe('');
    expect(iframe.style.transform).toBe('');
  });

  it('App routes POS, return, receipt, cashbook and auto-receipt through native print functions', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(source).toContain('printSalesInvoiceDirectly');
    expect(source).toContain('printReturnInvoiceDirectly');
    expect(source).toContain('printPaymentReceiptDirectly');
    expect(source).toContain('printPaymentReceiptNative(paymentResult.entry.id)');
    expect(source).toContain('onPrintPaymentReceipt={printPaymentReceiptNative}');
    expect(source).toContain('onPrintPosDocument={printPosDocumentNative}');
    expect(source).not.toContain('PrintPreviewModal');
    expect(source).not.toContain('previewSession');
  });

  it('customer-history entry points use the shared native direct printer', () => {
    const app = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const inline = readFileSync(resolve(process.cwd(), 'src/components/sales/CustomerInlinePanel.tsx'), 'utf8');
    const customers = readFileSync(resolve(process.cwd(), 'src/pages/CustomersPage.tsx'), 'utf8');
    const historyPrinter = readFileSync(resolve(process.cwd(), 'src/lib/printEngine/customerHistoryPrinter.ts'), 'utf8');

    expect(app).toContain('printCustomerHistoryDirectly');
    expect(inline).toContain('onPrintCustomerHistory || printCustomerHistoryDirectly');
    expect(customers).toContain('onPrintCustomerHistory || printCustomerHistoryDirectly');
    expect(historyPrinter).toContain('printHtmlDirectly(printDocHtml)');
    expect(historyPrinter).not.toContain('PrintPreviewModal');
  });
});
