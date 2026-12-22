import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { MobileShareInvoiceModal } from '../components/mobile/MobileShareInvoiceModal';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { OrderInvoicesPage, type OrderInvoiceRow } from '../pages/OrderInvoicesPage';
import * as useIsMobileHook from '../hooks/useIsMobile';
import * as api from '../lib/api';
import * as clientPdfGenerator from '../lib/clientPdfGenerator';
import { SalesPage } from '../pages/SalesPage';

describe('Mobile Invoice Share & Preview Workflow Regression Suite', () => {
  const mockCustomer = {
    id: 'cust-1',
    code: 'KH001',
    name: 'Nguyễn Văn Minh - Gốm Sứ Cao Cấp',
    phone: '0908123456',
    address: '123 Đường Lê Lợi, TP. Hồ Chí Minh'
  };

  const mockInvoice = {
    id: 'inv-test-01',
    code: 'HD000999',
    kind: 'sales',
    status: 'completed',
    invoiceDate: '2026-10-11T10:00:00.000Z',
    customer: mockCustomer,
    customerCode: 'KH001',
    customerName: 'Nguyễn Văn Minh - Gốm Sứ Cao Cấp',
    customerPhone: '0908123456',
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        productName: 'Gạch men bóng kiếng Catalan 80x80cm',
        unit: 'thùng',
        quantity: 10,
        unitPrice: 250000,
        lineTotal: 2500000
      }
    ],
    totals: {
      netTotal: 2500000,
      totalAmount: 2500000,
      paidAmount: 2500000,
      changeAmount: 0
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof window !== 'undefined') {
      window.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-pdf-url');
      window.URL.revokeObjectURL = vi.fn();
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. MobileShareInvoiceModal: Visual Preview & Structure
  // =========================================================================
  it('1. Renders visual preview iframe and action buttons in MobileShareInvoiceModal', async () => {
    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
        storeCode="CS01"
      />
    );

    // Modal header and document badge
    expect(screen.getByText('Hóa đơn bán hàng')).toBeInTheDocument();
    expect(screen.getByText('HD000999')).toBeInTheDocument();

    // Instant Visual Preview iframe
    const previewIframe = screen.getByTitle('Bản xem trước HD000999');
    expect(previewIframe).toBeInTheDocument();

    // Action Buttons: Chia sẻ + Copy ảnh (Tải PDF is removed)
    expect(screen.getByTestId('mobile-copy-image-btn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy ảnh/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Chia sẻ$/i })).toBeInTheDocument();
    expect(screen.queryByTestId('mobile-download-pdf-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tải PDF/i })).not.toBeInTheDocument();
  });

  // =========================================================================
  // 2. Web Share API Execution on iPhone Safari (PNG Image, 0% server RAM/CPU)
  // =========================================================================
  it('2. Calls navigator.share with PNG image file when user taps "Chia sẻ" without touching PDF server', async () => {
    const getPdfSpy = vi.spyOn(api, 'getPosDocumentPdfBlob');
    const mockPngBlob = new Blob(['png-image-bytes'], { type: 'image/png' });
    const genImgSpy = vi
      .spyOn(clientPdfGenerator, 'generateClientInvoiceImageBlob')
      .mockResolvedValue(mockPngBlob);

    const mockShare = vi.fn().mockResolvedValue(undefined);
    const mockCanShare = vi.fn().mockReturnValue(true);

    // Mock Web Share API
    Object.defineProperty(navigator, 'share', {
      value: mockShare,
      writable: true,
      configurable: true
    });
    Object.defineProperty(navigator, 'canShare', {
      value: mockCanShare,
      writable: true,
      configurable: true
    });

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
      />
    );

    const shareBtn = screen.getByRole('button', { name: /^Chia sẻ$/i });
    fireEvent.click(shareBtn);

    await waitFor(() => {
      expect(mockShare).toHaveBeenCalledTimes(1);
    });

    expect(genImgSpy).toHaveBeenCalledTimes(1);
    expect(getPdfSpy).not.toHaveBeenCalled();

    const sharePayload = mockShare.mock.calls[0][0];
    expect(sharePayload.title).toContain('Hóa đơn bán hàng HD000999');
    expect(sharePayload.files).toBeDefined();
    expect(sharePayload.files.length).toBe(1);
    expect(sharePayload.files[0].type).toBe('image/png');
    expect(sharePayload.files[0].name).toBe('hoa-don-HD000999.png');

    // Shows success feedback
    await waitFor(() => {
      expect(screen.getByText('Đã mở chia sẻ hóa đơn thành công.')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // 3. User Cancels Share Sheet (AbortError) Handled Gracefully
  // =========================================================================
  it('3. User dismissing iOS share sheet (AbortError) produces NO error banner', async () => {
    const mockPngBlob = new Blob(['png-image-bytes'], { type: 'image/png' });
    vi.spyOn(clientPdfGenerator, 'generateClientInvoiceImageBlob').mockResolvedValue(mockPngBlob);

    const abortError = new Error('Share canceled');
    abortError.name = 'AbortError';
    const mockShare = vi.fn().mockRejectedValue(abortError);
    const mockCanShare = vi.fn().mockReturnValue(true);

    Object.defineProperty(navigator, 'share', {
      value: mockShare,
      writable: true,
      configurable: true
    });
    Object.defineProperty(navigator, 'canShare', {
      value: mockCanShare,
      writable: true,
      configurable: true
    });

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
      />
    );

    const shareBtn = screen.getByRole('button', { name: /^Chia sẻ$/i });
    fireEvent.click(shareBtn);

    await waitFor(() => {
      expect(mockShare).toHaveBeenCalledTimes(1);
    });

    // AbortError should NEVER show error banner to user
    expect(screen.queryByText(/Không thể chia sẻ/i)).toBeNull();
  });

  // =========================================================================
  // 4. Download PDF button is removed in favor of Copy ảnh
  // =========================================================================
  it('4. Download PDF button is removed and replaced with Copy ảnh in MobileShareInvoiceModal', () => {
    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
      />
    );

    expect(screen.queryByTestId('mobile-download-pdf-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tải PDF/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mobile-copy-image-btn')).toBeInTheDocument();
  });

  // =========================================================================
  // 5. PaymentSidebar: Mobile renders "Chia sẻ" vs Desktop renders "In"
  // =========================================================================
  it('5. PaymentSidebar: Mobile renders "Chia sẻ" button, Desktop renders "In" button', () => {
    // 5.1. Test on Mobile (isMobile = true)
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
    const onShareInvoiceMock = vi.fn();

    const { rerender } = render(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomer as any}
        totals={mockInvoice.totals as any}
        onPrint={vi.fn()}
        onShareInvoice={onShareInvoiceMock}
      />
    );

    const shareBtn = screen.getByRole('button', { name: /Chia sẻ/i });
    expect(shareBtn).toBeInTheDocument();
    fireEvent.click(shareBtn);
    expect(onShareInvoiceMock).toHaveBeenCalledTimes(1);

    // 5.2. Test on Desktop (isMobile = false)
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(false);
    const onPrintMock = vi.fn();

    rerender(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomer as any}
        totals={mockInvoice.totals as any}
        onPrint={onPrintMock}
        onShareInvoice={onShareInvoiceMock}
      />
    );

    const printBtn = screen.getByTitle('In hóa đơn (F8)');
    expect(printBtn).toBeInTheDocument();
  });

  // =========================================================================
  // 6. OrderInvoicesPage: Mobile card renders "Chia sẻ hóa đơn"
  // =========================================================================
  it('6. OrderInvoicesPage: Mobile expanded row card renders "Chia sẻ hóa đơn"', async () => {
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);

    const invoiceRow: any = {
      id: 'inv-row-1',
      code: 'HD000555',
      customerCode: 'KH001',
      customerName: 'Nguyễn Văn Minh',
      customerPhone: '0908123456',
      staff: 'Thu ngân',
      total: 500000,
      discount: 0,
      fee: 0,
      amountDue: 500000,
      amountPaid: 500000,
      changeDue: 0,
      status: 'completed',
      itemCount: 2,
      items: [
        {
          id: 'it-1',
          code: 'SP01',
          name: 'Gạch men 80x80',
          unit: 'thùng',
          quantity: 2,
          price: 250000,
          discountAmount: 0,
          lineTotal: 500000
        }
      ]
    };

    render(
      <OrderInvoicesPage
        {...({
          invoices: [invoiceRow],
          onPrintInvoice: vi.fn(),
          tabs: [],
          activeTabId: '',
          onSelectTab: vi.fn(),
          activeItemCount: 0,
          onOpenCustomerModal: vi.fn(),
          onOpenReturnInvoiceModal: vi.fn(),
          onOpenPaymentReceiptModal: vi.fn(),
          onOpenDashboard: vi.fn(),
          onOpenInventoryPage: vi.fn(),
          onOpenInventoryAuditPage: vi.fn(),
          onOpenOrdersPage: vi.fn(),
          onOpenOrderInvoicesPage: vi.fn(),
          onOpenOrderReturnsPage: vi.fn(),
          onOpenCustomersPage: vi.fn(),
          onOpenSuppliersPage: vi.fn(),
          onOpenPurchaseOrdersPage: vi.fn(),
          onOpenPurchaseReturnsPage: vi.fn(),
          onOpenCashbookPage: vi.fn(),
          onOpenReportsPage: vi.fn(),
          onOpenStaffPage: vi.fn(),
          onOpenPrintTemplatesPage: vi.fn(),
          onToggleMenu: vi.fn()
        } as any)}
      />
    );

    // Click on mobile card to expand details
    const card = screen.getByText('HD000555');
    fireEvent.click(card);

    // Action button must be "Chia sẻ hóa đơn" (NOT "In hóa đơn")
    const shareInvoiceBtn = await screen.findByRole('button', { name: /Chia sẻ hóa đơn/i });
    expect(shareInvoiceBtn).toBeInTheDocument();

    // Click to open MobileShareInvoiceModal
    fireEvent.click(shareInvoiceBtn);
    expect(screen.getByTestId('mobile-share-invoice-modal')).toBeInTheDocument();
  });

  // =========================================================================
  // 7. Return Orders (kind: 'return')
  // =========================================================================
  it('7. Return orders display "Phiếu trả hàng" and correct filename prefix', () => {
    const mockReturnOrder = {
      ...mockInvoice,
      id: 'ret-01',
      code: 'TH000123',
      kind: 'return'
    };

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockReturnOrder}
        customer={mockCustomer}
      />
    );

    expect(screen.getByText('Phiếu trả hàng')).toBeInTheDocument();
    expect(screen.getByText('TH000123')).toBeInTheDocument();
  });

  // =========================================================================
  // 8. Visual Preview Scaling & Zoom Controls
  // =========================================================================
  it('8. Visual preview provides fit-to-screen and zoom controls (+, -, 100%, Vừa màn hình)', () => {
    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
      />
    );

    // Zoom toolbar controls
    expect(screen.getByTitle('Thu nhỏ')).toBeInTheDocument();
    expect(screen.getByTitle('Phóng to')).toBeInTheDocument();
    expect(screen.getByTitle('Vừa màn hình')).toBeInTheDocument();
    expect(screen.getByTitle('Kích thước thực 100%')).toBeInTheDocument();

    // Tap Zoom in
    fireEvent.click(screen.getByTitle('Phóng to'));
    // Tap 100%
    fireEvent.click(screen.getByTitle('Kích thước thực 100%'));
    expect(screen.getByRole('button', { name: '100%' })).toBeInTheDocument();

    // Tap Vừa màn hình
    fireEvent.click(screen.getByTitle('Vừa màn hình'));
  });

  // =========================================================================
  // 9. Fallback to PNG Download when Web Share is not supported or fails
  // =========================================================================
  it('9. Automatically falls back to downloading PNG image when navigator.share is unavailable', async () => {
    const mockPngBlob = new Blob(['png-image-bytes'], { type: 'image/png' });
    vi.spyOn(clientPdfGenerator, 'generateClientInvoiceImageBlob').mockResolvedValue(mockPngBlob);

    // Disable Web Share
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      writable: true,
      configurable: true
    });
    Object.defineProperty(navigator, 'canShare', {
      value: undefined,
      writable: true,
      configurable: true
    });

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
      />
    );

    const shareBtn = screen.getByRole('button', { name: /^Chia sẻ$/i });
    fireEvent.click(shareBtn);

    await waitFor(() => {
      // Must notify fallback to PNG download
      expect(screen.getByText(/tải ảnh hóa đơn về máy/i)).toBeInTheDocument();
    });
    expect(window.URL.createObjectURL).toHaveBeenCalledWith(mockPngBlob);
  });

  // =========================================================================
  // 10. Redundant Zalo button is hidden on mobile PaymentSidebar, visible on desktop
  // =========================================================================
  it('10. PaymentSidebar: Mobile hides redundant Zalo button, Desktop keeps Zalo button', () => {
    // Mobile test
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
    const { rerender } = render(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomer as any}
        totals={mockInvoice.totals as any}
        onPrint={vi.fn()}
        onShareInvoice={vi.fn()}
        onShareZalo={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /Chia sẻ/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ZALO/i })).not.toBeInTheDocument();

    // Desktop test
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(false);
    rerender(
      <PaymentSidebar
        mode="sales"
        customer={mockCustomer as any}
        totals={mockInvoice.totals as any}
        onPrint={vi.fn()}
        onShareInvoice={vi.fn()}
        onShareZalo={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'IN' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ZALO' })).toBeInTheDocument();
  });

  // =========================================================================
  // 11. Flat Customer fields on OrderInvoiceRow correctly populate preview
  // =========================================================================
  it('11. Flat customer fields on invoice row correctly populate customer name and phone', () => {
    const flatInvoice = {
      id: 'inv-flat-01',
      code: 'HD_FLAT_01',
      kind: 'sales',
      status: 'completed',
      customerName: 'Trần Thị Mai',
      customerPhone: '0912345678',
      customerCode: 'KH_FLAT',
      items: [
        {
          id: 'item-1',
          name: 'Sản phẩm thử nghiệm',
          quantity: 2,
          price: 150000,
          total: 300000
        }
      ]
    };

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={flatInvoice}
      />
    );

    const previewIframe = screen.getByTitle('Bản xem trước HD_FLAT_01') as HTMLIFrameElement;
    expect(previewIframe).toBeInTheDocument();
    const srcDocContent = previewIframe.getAttribute('srcdoc') || '';
    expect(srcDocContent).toContain('Trần Thị Mai');
    expect(srcDocContent).toContain('0912345678');
  });

  // =========================================================================
  // 12. Mobile expanded card in OrderInvoicesPage does NOT render "Gửi Zalo"
  // =========================================================================
  it('12. Mobile expanded card in OrderInvoicesPage does NOT render duplicate "Gửi Zalo" button', async () => {
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);

    const invoices: OrderInvoiceRow[] = [
      {
        id: 'inv-zalo-check',
        code: 'HD_NO_ZALO',
        customerCode: 'KH01',
        customerName: 'Công ty ABC',
        customerPhone: '0988776655',
        staff: 'Thu ngân',
        total: 1000000,
        amountDue: 0,
        paidAmount: 1000000,
        status: 'Hoàn thành',
        rawStatus: 'completed',
        items: []
      }
    ];

    render(
      <OrderInvoicesPage
        invoices={invoices}
        onCreateSalesTab={vi.fn()}
        onShareZaloInvoice={vi.fn()}
        {...({} as any)}
      />
    );

    // Expand the card
    const card = screen.getByText('HD_NO_ZALO');
    fireEvent.click(card);

    // Should see "Chia sẻ hóa đơn" but NOT "Gửi Zalo"
    expect(screen.getByRole('button', { name: /Chia sẻ hóa đơn/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gửi Zalo/i })).not.toBeInTheDocument();
  });

  // =========================================================================
  // 13. Opening MobileShareInvoiceModal does NOT prefetch PDF from server
  // =========================================================================
  it('13. Opening MobileShareInvoiceModal does NOT prefetch PDF from server (0 server PDF RAM/CPU)', async () => {
    const getPdfSpy = vi.spyOn(api, 'getPosDocumentPdfBlob');

    render(
      <MobileShareInvoiceModal
        isOpen={true}
        onClose={vi.fn()}
        document={mockInvoice}
        customer={mockCustomer}
        storeCode="CS01"
      />
    );

    expect(screen.getByTitle('Bản xem trước HD000999')).toBeInTheDocument();
    // Wait a tick to ensure no background useEffect calls getPosDocumentPdfBlob
    await new Promise((r) => setTimeout(r, 20));
    expect(getPdfSpy).not.toHaveBeenCalled();
  });

  // =========================================================================
  // 14. Copy Image on mobile renders PNG client-side & writes to clipboard
  // =========================================================================
  it('14. Tapping "Copy ảnh" generates PNG client-side and copies to clipboard without calling PDF server', async () => {
    const getPdfSpy = vi.spyOn(api, 'getPosDocumentPdfBlob');
    const mockPngBlob = new Blob(['png-image-bytes'], { type: 'image/png' });
    const genImgSpy = vi
      .spyOn(clientPdfGenerator, 'generateClientInvoiceImageBlob')
      .mockResolvedValue(mockPngBlob);

    const writeMock = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = navigator.clipboard;
    const originalClipboardItem = (globalThis as any).ClipboardItem;

    Object.defineProperty(navigator, 'clipboard', {
      value: { write: writeMock, writeText: vi.fn() },
      writable: true,
      configurable: true
    });
    class MockClipboardItem {
      items: Record<string, any>;
      constructor(items: Record<string, any>) {
        this.items = items;
      }
    }
    (globalThis as any).ClipboardItem = MockClipboardItem;

    try {
      render(
        <MobileShareInvoiceModal
          isOpen={true}
          onClose={vi.fn()}
          document={mockInvoice}
          customer={mockCustomer}
          storeCode="CS01"
        />
      );

      const copyImgBtn = screen.getByTestId('mobile-copy-image-btn');
      fireEvent.click(copyImgBtn);

      await waitFor(() => {
        expect(writeMock).toHaveBeenCalledTimes(1);
      });

      expect(genImgSpy).toHaveBeenCalledTimes(1);
      expect(getPdfSpy).not.toHaveBeenCalled();
      expect(screen.getByText(/Đã copy ảnh hóa đơn vào clipboard/i)).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        writable: true,
        configurable: true
      });
      (globalThis as any).ClipboardItem = originalClipboardItem;
    }
  });

  // =========================================================================
  // 15. Fallback when clipboard image copy is unsupported downloads PNG
  // =========================================================================
  it('15. Tapping "Copy ảnh" downloads PNG fallback if browser blocks or lacks ClipboardItem image support', async () => {
    const mockPngBlob = new Blob(['png-image-bytes'], { type: 'image/png' });
    vi.spyOn(clientPdfGenerator, 'generateClientInvoiceImageBlob').mockResolvedValue(mockPngBlob);

    const originalClipboard = navigator.clipboard;
    const originalClipboardItem = (globalThis as any).ClipboardItem;

    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      writable: true,
      configurable: true
    });
    (globalThis as any).ClipboardItem = undefined;

    try {
      render(
        <MobileShareInvoiceModal
          isOpen={true}
          onClose={vi.fn()}
          document={mockInvoice}
          customer={mockCustomer}
          storeCode="CS01"
        />
      );

      fireEvent.click(screen.getByTestId('mobile-copy-image-btn'));

      await waitFor(() => {
        expect(screen.getByText(/đã tải ảnh hóa đơn về máy/i)).toBeInTheDocument();
      });
      expect(window.URL.createObjectURL).toHaveBeenCalledWith(mockPngBlob);
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        writable: true,
        configurable: true
      });
      (globalThis as any).ClipboardItem = originalClipboardItem;
    }
  });

  // =========================================================================
  // 16. SalesPage Mobile Read-Only dock shows "Xem trước" (not Zalo) & Desktop stays untouched
  // =========================================================================
  it('16. SalesPage mobile read-only shows "Xem trước" opening preview modal, while desktop keeps ZALO untouched', () => {
    const onShareInvoice = vi.fn();
    const onShareZaloDocument = vi.fn();

    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(true);
    const { rerender } = render(
      <SalesPage
        tabs={[{ id: 'view-1', label: 'Xem HD001', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-1"
        isReadOnly={true}
        customer={mockCustomer as any}
        customers={[mockCustomer as any]}
        products={[]}
        items={[]}
        totals={mockInvoice.totals as any}
        status="completed"
        paymentMethod="cash"
        menuOpen={false}
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onSearchProduct={vi.fn()}
        onAssignCustomer={vi.fn()}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onCompleteDocument={vi.fn()}
        onShareInvoice={onShareInvoice}
        onShareZaloDocument={onShareZaloDocument}
      />
    );

    const mobilePreviewBtn = screen.getByTestId('mobile-preview-invoice-btn');
    expect(mobilePreviewBtn).toBeInTheDocument();
    fireEvent.click(mobilePreviewBtn);
    expect(onShareInvoice).toHaveBeenCalledTimes(1);
    expect(onShareZaloDocument).not.toHaveBeenCalled();

    // Desktop mode must remain completely untouched with ZALO button active
    vi.spyOn(useIsMobileHook, 'useIsMobile').mockReturnValue(false);
    rerender(
      <SalesPage
        tabs={[{ id: 'view-1', label: 'Xem HD001', kind: 'sales', isReadOnly: true }]}
        activeTabId="view-1"
        isReadOnly={true}
        customer={mockCustomer as any}
        customers={[mockCustomer as any]}
        products={[]}
        items={[]}
        totals={mockInvoice.totals as any}
        status="completed"
        paymentMethod="cash"
        menuOpen={false}
        onToggleMenu={vi.fn()}
        onOpenCustomerModal={vi.fn()}
        onOpenCustomerDetails={vi.fn()}
        onOpenReturnInvoiceModal={vi.fn()}
        onOpenInventoryPage={vi.fn()}
        onSearchProduct={vi.fn()}
        onAssignCustomer={vi.fn()}
        onSelectTab={vi.fn()}
        onAddTab={vi.fn()}
        onCloseTab={vi.fn()}
        onQuantityChange={vi.fn()}
        onPriceChange={vi.fn()}
        onPricingChange={vi.fn()}
        onNoteChange={vi.fn()}
        onDuplicateItem={vi.fn()}
        onRemoveItem={vi.fn()}
        onDiscountChange={vi.fn()}
        onPaidAmountChange={vi.fn()}
        onPaymentMethodChange={vi.fn()}
        onCompleteDocument={vi.fn()}
        onShareInvoice={onShareInvoice}
        onShareZaloDocument={onShareZaloDocument}
      />
    );

    expect(screen.queryByTestId('mobile-preview-invoice-btn')).not.toBeInTheDocument();
    const desktopZaloBtn = screen.getByRole('button', { name: 'Gửi Zalo' });
    expect(desktopZaloBtn).toBeInTheDocument();
    fireEvent.click(desktopZaloBtn);
    expect(onShareZaloDocument).toHaveBeenCalledTimes(1);
  });
});
