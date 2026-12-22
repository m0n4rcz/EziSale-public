import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FiX,
  FiShare2,
  FiAlertCircle,
  FiCheckCircle,
  FiRefreshCw,
  FiMinus,
  FiPlus,
  FiPrinter,
  FiCopy,
  FiImage
} from 'react-icons/fi';
import {
  buildPosDocumentPrintHtml,
  syncTemplatesFromServer,
  normalizeStoreCode
} from '../../lib/printEngine';
import { fetchServerPrintTemplates } from '../../lib/api';
import { formatCurrency, formatMoney } from '../../lib/format';

export interface MobileShareInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: any;
  customer?: any;
  storeCode?: string;
  onPrint?: () => void | Promise<void>;
}

export function MobileShareInvoiceModal({
  isOpen,
  onClose,
  document: doc,
  customer,
  storeCode: explicitStoreCode,
  onPrint
}: MobileShareInvoiceModalProps) {
  const storeCode = useMemo(() => normalizeStoreCode(explicitStoreCode), [explicitStoreCode]);
  const [templateSyncTick, setTemplateSyncTick] = useState<number>(0);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [shareError, setShareError] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isSharing, setIsSharing] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Zoom and layout state
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(360);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isFitMode, setIsFitMode] = useState<boolean>(true);
  const [iframeHeight, setIframeHeight] = useState<number>(850);

  // Touch pinch-to-zoom tracking
  const touchDistanceRef = useRef<number | null>(null);
  const initialZoomRef = useRef<number>(1);

  const isReturn = useMemo(() => {
    return doc?.kind === 'return' || doc?.businessKind === 'return';
  }, [doc]);

  const docCode = useMemo(() => {
    return String(doc?.code || doc?.id || 'HD').trim();
  }, [doc]);

  const documentTitle = isReturn ? 'Phiếu trả hàng' : 'Hóa đơn bán hàng';

  const imageFilename = useMemo(() => {
    const safeCode = docCode.replace(/[^a-zA-Z0-9._-]+/g, '-') || 'don-hang';
    return `${isReturn ? 'phieu-tra-hang' : 'hoa-don'}-${safeCode}.png`;
  }, [docCode, isReturn]);

  // Always ensure doc has normalized kind and items
  const normalizedDoc = useMemo(() => {
    if (!doc) return doc;
    return {
      ...doc,
      kind: isReturn ? 'return' : 'sales'
    };
  }, [doc, isReturn]);

  // Robust fallback for customer details if passed from OrderInvoicesPage / OrderReturnsPage
  const effectiveCustomer = useMemo(() => {
    if (customer && (customer.name || customer.phone || customer.code)) return customer;
    if (doc?.customer && (doc.customer.name || doc.customer.phone || doc.customer.code)) return doc.customer;
    if (doc?.customerName || doc?.customerPhone || doc?.customerCode) {
      return {
        code: doc.customerCode || '',
        name: doc.customerName || '',
        phone: doc.customerPhone || '',
        address: doc.customerAddress || doc.address || ''
      };
    }
    return undefined;
  }, [customer, doc]);

  // Dynamically detect paper width (560px for A5, 794px for A4) matching desktop preview standards
  const basePaperWidth = useMemo(() => {
    return doc?.paperSize === 'A4' ? 794 : 560;
  }, [doc?.paperSize]);

  // Generate responsive HTML matching desktop template standard exactly
  const previewHtml = useMemo(() => {
    if (!normalizedDoc || !isOpen) return '';
    try {
      return buildPosDocumentPrintHtml(normalizedDoc, effectiveCustomer, storeCode, { isPreview: true });
    } catch {
      return '';
    }
  }, [normalizedDoc, effectiveCustomer, storeCode, isOpen, templateSyncTick]);

  // Synchronize latest store print templates from server on open or store switch
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void fetchServerPrintTemplates(storeCode)
      .then((res) => {
        if (active && res?.ok && res.templates) {
          syncTemplatesFromServer(res.templates, storeCode);
          setTemplateSyncTick((t) => t + 1);
        }
      })
      .catch(() => {});

    const handleSyncEvent = (e: any) => {
      if (active && (!e.detail?.storeCode || e.detail.storeCode === storeCode)) {
        setTemplateSyncTick((t) => t + 1);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('print_templates_synced', handleSyncEvent);
    }
    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('print_templates_synced', handleSyncEvent);
      }
    };
  }, [isOpen, storeCode]);

  // Prevent background scrolling while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehaviorY = prevOverscroll;
    };
  }, [isOpen]);

  // Container width detection for auto-fit scaling
  useEffect(() => {
    if (!isOpen || !previewContainerRef.current) return;
    const el = previewContainerRef.current;
    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0) {
            setContainerWidth(entry.contentRect.width);
          }
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [isOpen]);

  // Compute scale that fits the screen width with comfortable margins
  const fitScale = useMemo(() => {
    const availableWidth = Math.max(260, containerWidth - 28);
    const ratio = availableWidth / basePaperWidth;
    return Math.min(1.0, Math.max(0.35, Math.round(ratio * 100) / 100));
  }, [containerWidth, basePaperWidth]);

  useEffect(() => {
    if (isFitMode) {
      setZoomLevel(fitScale);
    }
  }, [fitScale, isFitMode]);

  // Measure content height from rendered iframe
  const handleIframeLoad = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    try {
      const iframeDoc = e.currentTarget.contentDocument;
      if (iframeDoc?.documentElement || iframeDoc?.body) {
        const height = Math.max(
          iframeDoc.documentElement.scrollHeight || 0,
          iframeDoc.body.scrollHeight || 0,
          750
        );
        setIframeHeight(height + 28);
      }
    } catch {
      setIframeHeight(850);
    }
  };

  // Zoom actions
  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(2.0, Math.round((prev + 0.15) * 100) / 100));
    setIsFitMode(false);
  };

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(0.35, Math.round((prev - 0.15) * 100) / 100));
    setIsFitMode(false);
  };

  const handleZoomFit = () => {
    setZoomLevel(fitScale);
    setIsFitMode(true);
  };

  const handleZoom100 = () => {
    setZoomLevel(1.0);
    setIsFitMode(false);
  };

  // Touch gesture support for pinch-to-zoom
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchDistanceRef.current = dist;
      initialZoomRef.current = zoomLevel;
      setIsFitMode(false);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchDistanceRef.current !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / touchDistanceRef.current;
      const newZoom = Math.min(2.2, Math.max(0.35, Math.round(initialZoomRef.current * ratio * 100) / 100));
      setZoomLevel(newZoom);
    }
  };

  const handleTouchEnd = () => {
    touchDistanceRef.current = null;
  };

  useEffect(() => {
    if (!isOpen) {
      setImageBlob(null);
      setShareError('');
      setStatusMessage('');
      setIsFitMode(true);
      setIsCopyingImage(false);
      setIsSharing(false);
    }
  }, [isOpen, doc?.id]);

  // Invalidate cached PNG if store template finishes syncing after open
  useEffect(() => {
    setImageBlob(null);
  }, [templateSyncTick, doc?.id]);

  const showNotification = (msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage('');
    }, 3500);
  };

  // Helper: Trigger browser download via Blob URL
  const triggerFileDownload = async (
    blob: Blob,
    name: string,
    notificationMessage = 'Đã bắt đầu tải ảnh hóa đơn về máy.'
  ) => {
    if (typeof window === 'undefined') return;
    const blobUrl = window.URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = name;
    anchor.rel = 'noopener noreferrer';
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    showNotification(notificationMessage);
  };

  // Render PNG image 100% client-side (0% server RAM/CPU) with per-open cache
  const getOrCreateImageBlob = async (): Promise<Blob | null> => {
    if (imageBlob) return imageBlob;
    if (!normalizedDoc) return null;
    const freshPrintHtml = buildPosDocumentPrintHtml(normalizedDoc, effectiveCustomer, storeCode, { isPreview: false });
    const { generateClientInvoiceImageBlob } = await import('../../lib/clientPdfGenerator');
    const blob = await generateClientInvoiceImageBlob(freshPrintHtml);
    if (blob) {
      setImageBlob(blob);
    }
    return blob;
  };

  // Copy rendered PNG image of invoice directly into iOS / Android clipboard (0% server CPU/RAM)
  const handleCopyImage = async () => {
    if (isCopyingImage || !normalizedDoc) return;
    setIsCopyingImage(true);
    setShareError('');

    try {
      const { copyImagePromiseToClipboard } = await import('../../lib/clientPdfGenerator');
      const result = await copyImagePromiseToClipboard(() => getOrCreateImageBlob());

      if (result.copied) {
        showNotification('Đã copy ảnh hóa đơn vào clipboard! Mở Zalo và dán để gửi.');
        return;
      }

      if (result.blob) {
        await triggerFileDownload(
          result.blob,
          imageFilename,
          'Trình duyệt chưa hỗ trợ copy ảnh trực tiếp, đã tải ảnh hóa đơn về máy.'
        );
        return;
      }

      setShareError('Không thể tạo ảnh hóa đơn. Vui lòng thử lại.');
    } catch (error) {
      setShareError(error instanceof Error ? error.message : 'Không thể copy ảnh hóa đơn.');
    } finally {
      setIsCopyingImage(false);
    }
  };

  // Handle Web Share API with PNG image (0% server RAM/CPU) + fallback to PNG download
  const handleShare = async () => {
    if (isSharing || !normalizedDoc) return;
    setIsSharing(true);
    setShareError('');

    try {
      const currentBlob = await getOrCreateImageBlob();
      if (!currentBlob) {
        setShareError('Không thể tạo ảnh hóa đơn để chia sẻ. Vui lòng thử lại.');
        return;
      }

      const file = new File([currentBlob], imageFilename, { type: 'image/png' });
      const canShare = Boolean(
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      );

      if (canShare) {
        try {
          await navigator.share({
            title: `${documentTitle} ${docCode}`,
            text: `${documentTitle} ${docCode} - EziSALE`,
            files: [file]
          });
          showNotification('Đã mở chia sẻ hóa đơn thành công.');
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            // User cancelled iOS share sheet - natural dismissal, no fake success, no error
            return;
          }
          // If Safari lost user activation or Web Share failed:
          // Immediately fallback to downloading the PNG image
          showNotification('Không thể mở menu chia sẻ trực tiếp, đang tải ảnh hóa đơn về máy...');
          await triggerFileDownload(currentBlob, imageFilename, 'Đã bắt đầu tải ảnh hóa đơn về máy.');
          return;
        }
      }

      // If navigator.share or canShare is not supported on this browser:
      // Fallback directly to PNG download
      showNotification('Trình duyệt không hỗ trợ chia sẻ trực tiếp, đang tải ảnh hóa đơn về máy...');
      await triggerFileDownload(currentBlob, imageFilename, 'Đã bắt đầu tải ảnh hóa đơn về máy.');
    } catch (error: any) {
      if (error?.name === 'AbortError') return;
      setShareError(error instanceof Error ? error.message : 'Không thể tạo hoặc chia sẻ ảnh hóa đơn.');
    } finally {
      setIsSharing(false);
    }
  };

  // Copy invoice code & text summary to clipboard
  const handleCopySummary = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      const netTotal = normalizedDoc?.totals?.netTotal ?? normalizedDoc?.totalAmount ?? 0;
      const custName = effectiveCustomer?.name || 'Khách lẻ';
      const text = `${documentTitle} ${docCode}\nKhách hàng: ${custName}\nTổng tiền: ${formatMoney(netTotal)} ₫\nEziSALE POS`;
      await navigator.clipboard.writeText(text);
      showNotification('Đã sao chép thông tin hóa đơn!');
    } catch {
      showNotification('Không thể sao chép văn bản.');
    }
  };

  // Direct print trigger
  const handleDirectPrint = async () => {
    if (onPrint) {
      await onPrint();
      return;
    }
    if (iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
      } catch {
        window.print();
      }
    }
  };

  if (!isOpen) return null;

  // Financial summary data
  const invoiceNetTotal = normalizedDoc?.totals?.netTotal ?? normalizedDoc?.totalAmount ?? 0;
  const invoicePaidAmount = normalizedDoc?.totals?.paidAmount ?? normalizedDoc?.paidAmount ?? 0;
  const invoiceRemainingDebt = Math.max(0, invoiceNetTotal - invoicePaidAmount);
  const invoiceItems = normalizedDoc?.items || [];

  return (
    <div
      role="presentation"
      data-testid="mobile-share-invoice-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center px-3.5 py-5 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150 overscroll-contain select-none"
    >
      {/* Centered Modal Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-share-title"
        onClick={(e) => e.stopPropagation()}
        className="ios-mobile-sheet w-full max-w-[420px] h-[82dvh] max-h-[82dvh] bg-white flex flex-col overflow-hidden animate-spring-in overscroll-contain"
      >
        {/* Fixed Header */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-black/[0.06] px-3.5 bg-white/95">
          <div className="flex items-center gap-2 min-w-0">
            <span id="mobile-share-title" className="font-semibold text-[#1C1C1E] text-[15px] truncate">
              {documentTitle}
            </span>
            <span className="shrink-0 rounded-md bg-[#007AFF]/10 px-2 py-0.5 text-[11.5px] font-mono font-semibold text-[#007AFF]">
              {docCode}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="ios-press ios-hit-target flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.07] text-[#6E6E73] transition cursor-pointer shrink-0"
          >
            <FiX size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Status & Error Banner */}
        {shareError ? (
          <div className="shrink-0 flex items-center justify-between gap-2 bg-rose-50 border-b border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-800">
            <div className="flex items-center gap-2">
              <FiAlertCircle size={16} className="shrink-0 text-rose-600" />
              <span>{shareError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShareError('');
                void handleShare();
              }}
              className="shrink-0 flex items-center gap-1 font-bold text-rose-900 underline active:opacity-70 cursor-pointer"
            >
              <FiRefreshCw size={12} />
              <span>Thử lại</span>
            </button>
          </div>
        ) : null}

        {statusMessage ? (
          <div className="shrink-0 flex items-center gap-2 bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-xs font-medium text-emerald-800 animate-in fade-in">
            <FiCheckCircle size={16} className="shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
        ) : null}

        {/* Zoom & View Controls Bar */}
        <div className="shrink-0 flex items-center justify-between border-b border-black/[0.06] bg-[#F9F9FB] px-3.5 py-1.5 text-xs text-neutral-600 select-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#8E8E93]">Tỷ lệ:</span>
            <span className="font-mono font-bold text-[12px] text-[#1C1C1E]">{Math.round(zoomLevel * 100)}%</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleZoomOut}
              title="Thu nhỏ"
              aria-label="Thu nhỏ"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-black/[0.1] bg-white text-neutral-700 active:bg-neutral-100 transition shadow-sm cursor-pointer"
            >
              <FiMinus size={12} />
            </button>

            <button
              type="button"
              onClick={handleZoomFit}
              title="Vừa màn hình"
              className={`px-2.5 h-7 rounded-[8px] border text-[12px] font-bold transition shadow-sm cursor-pointer ${
                isFitMode
                  ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                  : 'border-black/[0.1] bg-white text-neutral-700 active:bg-neutral-100'
              }`}
            >
              Vừa màn hình
            </button>

            <button
              type="button"
              onClick={handleZoom100}
              title="Kích thước thực 100%"
              className={`px-2 h-7 rounded-[8px] border text-[12px] font-bold transition shadow-sm cursor-pointer ${
                !isFitMode && Math.abs(zoomLevel - 1) < 0.05
                  ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                  : 'border-black/[0.1] bg-white text-neutral-700 active:bg-neutral-100'
              }`}
            >
              100%
            </button>

            <button
              type="button"
              onClick={handleZoomIn}
              title="Phóng to"
              aria-label="Phóng to"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-black/[0.1] bg-white text-neutral-700 active:bg-neutral-100 transition shadow-sm cursor-pointer"
            >
              <FiPlus size={12} />
            </button>
          </div>
        </div>

        {/* Scrollable Content: Giao diện xem trước thu gọn + Trang in trực quan */}
        <div
          ref={previewContainerRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="flex-1 bg-[#F2F2F7] overflow-y-auto p-3 sm:p-4 flex flex-col items-center custom-scrollbar touch-pan-x touch-pan-y space-y-3"
        >
          {/* Thẻ xem trước thu gọn (Compact Overview Card) */}
          <div className="w-full max-w-[560px] rounded-[18px] bg-white p-3.5 border border-black/[0.08] shadow-sm space-y-2">
            <div className="flex items-center justify-between text-xs border-b border-black/[0.05] pb-2">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase text-[#8E8E93] block">Khách hàng</span>
                <span className="font-bold text-[14px] text-[#1C1C1E] truncate block">
                  {effectiveCustomer?.name || 'Khách lẻ'}
                </span>
                {effectiveCustomer?.phone && (
                  <span className="font-mono text-[11px] text-[#636366] block">
                    {effectiveCustomer.phone}
                  </span>
                )}
              </div>
              <div className="text-right shrink-0">
                <span className="text-[11px] font-bold uppercase text-[#8E8E93] block">Tổng tiền</span>
                <span className="font-extrabold text-[16px] text-[#007AFF] tabular-nums font-mono block">
                  {formatMoney(invoiceNetTotal)} ₫
                </span>
              </div>
            </div>

            {/* Mặt hàng tóm tắt */}
            {invoiceItems.length > 0 && (
              <div className="text-xs space-y-1">
                <div className="flex items-center justify-between text-[#8E8E93] text-[11px]">
                  <span>Hàng hóa ({invoiceItems.length} món)</span>
                  <span>Đã trả: <strong className="text-[#34C759] font-mono">{formatMoney(invoicePaidAmount)} ₫</strong></span>
                </div>
                <div className="space-y-0.5 max-h-16 overflow-y-auto custom-scrollbar">
                  {invoiceItems.slice(0, 3).map((it: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-[12px] text-[#636366]">
                      <span className="truncate max-w-[240px]">
                        • {it.name || it.productName} ({it.quantity} {it.unit || 'món'})
                      </span>
                      <span className="font-mono tabular-nums text-[#1C1C1E] font-medium">
                        {formatMoney(it.total ?? Math.round((it.price ?? 0) * (it.quantity ?? 1)))} ₫
                      </span>
                    </div>
                  ))}
                  {invoiceItems.length > 3 && (
                    <div className="text-[11px] text-[#8E8E93] italic">
                      ... và {invoiceItems.length - 3} sản phẩm khác
                    </div>
                  )}
                </div>
              </div>
            )}

            {invoiceRemainingDebt > 0 && (
              <div className="flex items-center justify-between text-xs pt-1 border-t border-black/[0.04]">
                <span className="text-[#D70015] font-semibold">Còn nợ đơn này:</span>
                <span className="font-mono font-bold text-[#D70015] tabular-nums">
                  {formatMoney(invoiceRemainingDebt)} ₫
                </span>
              </div>
            )}
          </div>

          {/* Trang xem trước PDF A4/A5 */}
          <div
            style={{
              width: `${basePaperWidth * zoomLevel}px`,
              height: `${iframeHeight * zoomLevel}px`,
              maxWidth: 'none',
              flexShrink: 0
            }}
            className="bg-white rounded-[16px] shadow-lg border border-black/[0.1] overflow-hidden relative"
          >
            <div
              style={{
                width: `${basePaperWidth}px`,
                height: `${iframeHeight}px`,
                transform: `scale(${zoomLevel})`,
                transformOrigin: 'top left'
              }}
            >
              {previewHtml ? (
                <iframe
                  ref={iframeRef}
                  title={`Bản xem trước ${docCode}`}
                  srcDoc={previewHtml}
                  onLoad={handleIframeLoad}
                  style={{
                    width: `${basePaperWidth}px`,
                    height: `${iframeHeight}px`,
                    border: 'none',
                    display: 'block',
                    backgroundColor: '#ffffff'
                  }}
                  sandbox="allow-same-origin"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-neutral-400">
                  <span className="text-sm">Không thể nạp bản xem trước</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fixed Docked Quick Action Bar: Các nút hành động nhanh trực quan */}
        <div className="shrink-0 border-t border-black/[0.08] bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {/* Quick Action 1: Chia sẻ (PNG Image via Web Share API, 0% server RAM/CPU) */}
              <button
                type="button"
                onClick={handleShare}
                disabled={isSharing}
                aria-label="Chia sẻ"
                data-testid="mobile-share-file-btn"
                className="ios-press flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-[#007AFF] text-white text-[13.5px] font-semibold shadow-sm active:bg-[#0056B3] transition disabled:opacity-50 cursor-pointer"
              >
                {isSharing ? (
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                ) : (
                  <FiShare2 size={15} aria-hidden="true" />
                )}
                <span className="truncate">{isSharing ? 'Đang mở...' : 'Chia sẻ'}</span>
              </button>

              {/* Quick Action 2: Copy ảnh (replaces Tải PDF) */}
              <button
                type="button"
                onClick={handleCopyImage}
                disabled={isCopyingImage}
                aria-label="Copy ảnh"
                data-testid="mobile-copy-image-btn"
                className="ios-press flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-black/[0.1] bg-white text-[#1C1C1E] text-[13.5px] font-semibold active:bg-[#F2F2F7] transition disabled:opacity-50 cursor-pointer"
              >
                {isCopyingImage ? (
                  <span className="h-4 w-4 rounded-full border-2 border-neutral-500/30 border-t-neutral-800 animate-spin" />
                ) : (
                  <FiImage size={15} aria-hidden="true" />
                )}
                <span className="truncate">{isCopyingImage ? 'Đang tạo...' : 'Copy ảnh'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Quick Action 3: In phiếu */}
              <button
                type="button"
                onClick={handleDirectPrint}
                aria-label="In phiếu"
                title="In phiếu"
                className="ios-press flex h-10 min-h-[40px] items-center justify-center gap-1.5 rounded-[11px] bg-[#F2F2F7] text-[#1C1C1E] text-[13px] font-semibold active:bg-black/[0.1] transition cursor-pointer"
              >
                <FiPrinter size={15} aria-hidden="true" />
                <span>In phiếu</span>
              </button>

              {/* Quick Action 4: Sao chép thông tin */}
              <button
                type="button"
                onClick={handleCopySummary}
                aria-label="Sao chép"
                title="Sao chép thông tin hóa đơn"
                className="ios-press flex h-10 min-h-[40px] items-center justify-center gap-1.5 rounded-[11px] bg-[#F2F2F7] text-[#1C1C1E] text-[13px] font-semibold active:bg-black/[0.1] transition cursor-pointer"
              >
                <FiCopy size={15} aria-hidden="true" />
                <span>Sao chép</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
