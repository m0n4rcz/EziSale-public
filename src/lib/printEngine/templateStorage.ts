import {
  PrintDocumentKind,
  PrintTemplate,
  PrintPageConfig,
  PrintPageSpec,
  ALL_PRINT_DOCUMENT_KINDS,
  DOCUMENT_PAGE_SPECS
} from './types';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from './templates/salesInvoiceTemplate';
import { DEFAULT_RETURN_TEMPLATE } from './templates/returnTemplate';
import { DEFAULT_PAYMENT_RECEIPT_TEMPLATE } from './templates/paymentReceiptTemplate';
import { DEFAULT_QUOTE_TEMPLATE } from './templates/quoteTemplate';
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from './customerHistoryTemplate';
import { DEFAULT_DEBT_STATEMENT_TEMPLATE } from './templates/debtStatementTemplate';
import { DEFAULT_DEBT_SUMMARY_TEMPLATE } from './templates/debtSummaryTemplate';

import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from './renderers/salesInvoiceRenderer';
import { renderReturnHtml, generateReturnPrintDocument } from './renderers/returnRenderer';
import { renderPaymentReceiptHtml, generatePaymentReceiptPrintDocument } from './renderers/paymentReceiptRenderer';
import { renderQuoteHtml, generateQuotePrintDocument } from './renderers/quoteRenderer';
import { renderCustomerHistoryHtml, generateCustomerHistoryPrintDocument } from './customerHistoryRenderer';
import { renderDebtStatementHtml, generateDebtStatementPrintDocument } from './renderers/debtStatementRenderer';
import { renderDebtSummaryHtml, generateDebtSummaryPrintDocument } from './renderers/debtSummaryRenderer';

export interface DocumentDefinition {
  kind: PrintDocumentKind;
  id: string;
  name: string;
  subName: string;
  badge: string;
  excelRef: string;
  pageSpec: PrintPageSpec;
  defaultTemplate: PrintTemplate;
  renderer: (template: PrintTemplate, payload: any, options?: { isPreview?: boolean; isTemplateEditor?: boolean }) => string;
  documentGenerator: (template: PrintTemplate, payload: any, options?: { isPreview?: boolean; isTemplateEditor?: boolean }) => string;
}

