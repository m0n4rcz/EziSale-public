import React, { useState, useEffect, useMemo, useDeferredValue, useRef, useCallback } from 'react';
import { globalToast } from '../context/ToastContext';
import { confirmActionWithCallback } from '../context/ConfirmContext';
import {
  FiPrinter,
  FiRotateCcw,
  FiSave,
  FiFileText,
  FiCheck,
  FiZoomIn,
  FiZoomOut,
  FiMaximize2,
  FiEdit3,
  FiColumns,
  FiSliders,
  FiArrowLeft,
  FiChevronDown
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { EziSaleLogo } from '../components/common/EziSaleLogo';
import { useIsMobile } from '../hooks/useIsMobile';
import { PrintDocumentKind, PrintTemplate, ALL_PRINT_DOCUMENT_KINDS } from '../lib/printEngine/types';
import {
  getTemplate,
  saveCustomTemplate,
  resetTemplate,
  getDefaultTemplate,
  normalizeStoreCode,
  syncTemplatesFromServer,
  DOCUMENT_REGISTRY
} from '../lib/printEngine/templateStorage';
import { generateUniversalPrintDocument } from '../lib/printEngine/renderers/universalRenderer';
import { getMockPayloadForTemplate } from '../lib/printEngine/mockPrintData';
import { printHtmlDirectly } from '../lib/printEngine/directPrinter';
import { fetchServerPrintTemplates, saveServerPrintTemplate, resetServerPrintTemplate } from '../lib/api';
import type { InvoiceTab } from '../types/sales';

export type PrintTemplatesPageProps = AdminNavigationHandlers & {
  storeCode?: string;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

// Document category segregation matching mauin.html
const TRANSACTION_KINDS: readonly PrintDocumentKind[] = ['sales', 'return', 'receipt', 'quote', 'history'];
const REPORT_KINDS: readonly PrintDocumentKind[] = ['debtStatement', 'debtSummary'];

export function PrintTemplatesPage(props: PrintTemplatesPageProps) {
  const isMobile = useIsMobile();
  const [mobilePanel, setMobilePanel] = useState<'preview' | 'templates' | 'settings'>('preview');
  const [activeKind, setActiveKind] = useState<PrintDocumentKind>('sales');

  const [activeStoreCode, setActiveStoreCode] = useState(() => normalizeStoreCode(props.storeCode));

  useEffect(() => {
    setActiveStoreCode(normalizeStoreCode(props.storeCode));
  }, [props.storeCode]);

  useEffect(() => {
    const handleAuthChange = () => {
      setActiveStoreCode(normalizeStoreCode(props.storeCode));
    };
    window.addEventListener('auth_change', handleAuthChange);
    return () => window.removeEventListener('auth_change', handleAuthChange);
  }, [props.storeCode]);

  // Single Source of Truth map for all templates loaded safely with quarantine defense and tenant isolation
  const [templatesMap, setTemplatesMap] = useState<Record<PrintDocumentKind, PrintTemplate>>(() => {
    const initial: Partial<Record<PrintDocumentKind, PrintTemplate>> = {};
    const code = normalizeStoreCode(props.storeCode);
    for (const kind of ALL_PRINT_DOCUMENT_KINDS) {
      initial[kind] = getTemplate(kind, code);
    }
    return initial as Record<PrintDocumentKind, PrintTemplate>;
  });

  // Re-synchronize templatesMap whenever activeStoreCode changes
  useEffect(() => {
    const updated: Partial<Record<PrintDocumentKind, PrintTemplate>> = {};
    for (const kind of ALL_PRINT_DOCUMENT_KINDS) {
      updated[kind] = getTemplate(kind, activeStoreCode);
    }
    setTemplatesMap(updated as Record<PrintDocumentKind, PrintTemplate>);

    let ignore = false;
    void fetchServerPrintTemplates(activeStoreCode)
      .then((res) => {
        if (!ignore && res?.ok && res.templates && typeof res.templates === 'object') {
          syncTemplatesFromServer(res.templates, activeStoreCode);
          setTemplatesMap((prev) => {
            const next = { ...prev };
            for (const kind of ALL_PRINT_DOCUMENT_KINDS) {
              next[kind] = getTemplate(kind, activeStoreCode);
            }
            return next;
          });
        }
      })
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, [activeStoreCode]);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isDropdownOpen]);

  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const [inspectorTab, setInspectorTab] = useState<'content' | 'columns' | 'advanced'>('content');

  const previewViewportRef = useRef<HTMLDivElement>(null);

  // Synchronous resolution of active document definition and template
  const docDef = DOCUMENT_REGISTRY[activeKind] || DOCUMENT_REGISTRY.sales;
  const pageSpec = docDef.pageSpec;
  const activeTemplate = templatesMap[activeKind] || getDefaultTemplate(activeKind, activeStoreCode);

  // Deferred template value ensures 120 FPS high-priority typing while offloading HTML generation
  const deferredTemplate = useDeferredValue(activeTemplate);

  // Mock data for preview resolved synchronously with activeKind
  const mockPayload = useMemo(() => {
    return getMockPayloadForTemplate(activeKind);
  }, [activeKind]);

  // Real-time HTML generation with strict identity
  const previewHtml = useMemo(() => {
    try {
      return generateUniversalPrintDocument(deferredTemplate, mockPayload, { isPreview: true, isTemplateEditor: true });
    } catch (err) {
      return `<div style="padding: 20px; color: red;">Lỗi hiển thị mẫu in: ${String(err)}</div>`;
    }
  }, [deferredTemplate, mockPayload]);

  // Auto-adjust default zoom when switching orientation for optimal readability
  const handleSelectKind = useCallback((kind: PrintDocumentKind) => {
    const targetSpec = DOCUMENT_REGISTRY[kind]?.pageSpec;
    setActiveKind(kind);
    if (targetSpec?.orientation === 'landscape') {
      setZoomScale(0.65); // 65% gives full horizontal view of A4 Landscape on typical screens
    } else if (targetSpec?.paperSize === 'A4') {
      setZoomScale(0.85); // 85% gives great balance for A4 Portrait
    } else {
      setZoomScale(1.0); // 100% is crisp and fits well for A5 Portrait
    }
  }, []);

  const handleFitToWidth = useCallback(() => {
    if (!previewViewportRef.current) return;
    const viewportWidth = previewViewportRef.current.clientWidth - 48;
    if (viewportWidth <= 0) return;
    const sheetWidthPx = pageSpec.widthMm * 3.7795275591;
    const fitScale = Math.min(1.4, Math.max(0.4, viewportWidth / sheetWidthPx));
    setZoomScale(Math.round(fitScale * 100) / 100);
  }, [pageSpec.widthMm]);

  // Auto-fit preview only when the sheet exceeds the visible stage width (e.g. A5 on 1280px laptops)
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (!previewViewportRef.current) return;
      const viewportWidth = previewViewportRef.current.clientWidth - 48;
      if (viewportWidth <= 0) return;
      const sheetWidthPx = pageSpec.widthMm * 3.7795275591;
      const idealDefault =
        pageSpec.orientation === 'landscape'
          ? 0.65
          : pageSpec.paperSize === 'A4'
            ? 0.85
            : 1.0;
      const maxFit = Math.max(0.4, Math.floor((viewportWidth / sheetWidthPx) * 100) / 100);
      setZoomScale(Math.min(idealDefault, maxFit));
    });
    return () => cancelAnimationFrame(raf);
  }, [activeKind, pageSpec.orientation, pageSpec.paperSize, pageSpec.widthMm]);

  const updateActiveTemplate = useCallback((updater: (prev: PrintTemplate) => PrintTemplate) => {
    setTemplatesMap((prevMap) => {
      const current = prevMap[activeKind] || getDefaultTemplate(activeKind, activeStoreCode);
      const updated = updater(current);
      return {
        ...prevMap,
        [activeKind]: updated
      };
    });
  }, [activeKind, activeStoreCode]);

  const handleSave = useCallback(() => {
    saveCustomTemplate(activeKind, activeTemplate, activeStoreCode);
    void saveServerPrintTemplate(activeKind, activeTemplate).catch((e) => {
      console.warn('[PrintEngine] Could not persist to cloud backend:', e);
    });
    setSaveNotice(`Đã lưu "${docDef.name}" thành công!`);
    globalToast.success(`Đã lưu "${docDef.name}" cho ${activeStoreCode} thành công!`);
    setTimeout(() => setSaveNotice(null), 3000);
  }, [activeKind, activeTemplate, activeStoreCode, docDef.name]);

  const handleReset = useCallback(() => {
    void confirmActionWithCallback(
      {
        title: 'Khôi phục mẫu in mặc định',
        message: `Bạn có chắc chắn muốn khôi phục "${docDef.name}" về thiết lập gốc của ${activeStoreCode}?`,
        confirmLabel: 'Khôi phục',
        cancelLabel: 'Hủy',
        tone: 'warning'
      },
      () => {
        const reset = resetTemplate(activeKind, activeStoreCode);
        setTemplatesMap((prev) => ({
          ...prev,
          [activeKind]: reset
        }));
        void resetServerPrintTemplate(activeKind).catch((e) => {
          console.warn('[PrintEngine] Could not reset on cloud backend:', e);
        });
        setSaveNotice(`Đã khôi phục "${docDef.name}" về mặc định!`);
        globalToast.info(`Đã khôi phục "${docDef.name}" của ${activeStoreCode} về mặc định!`);
        setTimeout(() => setSaveNotice(null), 3000);
      }
    );
  }, [activeKind, activeStoreCode, docDef.name]);

  const handleDirectTestPrint = useCallback(async () => {
    try {
      const fullHtml = generateUniversalPrintDocument(activeTemplate, mockPayload, { isPreview: false });
      await printHtmlDirectly(fullHtml);
    } catch (err) {
      globalToast.error('Không thể mở hộp thoại in: ' + (err instanceof Error ? err.message : String(err)));
    }
  }, [activeTemplate, mockPayload]);

  // Property updaters operating immutably
  const updateCompany = useCallback((patch: Partial<NonNullable<PrintTemplate['company']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      company: { ...(prev.company || { name: '', fontSizePt: 15, bold: true, align: 'left', details: '', detailsFontSizePt: 10 }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateTitle = useCallback((patch: Partial<NonNullable<PrintTemplate['title']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      title: { ...(prev.title || { text: '', fontSizePt: 17, bold: true, align: 'center' }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateDate = useCallback((patch: Partial<NonNullable<PrintTemplate['date']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      date: { ...(prev.date || { prefix: 'Ngày:', fontSizePt: 10.5, align: 'center' }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateCustomerInfo = useCallback((patch: Partial<NonNullable<PrintTemplate['customerInfo']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      customerInfo: { ...(prev.customerInfo || { fontSizePt: 11, labels: { name: '', address: '', phone: '' } }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updatePage = useCallback((patch: Partial<PrintTemplate['page']>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      page: { ...prev.page, ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateTable = useCallback((patch: Partial<NonNullable<PrintTemplate['table']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      table: { ...(prev.table || { headerFontSizePt: 11.5, rowFontSizePt: 11, rowMinHeightPt: 22, totalLabelFontSizePt: 11.5, totalValueFontSizePt: 11.5, columns: [] }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateColumn = useCallback((index: number, patch: Partial<NonNullable<PrintTemplate['table']>['columns'][0]>) => {
    updateActiveTemplate((prev) => {
      const currentCols = [...(prev.table?.columns || [])];
      if (currentCols[index]) {
        currentCols[index] = { ...currentCols[index], ...patch };
      }
      return {
        ...prev,
        table: { ...(prev.table || { headerFontSizePt: 11.5, rowFontSizePt: 11, rowMinHeightPt: 22, totalLabelFontSizePt: 11.5, totalValueFontSizePt: 11.5, columns: [] }), columns: currentCols }
      };
    });
  }, [updateActiveTemplate]);

  const updateNotes = useCallback((patch: Partial<NonNullable<PrintTemplate['notes']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      notes: { ...(prev.notes || { text: '', fontSizePt: 10 }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const updateSignatures = useCallback((patch: Partial<NonNullable<PrintTemplate['signatures']>>) => {
    updateActiveTemplate((prev) => ({
      ...prev,
      signatures: { ...(prev.signatures || { buyerTitle: '', sellerTitle: '', subtitle: '', fontSizePt: 10.5 }), ...patch }
    }));
  }, [updateActiveTemplate]);

  const template = activeTemplate;

  // Mobile layout
  if (isMobile) {
    return (
      <div className="sales-shell flex h-screen w-screen flex-col overflow-hidden bg-[#F2F2F7] font-sans text-[13px] text-[#1C1C1E] antialiased select-none">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 flex flex-col shrink-0 border-b border-black/[0.06] bg-white/90 backdrop-blur-xl px-3 py-2 shadow-sm gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={props.onBackToPos}
                className="ios-press flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-black/[0.04] text-[#1C1C1E] active:bg-black/[0.08] shrink-0"
                title="Quay lại POS"
              >
                <FiArrowLeft size={18} />
              </button>
              <div className="min-w-0">
                <h1 className="text-[14px] font-bold text-[#1C1C1E] tracking-tight truncate">Thiết lập mẫu in</h1>
                <p className="text-[11px] text-[#007AFF] font-semibold truncate">
                  {docDef.name} ({pageSpec.paperSize})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleDirectTestPrint}
                className="ios-press flex h-8 items-center gap-1 rounded-[10px] border border-black/[0.08] bg-white px-2.5 text-[11.5px] font-semibold text-[#1C1C1E] shadow-sm"
                title="In thử"
              >
                <FiPrinter size={13} className="text-[#007AFF]" />
                <span>In thử</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="ios-press flex h-8 items-center gap-1 rounded-[10px] bg-[#34C759] px-3 text-[11.5px] font-bold text-white shadow-sm"
                title="Lưu mẫu in"
              >
                <FiSave size={13} />
                <span>Lưu</span>
              </button>
            </div>
          </div>

          {/* Segmented Switcher for 3 Views */}
          <div className="flex rounded-[10px] bg-[#767680]/[0.1] p-0.5 w-full text-[11.5px] font-semibold">
            <button
              type="button"
              onClick={() => setMobilePanel('preview')}
              className={`flex-1 py-1 rounded-[8px] transition ${
                mobilePanel === 'preview' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
              }`}
            >
              Xem trước
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('templates')}
              className={`flex-1 py-1 rounded-[8px] transition ${
                mobilePanel === 'templates' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
              }`}
            >
              Chọn mẫu
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('settings')}
              className={`flex-1 py-1 rounded-[8px] transition ${
                mobilePanel === 'settings' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
              }`}
            >
              Cài đặt
            </button>
          </div>
        </header>

        {saveNotice && (
          <div className="flex shrink-0 items-center justify-between border-b border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
            <span>{saveNotice}</span>
            <button type="button" onClick={() => setSaveNotice(null)} className="text-emerald-600 font-bold ml-2">×</button>
          </div>
        )}

        {/* Mobile View Panels */}
        {mobilePanel === 'templates' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar bg-[#F2F2F7]">
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                Chứng từ ({TRANSACTION_KINDS.length})
              </div>
              <div className="space-y-1.5">
                {TRANSACTION_KINDS.map((kind) => {
                  const def = DOCUMENT_REGISTRY[kind];
                  const isSelected = activeKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        handleSelectKind(kind);
                        setMobilePanel('preview');
                      }}
                      className={`w-full flex items-center justify-between p-2.5 rounded-[14px] text-left transition ios-press ${
                        isSelected
                          ? 'bg-[#007AFF] text-white shadow-sm'
                          : 'bg-white border border-black/[0.06] text-[#1C1C1E]'
                      }`}
                    >
                      <div>
                        <div className="text-[12.5px] font-bold">{def.name}</div>
                        <div className={`text-[11px] ${isSelected ? 'text-white/80' : 'text-[#8E8E93]'}`}>{def.subName}</div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isSelected ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-[#636366]'}`}>
                        {def.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-black/[0.06]">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                Sổ & Báo cáo ({REPORT_KINDS.length})
              </div>
              <div className="space-y-1.5">
                {REPORT_KINDS.map((kind) => {
                  const def = DOCUMENT_REGISTRY[kind];
                  const isSelected = activeKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        handleSelectKind(kind);
                        setMobilePanel('preview');
                      }}
                      className={`w-full flex items-center justify-between p-2.5 rounded-[14px] text-left transition ios-press ${
                        isSelected
                          ? 'bg-[#007AFF] text-white shadow-sm'
                          : 'bg-white border border-black/[0.06] text-[#1C1C1E]'
                      }`}
                    >
                      <div>
                        <div className="text-[12.5px] font-bold">{def.name}</div>
                        <div className={`text-[11px] ${isSelected ? 'text-white/80' : 'text-[#8E8E93]'}`}>{def.subName}</div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isSelected ? 'bg-white/20 text-white' : 'bg-purple-500/10 text-purple-700'}`}>
                        {def.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {mobilePanel === 'preview' && (
          <div className="flex flex-1 flex-col min-h-0 overflow-hidden bg-[#E5E5EA]/60">
            {/* Quick zoom toolbar */}
            <div className="flex items-center justify-between bg-white border-b border-black/[0.06] px-3 py-1.5 text-xs">
              <span className="font-semibold text-[#1C1C1E] truncate">
                {docDef.name} ({pageSpec.paperSize})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomScale((prev) => Math.max(0.3, Math.round((prev - 0.1) * 10) / 10))}
                  className="ios-press p-1 rounded-[7px] bg-black/[0.05] text-[#636366]"
                >
                  <FiZoomOut size={13} />
                </button>
                <span className="font-mono text-xs w-9 text-center font-bold">{Math.round(zoomScale * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoomScale((prev) => Math.min(1.5, Math.round((prev + 0.1) * 10) / 10))}
                  className="ios-press p-1 rounded-[7px] bg-black/[0.05] text-[#636366]"
                >
                  <FiZoomIn size={13} />
                </button>
              </div>
            </div>

            {/* Scrollable canvas */}
            <div className="flex-1 overflow-auto p-3 flex justify-center items-start custom-scrollbar">
              <div
                style={{
                  width: `calc(${pageSpec.widthMm}mm * ${zoomScale})`,
                  height: `calc(${pageSpec.heightMm}mm * ${zoomScale})`,
                  flexShrink: 0
                }}
                className="relative"
              >
                <div
                  style={{
                    width: `${pageSpec.widthMm}mm`,
                    height: `${pageSpec.heightMm}mm`,
                    transform: `scale(${zoomScale})`,
                    transformOrigin: 'top left',
                    transition: 'transform 0.16s cubic-bezier(0.32, 0.72, 0, 1)'
                  }}
                  className="print-sheet-paper bg-white rounded-[2px] overflow-hidden"
                >
                  <iframe
                    key={activeKind}
                    srcDoc={previewHtml}
                    sandbox="allow-same-origin"
                    title={`Bản in mẫu ${docDef.name}`}
                    className="w-full h-full border-0 block"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {mobilePanel === 'settings' && (
          <div className="flex flex-1 flex-col min-h-0 overflow-y-auto bg-white p-3 space-y-3 custom-scrollbar">
            {/* Inspector Subtabs */}
            <div className="flex rounded-[10px] bg-[#767680]/[0.1] p-0.5">
              <button
                type="button"
                onClick={() => setInspectorTab('content')}
                className={`flex-1 py-1 text-xs font-semibold rounded-[8px] transition ${
                  inspectorTab === 'content' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                }`}
              >
                Thông tin
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('columns')}
                className={`flex-1 py-1 text-xs font-semibold rounded-[8px] transition ${
                  inspectorTab === 'columns' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                }`}
              >
                Cột bảng
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('advanced')}
                className={`flex-1 py-1 text-xs font-semibold rounded-[8px] transition ${
                  inspectorTab === 'advanced' ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                }`}
              >
                Chữ ký & Lề
              </button>
            </div>

            {/* Mobile Inspector Controls */}
            {inspectorTab === 'content' && (
              <div className="space-y-3 text-[12px]">
                <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">THÔNG TIN CỬA HÀNG</span>
                  <input
                    type="text"
                    value={template.company?.name || ''}
                    onChange={(e) => updateCompany({ name: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] font-bold text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                    placeholder="Tên cửa hàng"
                  />
                  <textarea
                    rows={3}
                    value={template.company?.details || ''}
                    onChange={(e) => updateCompany({ details: e.target.value })}
                    className="w-full p-2 rounded-[8px] bg-white border border-black/[0.08] text-[11.5px] text-[#1C1C1E] outline-none focus:border-[#007AFF] resize-none"
                    placeholder="Địa chỉ, số điện thoại..."
                  />
                </div>

                <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">TIÊU ĐỀ & NGÀY IN</span>
                  <input
                    type="text"
                    value={template.title?.text || ''}
                    onChange={(e) => updateTitle({ text: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] font-bold text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                    placeholder="Tiêu đề mẫu in"
                  />
                  <input
                    type="text"
                    value={template.date?.prefix || 'Ngày:'}
                    onChange={(e) => updateDate({ prefix: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                    placeholder="Tiền tố ngày"
                  />
                </div>

                <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">GHI CHÚ CHÂN TRANG</span>
                  <textarea
                    rows={2}
                    value={template.notes?.text || ''}
                    onChange={(e) => updateNotes({ text: e.target.value })}
                    className="w-full p-2 rounded-[8px] bg-white border border-black/[0.08] text-[11.5px] text-[#1C1C1E] outline-none focus:border-[#007AFF] resize-none"
                    placeholder="Ghi chú dưới chân hóa đơn..."
                  />
                </div>
              </div>
            )}

            {inspectorTab === 'columns' && (
              <div className="space-y-2 text-[12px]">
                {(template.table?.columns || []).map((col, idx) => (
                  <div key={col.key || idx} className="p-2.5 rounded-[14px] ipados-inset-group flex items-center justify-between gap-2">
                    <label className="ios-switch">
                      <input
                        type="checkbox"
                        checked={col.visible !== false}
                        onChange={(e) => updateColumn(idx, { visible: e.target.checked })}
                      />
                      <span className="ios-slider"></span>
                    </label>
                    <input
                      type="text"
                      value={col.label}
                      onChange={(e) => updateColumn(idx, { label: e.target.value })}
                      className="rounded-[8px] border border-black/[0.08] px-2 py-1 text-xs font-semibold flex-1 outline-none focus:border-[#007AFF]"
                    />
                    <span className="text-[10px] text-[#8E8E93] font-mono shrink-0">{col.widthPercent}%</span>
                  </div>
                ))}
              </div>
            )}

            {inspectorTab === 'advanced' && (
              <div className="space-y-3 text-[12px]">
                <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">CHỮ KÝ 2 BÊN</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={template.signatures?.sellerTitle || ''}
                      onChange={(e) => updateSignatures({ sellerTitle: e.target.value })}
                      className="w-full h-8 px-2 rounded-[8px] border border-black/[0.08] text-[11px] outline-none"
                      placeholder="Người bán"
                    />
                    <input
                      type="text"
                      value={template.signatures?.buyerTitle || ''}
                      onChange={(e) => updateSignatures({ buyerTitle: e.target.value })}
                      className="w-full h-8 px-2 rounded-[8px] border border-black/[0.08] text-[11px] outline-none"
                      placeholder="Người mua"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">CĂN LỀ GIẤY IN (MM)</span>
                  <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                    <div>
                      <span className="text-[#8E8E93] block text-[10px]">Trên</span>
                      <input
                        type="number"
                        value={template.page?.marginTopMm ?? 6}
                        onChange={(e) => updatePage({ marginTopMm: Number(e.target.value) })}
                        className="w-full rounded-[6px] border border-black/[0.08] p-1 text-center font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[#8E8E93] block text-[10px]">Dưới</span>
                      <input
                        type="number"
                        value={template.page?.marginBottomMm ?? 6}
                        onChange={(e) => updatePage({ marginBottomMm: Number(e.target.value) })}
                        className="w-full rounded-[6px] border border-black/[0.08] p-1 text-center font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[#8E8E93] block text-[10px]">Trái</span>
                      <input
                        type="number"
                        value={template.page?.marginLeftMm ?? 8}
                        onChange={(e) => updatePage({ marginLeftMm: Number(e.target.value) })}
                        className="w-full rounded-[6px] border border-black/[0.08] p-1 text-center font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[#8E8E93] block text-[10px]">Phải</span>
                      <input
                        type="number"
                        value={template.page?.marginRightMm ?? 8}
                        onChange={(e) => updatePage({ marginRightMm: Number(e.target.value) })}
                        className="w-full rounded-[6px] border border-black/[0.08] p-1 text-center font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="ios-press flex-1 rounded-[10px] bg-black/[0.04] py-2 text-xs font-semibold text-[#1C1C1E]"
                  >
                    Mặc định
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="ios-press flex-1 rounded-[10px] bg-[#34C759] py-2 text-xs font-bold text-white shadow-sm"
                  >
                    Lưu mẫu in
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Desktop / iPadOS Studio Layout (matches mauin.html)
  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] font-sans text-[13px] text-[#1C1C1E] antialiased select-none p-2.5 gap-2.5">
      {/* =========================================================================================
           VÙNG 1: PANEL TỔNG BÊN TRÁI (PosIosSidebar - Giống hệt Bán Hàng & Hóa Đơn)
           ========================================================================================= */}
      <PosIosSidebar
        activePage="print-templates"
        staffName={props.staffName || 'Thu ngân'}
        tabs={props.tabs ?? []}
        activeTabId={props.activeTabId ?? ''}
        activeItemCount={props.activeItemCount ?? (props.tabs?.length || 0)}
        onBackToPos={props.onBackToPos}
        onOpenDashboard={props.onOpenDashboard}
        onOpenInventoryPage={props.onOpenInventoryPage}
        onOpenOrdersPage={props.onOpenOrdersPage}
        onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
        onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
        onOpenCustomersPage={props.onOpenCustomersPage}
        onOpenSuppliersPage={props.onOpenSuppliersPage}
        onOpenCashbookPage={props.onOpenCashbookPage}
        onOpenReportsPage={props.onOpenReportsPage}
        onOpenStaffPage={props.onOpenStaffPage}
        onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
        onOpenReturnInvoiceModal={props.onOpenReturnInvoiceModal}
        onOpenPaymentReceiptModal={props.onOpenPaymentReceiptModal}
      />

      {/* =========================================================================================
           VÙNG 2: MÀN HÌNH THIẾT LẬP MẪU IN (BỐ CỤC 2 KHU VỰC: SÂN KHẤU TRỰC QUAN & INSPECTOR PANEL)
           ========================================================================================= */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5">
        {/* 1. HEADER CHÍNH & THANH CÔNG CỤ TÁC VỤ IN (iPADOS STUDIO HEADER) */}
        <header className="min-h-[52px] px-3 py-1.5 bg-white/90 border border-black/[0.06] rounded-[18px] flex flex-wrap 2xl:flex-nowrap items-center justify-between gap-2 shrink-0 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <EziSaleLogo size={32} className="rounded-[10px] shrink-0" />
            <div className="shrink-0">
              <h1 className="font-bold text-[15px] text-[#1C1C1E] tracking-tight leading-snug whitespace-nowrap">Thiết lập mẫu in</h1>
            </div>

            <div className="h-4 w-px bg-black/[0.1] mx-0.5 hidden sm:block shrink-0" />

            {/* Dropdown chọn mẫu in */}
            <div className="relative shrink-0" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsDropdownOpen((prev) => !prev)}
                className="ios-press flex items-center gap-1.5 h-[34px] px-2.5 rounded-[10px] bg-black/[0.04] hover:bg-black/[0.07] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12.5px] transition select-none cursor-pointer whitespace-nowrap"
                aria-expanded={isDropdownOpen}
                aria-label="Chọn mẫu in"
              >
                <FiFileText className="text-[#007AFF] shrink-0" size={14} />
                <span className="font-bold max-w-[140px] truncate">{docDef.name}</span>
                <span className="hidden 2xl:inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-black/[0.05] text-[#636366] shrink-0">
                  {docDef.badge}
                </span>
                <FiChevronDown
                  className={`text-[#8E8E93] transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`}
                  size={14}
                />
              </button>

              {isDropdownOpen && (
                <div className="absolute top-[calc(100%+6px)] left-0 min-w-[270px] bg-white rounded-[16px] border border-black/[0.08] shadow-xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    Chứng từ
                  </div>
                  <div className="space-y-0.5 mb-1.5">
                    {TRANSACTION_KINDS.map((kind) => {
                      const def = DOCUMENT_REGISTRY[kind];
                      const isSelected = activeKind === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            handleSelectKind(kind);
                            setIsDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[10px] text-left transition select-none ${
                            isSelected
                              ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                              : 'text-[#1C1C1E] hover:bg-black/[0.04]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isSelected ? <FiCheck size={14} className="shrink-0" /> : <span className="w-3.5 shrink-0" />}
                            <span className="text-[12.5px] truncate">{def.name}</span>
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ml-2 ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-black/[0.06] text-[#636366]'
                            }`}
                          >
                            {def.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="h-px bg-black/[0.06] mx-1 my-1" />

                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    Sổ & Báo cáo
                  </div>
                  <div className="space-y-0.5">
                    {REPORT_KINDS.map((kind) => {
                      const def = DOCUMENT_REGISTRY[kind];
                      const isSelected = activeKind === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            handleSelectKind(kind);
                            setIsDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[10px] text-left transition select-none ${
                            isSelected
                              ? 'bg-[#007AFF] text-white font-bold shadow-sm'
                              : 'text-[#1C1C1E] hover:bg-black/[0.04]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isSelected ? <FiCheck size={14} className="shrink-0" /> : <span className="w-3.5 shrink-0" />}
                            <span className="text-[12.5px] truncate">{def.name}</span>
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ml-2 ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-purple-500/10 text-purple-700 font-bold'
                            }`}
                          >
                            {def.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action buttons: Zoom Controls, In thử, Mặc định & Lưu mẫu in */}
          <div className="flex items-center gap-2 shrink-0">
            {saveNotice && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-[10px] bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200 shadow-sm">
                <FiCheck className="text-sm" />
                <span>{saveNotice}</span>
              </div>
            )}

            {/* Điều khiển Thu phóng (Zoom Controls) */}
            <div className="hidden md:flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={() => setZoomScale((prev) => Math.max(0.4, Math.round((prev - 0.1) * 10) / 10))}
                title="Thu nhỏ"
                className="ios-press w-7 h-6 rounded-[7px] flex items-center justify-center text-[#636366] hover:text-[#1C1C1E]"
              >
                −
              </button>
              <span className="px-2 font-mono tabular-nums text-[#1C1C1E]">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((prev) => Math.min(1.5, Math.round((prev + 0.1) * 10) / 10))}
                title="Phóng to"
                className="ios-press w-7 h-6 rounded-[7px] flex items-center justify-center text-[#636366] hover:text-[#1C1C1E]"
              >
                +
              </button>

              <div className="hidden 2xl:block h-3.5 w-px bg-black/[0.1] mx-0.5" />

              <button
                type="button"
                onClick={() => setZoomScale(0.65)}
                className={`hidden 2xl:inline-flex items-center ios-press px-2 h-6 rounded-[7px] transition text-[11px] ${
                  zoomScale === 0.65 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
                title="Khổ ngang tối ưu (65%)"
              >
                65%
              </button>

              <button
                type="button"
                onClick={() => setZoomScale(1.0)}
                className={`hidden 2xl:inline-flex items-center ios-press px-2 h-6 rounded-[7px] transition text-[11px] ${
                  zoomScale === 1.0 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
                title="Kích thước thực 100%"
              >
                100%
              </button>

              <button
                type="button"
                onClick={handleFitToWidth}
                className="ios-press px-2 h-6 rounded-[7px] bg-white text-[#007AFF] shadow-sm ml-0.5 text-[11px] font-bold flex items-center gap-1"
                title="Vừa màn hình (Fit)"
              >
                <FiMaximize2 size={10} />
                <span>Vừa vặn</span>
              </button>
            </div>

            <div className="h-4 w-[1px] bg-black/[0.08] hidden md:block" />

            <button
              type="button"
              onClick={handleDirectTestPrint}
              className="ios-press h-[34px] px-3 rounded-[10px] bg-white hover:bg-black/[0.03] border border-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm"
            >
              <FiPrinter className="text-[#007AFF]" size={14} />
              <span>In thử</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="ios-press h-[34px] px-3 rounded-[10px] bg-black/[0.04] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[12px] flex items-center gap-1.5"
              title="Khôi phục mẫu in này về thiết lập gốc"
            >
              <FiRotateCcw className="text-[#636366]" size={13} />
              <span className="hidden sm:inline">Mặc định</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#34C759] hover:bg-emerald-600 text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-emerald-500/20"
            >
              <FiSave size={14} />
              <span>Lưu mẫu in</span>
            </button>
          </div>
        </header>



        {/* 3. KHÔNG GIAN LÀM VIỆC CHÍNH (CHIA ĐÔI: TRÁI LÀ SÂN KHẤU TỜ IN RỘNG RÃI, PHẢI LÀ INSPECTOR THUỘC TÍNH) */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 gap-2.5 overflow-hidden">
          {/* KHU VỰC A (FLEX-1): SÂN KHẤU BẢN IN TRỰC QUAN (LIVE DOCUMENT STAGE) */}
          <section className="flex-1 ios-material-card rounded-[22px] overflow-hidden flex flex-col relative bg-[#E5E5EA]/50">
            <div className="h-9 px-4 bg-white/70 border-b border-black/[0.05] flex items-center justify-between text-[11.5px] text-[#636366] shrink-0">
              <span className="font-medium">
                Xem trước bản in thực tế:{' '}
                <strong className="text-[#1C1C1E]" id="previewFormatLabel">
                  {docDef.name} ({pageSpec.paperSize}) • {pageSpec.orientation === 'landscape' ? 'In ngang' : 'In dọc'}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#007AFF] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#34C759] animate-pulse" />
                <span>Đồng bộ tức thì</span>
              </span>
            </div>

            {/* Vùng cuộn tài liệu trung tâm */}
            <div
              ref={previewViewportRef}
              className="flex-1 overflow-auto p-4 sm:p-6 custom-scrollbar"
            >
              <div
                style={{
                  width: `calc(${pageSpec.widthMm}mm * ${zoomScale})`,
                  height: `calc(${pageSpec.heightMm}mm * ${zoomScale})`,
                  flexShrink: 0
                }}
                className="relative mx-auto"
              >
                <div
                  style={{
                    width: `${pageSpec.widthMm}mm`,
                    height: `${pageSpec.heightMm}mm`,
                    transform: `scale(${zoomScale})`,
                    transformOrigin: 'top left',
                    transition: 'transform 0.16s cubic-bezier(0.32, 0.72, 0, 1)'
                  }}
                  className="print-sheet-paper bg-white rounded-[3px] overflow-hidden select-text"
                >
                  <iframe
                    key={activeKind}
                    srcDoc={previewHtml}
                    sandbox="allow-same-origin"
                    title={`Bản in mẫu ${docDef.name}`}
                    className="w-full h-full border-0 block"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* KHU VỰC B (W-356PX): THANH INSPECTOR THUỘC TÍNH (iPADOS PROPERTY PANEL) */}
          <aside className="w-full lg:w-[340px] xl:w-[356px] ios-material-card rounded-[22px] flex flex-col justify-between shrink-0 overflow-hidden">
            {/* Header Inspector & Segmented 3 Tab (Thông tin • Cột bảng • Chữ ký & Lề) */}
            <div className="p-3 bg-white/80 border-b border-black/[0.06] shrink-0 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-[14px] text-[#1C1C1E]">Thuộc tính mẫu in</span>
                  <div className="text-[11px] text-[#8E8E93] truncate">{docDef.name}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-[#007AFF] font-bold text-[11px]">
                  {pageSpec.paperSize} • {pageSpec.orientation === 'landscape' ? 'Ngang' : 'Đứng'}
                </span>
              </div>

              <div className="p-0.5 rounded-[10px] bg-[#767680]/[0.1] grid grid-cols-3 gap-1 text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setInspectorTab('content')}
                  id="ins-INFO"
                  className={`ins-btn ios-press py-1 rounded-[7px] flex items-center justify-center gap-1 transition ${
                    inspectorTab === 'content'
                      ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                      : 'text-[#636366] hover:text-[#1C1C1E]'
                  }`}
                >
                  <FiEdit3 size={12} />
                  <span>Thông tin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('columns')}
                  id="ins-COLUMNS"
                  className={`ins-btn ios-press py-1 rounded-[7px] flex items-center justify-center gap-1 transition ${
                    inspectorTab === 'columns'
                      ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                      : 'text-[#636366] hover:text-[#1C1C1E]'
                  }`}
                >
                  <FiColumns size={12} />
                  <span>Cột bảng</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('advanced')}
                  id="ins-ADVANCED"
                  className={`ins-btn ios-press py-1 rounded-[7px] flex items-center justify-center gap-1 transition ${
                    inspectorTab === 'advanced'
                      ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                      : 'text-[#636366] hover:text-[#1C1C1E]'
                  }`}
                >
                  <FiSliders size={12} />
                  <span>Chữ ký & Lề</span>
                </button>
              </div>
            </div>

            {/* Nội dung cuộn Form thuộc tính */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-[12.5px] custom-scrollbar">
              {/* ==================== TAB 1: THÔNG TIN CỬA HÀNG & TIÊU ĐỀ ==================== */}
              {inspectorTab === 'content' && (
                <div id="insContent-INFO" className="space-y-3">
                  {/* Nhóm Cửa hàng */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      THÔNG TIN CỬA HÀNG
                    </span>

                    <div>
                      <label className="text-[11px] text-[#636366] font-medium block mb-1">
                        Tên cửa hàng / Doanh nghiệp
                      </label>
                      <input
                        type="text"
                        id="inputShopName"
                        value={template.company?.name || ''}
                        onChange={(e) => updateCompany({ name: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] font-bold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] text-[12px]"
                        placeholder="Tên cửa hàng hiển thị trên mẫu in"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-[#636366] font-medium block mb-1">
                        Địa chỉ, Hotline, Điện thoại tư vấn
                      </label>
                      <textarea
                        id="inputShopAddress"
                        rows={3}
                        value={template.company?.details || ''}
                        onChange={(e) => updateCompany({ details: e.target.value })}
                        className="w-full p-2 rounded-[8px] bg-white border border-black/[0.08] text-[11.5px] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] resize-none leading-relaxed"
                        placeholder="Địa chỉ, số điện thoại, ghi chú liên hệ..."
                      />
                    </div>
                  </div>

                  {/* Nhóm Tiêu đề & Ngày in */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      TIÊU ĐỀ & NGÀY IN
                    </span>

                    <div>
                      <label className="text-[11px] text-[#636366] font-medium block mb-1">
                        Tiêu đề phiếu in
                      </label>
                      <input
                        type="text"
                        id="inputDocTitle"
                        value={template.title?.text || ''}
                        onChange={(e) => updateTitle({ text: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] font-bold text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] text-[12px]"
                        placeholder="Ví dụ: PHIẾU BÁN HÀNG"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-[#636366] font-medium block mb-1">
                        Tiền tố hiển thị ngày
                      </label>
                      <input
                        type="text"
                        id="inputDatePrefix"
                        value={template.date?.prefix || 'Ngày:'}
                        onChange={(e) => updateDate({ prefix: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] text-[12px]"
                        placeholder="Ví dụ: Ngày lập:"
                      />
                    </div>
                  </div>

                  {/* Ghi chú chân trang */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      GHI CHÚ CHÂN TRANG
                    </span>
                    <label className="text-[11px] text-[#636366] font-medium block mb-1">
                      Lời cảm ơn / Lưu ý đổi trả
                    </label>
                    <textarea
                      id="inputFooterNote"
                      rows={2}
                      value={template.notes?.text || ''}
                      onChange={(e) => updateNotes({ text: e.target.value })}
                      className="w-full p-2 rounded-[8px] bg-white border border-black/[0.08] text-[11.5px] text-[#1C1C1E] focus:outline-none focus:border-[#007AFF] resize-none leading-relaxed"
                      placeholder="Lời nhắc nhở kiểm tra hàng hóa hoặc cảm ơn quý khách..."
                    />
                  </div>
                </div>
              )}

              {/* ==================== TAB 2: CÔNG TẮC BẬT TẮT CỘT BẢNG (iOS TOGGLES) ==================== */}
              {inspectorTab === 'columns' && (
                <div id="insContent-COLUMNS" className="space-y-3">
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93]">
                        HIỂN THỊ CỘT TRÊN TỜ IN
                      </span>
                      <span className="text-[11px] text-[#007AFF] font-bold">
                        {(template.table?.columns || []).filter((c) => c.visible !== false).length} /{' '}
                        {(template.table?.columns || []).length} đang hiện
                      </span>
                    </div>

                    {template.table?.columns && template.table.columns.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        {template.table.columns.map((col, idx) => {
                          const isColVisible = col.visible !== false;
                          return (
                            <div
                              key={col.key || idx}
                              className={`p-2.5 rounded-[12px] border transition space-y-1.5 ${
                                isColVisible
                                  ? 'border-black/[0.06] bg-white shadow-sm'
                                  : 'border-black/[0.04] bg-black/[0.02] opacity-60'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-[#1C1C1E] text-[12px]">
                                  {col.label || col.key}
                                </span>
                                <label className="ios-switch">
                                  <input
                                    type="checkbox"
                                    checked={isColVisible}
                                    onChange={(e) => updateColumn(idx, { visible: e.target.checked })}
                                  />
                                  <span className="ios-slider"></span>
                                </label>
                              </div>

                              <div className="grid grid-cols-[1fr_80px] gap-2 items-center">
                                <input
                                  type="text"
                                  value={col.label}
                                  onChange={(e) => updateColumn(idx, { label: e.target.value })}
                                  className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white text-[11.5px] text-[#1C1C1E] outline-none focus:border-[#007AFF]"
                                  placeholder="Tên cột"
                                />
                                <div className="flex items-center gap-1 rounded-[6px] border border-black/[0.08] bg-white px-2 h-7">
                                  <input
                                    type="number"
                                    step="0.5"
                                    value={col.widthPercent}
                                    onChange={(e) => updateColumn(idx, { widthPercent: Number(e.target.value) })}
                                    className="w-full text-right outline-none text-[11.5px] font-mono font-semibold"
                                  />
                                  <span className="text-[#8E8E93] font-bold text-[11px]">%</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-[12px] border border-dashed border-black/[0.1] p-4 text-center text-[#8E8E93] text-[11.5px]">
                        Mẫu in này không sử dụng bảng cột chi tiết.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== TAB 3: KHU VỰC CHỮ KÝ & NÂNG CAO ==================== */}
              {inspectorTab === 'advanced' && (
                <div id="insContent-ADVANCED" className="space-y-3">
                  {/* Nhóm Chữ ký */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2.5">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      THIẾT LẬP CHỮ KÝ 2 BÊN
                    </span>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-[#636366] block mb-1">Bên bán / Lập</label>
                        <input
                          type="text"
                          value={template.signatures?.sellerTitle || ''}
                          onChange={(e) => updateSignatures({ sellerTitle: e.target.value })}
                          className="w-full h-8 px-2 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] font-medium text-[11.5px] focus:outline-none focus:border-[#007AFF]"
                          placeholder="Người lập phiếu"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#636366] block mb-1">Bên mua / Nhận</label>
                        <input
                          type="text"
                          value={template.signatures?.buyerTitle || ''}
                          onChange={(e) => updateSignatures({ buyerTitle: e.target.value })}
                          className="w-full h-8 px-2 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] font-medium text-[11.5px] focus:outline-none focus:border-[#007AFF]"
                          placeholder="Người nhận hàng"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-[#636366] block mb-1">Phụ chú dưới chữ ký</label>
                      <input
                        type="text"
                        value={template.signatures?.subtitle || ''}
                        onChange={(e) => updateSignatures({ subtitle: e.target.value })}
                        className="w-full h-8 px-2 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] text-[11.5px] focus:outline-none focus:border-[#007AFF]"
                        placeholder="(Ký, ghi rõ họ tên)"
                      />
                    </div>
                  </div>

                  {/* Nhóm Căn lề giấy in */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      CĂN LỀ GIẤY IN (MM)
                    </span>
                    <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                      <div className="bg-white p-1.5 rounded-[8px] border border-black/[0.08]">
                        <span className="text-[#8E8E93] block text-[10px]">Trên</span>
                        <input
                          type="number"
                          value={template.page.marginTopMm}
                          onChange={(e) => updatePage({ marginTopMm: Number(e.target.value) })}
                          className="w-full text-center font-mono font-bold text-[#1C1C1E] outline-none"
                        />
                      </div>
                      <div className="bg-white p-1.5 rounded-[8px] border border-black/[0.08]">
                        <span className="text-[#8E8E93] block text-[10px]">Dưới</span>
                        <input
                          type="number"
                          value={template.page.marginBottomMm}
                          onChange={(e) => updatePage({ marginBottomMm: Number(e.target.value) })}
                          className="w-full text-center font-mono font-bold text-[#1C1C1E] outline-none"
                        />
                      </div>
                      <div className="bg-white p-1.5 rounded-[8px] border border-black/[0.08]">
                        <span className="text-[#8E8E93] block text-[10px]">Trái</span>
                        <input
                          type="number"
                          value={template.page.marginLeftMm}
                          onChange={(e) => updatePage({ marginLeftMm: Number(e.target.value) })}
                          className="w-full text-center font-mono font-bold text-[#1C1C1E] outline-none"
                        />
                      </div>
                      <div className="bg-white p-1.5 rounded-[8px] border border-black/[0.08]">
                        <span className="text-[#8E8E93] block text-[10px]">Phải</span>
                        <input
                          type="number"
                          value={template.page.marginRightMm}
                          onChange={(e) => updatePage({ marginRightMm: Number(e.target.value) })}
                          className="w-full text-center font-mono font-bold text-[#1C1C1E] outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Nhóm Cỡ chữ từng phần */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      CỠ CHỮ TỪNG PHẦN (POINT)
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Tên cửa hàng</span>
                        <input
                          type="number"
                          value={template.company?.fontSizePt || 15}
                          onChange={(e) => updateCompany({ fontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Tiêu đề phiếu</span>
                        <input
                          type="number"
                          value={template.title?.fontSizePt || 17}
                          onChange={(e) => updateTitle({ fontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Tiêu đề cột bảng</span>
                        <input
                          type="number"
                          step="0.5"
                          value={template.table?.headerFontSizePt || 11.5}
                          onChange={(e) => updateTable({ headerFontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Dòng bảng dữ liệu</span>
                        <input
                          type="number"
                          step="0.5"
                          value={template.table?.rowFontSizePt || 11}
                          onChange={(e) => updateTable({ rowFontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Ghi chú chân trang</span>
                        <input
                          type="number"
                          value={template.notes?.fontSizePt || 10}
                          onChange={(e) => updateNotes({ fontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Chữ ký người lập</span>
                        <input
                          type="number"
                          value={template.signatures?.fontSizePt || 10.5}
                          onChange={(e) => updateSignatures({ fontSizePt: Number(e.target.value) })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Nhóm Căn lề hiển thị */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      CĂN LỀ HIỂN THỊ
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Tên cửa hàng</span>
                        <select
                          value={template.company?.align || 'left'}
                          onChange={(e) => updateCompany({ align: e.target.value as any })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        >
                          <option value="left">Căn trái</option>
                          <option value="center">Căn giữa</option>
                          <option value="right">Căn phải</option>
                        </select>
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-1 font-medium">Tiêu đề phiếu</span>
                        <select
                          value={template.title?.align || 'center'}
                          onChange={(e) => updateTitle({ align: e.target.value as any })}
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        >
                          <option value="left">Căn trái</option>
                          <option value="center">Căn giữa</option>
                          <option value="right">Căn phải</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Nhóm Tùy chỉnh nhãn khách hàng */}
                  <div className="p-3 rounded-[16px] ipados-inset-group space-y-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8E8E93] block">
                      TÙY CHỈNH NHÃN KHÁCH HÀNG
                    </span>
                    <div className="space-y-1.5 text-[11px]">
                      <div>
                        <span className="text-[#636366] block mb-0.5">Tên khách hàng</span>
                        <input
                          type="text"
                          value={template.customerInfo?.labels?.name || 'Khách hàng:'}
                          onChange={(e) =>
                            updateCustomerInfo({
                              labels: { ...(template.customerInfo?.labels || {}), name: e.target.value }
                            })
                          }
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-0.5">Địa chỉ</span>
                        <input
                          type="text"
                          value={template.customerInfo?.labels?.address || 'Địa chỉ:'}
                          onChange={(e) =>
                            updateCustomerInfo({
                              labels: { ...(template.customerInfo?.labels || {}), address: e.target.value }
                            })
                          }
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-0.5">Số điện thoại</span>
                        <input
                          type="text"
                          value={template.customerInfo?.labels?.phone || 'Số điện thoại:'}
                          onChange={(e) =>
                            updateCustomerInfo({
                              labels: { ...(template.customerInfo?.labels || {}), phone: e.target.value }
                            })
                          }
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        />
                      </div>
                      <div>
                        <span className="text-[#636366] block mb-0.5">Ghi chú đơn</span>
                        <input
                          type="text"
                          value={template.customerInfo?.labels?.note || 'Ghi chú:'}
                          onChange={(e) =>
                            updateCustomerInfo({
                              labels: { ...(template.customerInfo?.labels || {}), note: e.target.value }
                            })
                          }
                          className="w-full h-7 px-2 rounded-[6px] border border-black/[0.08] bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Inspector */}
            <div className="p-3 bg-white/90 border-t border-black/[0.06] flex items-center justify-between shrink-0">
              <span className="text-[11.5px] text-[#8E8E93]">Tự động đồng bộ</span>
              <button
                type="button"
                onClick={handleSave}
                className="ios-press px-4 py-2 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] text-white font-bold text-[12px] shadow-sm shadow-blue-500/20"
              >
                Áp dụng ngay
              </button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
