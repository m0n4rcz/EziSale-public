import { copyFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PosDocumentsStore } from '../store/posDocuments.js';
import { multiplyQtyPrice, roundMoney, roundQty, sumQty, formatQty, formatMoney } from '../store/precision.js';
import {
  TENANT_CONFIGS,
  getStoreForTenant,
  checkTenantStorageHealth,
  reloadTenantFromStorage,
  tenantAsyncLocalStorage,
  createMultiTenantStoreProxy,
  normalizeTenantCode,
  listFacilityCodes,
  listTenantConfigs,
  getTenantName
} from '../store/tenantStoreManager.js';
import {
  verifyStoreCredentials,
  generateAuthToken,
  verifyAuthToken,
  bumpTokenVersion,
  syncTokenVersionsFromStore,
  sanitizeStaffRecord,
  hasPermission,
  STORE_ACCOUNTS,
  updateStoreAdminPassword,
  updateStoreCashierPassword,
  extractClientIp,
  isIpLoginRateLimited,
  recordIpLoginFailure,
  resetIpLoginFailures
} from '../services/authService.js';

import { createExcelTemplateBuffer } from '../services/excelTemplateService.js';
import {
  createPaymentReceiptWorkbookBuffer,
  createPosDocumentWorkbookBuffer,
  printPosDocument,
  printPaymentReceipt,
  createPosDocumentPdfBuffer,
  createPaymentReceiptPdfBuffer,
  shareZaloPosDocument,
  shareZaloPaymentReceipt,
  shareZaloCustomerHistory,
  createCustomerHistoryWorkbookBuffer,
  createCustomerHistoryPdfBuffer,
  printCustomerHistory,
  createCustomerHistoryPreview,
  createPosDocumentPreview,
  createPaymentReceiptPreview,
  getPreviewPdf,
  printPreview,
  cancelPreview,
  getCustomerHistoryPreviewPdf,
  printCustomerHistoryPreview,
  cancelCustomerHistoryPreview,
  buildCustomerHistoryPrintPayload
} from '../services/printPayloadService.js';
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE, getTenantCustomerHistoryTemplate } from '../services/printEngine/customerHistoryTemplate.js';
import {
  renderCustomerHistoryHtml,
  generateCustomerHistoryPrintDocument
} from '../services/printEngine/customerHistoryRenderer.js';
import { createHtmlPdfBuffer, shareZaloHtmlPosDocument } from '../services/htmlPdfService.js';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeQueryString(searchParams) {
  if (!searchParams) return '';
  const entries = [...searchParams.entries()].sort(([aKey, aVal], [bKey, bVal]) => {
    const cmp = aKey.localeCompare(bKey);
    return cmp !== 0 ? cmp : aVal.localeCompare(bVal);
  });
  return entries.map(([k, v]) => `${k}=${v}`).join('&');
}

export function getVietnamDateKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

export const httpStatusCounters = {
  byEndpoint: new Map(),
  record(pathname, statusCode) {
    if (!pathname) return;
    if (!this.byEndpoint.has(pathname)) {
      this.byEndpoint.set(pathname, { 200: 0, 304: 0, other: 0 });
    }
    const entry = this.byEndpoint.get(pathname);
    if (statusCode === 200) entry[200] = (entry[200] || 0) + 1;
    else if (statusCode === 304) entry[304] = (entry[304] || 0) + 1;
    else entry.other = (entry.other || 0) + 1;
  },
  reset() {
    this.byEndpoint.clear();
  },
  getSummary() {
    const obj = {};
    for (const [k, v] of this.byEndpoint.entries()) {
      obj[k] = { ...v };
    }
    return obj;
  }
};

export function isDateDependentEndpoint(pathname, searchParams) {
  if (pathname === '/api/pos/bootstrap') {
    const tier = searchParams?.get?.('tier');
    return tier !== '1';
  }
  return pathname.startsWith('/api/reports') || pathname.startsWith('/api/pos/debt-reports');
}

export function isEtagCacheableEndpoint(pathname) {
  if (!pathname.startsWith('/api/')) return false;

  if (
    pathname === '/api' ||
    pathname === '/api/health' ||
    pathname === '/api/system/status' ||
    pathname === '/api/pos/cloud-status' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/change-password' ||
    pathname === '/api/auth/me' ||
    pathname === '/api/auth/tenants' ||
    pathname === '/api/print-templates' ||
    pathname.startsWith('/api/print-templates/') ||
    pathname.startsWith('/api/print-templates-reset/') ||
    pathname === '/api/backup' ||
    pathname === '/api/restore' ||
    pathname.startsWith('/api/export/') ||
    pathname.startsWith('/api/print/') ||
    pathname.startsWith('/api/print-preview/') ||
    pathname.startsWith('/api/print-engine/')
  ) {
    return false;
  }

  return true;
}

export function isHttpCompressionEnabled() {
  const flag = process.env.ENABLE_HTTP_COMPRESSION || process.env.ENABLE_HTTP_GZIP;
  return flag === 'true' || flag === '1';
}

export function generateResourceEtag({ tenantCode, role, userId, pathname, searchParams, savedAt, revision }) {
  const normQuery = normalizeQueryString(searchParams);
  const dateKey = isDateDependentEndpoint(pathname, searchParams) ? getVietnamDateKey() : '';
  const raw = `${tenantCode}|${role || 'anonymous'}|${userId || ''}|${pathname}|${normQuery}|${savedAt || ''}|${revision || 0}|${dateKey}`;
  const hash = createHash('sha1').update(raw).digest('hex').slice(0, 16);
  return `"${tenantCode}-${hash}"`;
}

export function matchEtag(clientHeader, serverEtag) {
  if (!clientHeader || !serverEtag) return false;
  if (clientHeader.trim() === '*') return true;
  const cleanServer = serverEtag.replace(/^W\//, '').trim();
  const candidates = clientHeader.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
  return candidates.includes(cleanServer);
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');

  const etagInfo = response._etagInfo;
  if (etagInfo?.isCacheable && statusCode === 200 && etagInfo.currentEtag) {
    response.setHeader('ETag', etagInfo.currentEtag);
    response.setHeader('Cache-Control', 'private, no-cache');
    response.setHeader('Vary', 'Accept-Encoding, X-Store-Code, Authorization');
  } else {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('Expires', '0');
  }

  httpStatusCounters.record(response._pathname || 'unknown', statusCode);
  response.end(JSON.stringify(body));
}

function sendReturnAllocationError(response, error) {
  const code = error?.code ?? error?.message;
  const messages = {
    INVALID_RETURN_ALLOCATION: 'Phân bổ tiền trả hàng không hợp lệ.',
    RETURN_ALLOCATION_EXCEEDS_DEBT: 'Số tiền cấn nợ vượt quá công nợ hiện tại của khách hàng.',
    RETURN_ALLOCATION_EXCEEDS_VALUE: 'Số tiền cấn nợ vượt quá giá trị phải trả khách.',
    RETURN_ALLOCATION_CONFLICT: 'Phân bổ hoàn tiền và cấn nợ không khớp với giá trị phiếu trả.'
  };
  if (!messages[code]) {
    return false;
  }
  const status = code === 'RETURN_ALLOCATION_EXCEEDS_DEBT' || code === 'RETURN_ALLOCATION_CONFLICT' ? 409 : 400;
  sendError(response, status, code, messages[code], error?.details);
  return true;
}

function sendError(response, statusCode, error, message, details) {
  sendJson(response, statusCode, {
    error,
    message,
    ...(details ? { details } : {})
  });
}

function sendLegacyPrintGone(response) {
  sendError(
    response,
    410,
    'LEGACY_PRINT_REMOVED',
    'API in Excel legacy đã được gỡ bỏ. Vui lòng sử dụng luồng in HTML hiện tại.'
  );
}

function isProductionMode() {
  return process.env.NODE_ENV === 'production';
}

function safeClientErrorMessage(error, fallback = 'Đã xảy ra lỗi hệ thống.') {
  if (isProductionMode() && (!error?.statusCode || error.statusCode >= 500)) {
    return fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

function sendExcelTemplate(response, filename, document, templateName, exportKind) {
  const safeName = sanitizeDownloadFilename(filename, 'document.xlsx');
  const buffer = createExcelTemplateBuffer({
    document,
    templateName,
    exportKind
  });
  response.statusCode = 200;
  response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  response.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  response.end(buffer);
}

function sanitizeDownloadFilename(filename, fallback = 'export') {
  const cleaned = String(filename ?? '')
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .trim();
  return cleaned || fallback;
}

function sendExcelBuffer(response, filename, buffer) {
  const safeName = sanitizeDownloadFilename(filename, 'document.xlsx');
  response.statusCode = 200;
  response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  response.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  response.end(buffer);
}

function escapeCsv(value) {
  let text = value === undefined || value === null ? '' : String(value);
  // Neutralize Excel/Sheets CSV formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function sendCsv(response, filename, rows) {
  const safeName = sanitizeDownloadFilename(filename, 'export.csv');
  const headers = Object.keys(rows[0] ?? { empty: '' });
  const csv = [
    headers.map(escapeCsv).join(','),
    ...rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(','))
  ].join('\r\n');

  response.statusCode = 200;
  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  response.end(`\uFEFF${csv}`);
}

function stripSensitiveProductFieldsForCashier(product) {
  if (!product || typeof product !== 'object') return product;
  const { averageCost, costPrice, stockValue, ...safe } = product;
  return safe;
}

function stripSensitiveDocumentFieldsForCashier(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  if (!Array.isArray(doc.items)) return doc;
  return {
    ...doc,
    items: doc.items.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const { costPriceAtSale, averageCost, costPrice, ...safeItem } = item;
      return safeItem;
    })
  };
}

function getPosPrintTemplate(document) {
  if (document.kind === 'return') {
    return 'phieutrahang.xlsx';
  }

  return 'phieugiaohang.xlsx';
}

function decodePathId(pathname, prefix) {
  return decodeURIComponent(pathname.replace(prefix, ''));
}

function sumLineTotals(lines = []) {
  return lines.reduce((sum, line) => {
    const total = line.total !== undefined ? roundMoney(line.total) : multiplyQtyPrice(line.quantity ?? 0, line.price ?? 0);
    return sum + total;
  }, 0);
}

function flattenProductForExport(product) {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    productType: product.productType ?? 'goods',
    barcode: product.barcode ?? '',
    unit: product.unit,
    category: product.category,
    brand: product.brand ?? '',
    location: product.location ?? '',
    basePrice: product.basePrice,
    stockOnHand: product.stockOnHand,
    minStock: product.minStock ?? 0,
    maxStock: product.maxStock ?? 0,
    weight: product.weight ?? 0,
    active: product.active === false ? 'inactive' : 'active',
    description: product.description ?? '',
    units: (product.units ?? []).map((unit) => `${unit.name}:${unit.conversionRate}:${unit.price ?? ''}`).join('|'),
    priceBooks: (product.priceBooks ?? []).map((priceBook) => `${priceBook.name}:${priceBook.price}`).join('|'),
    comboItems: (product.comboItems ?? []).map((item) => `${item.productId}:${item.quantity}`).join('|'),
    images: (product.images ?? []).join('|')
  };
}


function buildCustomerImportPreview(store, rows) {
  const errors = [];
  const items = [];
  
  rows.forEach((row, i) => {
    const rowNum = i + 2; // +1 for index, +1 for header
    if (!row.name || typeof row.name !== 'string') {
      errors.push({ row: rowNum, field: 'name', message: 'Tên khách hàng không hợp lệ' });
      return;
    }
    items.push({
      id: `import-${Math.random().toString(36).substring(2, 9)}`,
      code: typeof row.code === 'string' && row.code ? row.code : `KH${Math.floor(Math.random() * 10000)}`,
      name: row.name,
      phone: typeof row.phone === 'string' ? row.phone : undefined,
      address: typeof row.address === 'string' ? row.address : undefined,
      group: typeof row.group === 'string' ? row.group : undefined,
      note: typeof row.note === 'string' ? row.note : undefined,
      debt: 0,
      creator: 'Nhập từ file',
      createdAt: new Date().toISOString()
    });
  });

  return { ok: errors.length === 0, items, errors };
}

function buildSupplierImportPreview(store, rows) {
  const errors = [];
  const items = [];
  
  rows.forEach((row, i) => {
    const rowNum = i + 2; 
    if (!row.name || typeof row.name !== 'string') {
      errors.push({ row: rowNum, field: 'name', message: 'Tên nhà cung cấp không hợp lệ' });
      return;
    }
    items.push({
      id: `import-${Math.random().toString(36).substring(2, 9)}`,
      code: typeof row.code === 'string' && row.code ? row.code : `NCC${Math.floor(Math.random() * 10000)}`,
      name: row.name,
      phone: typeof row.phone === 'string' ? row.phone : undefined,
      address: typeof row.address === 'string' ? row.address : undefined,
      email: typeof row.email === 'string' ? row.email : undefined,
      group: typeof row.group === 'string' ? row.group : undefined,
      note: typeof row.note === 'string' ? row.note : undefined,
      debt: 0,
      creator: 'Nhập từ file',
      createdAt: new Date().toISOString()
    });
  });

  return { ok: errors.length === 0, items, errors };
}

function buildProductImportPreview(store, rows) {
  const existingCodes = new Set(store.getProducts().map((product) => product.code));
  const existingBarcodes = new Set(
    store
      .getProducts()
      .flatMap((product) => [product.barcode, ...(product.units ?? []).map((unit) => unit.barcode)])
      .filter(Boolean)
  );
  const seenCodes = new Set();
  const seenBarcodes = new Set();
  const errors = [];
  const items = rows.map((row, index) => {
    const code = String(row.code ?? '').trim();
    const name = String(row.name ?? '').trim();
    const unit = String(row.unit ?? '').trim() || 'cái';
    const productType = ['goods', 'service', 'combo'].includes(String(row.productType ?? '').trim()) ? String(row.productType).trim() : 'goods';
    const barcode = String(row.barcode ?? '').trim();
    const basePrice = Number(row.basePrice ?? row.price ?? 0);
    const stockOnHand = productType === 'service' ? 0 : Number(row.stockOnHand ?? row.stock ?? 0);
    const minStock = Number(row.minStock ?? 0);
    const maxStock = Number(row.maxStock ?? 0);
    const weight = Number(row.weight ?? 0);

    if (!code) {
      errors.push({ row: index + 1, field: 'code', message: 'Mã hàng là bắt buộc.' });
    }
    if (!name) {
      errors.push({ row: index + 1, field: 'name', message: 'Tên hàng là bắt buộc.' });
    }
    if (existingCodes.has(code)) {
      errors.push({ row: index + 1, field: 'code', message: 'Mã hàng đã tồn tại.' });
    }
    if (code && seenCodes.has(code)) {
      errors.push({ row: index + 1, field: 'code', message: 'Mã hàng bị trùng trong file import.' });
    }
    if (barcode && existingBarcodes.has(barcode)) {
      errors.push({ row: index + 1, field: 'barcode', message: 'Mã vạch đã tồn tại.' });
    }
    if (barcode && seenBarcodes.has(barcode)) {
      errors.push({ row: index + 1, field: 'barcode', message: 'Mã vạch bị trùng trong file import.' });
    }
    if ([basePrice, stockOnHand, minStock, maxStock, weight].some((value) => Number.isNaN(value) || value < 0)) {
      errors.push({ row: index + 1, field: 'number', message: 'Giá, tồn kho và định mức phải là số không âm.' });
    }

    if (code) {
      seenCodes.add(code);
    }
    if (barcode) {
      seenBarcodes.add(barcode);
    }

    return {
      code,
      name,
      productType,
      barcode,
      unit,
      category: String(row.category ?? 'Chưa phân loại').trim(),
      brand: String(row.brand ?? '').trim(),
      location: String(row.location ?? '').trim(),
      description: String(row.description ?? '').trim(),
      weight,
      minStock,
      maxStock,
      active: row.active === undefined ? true : row.active !== false && row.active !== 'inactive',
      basePrice,
      stockOnHand,
      units: [
        {
          id: 'unit-1',
          name: unit,
          conversionRate: 1,
          barcode,
          price: basePrice,
          isBase: true
        }
      ],
      priceBooks: [
        {
          id: 'retail',
          name: 'Giá bán lẻ',
          price: basePrice
        }
      ],
      comboItems: [],
      images: String(row.images ?? '')
        .split('|')
        .map((item) => item.trim())
        .filter(Boolean)
    };
  });

  return {
    ok: errors.length === 0,
    items,
    errors
  };
}

