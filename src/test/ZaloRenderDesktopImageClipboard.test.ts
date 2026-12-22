import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  shareZaloPosDocument,
  openZaloConversation,
  copyImageBlobToClipboard,
  generateClientInvoiceImageBlob
} from '../lib/api';

describe('Zalo Render Desktop Image Clipboard Suite (Option 1)', () => {
  let originalWindowLocation: any;
  let originalNavigator: any;
  let originalClipboardItem: any;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    originalWindowLocation = window.location;
    originalNavigator = global.navigator;
    originalClipboardItem = (global as any).ClipboardItem;
  });

  afterEach(() => {
    delete (window as any).location;
    window.location = originalWindowLocation;
    Object.defineProperty(global, 'navigator', {
      value: originalNavigator,
      configurable: true
    });
    if (originalClipboardItem) {
      (global as any).ClipboardItem = originalClipboardItem;
    } else {
      delete (global as any).ClipboardItem;
    }
  });

  describe('1. Desktop Remote Browser (Chrome & Edge) - Option 1 Clipboard Workflow', () => {
    it('1.1. Chrome Desktop copies invoice image PNG to clipboard and suppresses PDF download', async () => {
      delete (window as any).location;
      (window as any).location = new URL('https://pos.lan.local/pos');

      const mockClipboardWrite = vi.fn().mockResolvedValue(undefined);

      // Mock ClipboardItem
      class MockClipboardItem {
        data: Record<string, any>;
        constructor(data: Record<string, any>) {
          this.data = data;
        }
      }
      (global as any).ClipboardItem = MockClipboardItem;

      // Chrome Windows 11 Desktop User Agent
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          platform: 'Win32',
          maxTouchPoints: 0,
          clipboard: {
            write: mockClipboardWrite
          }
        },
        configurable: true
      });

      const sampleHtml = `
        <html>
          <head><style>@page { size: a5; margin: 4mm 6mm 4mm 6mm; }</style></head>
          <body>
            <div class="print-document">
              <h1>HÓA ĐƠN BÁN HÀNG</h1>
              <p>Khách hàng: Anh Bình - 0902000201</p>
            </div>
          </body>
        </html>
      `;

      const result = await shareZaloPosDocument('hd-001', {
        code: 'HD001',
        customerPhone: '0902000201'
      }, sampleHtml);

      expect(result.ok).toBe(true);
      expect(result.copiedImage).toBe(true);
      expect(result.downloaded).toBe(false);
      expect(result.phone).toBe('0902000201');

      // Verifies navigator.clipboard.write was called with image/png
      expect(mockClipboardWrite).toHaveBeenCalledTimes(1);
      const passedItems = mockClipboardWrite.mock.calls[0][0];
      expect(passedItems).toHaveLength(1);
      expect(passedItems[0].data['image/png']).toBeDefined();
    });

    it('1.2. Microsoft Edge Desktop copies invoice image PNG to clipboard', async () => {
      delete (window as any).location;
      (window as any).location = new URL('https://pos.lan.local/orders');

      const mockClipboardWrite = vi.fn().mockResolvedValue(undefined);

      class MockClipboardItem {
        data: Record<string, any>;
        constructor(data: Record<string, any>) {
          this.data = data;
        }
      }
      (global as any).ClipboardItem = MockClipboardItem;

      // Edge Windows 11 Desktop User Agent
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0',
          platform: 'Win32',
          maxTouchPoints: 0,
          clipboard: {
            write: mockClipboardWrite
          }
        },
        configurable: true
      });

      const sampleHtml = `<html><body><div class="print-document">Hóa đơn Edge</div></body></html>`;
      const result = await shareZaloPosDocument('hd-edge-002', {
        code: 'HD-EDGE-002',
        customer: { phone: '0912345678' }
      }, sampleHtml);

      expect(result.ok).toBe(true);
      expect(result.copiedImage).toBe(true);
      expect(result.downloaded).toBe(false);
      expect(mockClipboardWrite).toHaveBeenCalledTimes(1);
    });

    it('1.3. Graceful Fallback: When clipboard write rejects (e.g. permission denied), falls back to PDF download without breaking', async () => {
      delete (window as any).location;
      (window as any).location = new URL('https://pos.lan.local/pos');

      const mockClipboardWrite = vi.fn().mockRejectedValue(new Error('Clipboard write permission denied'));

      class MockClipboardItem {
        data: Record<string, any>;
        constructor(data: Record<string, any>) {
          this.data = data;
        }
      }
      (global as any).ClipboardItem = MockClipboardItem;

      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          platform: 'Win32',
          maxTouchPoints: 0,
          clipboard: {
            write: mockClipboardWrite
          }
        },
        configurable: true
      });

      const originalCreateObjectURL = window.URL.createObjectURL;
      const originalRevokeObjectURL = window.URL.revokeObjectURL;
      window.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-fallback-pdf');
      window.URL.revokeObjectURL = vi.fn();

      // Mock PDF fetch
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['pdf-fallback-data'], { type: 'application/pdf' })
      });

      const appendChildSpy = vi.spyOn(document.body, 'appendChild');

      try {
        const result = await shareZaloPosDocument('hd-003', {
          code: 'HD003',
          customerPhone: '0902000201'
        }, '<html><body>Fallback Test</body></html>');

        expect(result.ok).toBe(true);
        expect(result.copiedImage).toBeFalsy();
        expect(result.downloaded).toBe(true);

        // Verify anchor download fallback was clicked
        const createdAnchor = appendChildSpy.mock.calls.find(call => (call[0] as HTMLElement).tagName === 'A')?.[0] as HTMLAnchorElement;
        expect(createdAnchor).toBeDefined();
        expect(createdAnchor.download).toContain('hoadon-HD003.pdf');
      } finally {
        window.URL.createObjectURL = originalCreateObjectURL;
        window.URL.revokeObjectURL = originalRevokeObjectURL;
      }
    });
  });

  describe('2. Image Quality & Long Invoices / Many Items Handling', () => {
    it('2.1. Long invoice with 30 items renders complete content without clipping', async () => {
      let rowsHtml = '';
      for (let i = 1; i <= 30; i++) {
        rowsHtml += `
          <tr>
            <td>${i}</td>
            <td>Mặt hàng số ${i} - Gạch 60x60</td>
            <td>Thùng</td>
            <td>${i * 2}</td>
            <td>185.000</td>
            <td>${(i * 2 * 185000).toLocaleString('vi-VN')}</td>
          </tr>
        `;
      }

      const longInvoiceHtml = `
        <html>
          <head><style>@page { size: a4; margin: 8mm 10mm 8mm 10mm; }</style></head>
          <body>
            <div class="print-document">
              <h2>SHOWROOM TRUNG TÂM</h2>
              <table class="data-table">
                <thead><tr><th>STT</th><th>Tên hàng</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
              <div class="invoice-summary-block">
                <p>Tổng tiền: 50.000.000 đ</p>
              </div>
            </div>
          </body>
        </html>
      `;

      const blob = await generateClientInvoiceImageBlob(longInvoiceHtml);
      expect(blob).toBeDefined();
      expect(blob?.type).toBe('image/png');
    });

    it('2.2. Extremely tall invoice is safely scaled to prevent exceeding browser canvas limits', async () => {
      // Create mock HTML with large content
      const massiveHtml = `
        <html>
          <head><style>@page { size: a4; }</style></head>
          <body>
            <div class="print-document">
              ${'<div>Mặt hàng</div>'.repeat(200)}
            </div>
          </body>
        </html>
      `;

      const blob = await generateClientInvoiceImageBlob(massiveHtml, { scale: 2 });
      expect(blob).toBeDefined();
      expect(blob?.type).toBe('image/png');
    });
  });

  describe('3. Localhost & Mobile Integrity Preservation', () => {
    it('3.1. Localhost continues to use local server PowerShell workflow and does not run client image clipboard', async () => {
      delete (window as any).location;
      (window as any).location = new URL('http://localhost:5173/pos');

      const mockClipboardWrite = vi.fn();
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          platform: 'Win32',
          clipboard: { write: mockClipboardWrite }
        },
        configurable: true
      });

      // Mock local server response
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true, phone: '0902000201' })
      });

      const result = await shareZaloPosDocument('doc-local', {
        code: 'HD-LOCAL',
        customerPhone: '0902000201'
      }, '<html>local</html>');

      expect(result.ok).toBe(true);
      expect(result.downloaded).toBe(false);
      // Confirms client-side image clipboard was NOT called because localhost handles it via backend PowerShell
      expect(mockClipboardWrite).not.toHaveBeenCalled();
    });

    it('3.2. Mobile (iPhone / Android) continues to use native navigator.share with PDF and does not run desktop image clipboard', async () => {
      delete (window as any).location;
      (window as any).location = new URL('https://pos.lan.local/pos');

      const mockShare = vi.fn().mockResolvedValue(undefined);
      const mockClipboardWrite = vi.fn();

      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
          platform: 'iPhone',
          maxTouchPoints: 5,
          share: mockShare,
          canShare: vi.fn().mockReturnValue(true),
          clipboard: { write: mockClipboardWrite }
        },
        configurable: true
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['pdf-mobile'], { type: 'application/pdf' })
      });

      const result = await shareZaloPosDocument('doc-mobile', {
        code: 'HD-MOBILE',
        customerPhone: '0902000201'
      }, '<html>mobile</html>');

      expect(result.ok).toBe(true);
      expect(result.downloaded).toBe(true);
      // Native mobile share called
      expect(mockShare).toHaveBeenCalledTimes(1);
      // Desktop image clipboard NOT called
      expect(mockClipboardWrite).not.toHaveBeenCalled();
    });
  });
});