export const DOCUMENT_REGISTRY: Record<PrintDocumentKind, DocumentDefinition> = {
  sales: {
    kind: 'sales',
    id: 'sales-default',
    name: 'Phiếu bán hàng',
    subName: 'Hóa đơn giao hàng bán lẻ/sỉ',
    badge: 'A5 Đứng',
    excelRef: 'phieugiaohang.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.sales,
    defaultTemplate: DEFAULT_SALES_INVOICE_TEMPLATE,
    renderer: renderSalesInvoiceHtml,
    documentGenerator: generateSalesInvoicePrintDocument
  },
  return: {
    kind: 'return',
    id: 'return-default',
    name: 'Phiếu trả / đổi hàng',
    subName: 'Chứng từ trả hàng & đổi hàng',
    badge: 'A5 Đứng',
    excelRef: 'Phieu_Tra_Hang.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.return,
    defaultTemplate: DEFAULT_RETURN_TEMPLATE,
    renderer: renderReturnHtml,
    documentGenerator: generateReturnPrintDocument
  },
  receipt: {
    kind: 'receipt',
    id: 'receipt-default',
    name: 'Phiếu thu tiền',
    subName: 'Phiếu thu tiền mặt/chuyển khoản',
    badge: 'A5 Đứng',
    excelRef: 'phieuthu.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.receipt,
    defaultTemplate: DEFAULT_PAYMENT_RECEIPT_TEMPLATE,
    renderer: renderPaymentReceiptHtml,
    documentGenerator: generatePaymentReceiptPrintDocument
  },
  quote: {
    kind: 'quote',
    id: 'quote-default',
    name: 'Phiếu báo giá',
    subName: 'Báo giá sản phẩm cho khách',
    badge: 'A5 Đứng',
    excelRef: 'phieubaogia.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.quote,
    defaultTemplate: DEFAULT_QUOTE_TEMPLATE,
    renderer: renderQuoteHtml,
    documentGenerator: generateQuotePrintDocument
  },
  history: {
    kind: 'history',
    id: 'lichsu-default',
    name: 'Lịch sử mua hàng',
    subName: 'Sao kê lịch sử bán & trả hàng',
    badge: 'A5 Đứng',
    excelRef: 'lichsu.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.history,
    defaultTemplate: {
      ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
      documentKind: 'history',
      elements: [
        { id: 'el-company', type: 'text', name: 'Tên công ty', text: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.company.name, fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.company.fontSizePt, bold: true, visible: true },
        { id: 'el-title', type: 'text', name: 'Tiêu đề phiếu', text: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.title.text, fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.title.fontSizePt, bold: true, textAlign: 'center', visible: true },
        { id: 'el-customer', type: 'container', name: 'Thông tin khách hàng', fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.customerInfo.fontSizePt, visible: true },
        { id: 'el-table', type: 'table', name: 'Bảng lịch sử mua hàng', tableType: 'history', visible: true },
        { id: 'el-amount-words', type: 'text', name: 'Viết bằng chữ', dataBinding: 'amountInWords', fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.summary.fontSizePt, bold: true, visible: true },
        { id: 'el-notes', type: 'text', name: 'Ghi chú', text: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.notes.text, fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.notes.fontSizePt, visible: true },
        { id: 'el-signatures', type: 'container', name: 'Chữ ký', fontSize: DEFAULT_CUSTOMER_HISTORY_TEMPLATE.signatures.fontSizePt, visible: true }
      ]
    },
    renderer: (template, payload, options) => renderCustomerHistoryHtml(template as any, payload, options),
    documentGenerator: (template, payload, options) => generateCustomerHistoryPrintDocument(template as any, payload, options)
  },
  debtStatement: {
    kind: 'debtStatement',
    id: 'debt-statement-default',
    name: 'Bảng kê công nợ chi tiết',
    subName: 'Chi tiết đối chiếu công nợ khách',
    badge: 'A4 Ngang',
    excelRef: 'bangkecongnonew.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.debtStatement,
    defaultTemplate: DEFAULT_DEBT_STATEMENT_TEMPLATE,
    renderer: renderDebtStatementHtml,
    documentGenerator: generateDebtStatementPrintDocument
  },
  debtSummary: {
    kind: 'debtSummary',
    id: 'debt-summary-default',
    name: 'Báo cáo tổng hợp công nợ',
    subName: 'Tổng hợp công nợ toàn bộ khách',
    badge: 'A4 Ngang',
    excelRef: 'baocaocongno.xlsx',
    pageSpec: DOCUMENT_PAGE_SPECS.debtSummary,
    defaultTemplate: DEFAULT_DEBT_SUMMARY_TEMPLATE,
    renderer: renderDebtSummaryHtml,
    documentGenerator: generateDebtSummaryPrintDocument
  }
};

export const DEFAULT_TEMPLATES_REGISTRY: Record<PrintDocumentKind, PrintTemplate> = Object.fromEntries(
  ALL_PRINT_DOCUMENT_KINDS.map((k) => [k, DOCUMENT_REGISTRY[k].defaultTemplate])
) as Record<PrintDocumentKind, PrintTemplate>;

const STORAGE_PREFIX = 'ezisale_print_template_';

/** In-memory cache for fast, synchronous, and non-localStorage fallback access */
const inMemoryTemplates = new Map<string, PrintTemplate>();

/** Clear the in-memory template cache (useful in tests or tenant isolation resets) */
export function clearTemplateCache(): void {
  inMemoryTemplates.clear();
}

/**
 * Auto-migration helper for table columns preventing text clipping / border collisions.
 * Preserves user-customized visibility and labels while updating widths to canonical specs.
 */