function getExportRows(store, kind) {
  if (kind && (kind.startsWith('report-') || kind === 'reports')) {
    return [store.getReportSummary()];
  }
  switch (kind) {
    case 'products':
      return store.getProducts().map(flattenProductForExport);
    case 'customers':
      return store.getCustomers();
    case 'suppliers':
      return store.getSuppliers();
    case 'sales':
    case 'invoices':
      return store.listSalesOrders();
    case 'returns':
      return store.listReturnOrders();
    case 'purchases':
      return store.listPurchaseDocuments();
    case 'purchase-returns':
      return store.getPurchaseReturnOrders();
    case 'cashbook':
      return store.getCashbookEntries();
    case 'staff':
      return store.listStaff().map(sanitizeStaffRecord);
    case 'inventory-checks':
      return store.listInventoryChecks().map((item) => ({ ...item, total: sumLineTotals(item.items) }));
    case 'orders':
    case 'business-orders':
      return store.listBusinessOrders().map((item) => ({
        id: item.id,
        code: item.code,
        status: item.status,
        customerName: item.customer?.name,
        createdAt: item.createdAt,
        total: sumLineTotals(item.items)
      }));
    default:
      return [];
  }
}

const DEFAULT_MAX_JSON_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_PRINT_HTML_BODY_BYTES = 6 * 1024 * 1024; // 6 MB
const MAX_RESTORE_BODY_BYTES = 50 * 1024 * 1024; // 50 MB

async function readJsonBody(request, maxBytes = DEFAULT_MAX_JSON_BODY_BYTES) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    const buf = Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const error = new Error(`Kích thước dữ liệu vượt quá giới hạn cho phép (${Math.round(maxBytes / (1024 * 1024))} MB).`);
      error.statusCode = 413;
      error.code = 'PAYLOAD_TOO_LARGE';
      throw error;
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawBody = Buffer.concat(chunks).toString('utf8').trim();
  if (!rawBody) {
    return {};
  }

  try {
    return JSON.parse(rawBody);
  } catch (syntaxError) {
    const error = new Error(`Dữ liệu JSON trong yêu cầu không hợp lệ: ${syntaxError.message}`);
    error.statusCode = 400;
    error.code = 'INVALID_JSON';
    throw error;
  }
}

function sendWorkbookError(response, error) {
  const code = error?.code ?? 'EXCEL_WORKBOOK_CREATE_FAILED';
  const message = error instanceof Error ? error.message : 'Failed to create Excel workbook.';

  if (code === 'DOCUMENT_ITEMS_REQUIRED' || code === 'RECEIPT_AMOUNT_REQUIRED') {
    sendError(response, 400, code, message);
    return;
  }

  if (code === 'TEMPLATE_NOT_FOUND') {
    sendError(response, 500, code, message);
    return;
  }

  sendError(response, 503, 'EXCEL_WORKBOOK_CREATE_FAILED', message);
}

async function sendPosPrintWorkbook(response, store, workbookServices, id, request) {
  let document;
  let body = {};
  if (request && request.method === 'POST') {
    body = await readJsonBody(request).catch((err) => {
      if (err?.code === 'PAYLOAD_TOO_LARGE' || err?.statusCode === 413) throw err;
      return {};
    });
  }

  if (body && body.document) {
    document = body.document;
    if ((document.previousBalance === undefined || document.previousBalance === null) && typeof store.getCustomerReceivableDebtBeforeDocument === 'function') {
      document.previousBalance = store.getCustomerReceivableDebtBeforeDocument(document);
    }
  } else {
    document = typeof store.getPrintablePosDocumentById === 'function' ? store.getPrintablePosDocumentById(id) : store.getById(id);
  }

  if (!document) {
    sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
    return;
  }

  try {
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1');
    if (url.searchParams.get('format') === 'pdf') {
      const pdfBuffer = await workbookServices.createPosDocumentPdfBuffer(document);
      response.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="receipt.pdf"',
        'Content-Length': pdfBuffer.length
      });
      response.end(pdfBuffer);
    } else {
      await workbookServices.printPosDocument(document);
      sendJson(response, 200, { ok: true });
    }
  } catch (error) {
    sendError(response, 500, error.code || 'PRINT_FAILED', safeClientErrorMessage(error, 'Không thể in hoặc xuất PDF chứng từ.'));
  }
}

async function sendPaymentReceiptPrintWorkbook(response, store, workbookServices, id, request) {
  const receipt =
    typeof store.getPaymentReceiptPrintDetail === 'function' ? store.getPaymentReceiptPrintDetail(id) : null;

  if (!receipt) {
    sendError(response, 404, 'RECEIPT_NOT_FOUND', 'Payment receipt was not found.');
    return;
  }

  try {
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1');
    if (url.searchParams.get('format') === 'pdf') {
      const pdfBuffer = await workbookServices.createPaymentReceiptPdfBuffer(receipt);
      response.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="receipt.pdf"',
        'Content-Length': pdfBuffer.length
      });
      response.end(pdfBuffer);
    } else {
      await workbookServices.printPaymentReceipt(receipt);
      sendJson(response, 200, { ok: true });
    }
  } catch (error) {
    sendError(response, 500, error.code || 'PRINT_FAILED', safeClientErrorMessage(error, 'Không thể in hoặc xuất PDF phiếu thu.'));
  }
}

function extractCustomerHistoryData(store, id, fromDate, toDate, filter = 'all') {
  const customer = store.getCustomerById(id);
  if (!customer) {
    const error = new Error('Customer was not found.');
    error.statusCode = 404;
    error.code = 'CUSTOMER_NOT_FOUND';
    throw error;
  }

  let startMs = 0;
  let endMs = Number.MAX_SAFE_INTEGER;
  
  if (fromDate) {
    startMs = new Date(`${fromDate}T00:00:00.000+07:00`).getTime();
  }
  if (toDate) {
    endMs = new Date(`${toDate}T23:59:59.999+07:00`).getTime();
  }

  let sales = [];
  let returns = [];
  if (filter === 'sales' || filter === 'all') {
    sales = store.listSalesOrders().filter(doc => doc.customerId === id && doc.status === 'completed');
  }
  if (filter === 'return' || filter === 'all') {
    returns = (typeof store.listReturnOrders === 'function' ? store.listReturnOrders() : []).filter(doc => doc.customerId === id && doc.status === 'completed');
  }
  
  const allDocs = [...sales, ...returns];
  const filteredDocs = allDocs.filter(doc => {
    const createdAtMs = new Date(doc.invoiceDate ?? doc.completedAt ?? doc.createdAt).getTime();
    return createdAtMs >= startMs && createdAtMs <= endMs;
  });

  if (filteredDocs.length === 0) {
    const errorMsg = filter === 'sales'
      ? 'Không có giao dịch mua hàng nào trong khoảng thời gian này.'
      : filter === 'return'
        ? 'Không có giao dịch trả hàng nào trong khoảng thời gian này.'
        : 'Không có giao dịch mua hàng hoặc trả hàng nào trong khoảng thời gian này.';
    const error = new Error(errorMsg);
    error.statusCode = 400;
    error.code = 'NO_TRANSACTIONS';
    throw error;
  }

  filteredDocs.sort((a, b) => new Date(a.invoiceDate ?? a.completedAt ?? a.createdAt).getTime() - new Date(b.invoiceDate ?? b.completedAt ?? b.createdAt).getTime());

  const lines = [];
  for (const doc of filteredDocs) {
    const fullDoc = store.getPosDocumentById(doc.id);
    if (fullDoc && Array.isArray(fullDoc.items)) {
      for (const item of fullDoc.items) {
        const isReturn = fullDoc.kind === 'return' && item.lineKind !== 'exchange';
        
        const itemName = item.name || '';
        const rawQuantity = item.quantity !== undefined && item.quantity !== null && item.quantity !== ''
          ? Number(item.quantity)
          : 0;
        const itemQuantity = Number.isFinite(rawQuantity) ? Math.abs(rawQuantity) : 0;
        const itemPrice = Math.abs(Number(item.price) || 0);
        const rawTotal = item.total !== undefined && item.total !== null && item.total !== ''
          ? Number(item.total)
          : itemQuantity * itemPrice;
        const itemTotal = Number.isFinite(rawTotal) ? Math.abs(rawTotal) : itemQuantity * itemPrice;

        lines.push({
          ...item,
          quantity: itemQuantity,
          unitPrice: itemPrice,
          lineTotal: itemTotal,
          invoiceDate: fullDoc.invoiceDate || fullDoc.completedAt || fullDoc.createdAt || doc.createdAt,
          productName: isReturn ? `[Trả hàng] ${itemName}` : itemName,
          isReturn,
          lineKind: isReturn ? 'return' : 'sales'
        });
      }
    }
  }

  return { customer, lines, printOptions: { filter } };
}

async function sendCustomerHistoryPrintWorkbook(response, store, workbookServices, id, request) {
  try {
    const body = await readJsonBody(request);
    const { fromDate, toDate } = body || {};
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1');
    const filter = body?.filter || url.searchParams.get('filter') || 'all';

    const { customer, lines, printOptions } = extractCustomerHistoryData(store, id, fromDate, toDate, filter);

    if (request.method === 'GET') {
      const excelBuffer = await workbookServices.createCustomerHistoryWorkbookBuffer(customer, lines, printOptions);
      const safeXlsxName = sanitizeDownloadFilename(`lich-su-${id}.xlsx`, 'lich-su.xlsx');
      response.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${safeXlsxName}"`,
        'Content-Length': excelBuffer.length
      });
      response.end(excelBuffer);
    } else {
      if (url.searchParams.get('format') === 'pdf') {
        const pdfBuffer = await workbookServices.createCustomerHistoryPdfBuffer(customer, lines, printOptions);
        const safePdfName = sanitizeDownloadFilename(`lich-su-${id}.pdf`, 'lich-su.pdf');
        response.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${safePdfName}"`,
          'Content-Length': pdfBuffer.length
        });
        response.end(pdfBuffer);
      } else if (url.searchParams.get('format') === 'excel') {
        const excelBuffer = await workbookServices.createCustomerHistoryWorkbookBuffer(customer, lines, printOptions);
        const safeXlsxName = sanitizeDownloadFilename(`lich-su-${id}.xlsx`, 'lich-su.xlsx');
        response.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${safeXlsxName}"`,
          'Content-Length': excelBuffer.length
        });
        response.end(excelBuffer);
      } else {
        const result = await workbookServices.printCustomerHistory(customer, lines, printOptions);
        sendJson(response, 200, result);
      }
    }
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PRINT_FAILED', safeClientErrorMessage(error, 'Không thể xuất lịch sử giao dịch khách hàng.'));
  }
}

async function handlePosDocumentPreviewRequest(response, store, workbookServices, id, request) {
  try {
    let body = null;
    try {
      body = await readJsonBody(request);
    } catch (err) {
      if (err?.code === 'PAYLOAD_TOO_LARGE' || err?.statusCode === 413) throw err;
    }
    let document;
    if (body && body.document) {
      document = body.document;
      if ((document.previousBalance === undefined || document.previousBalance === null) && typeof store.getCustomerReceivableDebtBeforeDocument === 'function') {
        document.previousBalance = store.getCustomerReceivableDebtBeforeDocument(document);
      }
    } else {
      document = typeof store.getPrintablePosDocumentById === 'function' ? store.getPrintablePosDocumentById(id) : store.getById(id);
    }

    if (!document) {
      sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
      return;
    }

    const previewFn = workbookServices.createPosDocumentPreview || createPosDocumentPreview;
    const preview = await previewFn(document);
    sendJson(response, 200, {
      ok: true,
      previewId: preview.previewId,
      title: preview.title,
      pdfUrl: `/api/print-preview/${preview.previewId}/file`
    });
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PREVIEW_FAILED', safeClientErrorMessage(error, 'Không thể tạo bản xem trước chứng từ.'));
  }
}

async function handlePaymentReceiptPreviewRequest(response, store, workbookServices, id) {
  try {
    const receipt = typeof store.getPaymentReceiptPrintDetail === 'function' ? store.getPaymentReceiptPrintDetail(id) : null;
    if (!receipt) {
      sendError(response, 404, 'RECEIPT_NOT_FOUND', 'Payment receipt was not found.');
      return;
    }

    const previewFn = workbookServices.createPaymentReceiptPreview || createPaymentReceiptPreview;
    const preview = await previewFn(receipt);
    sendJson(response, 200, {
      ok: true,
      previewId: preview.previewId,
      title: preview.title,
      pdfUrl: `/api/print-preview/${preview.previewId}/file`
    });
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PREVIEW_FAILED', safeClientErrorMessage(error, 'Không thể tạo bản xem trước phiếu thu.'));
  }
}

async function handleCustomerHistoryPreviewRequest(response, store, workbookServices, id, request) {
  try {
    const body = await readJsonBody(request);
    const { fromDate, toDate } = body || {};
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1');
    const filter = body?.filter || url.searchParams.get('filter') || 'all';

    const { customer, lines, printOptions } = extractCustomerHistoryData(store, id, fromDate, toDate, filter);

    const previewFn = workbookServices.createCustomerHistoryPreview || createCustomerHistoryPreview;
    const preview = await previewFn(customer, lines, printOptions);
    sendJson(response, 200, {
      ok: true,
      previewId: preview.previewId,
      title: preview.title,
      pdfUrl: `/api/print-preview/customer-history/${preview.previewId}/file`
    });
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PREVIEW_FAILED', safeClientErrorMessage(error, 'Không thể tạo bản xem trước lịch sử khách hàng.'));
  }
}

async function handleCustomerHistoryInstantPrintDataRequest(response, store, id, request) {
  try {
    const body = await readJsonBody(request);
    const { fromDate, toDate } = body || {};
    const url = new URL(request?.url ?? '/', 'http://127.0.0.1');
    const filter = body?.filter || url.searchParams.get('filter') || 'all';

    const { customer, lines, printOptions } = extractCustomerHistoryData(store, id, fromDate, toDate, filter);
    const payload = buildCustomerHistoryPrintPayload(customer, lines, printOptions);
    const tenantCode = store.tenantCode || 'CS01';
    const defaultTemplate = getTenantCustomerHistoryTemplate(tenantCode);
    const customTemplate = body?.template || defaultTemplate;
    const renderedHtml = renderCustomerHistoryHtml(customTemplate, payload);
    const fullDocumentHtml = generateCustomerHistoryPrintDocument(customTemplate, payload, { isPreview: false });

    sendJson(response, 200, {
      ok: true,
      payload,
      defaultTemplate,
      renderedHtml,
      fullDocumentHtml
    });
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PRINT_DATA_FAILED', safeClientErrorMessage(error, 'Không thể tạo dữ liệu in lịch sử khách hàng.'));
  }
}

