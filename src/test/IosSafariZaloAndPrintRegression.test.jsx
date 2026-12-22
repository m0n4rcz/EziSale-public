import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { openZaloConversation, shareZaloPosDocument } from '../lib/api';
import {
  isIosDevice,
  isMobileDevice,
  getOrCreatePrintMount,
  printHtmlDirectly
} from '../lib/printEngine/directPrinter';
import { readFileSync } from 'fs';
import { resolve } from 'path';

describe('iOS Safari Zalo & Print Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    const mount = document.getElementById('ezisale-print-mount');
    if (mount) mount.remove();
  });

  describe('1. Zalo Link & Authentication Guard', () => {
    let originalNavigator;

    beforeEach(() => {
      originalNavigator = global.navigator;
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
          platform: 'iPhone'
        },
        configurable: true
      });
    });

    afterEach(() => {
      Object.defineProperty(global, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    });

    it('1.1. openZaloConversation creates clean Universal Link without tokens in URL', () => {
      const appendChildSpy = vi.spyOn(document.body, 'appendChild');

      openZaloConversation('0902000201');

      expect(appendChildSpy).toHaveBeenCalled();
      const createdAnchor = appendChildSpy.mock.calls.find(call => call[0].tagName === 'A')?.[0];
      expect(createdAnchor).toBeDefined();
      expect(createdAnchor.href).toBe('https://zalo.me/0902000201');
      expect(createdAnchor.target).toBe('_blank');

      // Security check: must NEVER contain token or sensitive auth parameter in URL
      expect(createdAnchor.href).not.toContain('token');
      expect(createdAnchor.href).not.toContain('Bearer');
      expect(createdAnchor.href).not.toContain('auth');
    });

    it('1.2. openZaloConversation normalizes +84 and 84 international phone formats for Vietnam', () => {
      const appendChildSpy = vi.spyOn(document.body, 'appendChild');

      openZaloConversation('+84902000201');
      let createdAnchor = appendChildSpy.mock.calls[appendChildSpy.mock.calls.length - 1][0];
      expect(createdAnchor.href).toBe('https://zalo.me/0902000201');

      openZaloConversation('84902000201');
      createdAnchor = appendChildSpy.mock.calls[appendChildSpy.mock.calls.length - 1][0];
      expect(createdAnchor.href).toBe('https://zalo.me/0902000201');

      openZaloConversation('');
      createdAnchor = appendChildSpy.mock.calls[appendChildSpy.mock.calls.length - 1][0];
      expect(createdAnchor.href).toBe('https://zalo.me/');
    });

    it('1.3. shareZaloPosDocument sends Authorization and x-store-code in HTTP headers, preventing 401 token errors', async () => {
      localStorage.setItem('pos_auth_token', 'test-jwt-token-xyz');
      localStorage.setItem('pos_store_code', 'CS02');

      const originalLocation = window.location;
      delete window.location;
      window.location = new URL('https://pos.lan.local/pos');

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['fake pdf data'], { type: 'application/pdf' })
      });
      global.fetch = mockFetch;

      try {
        const result = await shareZaloPosDocument('doc-123', {
          code: 'HD001',
          customer: { phone: '0902000201' }
        }, '<html>print</html>');

        expect(result.ok).toBe(true);
        expect(result.phone).toBe('0902000201');

        // Verify fetch was called with authenticated headers
        expect(mockFetch).toHaveBeenCalled();
        const [calledUrl, calledOptions] = mockFetch.mock.calls[0];
        expect(calledUrl).toContain('/api/share-zalo/pos-documents/doc-123?format=pdf');
        expect(calledOptions.headers['Authorization']).toBe('Bearer test-jwt-token-xyz');
        expect(calledOptions.headers['x-store-code']).toBe('CS02');

        // URL must NOT contain token
        expect(calledUrl).not.toContain('token=');
      } finally {
        window.location = originalLocation;
      }
    });

    it('1.4. Desktop Windows/macOS/Linux: shareZaloPosDocument NEVER invokes navigator.share even if browser supports it', async () => {
      const originalLocation = window.location;
      const originalNavigator = global.navigator;
      delete window.location;
      window.location = new URL('https://pos.lan.local/pos');

      const mockShare = vi.fn();
      const mockCanShare = vi.fn().mockReturnValue(true);

      // Desktop User Agent (Windows 11 Chrome / Edge)
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
          platform: 'Win32',
          share: mockShare,
          canShare: mockCanShare
        },
        configurable: true
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['fake pdf data'], { type: 'application/pdf' })
      });
      global.fetch = mockFetch;

      try {
        const result = await shareZaloPosDocument('doc-123', {
          code: 'HD001',
          customer: { phone: '0902000201' }
        }, '<html>print</html>');

        expect(result.ok).toBe(true);
        expect(result.downloaded).toBe(true);
        // CRITICAL: On Desktop, navigator.share must NEVER be called (prevents Windows Share Flyout)
        expect(mockShare).not.toHaveBeenCalled();
      } finally {
        window.location = originalLocation;
        Object.defineProperty(global, 'navigator', {
          value: originalNavigator,
          configurable: true
        });
      }
    });

    it('1.5. Mobile (iOS / Android): shareZaloPosDocument DOES invoke navigator.share when available', async () => {
      const originalLocation = window.location;
      const originalNavigator = global.navigator;
      delete window.location;
      window.location = new URL('https://pos.lan.local/pos');

      const mockShare = vi.fn().mockResolvedValue(undefined);
      const mockCanShare = vi.fn().mockReturnValue(true);

      // Mobile User Agent (iPhone Safari)
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
          platform: 'iPhone',
          share: mockShare,
          canShare: mockCanShare
        },
        configurable: true
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['fake pdf data'], { type: 'application/pdf' })
      });
      global.fetch = mockFetch;

      try {
        const result = await shareZaloPosDocument('doc-123', {
          code: 'HD001',
          customer: { phone: '0902000201' }
        }, '<html>print</html>');

        expect(result.ok).toBe(true);
        expect(result.downloaded).toBe(true);
        // On Mobile, navigator.share MUST be called to invoke iOS/Android native share sheet
        expect(mockShare).toHaveBeenCalled();
      } finally {
        window.location = originalLocation;
        Object.defineProperty(global, 'navigator', {
          value: originalNavigator,
          configurable: true
        });
      }
    });

    it('1.6. Desktop Windows/macOS/Linux: openZaloConversation uses native zalo:// protocol to open Zalo PC directly instead of Zalo Web', () => {
      Object.defineProperty(global, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
          platform: 'Win32'
        },
        configurable: true
      });

      const appendChildSpy = vi.spyOn(document.body, 'appendChild');

      // With phone number
      openZaloConversation('0902000201');
      let createdAnchor = appendChildSpy.mock.calls[appendChildSpy.mock.calls.length - 1][0];
      expect(createdAnchor.href).toBe('zalo://conversation?phone=0902000201');
      expect(createdAnchor.target).toBe('');

      // Without phone number
      openZaloConversation('');
      createdAnchor = appendChildSpy.mock.calls[appendChildSpy.mock.calls.length - 1][0];
      expect(createdAnchor.href).toBe('zalo://');
      expect(createdAnchor.target).toBe('');
    });
  });

  describe('2. iOS Safari AirPrint & CSS @media print Isolation', () => {
    it('2.1. isIosDevice detects iPhone and iPad User Agents correctly', () => {
      const originalNavigator = global.navigator;

      // iPhone
      Object.defineProperty(global, 'navigator', {
        value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', platform: 'iPhone' },
        configurable: true
      });
      expect(isIosDevice()).toBe(true);

      // Windows PC
      Object.defineProperty(global, 'navigator', {
        value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', platform: 'Win32' },
        configurable: true
      });
      expect(isIosDevice()).toBe(false);

      // Restore navigator
      Object.defineProperty(global, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    });

    it('2.2. On mobile/iOS, printHtmlDirectly mounts document into #ezisale-print-mount and calls window.print()', async () => {
      const originalWindowPrint = window.print;
      const printSpy = vi.fn();
      window.print = printSpy;

      // Simulate mobile device
      window.innerWidth = 375;

      const sampleInvoiceHtml = `
        <!DOCTYPE html>
        <html>
        <head><title>Phiếu giao hàng - Chi nhánh Thủ Đức</title><style>.test{color:black}</style></head>
        <body><div class="print-document"><h1>HÓA ĐƠN BÁN HÀNG</h1><p>Tổng tiền: 500,000</p></div></body>
        </html>
      `;

      const printPromise = printHtmlDirectly(sampleInvoiceHtml);

      // Wait a microtask for mount.innerHTML to be assigned
      await new Promise(r => setTimeout(r, 20));

      // Mount should exist and contain the invoice
      const mount = getOrCreatePrintMount();
      expect(mount).toBeInTheDocument();
      expect(mount.id).toBe('ezisale-print-mount');
      expect(mount.innerHTML).toContain('HÓA ĐƠN BÁN HÀNG');
      expect(mount.innerHTML).toContain('500,000');

      // Allow setTimeout to fire
      await new Promise(r => setTimeout(r, 200));

      expect(printSpy).toHaveBeenCalled();

      // Trigger afterprint
      window.dispatchEvent(new Event('afterprint'));
      await printPromise;

      // Mount should be cleaned up
      expect(mount.innerHTML).toBe('');

      window.print = originalWindowPrint;
    });

    it('2.3. src/index.css contains @media print rules hiding app UI and displaying #ezisale-print-mount', () => {
      const cssPath = resolve(process.cwd(), 'src/index.css');
      const cssContent = readFileSync(cssPath, 'utf8');

      // Check mount hidden on screen
      expect(cssContent).toContain('#ezisale-print-mount');
      expect(cssContent).toContain('display: none;');

      // Check @media print
      expect(cssContent).toContain('@media print');
      expect(cssContent).toContain('body > :not(#ezisale-print-mount)');
      expect(cssContent).toContain('display: none !important;');
      expect(cssContent).toContain('#ezisale-print-mount');
      expect(cssContent).toContain('display: block !important;');

      // Check height reset to avoid single-page screenshot clipping
      expect(cssContent).toContain('height: auto !important;');
      expect(cssContent).toContain('overflow: visible !important;');
    });
  });
});