export function migrateTableColumns(
  kind: PrintDocumentKind,
  currentCols: any[] | undefined,
  currentVersion: number,
  defaultTpl: PrintTemplate
): { columns: any[]; migrated: boolean } {
  const defaultCols = defaultTpl.table?.columns || [];
  if (!defaultCols || defaultCols.length === 0) {
    return { columns: currentCols || [], migrated: false };
  }
  if (!Array.isArray(currentCols) || currentCols.length === 0) {
    return { columns: structuredClone(defaultCols), migrated: true };
  }

  const targetVersion = defaultTpl.version || 5;
  const isOutdated = currentVersion < targetVersion;
  const hasWrongWidth = currentCols.some((c: any) => {
    if (c.key === 'index' && Number(c.widthPercent) < 4.5) return true;
    if ((kind === 'sales' || kind === 'quote') && c.key === 'note' && Number(c.widthPercent) < 25.0) return true;
    if ((kind === 'sales' || kind === 'quote') && c.key === 'quantity' && (Number(c.widthPercent) < 7.0 || Number(c.widthPercent) > 8.0)) return true;
    if ((kind === 'sales' || kind === 'quote' || kind === 'return') && c.key === 'note' && Number(c.widthPercent) < 25.0) return true;
    if (kind === 'return' && c.key === 'productName' && Number(c.widthPercent) > 20.0) return true;
    if (kind === 'history' && c.key === 'unit' && Number(c.widthPercent) < 10.0) return true;
    if (c.key === 'unitPrice' && Number(c.widthPercent) <= 12.0) return true;
    return false;
  });

  if (!isOutdated && !hasWrongWidth) {
    return { columns: currentCols, migrated: false };
  }

  const migratedCols = defaultCols.map((defCol) => {
    const userCol = currentCols.find((c: any) => c.key === defCol.key);
    if (!userCol) return { ...defCol };
    return {
      ...defCol,
      visible: userCol.visible !== undefined ? userCol.visible : defCol.visible,
      label: userCol.label || defCol.label,
      widthPercent: defCol.widthPercent,
      align: userCol.align || defCol.align,
      headerAlign: userCol.headerAlign || defCol.headerAlign
    };
  });

  return { columns: migratedCols, migrated: true };
}

/**
 * Synchronizes templates fetched from the server/cloud database into both the
 * in-memory cache and localStorage, scoped by store code.
 * Ensures mobile clients and desktop clients have identical template configuration.
 */
export function syncTemplatesFromServer(
  templates: Record<string, any>,
  storeCode?: string
): void {
  if (!templates || typeof templates !== 'object') return;
  const code = normalizeStoreCode(storeCode);

  for (const kind of ALL_PRINT_DOCUMENT_KINDS) {
    const serverTpl = templates[kind];
    if (serverTpl && typeof serverTpl === 'object') {
      const docDef = DOCUMENT_REGISTRY[kind] || DOCUMENT_REGISTRY.sales;
      const defaultTpl = getDefaultTemplate(kind, code);
      const expectedSpec = docDef.pageSpec;

      const pageConfig: PrintPageConfig = {
        paperSize: expectedSpec.paperSize,
        orientation: expectedSpec.orientation,
        marginTopMm: typeof serverTpl.page?.marginTopMm === 'number' ? serverTpl.page.marginTopMm : defaultTpl.page.marginTopMm,
        marginBottomMm: typeof serverTpl.page?.marginBottomMm === 'number' ? serverTpl.page.marginBottomMm : defaultTpl.page.marginBottomMm,
        marginLeftMm: typeof serverTpl.page?.marginLeftMm === 'number' ? serverTpl.page.marginLeftMm : defaultTpl.page.marginLeftMm,
        marginRightMm: typeof serverTpl.page?.marginRightMm === 'number' ? serverTpl.page.marginRightMm : defaultTpl.page.marginRightMm
      };

      const { columns: columnsToUse } = migrateTableColumns(
        kind,
        serverTpl.table?.columns,
        Number(serverTpl.version) || 1,
        defaultTpl
      );

      const merged: PrintTemplate = {
        ...structuredClone(defaultTpl),
        ...serverTpl,
        id: defaultTpl.id,
        documentKind: kind,
        version: defaultTpl.version || 5,
        page: pageConfig,
        company: {
          ...defaultTpl.company,
          ...(serverTpl.company || {})
        },
        title: { ...defaultTpl.title, ...(serverTpl.title || {}) },
        date: { ...defaultTpl.date, ...(serverTpl.date || {}) },
        customerInfo: { ...defaultTpl.customerInfo, ...(serverTpl.customerInfo || {}) },
        table: {
          ...defaultTpl.table,
          ...(serverTpl.table || {}),
          columns: columnsToUse
        },
        summary: { ...defaultTpl.summary, ...(serverTpl.summary || {}) },
        notes: { ...defaultTpl.notes, ...(serverTpl.notes || {}) },
        signatures: { ...defaultTpl.signatures, ...(serverTpl.signatures || {}) },
        elements: Array.isArray(serverTpl.elements) && serverTpl.elements.length > 0 ? serverTpl.elements : defaultTpl.elements
      };

      const cacheKey = `${code}_${kind}`;
      inMemoryTemplates.set(cacheKey, structuredClone(merged));

      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const scopedKey = getTemplateStorageKey(kind, code);
          localStorage.setItem(scopedKey, JSON.stringify(merged));
        } catch {}
      }
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('print_templates_synced', { detail: { storeCode: code } }));
    } catch {}
  }
}