async function handleGenericPreviewFile(response, workbookServices, previewId, isCustomerHistory = false) {
  try {
    const getPdfFn = isCustomerHistory
      ? (workbookServices.getCustomerHistoryPreviewPdf || workbookServices.getPreviewPdf || getPreviewPdf)
      : (workbookServices.getPreviewPdf || workbookServices.getCustomerHistoryPreviewPdf || getPreviewPdf);
    const pdfBuffer = await getPdfFn(previewId);
    const safePreviewId = sanitizeDownloadFilename(previewId, 'preview');
    response.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="preview-${safePreviewId}.pdf"`,
      'Content-Length': pdfBuffer.length
    });
    response.end(pdfBuffer);
  } catch (error) {
    sendError(response, error.statusCode || 404, error.code || 'FILE_NOT_FOUND', safeClientErrorMessage(error, 'Không tìm thấy file xem trước.'));
  }
}

async function handleGenericPreviewPrint(response, workbookServices, previewId, isCustomerHistory = false) {
  try {
    const printFn = isCustomerHistory
      ? (workbookServices.printCustomerHistoryPreview || workbookServices.printPreview || printPreview)
      : (workbookServices.printPreview || workbookServices.printCustomerHistoryPreview || printPreview);
    const result = await printFn(previewId);
    sendJson(response, 200, result);
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'PRINT_FAILED', safeClientErrorMessage(error, 'Không thể in bản xem trước.'));
  }
}

async function handleGenericPreviewCancel(response, workbookServices, previewId, isCustomerHistory = false) {
  try {
    const cancelFn = isCustomerHistory
      ? (workbookServices.cancelCustomerHistoryPreview || workbookServices.cancelPreview || cancelPreview)
      : (workbookServices.cancelPreview || workbookServices.cancelCustomerHistoryPreview || cancelPreview);
    const result = await cancelFn(previewId);
    sendJson(response, 200, result);
  } catch (error) {
    sendError(response, error.statusCode || 500, error.code || 'CANCEL_FAILED', safeClientErrorMessage(error, 'Không thể hủy bản xem trước.'));
  }
}

const handleCustomerHistoryPreviewFile = (res, ws, pid) => handleGenericPreviewFile(res, ws, pid, true);
const handleCustomerHistoryPreviewPrint = (res, ws, pid) => handleGenericPreviewPrint(res, ws, pid, true);
const handleCustomerHistoryPreviewCancel = (res, ws, pid) => handleGenericPreviewCancel(res, ws, pid, true);

function rollbackDatabase(store, backupPath) {
  try {
    if (backupPath && existsSync(backupPath)) {
      const walPath = store.runtimeFilePath + '-wal';
      const shmPath = store.runtimeFilePath + '-shm';
      if (existsSync(walPath)) {
        try { unlinkSync(walPath); } catch (_) {}
      }
      if (existsSync(shmPath)) {
        try { unlinkSync(shmPath); } catch (_) {}
      }

      copyFileSync(backupPath, store.runtimeFilePath);
      store.reloadFromDisk();
    }
  } catch (rollbackError) {
    console.error('CRITICAL: Rollback failed during restore recovery', rollbackError);
  }
}

export function createPosApiHandler(rawStore = null, services = {}, options = {}) {
  const providedStore = rawStore && typeof rawStore === 'object' && rawStore.providedStore
    ? rawStore.providedStore
    : rawStore;
  const authEnforced = options.authEnforced !== undefined
    ? Boolean(options.authEnforced)
    : (process.env.AUTH_ENFORCED === 'true' || !providedStore);
  const fallbackStore = providedStore || new PosDocumentsStore({ seedDocuments: [], disableDiskLoad: true });
  const store = createMultiTenantStoreProxy(fallbackStore);
  const workbookServices = {
    printPosDocument,
    printPaymentReceipt,
    createPosDocumentWorkbookBuffer,
    createPaymentReceiptWorkbookBuffer,
    createPosDocumentPdfBuffer,
    createPaymentReceiptPdfBuffer,
    shareZaloPosDocument,
    shareZaloHtmlPosDocument,
    createHtmlPdfBuffer,
    shareZaloPaymentReceipt,
    shareZaloCustomerHistory,
    createCustomerHistoryWorkbookBuffer,
    createCustomerHistoryPdfBuffer,
    printCustomerHistory,
    createCustomerHistoryPreview,
    createPosDocumentPreview,
    createPaymentReceiptPreview,
    getPreviewPdf,
    printPreview,
    cancelPreview,
    getCustomerHistoryPreviewPdf,
    printCustomerHistoryPreview,
    cancelCustomerHistoryPreview,
    ...services
  };

  return async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const pathname = url.pathname;
      response._pathname = pathname;

      if (!pathname.startsWith('/api/')) {
        return false;
      }

      const isDownloadRoute =
        request.method === 'GET' &&
        (pathname === '/api/backup' ||
          pathname.startsWith('/api/export/') ||
          pathname.startsWith('/api/print-preview/') ||
          pathname.startsWith('/api/print/'));

      const rawAuthCandidate = request.headers['authorization'] || (isDownloadRoute ? (url.searchParams.get('token') || '') : '');
      const preVerifiedUser = rawAuthCandidate ? verifyAuthToken(rawAuthCandidate) : null;

      const rawTenant = request.headers['x-store-code'];
      let requestedTenant = (Array.isArray(rawTenant) ? rawTenant[0] : rawTenant) || url.searchParams.get('storeCode');
      if (!requestedTenant && preVerifiedUser?.storeCode) {
        requestedTenant = preVerifiedUser.storeCode;
      }
      const tenantCode = normalizeTenantCode(requestedTenant || 'CS01');
      const activeStore = providedStore || await getStoreForTenant(tenantCode);

      return await tenantAsyncLocalStorage.run(activeStore, async () => {
        // Public endpoint: List available tenants
        if (request.method === 'GET' && pathname === '/api/auth/tenants') {
          sendJson(response, 200, {
            ok: true,
            tenants: listTenantConfigs()
          });
          return true;
        }

        // Public endpoint: Store Login with separate credentials per store
        if (request.method === 'POST' && pathname === '/api/auth/login') {
          const clientIp = extractClientIp(request);
          if (isIpLoginRateLimited(clientIp)) {
            sendError(response, 429, 'RATE_LIMITED', 'Quá nhiều lần đăng nhập thất bại từ địa chỉ mạng này. Vui lòng thử lại sau 5 phút.');
            return true;
          }

          const body = await readJsonBody(request);
          const loginStoreCode = normalizeTenantCode(body?.storeCode);
          const targetStore = providedStore || await getStoreForTenant(loginStoreCode);

          const username = String(body?.username || body?.code || body?.staffCode || '').trim();
          const secret = String(body?.password || body?.pin || '').trim();

          const verifiedUser = verifyStoreCredentials(loginStoreCode, username, secret, targetStore);
          if (!verifiedUser) {
            recordIpLoginFailure(clientIp);
            sendError(response, 401, 'INVALID_CREDENTIALS', 'Tên đăng nhập, mật khẩu không đúng hoặc tài khoản không thuộc cơ sở này.');
            return true;
          }

          if (verifiedUser.locked) {
            recordIpLoginFailure(clientIp);
            sendError(response, 403, 'PIN_LOCKED', verifiedUser.message);
            return true;
          }
          resetIpLoginFailures(clientIp);

          const isOwner = verifiedUser.role === 'owner' || verifiedUser.code === 'owner';
          const effectiveStoreCode = isOwner ? 'ADMIN' : loginStoreCode;
          const tokenTargetStore = isOwner
            ? (providedStore && tenantCode === 'ADMIN' ? providedStore : await getStoreForTenant('ADMIN'))
            : targetStore;
          if (tokenTargetStore) {
            syncTokenVersionsFromStore(tokenTargetStore, effectiveStoreCode);
          }
          const token = generateAuthToken(verifiedUser, effectiveStoreCode, tokenTargetStore);

          sendJson(response, 200, {
            ok: true,
            token,
            store: {
              code: effectiveStoreCode,
              name: isOwner ? 'ADMIN' : (targetStore.tenantName || loginStoreCode)
            },
            user: verifiedUser
          });
          return true;
        }

        // Endpoint: Current authenticated user details
        if (request.method === 'GET' && pathname === '/api/auth/me') {
          const authHeader = request.headers['authorization'] || '';
          const preDecoded = verifyAuthToken(authHeader);
          if (!preDecoded) {
            sendError(response, 401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
            return true;
          }
          const userStoreCode = preDecoded.storeCode || tenantCode;
          const authTargetStore = userStoreCode === 'ADMIN'
            ? (tenantCode === 'ADMIN' ? activeStore : await getStoreForTenant('ADMIN'))
            : (providedStore || (userStoreCode === tenantCode ? activeStore : await getStoreForTenant(userStoreCode)));
          const decoded = verifyAuthToken(authHeader, authTargetStore);
          if (!decoded) {
            sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại.');
            return true;
          }
          sendJson(response, 200, { ok: true, user: decoded, storeCode: decoded.storeCode });
          return true;
        }

        // Endpoint: Change Admin or Cashier Password (Strictly Admin-Only & Cross-Store Isolated)
        if (
          (request.method === 'POST' || request.method === 'PUT') &&
          (pathname === '/api/auth/change-password' || pathname === '/api/auth/change-password/')
        ) {
          const authHeader = request.headers['authorization'] || '';
          const preDecoded = verifyAuthToken(authHeader);

          if (!preDecoded) {
            sendError(response, 401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập tài khoản Quản trị viên để đổi hoặc đặt mật khẩu.');
            return true;
          }

          if (preDecoded.role !== 'admin') {
            sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền đổi hoặc đặt mật khẩu.');
            return true;
          }

          if (requestedTenant && normalizeTenantCode(requestedTenant) !== preDecoded.storeCode) {
            sendError(
              response,
              403,
              'FORBIDDEN_CROSS_STORE',
              `Tài khoản (${preDecoded.username}) thuộc ${preDecoded.storeCode}, không có quyền đổi mật khẩu cho cơ sở ${normalizeTenantCode(requestedTenant)}.`
            );
            return true;
          }

          const targetStoreCode = preDecoded.storeCode || tenantCode;
          const targetStore = providedStore || (targetStoreCode === tenantCode ? activeStore : await getStoreForTenant(targetStoreCode));
          const decoded = verifyAuthToken(authHeader, targetStore);
          if (!decoded) {
            sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.');
            return true;
          }

          const body = await readJsonBody(request);
          const targetRole = body?.targetRole === 'cashier' ? 'cashier' : 'admin';

          if (targetRole === 'cashier') {
            const newPassword = String(body?.newPassword || '').trim();
            const newPin = body?.newPin ? String(body?.newPin).trim() : null;

            const updateResult = updateStoreCashierPassword(
              targetStoreCode,
              newPassword,
              newPin,
              targetStore
            );

            if (!updateResult.ok) {
              sendError(response, 400, updateResult.error, updateResult.message);
              return true;
            }

            sendJson(response, 200, {
              ok: true,
              message: updateResult.message
            });
            return true;
          }

          const currentPassword = String(body?.currentPassword || body?.oldPassword || '').trim();
          const newPassword = String(body?.newPassword || '').trim();
          const newPin = body?.newPin ? String(body?.newPin).trim() : null;

          const targetUsername =
            decoded.username ||
            (targetStoreCode === 'CS01'
              ? 'admin_cs01'
              : targetStoreCode === 'CS02'
                ? 'admin_cs02'
                : (process.env[`TENANT_${targetStoreCode}_ADMIN_USER`] || `admin_${targetStoreCode.toLowerCase()}`));

          const updateResult = updateStoreAdminPassword(
            targetStoreCode,
            targetUsername,
            currentPassword,
            newPassword,
            newPin,
            targetStore
          );

          if (!updateResult.ok) {
            sendError(response, 400, updateResult.error, updateResult.message);
            return true;
          }

          const verifiedAdmin = {
            id: `${targetStoreCode.toLowerCase()}-admin`,
            username: targetUsername,
            code: targetUsername,
            name: `Quản trị viên (${getTenantName(targetStoreCode)})`,
            role: 'admin',
            storeCode: targetStoreCode
          };
          const freshToken = generateAuthToken(verifiedAdmin, targetStoreCode, targetStore);

          sendJson(response, 200, {
            ok: true,
            message: updateResult.message,
            token: freshToken,
            user: verifiedAdmin
          });
          return true;
        }

        // Endpoint: Logout Other Devices (Authenticated — revokes all prior JWTs via persisted tokenVersion bump)
        if (
          request.method === 'POST' &&
          (pathname === '/api/auth/logout-other-devices' || pathname === '/api/auth/logout-other-devices/')
        ) {
          const authHeader = request.headers['authorization'] || '';
          const preDecoded = verifyAuthToken(authHeader);
          if (!preDecoded) {
            sendError(response, 401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập để đăng xuất các thiết bị khác.');
            return true;
          }
          if (requestedTenant && normalizeTenantCode(requestedTenant) !== preDecoded.storeCode) {
            sendError(
              response,
              403,
              'FORBIDDEN_CROSS_STORE',
              `Tài khoản (${preDecoded.username}) thuộc ${preDecoded.storeCode}, không có quyền thao tác trên cơ sở ${normalizeTenantCode(requestedTenant)}.`
            );
            return true;
          }
          const userStore = preDecoded.storeCode || tenantCode;
          const targetStore = userStore === 'ADMIN'
            ? (providedStore?.tenantCode === 'ADMIN' ? providedStore : await getStoreForTenant('ADMIN'))
            : (providedStore || (userStore === tenantCode ? activeStore : await getStoreForTenant(userStore)));
          const decoded = verifyAuthToken(authHeader, targetStore);
          if (!decoded) {
            sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.');
            return true;
          }
          const userKey = decoded.username || decoded.code;
          bumpTokenVersion(userStore, userKey, targetStore);
          const freshToken = generateAuthToken(
            {
              id: decoded.sub,
              code: decoded.code,
              username: decoded.username,
              name: decoded.name,
              role: decoded.role,
              storeCode: userStore
            },
            userStore,
            targetStore
          );
          sendJson(response, 200, {
            ok: true,
            token: freshToken,
            message: 'Đã đăng xuất khỏi các thiết bị khác thành công.'
          });
          return true;
        }

        // Public health endpoints
        if (request.method === 'GET' && (pathname === '/api' || pathname === '/api/health')) {
          sendJson(response, 200, { ok: true, service: 'pos-core-api', timestamp: new Date().toISOString() });
          return true;
        }

        // -----------------------------------------------------------------
        // Authentication & Multi-Store Tenant Isolation Guard
        // -----------------------------------------------------------------
        const authHeader = request.headers['authorization'] || (isDownloadRoute ? (url.searchParams.get('token') || '') : '');
        let authUser = null;

        if (authHeader) {
          authUser = verifyAuthToken(authHeader);
          if (!authUser) {
            sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.');
            return true;
          }

          // Strict Cross-Store Prevention: A token for CS01 CANNOT access CS02
          // System Owner (ADMIN) has broadcast & admin rights, but is strictly decoupled from facility data (CS01, CS02)
          if (authUser.storeCode !== tenantCode) {
            const isNotificationRoute =
              (authUser.role === 'owner' || authUser.code === 'owner') &&
              (pathname.startsWith('/api/notifications') || pathname === '/api/auth/me');

            if (!isNotificationRoute) {
              sendError(
                response,
                403,
                'FORBIDDEN_CROSS_STORE',
                `Tài khoản (${authUser.username}) thuộc ${authUser.storeCode}, không có quyền truy cập dữ liệu của cơ sở ${tenantCode}.`
              );
              return true;
            }
            const adminStore = tenantCode === 'ADMIN'
              ? activeStore
              : (providedStore?.tenantCode === 'ADMIN' ? providedStore : await getStoreForTenant('ADMIN'));
            authUser = verifyAuthToken(authHeader, adminStore);
            if (!authUser) {
              sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại.');
              return true;
            }
          } else {
            // Re-verify token against persisted store tokenVersion so revocations survive server restarts
            authUser = verifyAuthToken(authHeader, activeStore);
            if (!authUser) {
              sendError(response, 401, 'INVALID_TOKEN', 'Phiên làm việc đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại.');
              return true;
            }
          }
        } else if (authEnforced) {
          sendError(response, 401, 'UNAUTHORIZED', 'Yêu cầu token xác thực để truy cập dữ liệu.');
          return true;
        }

        request.authUser = authUser;

        // -----------------------------------------------------------------
        // RBAC Enforcement (International Retail Separation of Duties)
        // 2 Roles: 'admin' (Quản trị viên) and 'cashier' (Thu ngân)
        // -----------------------------------------------------------------
        // 1. Strictly Admin-Only Endpoints: Must have authenticated admin token
        const isCriticalAdminEndpoint =
          pathname === '/api/backup' ||
          pathname === '/api/restore' ||
          pathname === '/api/pos/cloud-reload';

        const isAdminOnlyEndpoint =
          isCriticalAdminEndpoint ||
          pathname.startsWith('/api/reports') ||
          pathname.startsWith('/api/pos/debt-reports') ||
          pathname.startsWith('/api/cashbook') ||
          pathname.startsWith('/api/staff') ||
          pathname.startsWith('/api/purchases/') ||
          pathname === '/api/purchases' ||
          pathname.startsWith('/api/purchase-documents') ||
          pathname.startsWith('/api/purchase-returns') ||
          pathname.startsWith('/api/orders/purchases') ||
          pathname.startsWith('/api/orders/purchase-returns') ||
          pathname.startsWith('/api/export/table/') ||
          pathname.startsWith('/api/export/purchases/') ||
          pathname.startsWith('/api/import/') ||
          pathname.startsWith('/api/inventory/checks') ||
          pathname === '/api/inventory/snapshots' ||
          pathname === '/api/inventory/valuation' ||
          pathname === '/api/inventory/movements' ||
          pathname.startsWith('/api/inventory/card/') ||
          (pathname.startsWith('/api/inventory/warehouses') && request.method !== 'GET') ||
          pathname.startsWith('/api/suppliers') ||
          (pathname.startsWith('/api/pos/products') && request.method !== 'GET') ||
          (request.method === 'POST' && pathname.startsWith('/api/pos/documents/') && pathname.endsWith('/revise')) ||
          ((request.method === 'PUT' || request.method === 'DELETE') && pathname.startsWith('/api/customers/') && pathname.includes('/payments/')) ||
          (request.method === 'POST' && (pathname.startsWith('/api/pos/customers/') || pathname.startsWith('/api/customers/')) && (pathname.endsWith('/deactivate') || pathname.endsWith('/activate'))) ||
          ((request.method === 'PUT' || request.method === 'POST') && pathname.startsWith('/api/print-templates/')) ||
          (request.method === 'POST' && pathname.startsWith('/api/print-templates-reset/')) ||
          (request.method === 'DELETE' && (pathname.startsWith('/api/pos/customers/') || (pathname.startsWith('/api/customers/') && !pathname.includes('/payments/'))));

        if (isAdminOnlyEndpoint && ((authUser && authUser.role !== 'admin') || authEnforced || isCriticalAdminEndpoint)) {
          if (!authUser) {
            sendError(response, 401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập tài khoản Quản trị viên để thực hiện thao tác này.');
            return true;
          }
          if (authUser.role !== 'admin') {
            sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền thực hiện thao tác quản trị này.');
            return true;
          }
        }

        // 2. Additional Cashier Restrictions
        if (authUser && authUser.role === 'cashier') {
          // Hủy hóa đơn đã hoàn thành: Thu ngân chỉ được hủy bản nháp (draft), KHÔNG được hủy hóa đơn đã hoàn tất
          if (request.method === 'POST' && pathname.endsWith('/cancel') && pathname.startsWith('/api/pos/documents/')) {
            const docId = pathname.replace('/api/pos/documents/', '').replace(/\/cancel$/, '');
            const existingDoc = typeof store.getById === 'function' ? store.getById(docId) : (typeof store.getDocument === 'function' ? store.getDocument(docId) : null);
            if (existingDoc && existingDoc.status !== 'draft') {
              sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền hủy hóa đơn đã hoàn thành theo chuẩn phân quyền bán lẻ.');
              return true;
            }
          }
        }

        if (store.isRestoring && pathname !== '/api/restore' && pathname !== '/api/health') {
          sendError(response, 503, 'SYSTEM_MAINTENANCE', 'Hệ thống đang trong quá trình khôi phục dữ liệu. Vui lòng thử lại sau.');
          return true;
        }

        // -----------------------------------------------------------------
        // HTTP ETag & Conditional GET (304 Not Modified)
        // Feature flag: ENABLE_HTTP_ETAG !== 'false'
        // Evaluated AFTER Auth & RBAC checks to guarantee security isolation.
        // Returns 304 early before heavy route calculations (e.g. reports).
        // -----------------------------------------------------------------
        const enableEtag = process.env.ENABLE_HTTP_ETAG !== 'false';
        const isCacheable = enableEtag && (request.method === 'GET' || request.method === 'HEAD') && isEtagCacheableEndpoint(pathname);

        if (isCacheable) {
          const currentEtag = generateResourceEtag({
            tenantCode,
            role: authUser?.role,
            userId: authUser?.id || authUser?.username,
            pathname,
            searchParams: url.searchParams,
            savedAt: activeStore?.savedAt,
            revision: activeStore?.revision
          });

          response._etagInfo = { isCacheable: true, currentEtag };

          const ifNoneMatch = request.headers['if-none-match'];
          if (ifNoneMatch && matchEtag(ifNoneMatch, currentEtag)) {
            response.statusCode = 304;
            response.setHeader('ETag', currentEtag);
            response.setHeader('Cache-Control', 'private, no-cache');
            response.setHeader('Vary', 'Accept-Encoding, X-Store-Code, Authorization');
            httpStatusCounters.record(pathname, 304);
            response.end();
            return true;
          }
        }

    if (request.method === 'GET' && pathname === '/api/pos/cloud-status') {
      const health = checkTenantStorageHealth(tenantCode);
      const isCashier = authUser && authUser.role === 'cashier';
      const dashboard = (!isCashier && store.getDashboardReport) ? store.getDashboardReport() : { revenue: 0, invoiceCount: 0 };
      const products = store.getProducts ? store.getProducts() : [];
      const customers = store.getCustomers ? store.getCustomers() : [];
      const invoiceCount = isCashier ? 0 : (store.documents ? store.documents.size : dashboard.invoiceCount);
      const revenue = isCashier ? 0 : (dashboard.revenue || 0);

      sendJson(response, 200, {
        ok: true,
        connected: health.connected,
        tenantCode,
        tenantName: TENANT_CONFIGS[tenantCode]?.name || tenantCode,
        ...(isCashier ? {} : { storagePath: health.storagePath }),
        region: 'Localhost SQLite (WAL)',
        latencyMs: health.latencyMs,
        savedAt: health.savedAt || store.savedAt || null,
        stats: {
          productCount: products.length,
          customerCount: customers.length,
          invoiceCount,
          revenue
        }
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/pos/cloud-reload') {
      await reloadTenantFromStorage(tenantCode);
      sendJson(response, 200, { ok: true, message: `Đã nạp lại dữ liệu từ cơ sở dữ liệu cục bộ cho ${tenantCode}` });
      return true;
    }

    // -----------------------------------------------------------------
    // Multi-Tenant Print Templates API (Strictly Tenant-Scoped)
    // -----------------------------------------------------------------
    if (request.method === 'GET' && pathname === '/api/print-templates') {
      const customTemplates = store.settings?.printTemplates || {};
      sendJson(response, 200, {
        ok: true,
        storeCode: tenantCode,
        templates: customTemplates
      });
      return true;
    }

    if ((request.method === 'PUT' || request.method === 'POST') && pathname.startsWith('/api/print-templates/')) {
      if (authUser && authUser.role === 'cashier') {
        sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền tùy chỉnh mẫu in.');
        return true;
      }
      const kind = decodeURIComponent(pathname.replace('/api/print-templates/', '').trim());
      const validKinds = ['sales', 'return', 'receipt', 'quote', 'history', 'debtStatement', 'debtSummary'];
      if (!validKinds.includes(kind)) {
        sendError(response, 400, 'INVALID_DOCUMENT_KIND', `Loại chứng từ in "${kind}" không hợp lệ.`);
        return true;
      }

      const body = await readJsonBody(request);
      if (!body || !body.template || typeof body.template !== 'object') {
        sendError(response, 400, 'INVALID_TEMPLATE_PAYLOAD', 'Dữ liệu mẫu in không hợp lệ.');
        return true;
      }

      if (!store.settings) store.settings = { allowNegativeStock: true, requirePinForPos: true };
      if (!store.settings.printTemplates) store.settings.printTemplates = {};
      if (!body.template.page) {
        const isReport = kind === 'debtStatement' || kind === 'debtSummary';
        body.template.page = {
          paperSize: isReport ? 'A4' : 'A5',
          orientation: isReport ? 'landscape' : 'portrait',
          marginTopMm: isReport ? 10 : 4,
          marginBottomMm: isReport ? 10 : 4,
          marginLeftMm: isReport ? 10 : 6,
          marginRightMm: isReport ? 10 : 6
        };
      }
      store.settings.printTemplates[kind] = body.template;
      if (typeof store.persist === 'function') {
        store.persist();
      }

      sendJson(response, 200, {
        ok: true,
        storeCode: tenantCode,
        kind,
        message: `Mẫu in "${kind}" của ${tenantCode} đã được lưu thành công trên hệ thống.`
      });
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-templates-reset/')) {
      if (authUser && authUser.role === 'cashier') {
        sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền khôi phục mẫu in.');
        return true;
      }
      const kind = decodeURIComponent(pathname.replace('/api/print-templates-reset/', '').trim());
      if (store.settings?.printTemplates?.[kind]) {
        delete store.settings.printTemplates[kind];
        if (typeof store.persist === 'function') {
          store.persist();
        }
      }

      sendJson(response, 200, {
        ok: true,
        storeCode: tenantCode,
        kind,
        message: `Mẫu in "${kind}" của ${tenantCode} đã được khôi phục về mặc định.`
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/reports/dashboard') {
      sendJson(response, 200, store.getDashboardReport());
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/reports/summary') {
      sendJson(response, 200, store.getReportSummary());
      return true;
    }

    // --- NOTIFICATION APIS FOR MULTI-STORE BROADCAST ---
    if (request.method === 'GET' && (pathname === '/api/notifications' || pathname === '/api/notifications/')) {
      const tenantCode = store.tenantCode || 'CS01';
      const items = store.getNotifications({ storeCode: tenantCode });
      const unreadCount = items.filter((n) => !Array.isArray(n.read_by) || !n.read_by.includes(tenantCode)).length;
      const unacknowledgedUrgent = items.filter(
        (n) => n.priority === 'urgent' && (!Array.isArray(n.acknowledged_stores) || !n.acknowledged_stores.includes(tenantCode))
      );
      sendJson(response, 200, {
        ok: true,
        notifications: items,
        unreadCount,
        unacknowledgedUrgent
      });
      return true;
    }

    if (request.method === 'POST' && (pathname === '/api/notifications' || pathname === '/api/notifications/')) {
      const authHeader = request.headers['authorization'] || '';
      const verifiedUser = request.authUser ?? verifyAuthToken(authHeader, store);

      // Strict Retail Rule: 2 facilities are forbidden from broadcasting notifications
      // Only 'owner' (Ban Quản Trị Hệ Thống) with 'notification:broadcast' can broadcast
      if (!verifiedUser || (verifiedUser.role !== 'owner' && !hasPermission(verifiedUser.role, 'notification:broadcast'))) {
        sendError(
          response,
          403,
          'FORBIDDEN',
          'Cơ sở không có quyền phát thông báo. Chỉ Ban Quản Trị Hệ Thống mới có quyền phát tin cho các cơ sở.'
        );
        return true;
      }

      const body = await readJsonBody(request);
      if (!body?.title || !body?.content) {
        sendError(response, 400, 'INVALID_PAYLOAD', 'Tiêu đề và nội dung thông báo không được để trống.');
        return true;
      }
      const facilityCodes = listFacilityCodes();
      const allowedTargets = new Set(['all', ...facilityCodes]);
      const requestedTarget = typeof body.target_store === 'string' ? body.target_store.trim() : 'all';
      const targetStore = allowedTargets.has(requestedTarget)
        ? requestedTarget
        : allowedTargets.has(requestedTarget.toUpperCase())
          ? requestedTarget.toUpperCase()
          : 'all';

      // Ensure sender name NEVER defaults to a single branch/store facility
      let resolvedSenderName = body.sender_name?.trim();
      if (
        !resolvedSenderName ||
        resolvedSenderName.includes('(Chi nhánh Trung tâm)') ||
        resolvedSenderName.includes('(Chi nhánh Thủ Đức)') ||
        resolvedSenderName === 'Quản trị viên'
      ) {
        resolvedSenderName =
          verifiedUser?.name &&
          !verifiedUser.name.includes('(Chi nhánh Trung tâm)') &&
          !verifiedUser.name.includes('(Chi nhánh Thủ Đức)')
            ? verifiedUser.name
            : 'Ban Quản Trị Hệ Thống';
      }

      const notifData = {
        title: body.title,
        content: body.content,
        priority: ['normal', 'important', 'urgent'].includes(body.priority) ? body.priority : 'normal',
        target_store: targetStore,
        sender_name: resolvedSenderName,
        sender_role: verifiedUser?.role || 'owner',
        expires_at: body.expires_at || null
      };

      let createdNotif = null;
      if (targetStore === 'all') {
        let sharedId = null;
        const createdByCode = new Map();
        for (const code of facilityCodes) {
          const targetFacilityStore = await getStoreForTenant(code);
          const payload = sharedId ? { ...notifData, id: sharedId } : notifData;
          const added = targetFacilityStore.addNotification(payload);
          if (!sharedId && added?.id) {
            sharedId = added.id;
          }
          createdByCode.set(code, added);
        }
        const adminStore = await getStoreForTenant('ADMIN');
        const notifAdmin = adminStore.addNotification(sharedId ? { ...notifData, id: sharedId } : notifData);
        createdByCode.set('ADMIN', notifAdmin);
        createdNotif = createdByCode.get(store.tenantCode) || notifAdmin || createdByCode.values().next().value;
      } else if (facilityCodes.includes(targetStore)) {
        const targetFacilityStore = await getStoreForTenant(targetStore);
        createdNotif = targetFacilityStore.addNotification(notifData);
        const adminStore = await getStoreForTenant('ADMIN');
        adminStore.addNotification({ ...notifData, id: createdNotif.id });
      } else {
        createdNotif = store.addNotification(notifData);
      }

      sendJson(response, 201, {
        ok: true,
        notification: createdNotif,
        message: 'Thông báo đã được phát thành công.'
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/notifications/read-all') {
      const tenantCode = store.tenantCode || 'CS01';
      store.markAllNotificationsRead(tenantCode);
      sendJson(response, 200, {
        ok: true,
        message: 'Đã đánh dấu tất cả thông báo là đã đọc.'
      });
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/notifications/') && pathname.endsWith('/acknowledge')) {
      const parts = pathname.split('/');
      const notifId = parts[3];
      const tenantCode = store.tenantCode || 'CS01';
      const updated = store.acknowledgeNotification(notifId, tenantCode);
      if (!updated) {
        sendError(response, 404, 'NOT_FOUND', 'Không tìm thấy thông báo cần xác nhận.');
        return true;
      }
      sendJson(response, 200, {
        ok: true,
        notification: updated,
        message: 'Đã xác nhận nhận thông tin thông báo.'
      });
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/notifications/') && pathname.endsWith('/read')) {
      const parts = pathname.split('/');
      const notifId = parts[3];
      const tenantCode = store.tenantCode || 'CS01';
      const updated = store.markNotificationRead(notifId, tenantCode);
      sendJson(response, 200, {
        ok: true,
        notification: updated
      });
      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/notifications/')) {
      const authHeader = request.headers['authorization'] || '';
      const verifiedUser = request.authUser ?? verifyAuthToken(authHeader, store);

      // Strict Retail Rule: 2 facilities cannot recall/delete system announcements
      if (!verifiedUser || (verifiedUser.role !== 'owner' && !hasPermission(verifiedUser.role, 'notification:delete'))) {
        sendError(
          response,
          403,
          'FORBIDDEN',
          'Cơ sở không có quyền thu hồi thông báo. Chỉ Ban Quản Trị Hệ Thống mới có quyền thực hiện.'
        );
        return true;
      }

      const parts = pathname.split('/');
      const notifId = parts[3];
      let ok = store && typeof store.deleteNotification === 'function' ? store.deleteNotification(notifId) : false;
      try {
        for (const code of [...listFacilityCodes(), 'ADMIN']) {
          const tenantStore = await getStoreForTenant(code);
          const deleted = tenantStore?.deleteNotification?.(notifId) ?? false;
          ok = ok || deleted;
        }
      } catch {
        // Fallback gracefully if multi-tenant resolution fails
      }
      sendJson(response, 200, {
        ok,
        message: ok ? 'Đã thu hồi thông báo.' : 'Không tìm thấy thông báo.'
      });
      return true;
    }
    // --- END NOTIFICATION APIS ---

    if (request.method === 'GET' && pathname === '/api/cashbook/entries') {
      sendJson(response, 200, {
        items: store.getCashbookEntries()
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/cashbook/entries') {
      const body = await readJsonBody(request);
      try {
        const entry = store.createCashbookEntry({
          type: body.type,
          amount: body.amount,
          category: body.category,
          partnerId: body.partnerId,
          partnerName: body.partnerName,
          paymentMethod: body.paymentMethod,
          note: body.note
        });

        sendJson(response, 201, entry);
      } catch (error) {
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_INVALID') {
          sendError(response, 400, 'CASHBOOK_ENTRY_INVALID', 'Cashbook entry type or amount is invalid.', error.details);
          return true;
        }

        sendError(response, 400, 'CASHBOOK_ENTRY_CREATE_FAILED', 'Failed to create cashbook entry.');
      }

      return true;
    }

    if (request.method === 'PUT' && pathname.startsWith('/api/cashbook/entries/')) {
      const entryId = decodePathId(pathname, '/api/cashbook/entries/');
      const body = await readJsonBody(request);
      try {
        const updated = store.updateCashbookEntry(entryId, body);
        sendJson(response, 200, updated);
      } catch (error) {
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_NOT_FOUND') {
          sendError(response, 404, 'CASHBOOK_ENTRY_NOT_FOUND', 'Cashbook entry not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_NOT_MANUAL') {
          sendError(response, 400, 'CASHBOOK_ENTRY_NOT_MANUAL', 'Only manual cashbook entries can be modified directly.');
          return true;
        }
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_INVALID') {
          sendError(response, 400, 'CASHBOOK_ENTRY_INVALID', 'Cashbook entry amount is invalid.', error.details);
          return true;
        }
        sendError(response, 400, 'CASHBOOK_ENTRY_UPDATE_FAILED', 'Failed to update cashbook entry.');
      }
      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/cashbook/entries/')) {
      const entryId = decodePathId(pathname, '/api/cashbook/entries/');
      try {
        const result = store.deleteCashbookEntry(entryId);
        sendJson(response, 200, result);
      } catch (error) {
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_NOT_FOUND') {
          sendError(response, 404, 'CASHBOOK_ENTRY_NOT_FOUND', 'Cashbook entry not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'CASHBOOK_ENTRY_NOT_MANUAL') {
          sendError(response, 400, 'CASHBOOK_ENTRY_NOT_MANUAL', 'Only manual cashbook entries can be deleted directly.');
          return true;
        }
        sendError(response, 400, 'CASHBOOK_ENTRY_DELETE_FAILED', 'Failed to delete cashbook entry.');
      }
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/export/table/')) {
      const kind = decodePathId(pathname, '/api/export/table/');
      sendCsv(response, `${kind || 'export'}.csv`, getExportRows(store, kind));
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/products/preview') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      sendJson(response, 200, buildProductImportPreview(store, rows));
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/products/commit') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const preview = buildProductImportPreview(store, rows);

      if (!preview.ok) {
        sendError(response, 400, 'PRODUCT_IMPORT_INVALID', 'Product import has validation errors.', preview.errors);
        return true;
      }

      const created = preview.items.map((row) => store.createProduct(row));
      sendJson(response, 201, {
        items: created
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/customers/preview') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      sendJson(response, 200, buildCustomerImportPreview(store, rows));
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/customers/commit') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const preview = buildCustomerImportPreview(store, rows);

      if (!preview.ok) {
        sendError(response, 400, 'CUSTOMER_IMPORT_INVALID', 'Customer import has validation errors.', preview.errors);
        return true;
      }

      const created = preview.items.map((row) => store.createCustomer(row));
      sendJson(response, 201, {
        items: created
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/suppliers/preview') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      sendJson(response, 200, buildSupplierImportPreview(store, rows));
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/import/suppliers/commit') {
      const body = await readJsonBody(request);
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const preview = buildSupplierImportPreview(store, rows);

      if (!preview.ok) {
        sendError(response, 400, 'SUPPLIER_IMPORT_INVALID', 'Supplier import has validation errors.', preview.errors);
        return true;
      }

      const created = preview.items.map((row) => store.createSupplier(row));
      sendJson(response, 201, {
        items: created
      });
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/export/pos-documents/')) {
      const id = decodePathId(pathname, '/api/export/pos-documents/');
      const document = store.getPosDocumentById(id);

      if (!document) {
        sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
        return true;
      }

      sendExcelTemplate(
        response,
        `${document.code ?? document.id}.xlsx`,
        document,
        document.kind === 'return' ? 'phieutrahang.xlsx' : 'phieugiaohang.xlsx',
        'standard'
      );
      return true;
    }

    if ((request.method === 'POST' || request.method === 'GET') && pathname.startsWith('/api/print/pos-documents/')) {
      const id = decodePathId(pathname, '/api/print/pos-documents/');
      await sendPosPrintWorkbook(response, store, workbookServices, id, request);
      return true;
    }

    if ((request.method === 'POST' || request.method === 'GET') && pathname.startsWith('/api/print/payment-receipts/')) {
      const id = decodePathId(pathname, '/api/print/payment-receipts/');
      await sendPaymentReceiptPrintWorkbook(response, store, workbookServices, id, request);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-preview/pos-documents/')) {
      const id = decodePathId(pathname, '/api/print-preview/pos-documents/');
      await handlePosDocumentPreviewRequest(response, store, workbookServices, id, request);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-preview/payment-receipts/')) {
      const id = decodePathId(pathname, '/api/print-preview/payment-receipts/');
      await handlePaymentReceiptPreviewRequest(response, store, workbookServices, id);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-preview/') && pathname.endsWith('/print')) {
      const rawId = pathname.replace('/api/print-preview/', '').replace(/\/print$/, '');
      const isCustomerHistory = rawId.startsWith('customer-history/');
      const previewId = decodeURIComponent(isCustomerHistory ? rawId.replace('customer-history/', '') : rawId);
      await handleGenericPreviewPrint(response, workbookServices, previewId, isCustomerHistory);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-preview/') && pathname.endsWith('/cancel')) {
      const rawId = pathname.replace('/api/print-preview/', '').replace(/\/cancel$/, '');
      const isCustomerHistory = rawId.startsWith('customer-history/');
      const previewId = decodeURIComponent(isCustomerHistory ? rawId.replace('customer-history/', '') : rawId);
      await handleGenericPreviewCancel(response, workbookServices, previewId, isCustomerHistory);
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/print-preview/') && pathname.endsWith('/file')) {
      const rawId = pathname.replace('/api/print-preview/', '').replace(/\/file$/, '');
      const isCustomerHistory = rawId.startsWith('customer-history/');
      const previewId = decodeURIComponent(isCustomerHistory ? rawId.replace('customer-history/', '') : rawId);
      await handleGenericPreviewFile(response, workbookServices, previewId, isCustomerHistory);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-engine/customer-history/')) {
      const id = decodeURIComponent(pathname.replace('/api/print-engine/customer-history/', ''));
      await handleCustomerHistoryInstantPrintDataRequest(response, store, id, request);
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/print-engine/payment-receipts/')) {
      const id = decodePathId(pathname, '/api/print-engine/payment-receipts/');
      const receipt = typeof store.getPaymentReceiptPrintDetail === 'function' ? store.getPaymentReceiptPrintDetail(id) : null;
      if (!receipt) {
        sendError(response, 404, 'RECEIPT_NOT_FOUND', 'Payment receipt was not found.');
        return true;
      }
      sendJson(response, 200, { ok: true, receipt });
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print-preview/customer-history/')) {
      const id = decodeURIComponent(pathname.replace('/api/print-preview/customer-history/', ''));
      await handleCustomerHistoryPreviewRequest(response, store, workbookServices, id, request);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/print/customer-history')) {
      const id = decodeURIComponent(pathname.replace('/api/print/customer-history', '').replace(/^\//, ''));
      await sendCustomerHistoryPrintWorkbook(response, store, workbookServices, id, request);
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/debt-reports/summary') {
      const fromDate = url.searchParams.get('fromDate') || '';
      const toDate = url.searchParams.get('toDate') || '';
      const customerId = url.searchParams.get('customerId') || undefined;
      const report = store.getCustomerDebtSummaryReport({ fromDate, toDate, customerId });
      sendJson(response, 200, report);
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/debt-reports/statement') {
      const customerId = url.searchParams.get('customerId') || '';
      const fromDate = url.searchParams.get('fromDate') || '';
      const toDate = url.searchParams.get('toDate') || '';
      if (!customerId) {
        sendError(response, 400, 'CUSTOMER_ID_REQUIRED', 'Customer ID is required.');
        return true;
      }
      const statement = store.getCustomerDebtStatement({ customerId, fromDate, toDate });
      if (!statement) {
        sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
        return true;
      }
      sendJson(response, 200, statement);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/print-preview/debt-statement') {
      sendLegacyPrintGone(response);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/print-preview/debt-summary') {
      sendLegacyPrintGone(response);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/print/debt-statement') {
      sendLegacyPrintGone(response);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/print/debt-summary') {
      sendLegacyPrintGone(response);
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/export/purchases/')) {
      const id = pathname.replace('/api/export/purchases/', '');
      const document = store.getPurchaseDocumentById(id);

      if (!document) {
        sendError(response, 404, 'PURCHASE_DOCUMENT_NOT_FOUND', 'Purchase document was not found.');
        return true;
      }

      sendExcelTemplate(response, `${document.code ?? document.id}.xlsx`, document, 'lichsu.xlsx', 'standard');
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/bootstrap') {
      if (tenantCode === 'ADMIN' || authUser?.role === 'owner' || authUser?.code === 'owner') {
        sendError(response, 403, 'FORBIDDEN_CROSS_STORE', 'Tài khoản Ban Quản Trị Hệ Thống không truy cập dữ liệu cơ sở.');
        return true;
      }

      const tier = url.searchParams.get('tier') || '1';
      const isCashier = authUser && authUser.role === 'cashier';

      if (tier === '1') {
        const docs = typeof store.listDocumentDetails === 'function'
          ? store.listDocumentDetails({})
          : store.list().map((item) => store.getPosDocumentById(item.id) || store.getById(item.id)).filter(Boolean);
        const products = store.getProducts();
        const customers = store.getCustomers();
        const staffList = isCashier ? [] : store.listStaff().map(sanitizeStaffRecord);
        const templates = store.settings?.printTemplates || {};

        sendJson(response, 200, {
          ok: true,
          tier: '1',
          storeCode: tenantCode,
          documents: isCashier ? docs.map(stripSensitiveDocumentFieldsForCashier) : docs,
          customers,
          products: isCashier ? products.map(stripSensitiveProductFieldsForCashier) : products,
          staff: staffList,
          templates
        });
        return true;
      }

      if (tier === '2') {
        const returnInvoices = store.getReturnableInvoices();
        const warehouses = store.listWarehouses();
        const rawOrders = store.listBusinessOrders();
        const businessOrders = isCashier ? rawOrders.map(stripSensitiveDocumentFieldsForCashier) : rawOrders;

        const payload = {
          ok: true,
          tier: '2',
          storeCode: tenantCode,
          returnInvoices,
          warehouses,
          businessOrders
        };

        if (!isCashier) {
          payload.suppliers = store.getSuppliers();
          payload.inventoryChecks = store.listInventoryChecks();
          payload.purchaseReturns = store.getPurchaseReturnOrders();
          payload.purchaseDocuments = store.listPurchaseDocuments();
          payload.cashbookEntries = store.getCashbookEntries();
          payload.dashboardSummary = store.getDashboardReport();
          payload.reportSummary = store.getReportSummary();
        }

        sendJson(response, 200, payload);
        return true;
      }

      sendError(response, 400, 'INVALID_BOOTSTRAP_TIER', 'Tham số tier không hợp lệ.');
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/documents') {
      const includeDetails = url.searchParams.get('details') === 'true' || url.searchParams.get('include') === 'details';
      const limitParam = parseInt(url.searchParams.get('limit') || '', 10);
      const limit = Number.isInteger(limitParam) && limitParam > 0 ? limitParam : null;
      const isCashier = authUser && authUser.role === 'cashier';

      if (includeDetails) {
        if (typeof store.listDocumentDetails === 'function') {
          const docs = store.listDocumentDetails({ limit });
          sendJson(response, 200, {
            items: isCashier ? docs.map(stripSensitiveDocumentFieldsForCashier) : docs
          });
          return true;
        }
        let summaries = store.list();
        if (limit) {
          summaries = summaries.slice(0, limit);
        }
        const details = summaries
          .map((item) => store.getPosDocumentById(item.id) || store.getById(item.id))
          .filter(Boolean);
        sendJson(response, 200, {
          items: isCashier ? details.map(stripSensitiveDocumentFieldsForCashier) : details
        });
        return true;
      }

      let items = store.list();
      if (limit) {
        items = items.slice(0, limit);
      }
      sendJson(response, 200, {
        items
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/products') {
      const isCashier = authUser && authUser.role === 'cashier';
      const products = store.getProducts();
      sendJson(response, 200, {
        items: isCashier ? products.map(stripSensitiveProductFieldsForCashier) : products
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/pos/products') {
      const body = await readJsonBody(request);
      try {
        const product = store.createProduct(body);
        sendJson(response, 201, product);
      } catch (error) {
        if (error instanceof Error && error.message === 'PRODUCT_CODE_DUPLICATED') {
          sendError(response, 409, 'PRODUCT_CODE_DUPLICATED', 'Product code already exists.');
          return true;
        }
        if (error instanceof Error && error.message === 'PRODUCT_BARCODE_DUPLICATED') {
          sendError(response, 409, 'PRODUCT_BARCODE_DUPLICATED', 'Product barcode already exists.');
          return true;
        }

        sendError(response, 400, 'PRODUCT_CREATE_FAILED', 'Failed to create product.');
      }
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/pos/products/')) {
      const id = pathname.replace('/api/pos/products/', '');
      const body = await readJsonBody(request);

      try {
        const product = store.updateProduct(id, body);
        sendJson(response, 200, product);
      } catch (error) {
        if (error instanceof Error && error.message === 'PRODUCT_NOT_FOUND') {
          sendError(response, 404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'PRODUCT_CODE_DUPLICATED') {
          sendError(response, 409, 'PRODUCT_CODE_DUPLICATED', 'Product code already exists.');
          return true;
        }
        if (error instanceof Error && error.message === 'PRODUCT_BARCODE_DUPLICATED') {
          sendError(response, 409, 'PRODUCT_BARCODE_DUPLICATED', 'Product barcode already exists.');
          return true;
        }
        if (error instanceof Error && error.message === 'PRODUCT_STOCK_IMMUTABLE') {
          sendError(response, 409, 'PRODUCT_STOCK_IMMUTABLE', 'Tồn kho không thể sửa trong hồ sơ hàng hóa. Hãy dùng phiếu kiểm kho hoặc nghiệp vụ kho.', error.details);
          return true;
        }

        sendError(response, 400, 'PRODUCT_UPDATE_FAILED', 'Failed to update product.');
      }

      return true;
    }

    if (request.method === 'GET' && pathname === '/api/pos/customers') {
      sendJson(response, 200, {
        items: store.getCustomers()
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/pos/customers') {
      const body = await readJsonBody(request);
      try {
        const customer = store.createCustomer(body);
        sendJson(response, 201, customer);
      } catch (error) {
        if (error?.message === 'CUSTOMER_CODE_EXISTS') {
          sendJson(response, 409, {
            ok: false,
            error: 'CUSTOMER_CODE_EXISTS',
            message: 'Mã khách hàng đã tồn tại trong hệ thống.',
            details: error.details
          });
        } else {
          sendError(
            response,
            400,
            'CUSTOMER_CREATE_FAILED',
            safeClientErrorMessage(error, 'Không thể tạo khách hàng mới.'),
            isProductionMode() ? undefined : error?.details
          );
        }
      }
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/pos/customers/')) {
      const id = pathname.replace('/api/pos/customers/', '');
      const body = await readJsonBody(request);
      if (authUser && authUser.role === 'cashier') {
        const existingCustomer = typeof store.findCustomerById === 'function' ? store.findCustomerById(id) : null;
        if (
          existingCustomer &&
          body &&
          'active' in body &&
          Boolean(body.active) !== (existingCustomer.active !== false)
        ) {
          sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền khóa hoặc mở khóa khách hàng.');
          return true;
        }
        if (body && typeof body === 'object') {
          delete body.active;
          delete body.debt;
          delete body.credit;
        }
      }
      try {
        const customer = store.updateCustomer(id, body);
        sendJson(response, 200, customer);
      } catch (error) {
        if (error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
        } else if (error.message === 'CUSTOMER_CODE_EXISTS') {
          sendError(response, 409, 'CUSTOMER_CODE_EXISTS', 'Mã khách hàng đã tồn tại trong hệ thống.', error.details);
        } else if (error.message === 'CUSTOMER_DEFAULT_IMMUTABLE') {
          sendError(response, 400, 'CUSTOMER_DEFAULT_IMMUTABLE', 'Khách hàng mặc định không thể ngừng hoạt động.', error.details);
        } else {
          sendError(response, 500, 'INTERNAL_ERROR', safeClientErrorMessage(error, 'Không thể cập nhật thông tin khách hàng.'));
        }
      }
      return true;
    }

    if (request.method === 'POST' && (pathname.startsWith('/api/pos/customers/') || pathname.startsWith('/api/customers/')) && pathname.endsWith('/deactivate')) {
      const rawId = pathname.startsWith('/api/pos/customers/')
        ? pathname.replace('/api/pos/customers/', '').replace('/deactivate', '')
        : pathname.replace('/api/customers/', '').replace('/deactivate', '');
      const id = decodeURIComponent(rawId.replace(/\/+$/, '').trim());
      try {
        const customer = store.deactivateCustomer(id);
        sendJson(response, 200, customer);
      } catch (error) {
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng.');
        } else if (error instanceof Error && error.message === 'CUSTOMER_DEFAULT_IMMUTABLE') {
          sendError(response, 400, 'CUSTOMER_DEFAULT_IMMUTABLE', 'Khách hàng mặc định không thể ngừng hoạt động.', error.details);
        } else {
          sendError(response, 500, 'INTERNAL_ERROR', safeClientErrorMessage(error, 'Lỗi khi ngừng hoạt động khách hàng.'));
        }
      }
      return true;
    }

    if (request.method === 'POST' && (pathname.startsWith('/api/pos/customers/') || pathname.startsWith('/api/customers/')) && pathname.endsWith('/activate')) {
      const rawId = pathname.startsWith('/api/pos/customers/')
        ? pathname.replace('/api/pos/customers/', '').replace('/activate', '')
        : pathname.replace('/api/customers/', '').replace('/activate', '');
      const id = decodeURIComponent(rawId.replace(/\/+$/, '').trim());
      try {
        const customer = store.activateCustomer(id);
        sendJson(response, 200, customer);
      } catch (error) {
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng.');
        } else {
          sendError(response, 500, 'INTERNAL_ERROR', safeClientErrorMessage(error, 'Lỗi khi kích hoạt khách hàng.'));
        }
      }
      return true;
    }

    if (request.method === 'DELETE' && (
      pathname.startsWith('/api/pos/customers/') ||
      (pathname.startsWith('/api/customers/') && !pathname.includes('/payments/') && !pathname.endsWith('/ledger') && !pathname.endsWith('/debt-summary') && !pathname.endsWith('/debt-ledger'))
    )) {
      const rawId = pathname.startsWith('/api/pos/customers/')
        ? pathname.replace('/api/pos/customers/', '')
        : pathname.replace('/api/customers/', '');
      const id = decodeURIComponent(rawId.replace(/\/+$/, '').trim());
      if (!id) {
        sendError(response, 400, 'CUSTOMER_ID_REQUIRED', 'Mã định danh khách hàng là bắt buộc.');
        return true;
      }
      try {
        const result = store.deleteCustomer(id);
        sendJson(response, 200, result);
      } catch (error) {
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng.');
          return true;
        }
        if (error instanceof Error && error.message === 'CUSTOMER_DEFAULT_IMMUTABLE') {
          sendError(response, 400, 'CUSTOMER_DEFAULT_IMMUTABLE', 'Khách hàng mặc định không thể xóa.', error.details);
          return true;
        }
        if (error instanceof Error && error.message === 'CUSTOMER_HAS_DEBT') {
          sendError(response, 400, 'CUSTOMER_HAS_DEBT', 'Khách hàng còn công nợ, không thể xóa.', error.details);
          return true;
        }
        if (error instanceof Error && error.message === 'CUSTOMER_HAS_DOCUMENTS') {
          sendError(response, 400, 'CUSTOMER_HAS_DOCUMENTS', 'Khách hàng đã có hóa đơn hoặc chứng từ phát sinh, không thể xóa.', error.details);
          return true;
        }
        sendError(response, 500, 'CUSTOMER_DELETE_FAILED', safeClientErrorMessage(error, 'Lỗi khi xóa khách hàng.'));
      }
      return true;
    }


    if (request.method === 'GET' && pathname === '/api/pos/returnable-invoices') {
      sendJson(response, 200, {
        items: store.getReturnableInvoices()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/suppliers') {
      sendJson(response, 200, {
        items: store.getSuppliers()
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/suppliers') {
      const body = await readJsonBody(request);
      try {
        sendJson(response, 201, store.createSupplier(body));
      } catch (error) {
        if (error instanceof Error && error.message === 'SUPPLIER_CODE_EXISTS') {
          sendError(response, 409, 'SUPPLIER_CODE_EXISTS', 'Mã nhà cung cấp đã tồn tại.', error.details);
        } else {
          sendError(response, 400, 'SUPPLIER_CREATE_FAILED', 'Không thể tạo nhà cung cấp.');
        }
      }
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/suppliers/')) {
      const id = pathname.replace('/api/suppliers/', '');
      const body = await readJsonBody(request);

      try {
        const supplier = store.updateSupplier(id, body);
        sendJson(response, 200, supplier);
      } catch (error) {
        if (error instanceof Error && error.message === 'SUPPLIER_NOT_FOUND') {
          sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'SUPPLIER_CODE_EXISTS') {
          sendError(response, 409, 'SUPPLIER_CODE_EXISTS', 'Mã nhà cung cấp đã tồn tại.', error.details);
          return true;
        }

        sendError(response, 400, 'SUPPLIER_UPDATE_FAILED', 'Failed to update supplier.');
      }

      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/suppliers/')) {
      const id = pathname.replace('/api/suppliers/', '');
      try {
        sendJson(response, 200, store.deleteSupplier(id));
      } catch (error) {
        if (error instanceof Error && error.message === 'SUPPLIER_HAS_OUTSTANDING_DEBT') {
          sendError(response, 400, 'SUPPLIER_HAS_OUTSTANDING_DEBT', 'Không thể xóa nhà cung cấp còn công nợ.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'SUPPLIER_HAS_TRANSACTIONS') {
          sendError(response, 400, 'SUPPLIER_HAS_TRANSACTIONS', 'Không thể xóa nhà cung cấp đã phát sinh giao dịch hoặc lịch sử công nợ. Vui lòng sử dụng tính năng Ngừng hoạt động.', error.details);
          return true;
        }

        sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
      }
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/suppliers/') && pathname.endsWith('/ledger')) {
      const supplierId = pathname.replace('/api/suppliers/', '').replace('/ledger', '');
      const ledger = store.getSupplierLedger(supplierId);

      if (!ledger) {
        sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
        return true;
      }

      sendJson(response, 200, ledger);
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/suppliers/') && pathname.endsWith('/payments')) {
      const supplierId = pathname.replace('/api/suppliers/', '').replace('/payments', '');
      const body = await readJsonBody(request);

      try {
        const ledger = store.createSupplierPayment({
          supplierId,
          amount: body.amount,
          paymentMethod: body.paymentMethod,
          note: body.note
        });
        sendJson(response, 201, ledger);
      } catch (error) {
        if (error instanceof Error && error.message === 'SUPPLIER_NOT_FOUND') {
          sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'PAYMENT_AMOUNT_INVALID') {
          sendError(response, 400, 'PAYMENT_AMOUNT_INVALID', 'Số tiền chi vượt công nợ nhà cung cấp hoặc không hợp lệ.', error.details);
          return true;
        }

        sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
      }
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/staff') {
      sendJson(response, 200, {
        items: store.listStaff().map(sanitizeStaffRecord)
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/staff') {
      const body = await readJsonBody(request);
      sendJson(response, 201, sanitizeStaffRecord(store.createStaff(body)));
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/staff/')) {
      const id = pathname.replace('/api/staff/', '');
      const body = await readJsonBody(request);
      try {
        sendJson(response, 200, sanitizeStaffRecord(store.updateStaff(id, body)));
      } catch {
        sendError(response, 404, 'STAFF_NOT_FOUND', 'Staff member was not found.');
      }
      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/staff/')) {
      const id = pathname.replace('/api/staff/', '');
      try {
        sendJson(response, 200, store.deleteStaff(id));
      } catch (err) {
        if (err?.code === 'CANNOT_DELETE_SYSTEM_ROLE') {
          sendError(response, 400, 'CANNOT_DELETE_SYSTEM_ROLE', err.message || 'Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống.');
        } else {
          sendError(response, 404, 'STAFF_NOT_FOUND', 'Staff member was not found.');
        }
      }
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/inventory/snapshots') {
      sendJson(response, 200, {
        items: store.getInventorySnapshots()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/inventory/valuation') {
      sendJson(response, 200, store.getInventoryValuation());
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/inventory/movements') {
      sendJson(response, 200, {
        items: store.getInventoryMovements()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/inventory/warehouses') {
      sendJson(response, 200, {
        items: store.listWarehouses()
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/inventory/warehouses') {
      const body = await readJsonBody(request);
      sendJson(response, 201, store.createWarehouse(body));
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/inventory/card/')) {
      const productId = decodePathId(pathname, '/api/inventory/card/');
      const card = store.getInventoryCard(productId);
      if (!card) {
        sendError(response, 404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
        return true;
      }

      sendJson(response, 200, card);
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/orders/sales') {
      sendJson(response, 200, {
        items: store.listSalesOrders()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/orders/returns') {
      sendJson(response, 200, {
        items: store.listReturnOrders()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/orders/purchases') {
      sendJson(response, 200, {
        items: store.listPurchaseDocuments()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/orders/purchase-returns') {
      sendJson(response, 200, {
        items: store.getPurchaseReturnOrders()
      });
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/orders/business') {
      const isCashier = authUser && authUser.role === 'cashier';
      const orders = store.listBusinessOrders();
      sendJson(response, 200, {
        items: isCashier ? orders.map(stripSensitiveDocumentFieldsForCashier) : orders
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/orders/business') {
      const body = await readJsonBody(request);
      try {
        const isCashier = authUser && authUser.role === 'cashier';
        const created = store.createBusinessOrder(body);
        sendJson(response, 201, isCashier ? stripSensitiveDocumentFieldsForCashier(created) : created);
      } catch {
        sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
      }
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/orders/business/')) {
      const id = pathname.replace('/api/orders/business/', '');
      const body = await readJsonBody(request);
      try {
        const isCashier = authUser && authUser.role === 'cashier';
        const updated = store.updateBusinessOrder(id, body);
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(updated) : updated);
      } catch (error) {
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng.');
          return true;
        }

        if (error instanceof Error && error.message === 'ORDER_STATUS_INVALID') {
          sendError(response, 409, 'ORDER_STATUS_INVALID', 'Đơn đặt hàng đã chốt nên không thể sửa trực tiếp.');
          return true;
        }

        if (error instanceof Error && error.message === 'ORDER_FIELD_IMMUTABLE') {
          sendError(response, 409, 'ORDER_FIELD_IMMUTABLE', 'Trạng thái và liên kết chứng từ của đơn đặt hàng chỉ được cập nhật qua luồng nghiệp vụ.');
          return true;
        }

        if (error instanceof Error && error.message === 'ORDER_CUSTOMER_LOCKED') {
          sendError(response, 409, 'ORDER_CUSTOMER_LOCKED', 'Đơn đã có cọc nên không thể đổi khách hàng. Hãy hủy/hoàn cọc rồi tạo đơn mới.');
          return true;
        }

        sendError(response, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn đặt hàng.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/orders/business/') && pathname.endsWith('/complete')) {
      const id = pathname.replace('/api/orders/business/', '').replace('/complete', '');
      try {
        const isCashier = authUser && authUser.role === 'cashier';
        const result = store.completeBusinessOrder(id);
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(result) : result);
      } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_ALREADY_COMPLETED') {
          sendError(response, 409, 'DOCUMENT_ALREADY_COMPLETED', 'Đơn đặt hàng đã được hoàn tất trước đó.');
          return true;
        }

        if (error instanceof Error && error.message === 'PRODUCT_NOT_FOUND') {
          sendError(response, 400, 'PRODUCT_NOT_FOUND', 'Đơn đặt hàng có hàng hóa không tồn tại nên không thể hoàn tất.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Đơn đặt hàng chưa có hàng hợp lệ để hoàn tất.');
          return true;
        }

        if (error instanceof Error && error.message === 'GUEST_PAYMENT_REQUIRED') {
          sendError(response, 400, 'GUEST_PAYMENT_REQUIRED', 'Khách lẻ phải thanh toán đủ trước khi hoàn tất đơn đặt hàng.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'ORDER_STATUS_INVALID') {
          sendError(response, 409, 'ORDER_STATUS_INVALID', 'Đơn đặt hàng không thể hoàn tất ở trạng thái hiện tại.');
          return true;
        }

        sendError(response, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn đặt hàng.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/orders/business/') && pathname.endsWith('/cancel')) {
      const id = pathname.replace('/api/orders/business/', '').replace('/cancel', '');
      const body = await readJsonBody(request);
      try {
        const isCashier = authUser && authUser.role === 'cashier';
        const cancelled = store.cancelBusinessOrder(id, body);
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(cancelled) : cancelled);
      } catch (error) {
        if (error instanceof Error && error.message === 'ORDER_STATUS_INVALID') {
          sendError(response, 409, 'ORDER_STATUS_INVALID', 'Đơn đã tạo hóa đơn nên không thể hủy.');
          return true;
        }
        sendError(response, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn đặt hàng.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/orders/business/') && pathname.endsWith('/convert-to-invoice')) {
      const id = pathname.replace('/api/orders/business/', '').replace('/convert-to-invoice', '');
      try {
        const isCashier = authUser && authUser.role === 'cashier';
        const result = store.convertBusinessOrderToInvoice(id);
        sendJson(response, 201, isCashier ? stripSensitiveDocumentFieldsForCashier(result) : result);
      } catch (error) {
        if (error instanceof Error && error.message === 'ORDER_STATUS_INVALID') {
          sendError(response, 409, 'ORDER_STATUS_INVALID', 'Đơn đặt hàng đã hủy, đã hoàn tất hoặc đã tạo hóa đơn.');
          return true;
        }

        sendError(response, 404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn đặt hàng.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/orders/purchase-returns') {
      const body = await readJsonBody(request);
      try {
        sendJson(response, 201, store.createPurchaseReturn(body));
      } catch (error) {
        if (error instanceof Error && error.message === 'PURCHASE_RETURN_SOURCE_INVALID') {
          sendError(response, 400, 'PURCHASE_RETURN_SOURCE_INVALID', 'Phiếu trả hàng nhập phải xuất phát từ phiếu nhập hàng đã hoàn thành.');
          return true;
        }

        if (error instanceof Error && error.message === 'SUPPLIER_NOT_FOUND') {
          sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Không tìm thấy nhà cung cấp.');
          return true;
        }

        sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Không tìm thấy nhà cung cấp.');
      }
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/orders/purchase-returns/')) {
      const id = pathname.replace('/api/orders/purchase-returns/', '');
      const body = await readJsonBody(request);
      try {
        sendJson(response, 200, store.updatePurchaseReturn(id, body));
      } catch (error) {
        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Phiếu trả hàng nhập đã hoàn tất, không thể chỉnh sửa.');
          return true;
        }

        sendError(response, 404, 'PURCHASE_RETURN_NOT_FOUND', 'Không tìm thấy phiếu trả hàng nhập.');
      }
      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/orders/purchase-returns/')) {
      const id = pathname.replace('/api/orders/purchase-returns/', '');
      try {
        sendJson(response, 200, store.deletePurchaseReturn(id));
      } catch (error) {
        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Phiếu trả hàng nhập đã hoàn tất, không thể xóa.');
          return true;
        }
        sendError(response, 404, 'PURCHASE_RETURN_NOT_FOUND', 'Không tìm thấy phiếu trả hàng nhập.');
      }
      return true;
    }

    if (request.method === 'DELETE' && (pathname.startsWith('/api/purchases/documents/') || pathname.startsWith('/api/orders/purchases/'))) {
      const id = pathname.replace('/api/purchases/documents/', '').replace('/api/orders/purchases/', '');
      try {
        sendJson(response, 200, store.deletePurchaseDocument(id));
      } catch (error) {
        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Phiếu nhập hàng đã hoàn tất, không thể xóa.');
          return true;
        }
        sendError(response, 404, 'PURCHASE_DOCUMENT_NOT_FOUND', 'Không tìm thấy phiếu nhập hàng.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/orders/purchase-returns/') && pathname.endsWith('/complete')) {
      const id = pathname.replace('/api/orders/purchase-returns/', '').replace('/complete', '');
      try {
        sendJson(response, 200, store.completePurchaseReturn(id));
      } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_ALREADY_COMPLETED') {
          sendError(response, 409, 'DOCUMENT_ALREADY_COMPLETED', 'Phiếu trả hàng nhập đã được hoàn thành trước đó.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Dữ liệu phiếu trả hàng nhập không hợp lệ.', error.details);
          return true;
        }

        sendError(response, 404, 'PURCHASE_RETURN_NOT_FOUND', 'Không tìm thấy phiếu trả hàng nhập.');
      }
      return true;
    }

    if (request.method === 'GET' && pathname === '/api/inventory/checks') {
      sendJson(response, 200, {
        items: store.listInventoryChecks()
      });
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/inventory/checks') {
      const body = await readJsonBody(request);
      sendJson(response, 201, store.createInventoryCheck(body));
      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/inventory/checks/')) {
      const id = pathname.replace('/api/inventory/checks/', '');
      const body = await readJsonBody(request);
      try {
        sendJson(response, 200, store.updateInventoryCheck(id, body));
      } catch (error) {
        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Phiếu kiểm kho đã hoàn tất, không thể chỉnh sửa.');
          return true;
        }

        if (error instanceof Error && error.message === 'INVENTORY_CHECK_WAREHOUSE_IMMUTABLE') {
          sendError(response, 409, 'INVENTORY_CHECK_WAREHOUSE_IMMUTABLE', 'Không thể đổi kho kiểm sau khi đã thêm hàng hóa vào phiếu kiểm kho.');
          return true;
        }

        sendError(response, 404, 'INVENTORY_CHECK_NOT_FOUND', 'Không tìm thấy phiếu kiểm kho.');
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/inventory/checks/') && pathname.endsWith('/complete')) {
      const id = pathname.replace('/api/inventory/checks/', '').replace('/complete', '');
      try {
        sendJson(response, 200, store.completeInventoryCheck(id));
      } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_ALREADY_COMPLETED') {
          sendError(response, 409, 'DOCUMENT_ALREADY_COMPLETED', 'Phiếu kiểm kho đã được cân bằng trước đó.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Dữ liệu phiếu kiểm kho không hợp lệ.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'INVENTORY_CHECK_STALE') {
          sendError(response, 409, 'INVENTORY_CHECK_STALE', 'Tồn kho đã thay đổi trong lúc kiểm. Các dòng bị ảnh hưởng đã được cập nhật; vui lòng kiểm đếm lại.', error.details);
          return true;
        }

        sendError(response, 404, 'INVENTORY_CHECK_NOT_FOUND', 'Không tìm thấy phiếu kiểm kho.');
      }
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/customers/') && pathname.endsWith('/ledger')) {
      const customerId = pathname.replace('/api/customers/', '').replace('/ledger', '');
      const ledger = store.getCustomerLedger(customerId);

      if (!ledger) {
        sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
        return true;
      }

      sendJson(response, 200, ledger);
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/customers/') && pathname.endsWith('/debt-summary')) {
      const customerId = pathname.replace('/api/customers/', '').replace('/debt-summary', '');
      const summary = store.getCustomerDebtSummary(customerId);

      if (!summary) {
        sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
        return true;
      }

      sendJson(response, 200, summary);
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/customers/') && pathname.endsWith('/debt-ledger')) {
      const customerId = pathname.replace('/api/customers/', '').replace('/debt-ledger', '');
      const customer = store.getCustomerById(customerId);

      if (!customer) {
        sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
        return true;
      }

      sendJson(response, 200, {
        customerId,
        items: store.getCustomerDebtLedger(customerId)
      });
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/customers/') && pathname.endsWith('/payments')) {
      const customerId = pathname.replace('/api/customers/', '').replace('/payments', '');
      const body = await readJsonBody(request);

      const idempotencyKey = typeof body?.idempotencyKey === 'string'
        ? body.idempotencyKey.trim()
        : undefined;

      if (idempotencyKey !== undefined && (idempotencyKey.length === 0 || idempotencyKey.length > 255)) {
        sendError(response, 400, 'INVALID_IDEMPOTENCY_KEY', 'Khóa idempotency không hợp lệ.');
        return true;
      }

      try {
        const result = store.createCustomerPayment({
          customerId,
          amount: body.amount,
          paymentMethod: body.paymentMethod,
          note: body.note,
          idempotencyKey,
          createdAt: body.createdAt,
          paymentDate: body.paymentDate
        });

        sendJson(response, 201, result);
      } catch (error) {
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'IDEMPOTENCY_PAYLOAD_MISMATCH') {
          sendError(response, 409, 'IDEMPOTENCY_PAYLOAD_MISMATCH', 'Giao dịch với khóa idempotency này đã tồn tại với thông tin thanh toán khác.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'PAYMENT_AMOUNT_INVALID') {
          sendError(response, 400, 'PAYMENT_AMOUNT_INVALID', 'Số tiền thanh toán không hợp lệ.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'PAYMENT_METHOD_INVALID') {
          sendError(response, 400, 'PAYMENT_METHOD_INVALID', 'Phương thức thanh toán không hợp lệ.', error.details);
          return true;
        }

        sendError(response, 400, 'PAYMENT_CREATE_FAILED', 'Failed to create customer payment.');
      }

      return true;
    }

    if (request.method === 'PUT' && pathname.startsWith('/api/customers/') && pathname.includes('/payments/')) {
      const match = pathname.match(/^\/api\/customers\/([^/]+)\/payments\/([^/]+)$/);
      if (match) {
        const [, customerId, paymentId] = match;
        const body = await readJsonBody(request);

        try {
          const result = store.updateCustomerPayment(customerId, paymentId, body);
          sendJson(response, 200, result);
        } catch (error) {
          if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
            sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_NOT_FOUND') {
            sendError(response, 404, 'PAYMENT_NOT_FOUND', 'Payment receipt was not found.');
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_NOT_EDITABLE') {
            sendError(response, 400, 'PAYMENT_NOT_EDITABLE', 'Only customer payment receipts can be edited.', error.details);
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_AMOUNT_INVALID') {
            sendError(response, 400, 'PAYMENT_AMOUNT_INVALID', 'Số tiền thanh toán không hợp lệ.', error.details);
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_METHOD_INVALID') {
            sendError(response, 400, 'PAYMENT_METHOD_INVALID', 'Phương thức thanh toán không hợp lệ.', error.details);
            return true;
          }

          if (error instanceof Error && error.message === 'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT') {
            const isRevisionRefund = error.details?.refundSourceType === 'pos-revision-refund';
            sendError(
              response,
              400,
              'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT',
              isRevisionRefund
                ? 'Phiếu thu này đã được dùng để hoàn tiền khi điều chỉnh hóa đơn; không thể chỉnh sửa vì sẽ làm sai công nợ.'
                : 'Phiếu thu này liên quan đến hóa đơn đã hủy và tiền đã được hoàn lại; không thể chỉnh sửa vì sẽ làm sai công nợ.',
              error.details
            );
            return true;
          }

          sendError(response, 400, 'PAYMENT_UPDATE_FAILED', safeClientErrorMessage(error, 'Failed to update customer payment.'));
        }

        return true;
      }
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/customers/') && pathname.includes('/payments/')) {
      const match = pathname.match(/^\/api\/customers\/([^/]+)\/payments\/([^/]+)$/);
      if (match) {
        const [, customerId, paymentId] = match;

        const body = await readJsonBody(request).catch(() => ({}));
        const reason = body?.reason || body?.note;
        try {
          const result = store.deleteCustomerPayment(customerId, paymentId, { reason });
          sendJson(response, 200, result);
        } catch (error) {
          if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
            sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_NOT_FOUND') {
            sendError(response, 404, 'PAYMENT_NOT_FOUND', 'Payment receipt was not found.');
            return true;
          }

          if (error instanceof Error && error.message === 'PAYMENT_NOT_DELETABLE') {
            sendError(response, 400, 'PAYMENT_NOT_DELETABLE', 'Only customer payment receipts can be deleted.', error.details);
            return true;
          }

          if (error instanceof Error && error.message === 'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT') {
            const isRevisionRefund = error.details?.refundSourceType === 'pos-revision-refund';
            sendError(
              response,
              400,
              'CUSTOMER_PAYMENT_LOCKED_BY_CANCELLED_DOCUMENT',
              isRevisionRefund
                ? 'Phiếu thu này đã được dùng để hoàn tiền khi điều chỉnh hóa đơn; không thể xóa vì sẽ làm sai công nợ.'
                : 'Phiếu thu này liên quan đến hóa đơn đã hủy và tiền đã được hoàn lại; không thể xóa vì sẽ làm sai công nợ.',
              error.details
            );
            return true;
          }

          sendError(response, 400, 'PAYMENT_DELETE_FAILED', safeClientErrorMessage(error, 'Failed to delete customer payment.'));
        }

        return true;
      }
    }

    if (request.method === 'GET' && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '');
      const document = store.getPosDocumentById(id);

      if (!document) {
        sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
        return true;
      }

      const isCashier = authUser && authUser.role === 'cashier';
      sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/pos/documents') {
      const body = await readJsonBody(request);

      try {
        const clientToken = body.clientToken || request.headers['x-client-token'];
        const document = store.createDocument({
          kind: body.kind,
          customerId: body.customerId,
          receivedAmount: body.receivedAmount,
          paidAmount: body.paidAmount,
          changeAmount: body.changeAmount,
          creditUsed: body.creditUsed,
          useCredit: body.useCredit,
          allocationMode: body.allocationMode,
          debtOffsetAmount: body.debtOffsetAmount,
          refundAmount: body.refundAmount,
          invoiceDate: body.invoiceDate,
          referenceDocumentId: body.referenceDocumentId,
          staff: body.staff,
          staffId: body.staffId,
          clientToken: typeof clientToken === 'string' ? clientToken : undefined
        });

        const isCashier = authUser && authUser.role === 'cashier';
        sendJson(response, 201, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      } catch (error) {
        if (sendReturnAllocationError(response, error)) {
          return true;
        }
        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'RETURN_SOURCE_INVALID') {
          sendError(response, 409, 'RETURN_SOURCE_INVALID', 'Hóa đơn nguồn không hợp lệ để trả hàng.');
          return true;
        }

        if (error instanceof Error && error.message === 'IDEMPOTENCY_CONFLICT') {
          sendError(response, 409, 'IDEMPOTENCY_CONFLICT', 'Yêu cầu tạo chứng từ bị xung đột token.');
          return true;
        }

        sendError(response, 400, 'DOCUMENT_CREATE_FAILED', 'Failed to create POS document.');
      }

      return true;
    }

    if (request.method === 'GET' && pathname === '/api/purchases/documents') {
      sendJson(response, 200, {
        items: store.listPurchaseDocuments()
      });
      return true;
    }

    if (request.method === 'GET' && pathname.startsWith('/api/purchases/documents/')) {
      const id = pathname.replace('/api/purchases/documents/', '');
      const document = store.getPurchaseDocumentById(id);

      if (!document) {
        sendError(response, 404, 'PURCHASE_DOCUMENT_NOT_FOUND', 'Purchase document was not found.');
        return true;
      }

      const isCashier = authUser && authUser.role === 'cashier';
      sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/purchases/documents') {
      const body = await readJsonBody(request);

      try {
        const document = store.createPurchaseDocument({
          supplierId: body.supplierId,
          items: body.items,
          paidAmount: body.paidAmount,
          paymentMethod: body.paymentMethod
        });

        const isCashier = authUser && authUser.role === 'cashier';
        sendJson(response, 201, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      } catch (error) {
        if (error instanceof Error && error.message === 'SUPPLIER_NOT_FOUND') {
          sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'SUPPLIER_INACTIVE') {
          sendError(response, 409, 'SUPPLIER_INACTIVE', 'Nhà cung cấp đã ngừng hoạt động và không thể dùng cho phiếu nhập mới.');
          return true;
        }

        sendError(response, 400, 'PURCHASE_DOCUMENT_CREATE_FAILED', 'Failed to create purchase document.');
      }

      return true;
    }

    if (request.method === 'POST' && pathname.endsWith('/revise') && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '').replace('/revise', '');
      const body = await readJsonBody(request);

      try {
        const document = store.reviseDocument(id, body, {
          expectedVersion: body.expectedVersion,
          requireVersion: true
        });
        sendJson(response, 200, document);
      } catch (error) {
        if (sendReturnAllocationError(response, error)) {
          return true;
        }
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'Không tìm thấy hóa đơn cần điều chỉnh.');
          return true;
        }

        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Không tìm thấy khách hàng của hóa đơn điều chỉnh.');
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_VERSION_REQUIRED' || error.message === 'DOCUMENT_VERSION_CONFLICT')) {
          sendError(response, 409, error.message, 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi lưu điều chỉnh.', error.details);
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_STATUS_INVALID' || error.message === 'DOCUMENT_ALREADY_ADJUSTED')) {
          sendError(response, 409, error.message, 'Chỉ được điều chỉnh hóa đơn đã hoàn thành và chưa có bản điều chỉnh mới hơn.');
          return true;
        }

        if (error instanceof Error && error.message === 'HISTORICAL_DOCUMENT_REVISION_UNSUPPORTED') {
          sendError(response, 409, 'HISTORICAL_DOCUMENT_REVISION_UNSUPPORTED', 'Hóa đơn lịch sử chưa có movement runtime nên không thể điều chỉnh an toàn.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Hóa đơn điều chỉnh chưa hợp lệ.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'GUEST_PAYMENT_REQUIRED') {
          sendError(response, 400, 'GUEST_PAYMENT_REQUIRED', 'Khách lẻ phải thanh toán đủ trước khi lưu điều chỉnh.', error.details);
          return true;
        }

        sendError(response, 400, 'DOCUMENT_REVISION_FAILED', 'Không thể tạo chứng từ điều chỉnh hóa đơn.');
      }

      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '');
      const body = await readJsonBody(request);

      try {
        const document = store.updateDocument(id, body, {
          expectedVersion: body.expectedVersion,
          requireVersion: true
        });
        const isCashier = authUser && authUser.role === 'cashier';
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      } catch (error) {
        if (sendReturnAllocationError(response, error)) {
          return true;
        }
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'CUSTOMER_NOT_FOUND') {
          sendError(response, 404, 'CUSTOMER_NOT_FOUND', 'Customer was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Chứng từ đã hoàn tất hoặc đã hủy, không thể sửa trực tiếp.');
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_VERSION_REQUIRED' || error.message === 'DOCUMENT_VERSION_CONFLICT')) {
          sendError(response, 409, error.message, 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi tiếp tục.', error.details);
          return true;
        }

        const details = Array.isArray(error?.details) ? error.details : [];
        if (
          (error instanceof Error && error.message === 'RETURN_QUANTITY_EXCEEDS_ORIGIN') ||
          details.includes('RETURN_QUANTITY_EXCEEDS_ORIGIN')
        ) {
          sendError(response, 400, 'RETURN_QUANTITY_EXCEEDS_ORIGIN', 'Số lượng trả vượt quá số lượng còn được trả.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Chứng từ POS chưa hợp lệ.', error.details);
          return true;
        }

        sendError(response, 400, 'DOCUMENT_PATCH_FAILED', 'Không thể cập nhật chứng từ POS.');
      }

      return true;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/purchases/documents/')) {
      const id = pathname.replace('/api/purchases/documents/', '');
      const body = await readJsonBody(request);

      try {
        const document = store.updatePurchaseDocument(id, body);
        sendJson(response, 200, document);
      } catch (error) {
        if (error instanceof Error && error.message === 'PURCHASE_DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'PURCHASE_DOCUMENT_NOT_FOUND', 'Purchase document was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'SUPPLIER_NOT_FOUND') {
          sendError(response, 404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
          return true;
        }
        if (error instanceof Error && error.message === 'SUPPLIER_INACTIVE') {
          sendError(response, 409, 'SUPPLIER_INACTIVE', 'Nhà cung cấp đã ngừng hoạt động và không thể chọn cho phiếu nhập này.');
          return true;
        }

        if (error instanceof Error && error.message === 'COMPLETED_DOCUMENT_IMMUTABLE') {
          sendError(response, 409, 'COMPLETED_DOCUMENT_IMMUTABLE', 'Phiếu nhập hàng đã hoàn tất, không thể chỉnh sửa.');
          return true;
        }

        sendError(response, 400, 'PURCHASE_DOCUMENT_PATCH_FAILED', 'Failed to update purchase document.');
      }

      return true;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '');

      try {
        const current = store.getById(id);
        if (!current) {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'Không tìm thấy chứng từ POS.');
          return true;
        }

        if (current.kind === 'return') {
          if (authUser && authUser.role === 'cashier' && current.status !== 'draft') {
            sendError(response, 403, 'FORBIDDEN_ROLE', 'Chỉ Quản trị viên mới có quyền xóa phiếu trả hàng đã hoàn tất.');
            return true;
          }
          const result = store.deleteReturnDocument(id);
          sendJson(response, 200, result);
          return true;
        }

        const result = store.discardDraftDocument(id);
        sendJson(response, 200, result);
      } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'Không tìm thấy chứng từ POS.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_ALREADY_CANCELLED') {
          sendError(response, 409, 'DOCUMENT_ALREADY_CANCELLED', 'Phiếu trả hàng đã bị hủy, không thể xóa.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_HAS_REVISION') {
          sendError(response, 409, 'DOCUMENT_HAS_REVISION', 'Phiếu trả hàng đã được điều chỉnh, không thể xóa.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_STATUS_INVALID') {
          sendError(response, 409, 'DOCUMENT_STATUS_INVALID', 'Trạng thái chứng từ không hợp lệ để xóa.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_HAS_DEPENDENCIES') {
          sendError(response, 409, 'DOCUMENT_HAS_DEPENDENCIES', 'Chứng từ có ràng buộc dữ liệu, không thể xóa.');
          return true;
        }

        if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK_FOR_REVERSAL') {
          sendError(response, 400, 'INSUFFICIENT_STOCK_FOR_REVERSAL', 'Tồn kho không đủ để hoàn tác hàng trả.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'NOT_RETURN_DOCUMENT') {
          sendError(response, 400, 'NOT_RETURN_DOCUMENT', 'Chứng từ không phải phiếu trả hàng.');
          return true;
        }

        sendError(response, 400, 'DOCUMENT_DELETE_FAILED', safeClientErrorMessage(error, 'Không thể xóa chứng từ.'));
      }

      return true;
    }

    if (request.method === 'POST' && pathname.endsWith('/cancel') && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '').replace('/cancel', '');
      const body = await readJsonBody(request);

      try {
        const document = store.cancelPosDocument(id, {
          ...body,
          expectedVersion: body.expectedVersion,
          requireVersion: true
        });
        const isCashier = authUser && authUser.role === 'cashier';
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      } catch (error) {
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'Không tìm thấy chứng từ POS.');
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_STATUS_INVALID' || error.message === 'DOCUMENT_ALREADY_CANCELLED' || error.message === 'DOCUMENT_ALREADY_ADJUSTED')) {
          sendError(response, 409, error.message, 'Chỉ được hủy chứng từ đã hoàn tất và chưa bị hủy.');
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_VERSION_REQUIRED' || error.message === 'DOCUMENT_VERSION_CONFLICT')) {
          sendError(response, 409, error.message, 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi hủy.', error.details);
          return true;
        }

        sendError(response, 400, 'DOCUMENT_CANCEL_FAILED', 'Không thể hủy chứng từ POS.');
      }

      return true;
    }

    if (request.method === 'POST' && pathname.endsWith('/complete') && pathname.startsWith('/api/pos/documents/')) {
      const id = pathname.replace('/api/pos/documents/', '').replace('/complete', '');
      const body = await readJsonBody(request);

      try {
        const document = store.completeDocument(id, {
          expectedVersion: body.expectedVersion,
          requireVersion: true
        });
        const isCashier = authUser && authUser.role === 'cashier';
        sendJson(response, 200, isCashier ? stripSensitiveDocumentFieldsForCashier(document) : document);
      } catch (error) {
        if (sendReturnAllocationError(response, error)) {
          return true;
        }
        if (error instanceof Error && error.message === 'DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'Không tìm thấy chứng từ POS.');
          return true;
        }

        if (error instanceof Error && (error.message === 'DOCUMENT_VERSION_REQUIRED' || error.message === 'DOCUMENT_VERSION_CONFLICT')) {
          sendError(response, 409, error.message, 'Chứng từ đã được thay đổi ở nơi khác. Vui lòng tải lại trước khi hoàn tất.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'RETURN_QUANTITY_EXCEEDS_ORIGIN') {
          sendError(response, 400, 'RETURN_QUANTITY_EXCEEDS_ORIGIN', 'Số lượng trả vượt quá số lượng còn được trả.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          const details = Array.isArray(error.details) ? error.details : [];
          if (details.includes('RETURN_QUANTITY_EXCEEDS_ORIGIN')) {
            sendError(response, 400, 'RETURN_QUANTITY_EXCEEDS_ORIGIN', 'Số lượng trả vượt quá số lượng còn được trả.', error.details);
            return true;
          }
          if (details.includes('DOCUMENT_ALREADY_COMPLETED')) {
            sendError(response, 409, 'DOCUMENT_ALREADY_COMPLETED', 'Chứng từ đã hoàn tất hoặc đã hủy, không thể hoàn tất lại.', error.details);
            return true;
          }

          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Chứng từ POS chưa hợp lệ.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'GUEST_PAYMENT_REQUIRED') {
          sendError(response, 400, 'GUEST_PAYMENT_REQUIRED', 'Khách lẻ phải thanh toán đủ trước khi hoàn tất hóa đơn.', error.details);
          return true;
        }

        if (error instanceof Error && (error.message === 'RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED' || error.code === 'RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED')) {
          sendError(response, 409, 'RETURN_SOURCE_REVISED_MANUAL_SELECTION_REQUIRED', 'Hóa đơn nguồn đã được điều chỉnh. Vui lòng chọn hóa đơn phiên bản mới nhất.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'RETURN_SOURCE_INVALID') {
          sendError(response, 409, 'RETURN_SOURCE_INVALID', 'Hóa đơn nguồn không hợp lệ để trả hàng.');
          return true;
        }

        if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK') {
          const productCode = error.details?.productCode ?? 'UNKNOWN';
          const productName = error.details?.productName ? ` (${error.details.productName})` : '';
          const availableStock = error.details?.availableStock ?? 0;
          const requestedQuantity = error.details?.requestedQuantity ?? 0;

          sendError(
            response,
            409,
            'INSUFFICIENT_STOCK',
            `Không thể hoàn tất hóa đơn vì tồn kho không đủ cho ${productCode}${productName}. Còn ${availableStock}, cần xuất ${requestedQuantity}.`,
            error.details
          );
          return true;
        }

        sendError(response, 400, 'DOCUMENT_COMPLETE_FAILED', 'Không thể hoàn tất chứng từ POS.');
      }

      return true;
    }

    if (request.method === 'POST' && pathname.endsWith('/complete') && pathname.startsWith('/api/purchases/documents/')) {
      const id = pathname.replace('/api/purchases/documents/', '').replace('/complete', '');

      try {
        const document = store.completePurchaseDocument(id);
        sendJson(response, 200, document);
      } catch (error) {
        if (error instanceof Error && error.message === 'PURCHASE_DOCUMENT_NOT_FOUND') {
          sendError(response, 404, 'PURCHASE_DOCUMENT_NOT_FOUND', 'Purchase document was not found.');
          return true;
        }

        if (error instanceof Error && error.message === 'DOCUMENT_VALIDATION_FAILED') {
          sendError(response, 400, 'DOCUMENT_VALIDATION_FAILED', 'Purchase document failed validation.', error.details);
          return true;
        }

        if (error instanceof Error && error.message === 'PRODUCT_NOT_FOUND') {
          sendError(response, 400, 'PRODUCT_NOT_FOUND', 'Không tìm thấy hàng hóa trong phiếu nhập.', error.details);
          return true;
        }

        sendError(response, 400, 'PURCHASE_DOCUMENT_COMPLETE_FAILED', 'Failed to complete purchase document.');
      }

      return true;
    }

    if (request.method === 'GET' && pathname === '/api/backup') {
      try {
        const backupBuffer = store.createBackup();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        response.writeHead(200, {
          'Content-Type': 'application/x-sqlite3',
          'Content-Disposition': `attachment; filename=pos-backup-${timestamp}.sqlite`
        });
        response.end(backupBuffer);
      } catch (error) {
        sendError(response, 500, 'BACKUP_FAILED', 'Không thể tạo bản sao lưu dữ liệu.', isProductionMode() ? undefined : error.message);
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/share-zalo/pos-documents/')) {
      const id = decodePathId(pathname, '/api/share-zalo/pos-documents/');
      let document;
      let body = {};
      body = await readJsonBody(request, MAX_PRINT_HTML_BODY_BYTES);
      if (body && body.document) {
        document = body.document;
      } else {
        document = typeof store.getPrintablePosDocumentById === 'function' ? store.getPrintablePosDocumentById(id) : store.getById(id);
      }
      if (!document) {
        sendError(response, 404, 'DOCUMENT_NOT_FOUND', 'POS document was not found.');
        return true;
      }
      try {
        const isReturn = Boolean(document.kind === 'return' || document.businessKind === 'return' || pathname.includes('return'));
        if (body.printHtml) {
          let htmlToRender = body.printHtml;
          const targetKind = isReturn ? 'return' : 'sales';
          const serverTemplate = store.settings?.printTemplates?.[targetKind];
          if (serverTemplate?.company) {
            const serverComp = serverTemplate.company;
            if (serverComp.name && typeof serverComp.name === 'string') {
              htmlToRender = htmlToRender.replace(
                /(<div[^>]*class=["'][^"']*company-name[^"']*["'][^>]*>)([\s\S]*?)(<\/div>)/i,
                `$1${escapeHtml(serverComp.name)}$3`
              );
            }
            if (serverComp.details && typeof serverComp.details === 'string') {
              htmlToRender = htmlToRender.replace(
                /(<div[^>]*class=["'][^"']*company-details[^"']*["'][^>]*>)([\s\S]*?)(<\/div>)/i,
                `$1${escapeHtml(serverComp.details)}$3`
              );
            }
          }

          if (url.searchParams.get('format') === 'pdf') {
            const pdfBuffer = await workbookServices.createHtmlPdfBuffer(htmlToRender);
            const code = String(document.code || document.id || id).replace(/[^a-zA-Z0-9._-]+/g, '-');
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/pdf');
            response.setHeader('Content-Disposition', `attachment; filename="${isReturn ? 'phieu-tra-hang' : 'hoa-don-ban-hang'}-${code}.pdf"`);
            response.end(pdfBuffer);
            return true;
          }
          const result = await workbookServices.shareZaloHtmlPosDocument(document, htmlToRender);
          sendJson(response, 200, result);
          return true;
        }

        sendError(response, 400, 'MISSING_PRINT_HTML', 'Cần có nội dung HTML của mẫu in để tạo hoặc chia sẻ PDF.');
      } catch (error) {
        const status = Number.isInteger(error?.statusCode) && error.statusCode >= 400 ? error.statusCode : 500;
        const message = error?.code === 'PDF_QUEUE_FULL'
          ? (error.message || 'Hệ thống in PDF đang quá tải, vui lòng thử lại sau giây lát.')
          : safeClientErrorMessage(error, 'Không thể gửi hoặc tạo PDF chia sẻ Zalo.');
        sendError(response, status, error?.code || 'ZALO_FAILED', message);
      }
      return true;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/share-zalo/payment-receipts/')) {
      const id = decodePathId(pathname, '/api/share-zalo/payment-receipts/');
      const receipt = typeof store.getPaymentReceiptPrintDetail === 'function' ? store.getPaymentReceiptPrintDetail(id) : null;
      if (!receipt) {
        sendError(response, 404, 'RECEIPT_NOT_FOUND', 'Payment receipt was not found.');
        return true;
      }
      try {
        const result = await workbookServices.shareZaloPaymentReceipt(receipt);
        sendJson(response, 200, result);
      } catch (error) {
        sendError(response, 500, error.code || 'ZALO_FAILED', safeClientErrorMessage(error, 'Không thể chia sẻ phiếu thu qua Zalo.'));
      }
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/share-zalo/customer-history') {
      try {
        const body = await readJsonBody(request);
        const { customer, lines } = body;
        const result = await workbookServices.shareZaloCustomerHistory(customer, lines);
        sendJson(response, 200, result);
      } catch (error) {
        sendError(response, 500, error.code || 'ZALO_FAILED', safeClientErrorMessage(error, 'Không thể chia sẻ lịch sử giao dịch qua Zalo.'));
      }
      return true;
    }

    if (request.method === 'POST' && pathname === '/api/restore') {
      let lockAcquired = false;
      let tempPath = null;
      let backupPath = null;

      try {
        store.acquireRestoreLock();
        lockAcquired = true;

        const buffers = [];
        let restoreBytes = 0;
        for await (const chunk of request) {
          const buf = Buffer.from(chunk);
          restoreBytes += buf.length;
          if (restoreBytes > MAX_RESTORE_BODY_BYTES) {
            sendError(response, 413, 'PAYLOAD_TOO_LARGE', 'File sao lưu vượt quá giới hạn tối đa 50 MB.');
            return true;
          }
          buffers.push(buf);
        }
        const fileBuffer = Buffer.concat(buffers);

        // 1. Validate SQLite header
        const header = Buffer.from('SQLite format 3\0');
        const startIndex = fileBuffer.indexOf(header);
        if (startIndex === -1 || fileBuffer.length < startIndex + 100) {
          sendError(response, 400, 'INVALID_BACKUP', 'File không phải là bản sao lưu SQLite hợp lệ.');
          return true;
        }

        const rawPageSize = fileBuffer.readUInt16BE(startIndex + 16);
        const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
        const pageCount = fileBuffer.readUInt32BE(startIndex + 28);
        const expectedSize = pageSize * pageCount;

        let cleanBuffer;
        if (fileBuffer.length === expectedSize && startIndex === 0) {
          cleanBuffer = fileBuffer;
        } else if (pageCount > 0 && fileBuffer.length >= startIndex + expectedSize) {
          cleanBuffer = fileBuffer.slice(startIndex, startIndex + expectedSize);
        } else {
          cleanBuffer = fileBuffer.slice(startIndex);
        }

        // 2. Write to temp file for staging and validation
        const runtimeDir = store?.runtimeFilePath
          ? dirname(store.runtimeFilePath)
          : join(process.cwd(), '.runtime-data');
        if (!existsSync(runtimeDir)) {
          mkdirSync(runtimeDir, { recursive: true });
        }

        tempPath = join(runtimeDir, `restore-stage-${Date.now()}.sqlite`);
        writeFileSync(tempPath, cleanBuffer);

        // 3. Open temp file and validate integrity + snapshot structure
        let stagedSnapshot = null;
        let tempDb = null;
        try {
          tempDb = new DatabaseSync(tempPath);
          const integrityCheck = tempDb.prepare('PRAGMA integrity_check').all();
          if (!integrityCheck || integrityCheck.length === 0 || integrityCheck[0].integrity_check !== 'ok') {
            throw new Error('CORRUPT_SQLITE: PRAGMA integrity_check thất bại.');
          }

          const appStateTable = tempDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_state'").get();
          if (!appStateTable) {
            throw new Error('MISSING_APP_STATE: File SQLite không chứa bảng app_state của EziSALE.');
          }

          const row = tempDb.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
          if (!row || !row.snapshot_json) {
            throw new Error('EMPTY_SNAPSHOT: Bản ghi app_state rỗng hoặc không có dữ liệu snapshot.');
          }

          stagedSnapshot = JSON.parse(row.snapshot_json);
          if (!stagedSnapshot || typeof stagedSnapshot !== 'object') {
            throw new Error('INVALID_SNAPSHOT: Cấu trúc snapshot không hợp lệ.');
          }

          if (!Array.isArray(stagedSnapshot.products) && !Array.isArray(stagedSnapshot.customers)) {
            throw new Error('INVALID_SNAPSHOT_DATA: Snapshot không chứa danh sách sản phẩm hoặc khách hàng hợp lệ.');
          }
        } finally {
          if (tempDb) {
            tempDb.close();
          }
        }

        // 4. Checkpoint current runtime DB to ensure WAL is flushed into banhang.sqlite
        if (existsSync(store.runtimeFilePath)) {
          let currentDb = null;
          try {
            currentDb = new DatabaseSync(store.runtimeFilePath);
            currentDb.exec('PRAGMA wal_checkpoint(TRUNCATE)');
          } finally {
            if (currentDb) {
              currentDb.close();
            }
          }

          // Create safety backup of current database
          backupPath = `${store.runtimeFilePath}.bak`;
          copyFileSync(store.runtimeFilePath, backupPath);
        }

        // 5. Replace runtime database
        const walPath = store.runtimeFilePath + '-wal';
        const shmPath = store.runtimeFilePath + '-shm';
        if (existsSync(walPath)) {
          try { unlinkSync(walPath); } catch (_) {}
        }
        if (existsSync(shmPath)) {
          try { unlinkSync(shmPath); } catch (_) {}
        }

        copyFileSync(tempPath, store.runtimeFilePath);

        // 6. Reload in-memory store
        try {
          store.reloadFromDisk();

          // 7. Sanity check against stagedSnapshot
          const sampleProduct = stagedSnapshot.products?.[0];
          if (sampleProduct?.code) {
            const found = store.products.find((p) => p.code === sampleProduct.code);
            if (!found) {
              throw new Error(`SANITY_CHECK_FAILED: Không tìm thấy sản phẩm ${sampleProduct.code} sau khi reload.`);
            }
          }

          const sampleCustomer = stagedSnapshot.customers?.[0];
          if (sampleCustomer?.code && sampleCustomer.code !== 'KH_MOI') {
            const found = store.customers.find((c) => c.code === sampleCustomer.code);
            if (!found) {
              throw new Error(`SANITY_CHECK_FAILED: Không tìm thấy khách hàng ${sampleCustomer.code} sau khi reload.`);
            }
          }

          // Persist restored state immediately to local SQLite storage
          if (typeof store.persist === 'function') {
            store.persist();
          }
        } catch (reloadOrSanityError) {
          if (backupPath && existsSync(backupPath)) {
            rollbackDatabase(store, backupPath);
          }
          throw reloadOrSanityError;
        }

        // 8. Cleanup temp and return success
        if (tempPath && existsSync(tempPath)) {
          try { unlinkSync(tempPath); } catch (_) {}
        }

        sendJson(response, 200, { ok: true, message: 'Khôi phục dữ liệu thành công.' });
      } catch (error) {
        if (tempPath && existsSync(tempPath)) {
          try { unlinkSync(tempPath); } catch (_) {}
        }
        const isClientError = error.message?.startsWith('INVALID_') || error.message?.startsWith('CORRUPT_') || error.message?.startsWith('MISSING_') || error.message?.startsWith('EMPTY_');
        const statusCode = isClientError ? 400 : 500;
        const errorCode = isClientError ? 'INVALID_BACKUP' : 'RESTORE_FAILED';
        sendError(response, statusCode, errorCode, 'Không thể khôi phục dữ liệu.', isProductionMode() && !isClientError ? undefined : error.message);
      } finally {
        if (lockAcquired) {
          store.releaseRestoreLock();
        }
      }
        return true;
      }

      return false;
    });
  } catch (error) {
      if (error?.code === 'PAYLOAD_TOO_LARGE' || error?.statusCode === 413) {
        sendError(response, 413, 'PAYLOAD_TOO_LARGE', error.message || 'Dữ liệu yêu cầu vượt quá giới hạn cho phép.');
        return true;
      }
      if (error?.code === 'INVALID_JSON' || error?.statusCode === 400) {
        sendError(response, 400, 'INVALID_JSON', error.message || 'Dữ liệu JSON trong yêu cầu không hợp lệ.');
        return true;
      }
      throw error;
    }
  };
}