export interface StoreCompanyProfile {
  code: string;
  name: string;
  details: string;
  fontSizePt: number;
  detailsFontSizePt: number;
  bold: boolean;
  align: 'left' | 'center' | 'right';
  visible: boolean;
}

export const STORE_PROFILES: Record<string, StoreCompanyProfile> = {
  CS01: {
    code: 'CS01',
    name: 'EZISALE SHOWROOM TRUNG TÂM',
    details: 'HOTLINE BÁN HÀNG: 0901000101\n0901000102 (CSKH) - 0901000103 (KHO)\nĐC: 120 Nguyễn Huệ, Quận 1, TP.HCM',
    fontSizePt: 16,
    detailsFontSizePt: 10,
    bold: true,
    align: 'left',
    visible: true
  },
  CS02: {
    code: 'CS02',
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    details: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',
    fontSizePt: 16,
    detailsFontSizePt: 10,
    bold: true,
    align: 'left',
    visible: true
  }
};

/**
 * Normalizes store code preserving any valid tenant code (CS01, CS02, CS03, ...).
 * Falls back to 'CS02' only when unspecified/unauthenticated (preserving default templates).
 */
export function normalizeStoreCode(code?: string): string {
  const resolveValid = (raw: string): string => {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return 'CS02';
    if (trimmed === 'ADMIN') return 'ADMIN';
    if (/^[A-Z0-9_-]{2,16}$/.test(trimmed)) return trimmed;
    return 'CS02';
  };

  if (code && typeof code === 'string') {
    return resolveValid(code);
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem('pos_store_code');
      if (saved && typeof saved === 'string' && saved.trim()) {
        return resolveValid(saved);
      }
      const rawUser = localStorage.getItem('pos_auth_user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.storeCode) {
          return resolveValid(String(parsed.storeCode));
        }
      }
    } catch {}
  }
  return 'CS02';
}

/**
 * Returns tenant-isolated storage key for localStorage:
 * Format: ezisale_print_template_${storeCode}_${kind}
 */
export function getTemplateStorageKey(kind: PrintDocumentKind, storeCode?: string): string {
  const code = normalizeStoreCode(storeCode);
  return `${STORAGE_PREFIX}${code}_${kind}`;
}

/**
 * Returns tenant-aware default template for a given document kind and store code.
 */
export function getDefaultTemplate(kind: PrintDocumentKind, storeCode?: string): PrintTemplate {
  const code = normalizeStoreCode(storeCode);
  const docDef = DOCUMENT_REGISTRY[kind] || DOCUMENT_REGISTRY.sales;
  const tpl = structuredClone(docDef.defaultTemplate);
  const fallbackStoreName = (() => {
    if (typeof window === 'undefined' || !window.localStorage) return `CƠ SỞ ${code}`;
    try {
      const infoRaw = localStorage.getItem('pos_store_info');
      const info = infoRaw ? JSON.parse(infoRaw) : null;
      if (info?.name) return String(info.name);
    } catch {}
    return localStorage.getItem('pos_store_name') || `CƠ SỞ ${code}`;
  })();
  const profile: StoreCompanyProfile = STORE_PROFILES[code] || {
    code,
    name: fallbackStoreName.toUpperCase(),
    details: '',
    fontSizePt: 16,
    detailsFontSizePt: 10,
    bold: true,
    align: 'left',
    visible: true
  };

  tpl.company = {
    ...tpl.company,
    name: profile.name,
    details: profile.details,
    fontSizePt: tpl.company?.fontSizePt || profile.fontSizePt,
    detailsFontSizePt: tpl.company?.detailsFontSizePt || profile.detailsFontSizePt,
    bold: tpl.company?.bold ?? profile.bold,
    align: tpl.company?.align || profile.align,
    visible: tpl.company?.visible ?? profile.visible
  };

  if (Array.isArray(tpl.elements)) {
    tpl.elements = tpl.elements.map((el) => {
      if (el.id === 'el-company') {
        return { ...el, text: profile.name };
      }
      if (el.id === 'el-details') {
        return { ...el, text: profile.details };
      }
      return el;
    });
  }

  return tpl;
}

/**
 * Safely retrieve a print template with tenant isolation and localStorage corruption defense.
 * Guarantees that:
 * 1. Storage is strictly scoped by tenant code (CS01 vs CS02).
 * 2. An entry with wrong documentKind is quarantined and replaced with default.
 * 3. Page specification (paperSize & orientation) cannot be corrupted.
 * 4. Returned object is always deeply cloned and isolated.
 */
export function getTemplate(kind: PrintDocumentKind, storeCode?: string): PrintTemplate {
  const code = normalizeStoreCode(storeCode);
  const cacheKey = `${code}_${kind}`;
  const docDef = DOCUMENT_REGISTRY[kind] || DOCUMENT_REGISTRY.sales;
  const defaultTpl = getDefaultTemplate(kind, code);

  const cached = inMemoryTemplates.get(cacheKey);
  if (cached) {
    const { columns: checkedCols, migrated } = migrateTableColumns(
      kind,
      cached.table?.columns,
      Number(cached.version) || 1,
      defaultTpl
    );
    if (migrated && cached.table) {
      cached.table.columns = checkedCols;
      cached.version = defaultTpl.version || 5;
      inMemoryTemplates.set(cacheKey, structuredClone(cached));
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const scopedKey = getTemplateStorageKey(kind, code);
          localStorage.setItem(scopedKey, JSON.stringify(cached));
        } catch {}
      }
    }
    return structuredClone(cached);
  }

  if (typeof window === 'undefined' || !window.localStorage) {
    return structuredClone(defaultTpl);
  }

  const scopedKey = getTemplateStorageKey(kind, code);
  const legacyKey = `${STORAGE_PREFIX}${kind}`;

  try {
    let raw = localStorage.getItem(scopedKey);

    // Fallback migration for legacy unscoped templates:
    if (!raw) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        try {
          const legacyParsed = JSON.parse(legacyRaw);
          if (legacyParsed && typeof legacyParsed === 'object') {
            const legName = String(legacyParsed.company?.name || '').toUpperCase();
            // Check cross-facility contamination:
            // If legacy belongs explicitly to another store, do NOT load into this store!
            const isCs02Brand = legName.includes('THỦ ĐỨC') || legName.includes('THU DUC');
            const isCs01Brand = legName.includes('TRUNG TÂM') || legName.includes('TRUNG TAM');
            const belongsToOther =
              (code !== 'CS02' && isCs02Brand) ||
              (code !== 'CS01' && isCs01Brand);

            if (!belongsToOther) {
              raw = legacyRaw;
              // Migrate cleanly into scoped key
              localStorage.setItem(scopedKey, legacyRaw);
            }
          }
        } catch {}
      }
    }

    if (!raw) return structuredClone(defaultTpl);
    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object') {
      return structuredClone(defaultTpl);
    }

    // LOCAL STORAGE CORRUPTION DEFENSE:
    // If documentKind in localStorage doesn't match the requested kind,
    // quarantine the corrupted key and fallback to deep-cloned default.
    if (parsed.documentKind && parsed.documentKind !== kind) {
      console.warn(
        `[PrintEngine] Template mismatch detected for key "${scopedKey}". Expected "${kind}", found "${parsed.documentKind}". Quarantining corrupted entry.`
      );
      try {
        localStorage.setItem(`${STORAGE_PREFIX}quarantine_${kind}_${Date.now()}`, raw);
        localStorage.setItem(`${STORAGE_PREFIX}quarantine_${code}_${kind}_${Date.now()}`, raw);
        localStorage.removeItem(scopedKey);
        localStorage.removeItem(legacyKey);
      } catch {}
      return structuredClone(defaultTpl);
    }

    // Page spec enforcement:
    // Guarantee orientation and paperSize match the document specification
    const expectedSpec = docDef.pageSpec;
    const pageConfig: PrintPageConfig = {
      paperSize: expectedSpec.paperSize,
      orientation: expectedSpec.orientation,
      marginTopMm: typeof parsed.page?.marginTopMm === 'number' ? parsed.page.marginTopMm : defaultTpl.page.marginTopMm,
      marginBottomMm: typeof parsed.page?.marginBottomMm === 'number' ? parsed.page.marginBottomMm : defaultTpl.page.marginBottomMm,
      marginLeftMm: typeof parsed.page?.marginLeftMm === 'number' ? parsed.page.marginLeftMm : defaultTpl.page.marginLeftMm,
      marginRightMm: typeof parsed.page?.marginRightMm === 'number' ? parsed.page.marginRightMm : defaultTpl.page.marginRightMm
    };

    const currentVersion = Number(parsed.version) || 1;
    const targetVersion = defaultTpl.version || 5;

    const { columns: columnsToUse, migrated: shouldMigrateColumns } = migrateTableColumns(
      kind,
      parsed.table?.columns,
      currentVersion,
      defaultTpl
    );
    if (shouldMigrateColumns) {
      try {
        parsed.table = { ...(parsed.table || {}), columns: columnsToUse };
        parsed.version = targetVersion;
        localStorage.setItem(scopedKey, JSON.stringify(parsed));
      } catch {}
    }

    const defCompany = defaultTpl.company;
    const defCustInfo = defaultTpl.customerInfo;
    const defTable = defaultTpl.table;

    const merged: PrintTemplate = {
      ...structuredClone(defaultTpl),
      ...parsed,
      id: defaultTpl.id,
      documentKind: kind,
      version: targetVersion,
      page: pageConfig,
      company: {
        ...defaultTpl.company,
        ...(parsed.company || {}),
        detailsFontSizePt: (currentVersion < targetVersion && parsed.company?.detailsFontSizePt && defCompany?.detailsFontSizePt && parsed.company.detailsFontSizePt < defCompany.detailsFontSizePt)
          ? defCompany.detailsFontSizePt
          : (parsed.company?.detailsFontSizePt ?? defCompany?.detailsFontSizePt ?? 10)
      },
      title: { ...defaultTpl.title, ...(parsed.title || {}) },
      date: { ...defaultTpl.date, ...(parsed.date || {}) },
      customerInfo: {
        ...defaultTpl.customerInfo,
        ...(parsed.customerInfo || {}),
        fontSizePt: (currentVersion < targetVersion && parsed.customerInfo?.fontSizePt && defCustInfo?.fontSizePt && parsed.customerInfo.fontSizePt < defCustInfo.fontSizePt)
          ? defCustInfo.fontSizePt
          : (parsed.customerInfo?.fontSizePt ?? defCustInfo?.fontSizePt ?? 11.5)
      },
      table: {
        ...defaultTpl.table,
        ...(parsed.table || {}),
        headerFontSizePt: (currentVersion < targetVersion && parsed.table?.headerFontSizePt && defTable?.headerFontSizePt && parsed.table.headerFontSizePt < defTable.headerFontSizePt)
          ? defTable.headerFontSizePt
          : (parsed.table?.headerFontSizePt ?? defTable?.headerFontSizePt ?? 11.5),
        rowFontSizePt: (currentVersion < targetVersion && parsed.table?.rowFontSizePt && defTable?.rowFontSizePt && parsed.table.rowFontSizePt < defTable.rowFontSizePt)
          ? defTable.rowFontSizePt
          : (parsed.table?.rowFontSizePt ?? defTable?.rowFontSizePt ?? 11),
        totalValueFontSizePt: (currentVersion < targetVersion && parsed.table?.totalValueFontSizePt && defTable?.totalValueFontSizePt && parsed.table.totalValueFontSizePt < defTable.totalValueFontSizePt)
          ? defTable.totalValueFontSizePt
          : (parsed.table?.totalValueFontSizePt ?? defTable?.totalValueFontSizePt ?? 12),
        columns: columnsToUse
      },
      summary: { ...defaultTpl.summary, ...(parsed.summary || {}) },
      notes: { ...defaultTpl.notes, ...(parsed.notes || {}) },
      signatures: { ...defaultTpl.signatures, ...(parsed.signatures || {}) },
      elements: Array.isArray(parsed.elements) && parsed.elements.length > 0 ? parsed.elements : defaultTpl.elements
    };

    if (currentVersion < targetVersion) {
      try {
        localStorage.setItem(scopedKey, JSON.stringify(merged));
        if (localStorage.getItem(legacyKey)) {
          localStorage.setItem(legacyKey, JSON.stringify(merged));
        }
      } catch {}
    }

    inMemoryTemplates.set(cacheKey, structuredClone(merged));
    return merged;
  } catch (err) {
    console.error(`[PrintEngine] Error loading template for "${kind}" at store "${code}":`, err);
    return structuredClone(defaultTpl);
  }
}

/**
 * Save custom template modifications safely with tenant isolation.
 * Enforces correct documentKind, pageSpec, deep cloning, and store-isolated key storage.
 */
export function saveCustomTemplate(
  kindOrTemplate: PrintDocumentKind | PrintTemplate,
  maybeTemplateOrStoreCode?: PrintTemplate | string,
  maybeStoreCode?: string
): void {
  const kind: PrintDocumentKind = (typeof kindOrTemplate === 'string' ? kindOrTemplate : (kindOrTemplate as PrintTemplate).documentKind);
  const inputTpl: PrintTemplate = (typeof kindOrTemplate === 'string' ? maybeTemplateOrStoreCode : kindOrTemplate) as PrintTemplate;
  const storeCode: string | undefined = typeof maybeTemplateOrStoreCode === 'string' ? maybeTemplateOrStoreCode : maybeStoreCode;
  if (!kind || !inputTpl) return;

  const docDef = DOCUMENT_REGISTRY[kind];
  if (!docDef) return;

  const code = normalizeStoreCode(storeCode);
  const cloned = structuredClone(inputTpl);
  // Force immutable identity and page spec
  cloned.documentKind = kind;
  cloned.id = docDef.id;
  if (!cloned.page) {
    cloned.page = structuredClone(docDef.defaultTemplate.page);
  }
  cloned.page.paperSize = docDef.pageSpec.paperSize;
  cloned.page.orientation = docDef.pageSpec.orientation;
  cloned.version = (cloned.version || 1) + 1;
  cloned.updatedAt = new Date().toISOString();

  // Always update in-memory cache
  inMemoryTemplates.set(`${code}_${kind}`, structuredClone(cloned));

  if (typeof window !== 'undefined' && window.localStorage) {
    const scopedKey = getTemplateStorageKey(kind, code);
    localStorage.setItem(scopedKey, JSON.stringify(cloned));
  }
}

/**
 * Reset template to tenant default.
 */
export function resetTemplate(kind: PrintDocumentKind, storeCode?: string): PrintTemplate {
  const code = normalizeStoreCode(storeCode);
  inMemoryTemplates.delete(`${code}_${kind}`);
  const scopedKey = getTemplateStorageKey(kind, code);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.removeItem(scopedKey);
      // Clean up legacy key if it matched this store
      localStorage.removeItem(`${STORAGE_PREFIX}${kind}`);
    } catch {}
  }
  return getDefaultTemplate(kind, code);
}

/**
 * Get all 7 templates scoped to the active tenant.
 */
export function getAllTemplates(storeCode?: string): PrintTemplate[] {
  const code = normalizeStoreCode(storeCode);
  return ALL_PRINT_DOCUMENT_KINDS.map((k) => getTemplate(k, code));
}
