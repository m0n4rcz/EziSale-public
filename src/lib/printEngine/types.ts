/**
 * Unified Types and Element-Based Schema for EziSale Print Engine
 */

export type PrintPaperSize = 'A4' | 'A5';
export type PrintOrientation = 'portrait' | 'landscape';

export type PrintDocumentKind =
  | 'sales'
  | 'return'
  | 'receipt'
  | 'quote'
  | 'history'
  | 'debtStatement'
  | 'debtSummary';

export interface PrintPageConfig {
  paperSize: PrintPaperSize;
  orientation: PrintOrientation;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
}

export interface PrintPageSpec {
  paperSize: PrintPaperSize;
  orientation: PrintOrientation;
  widthMm: number;
  heightMm: number;
  aspectRatio: number;
}

export const ALL_PRINT_DOCUMENT_KINDS: readonly PrintDocumentKind[] = [
  'sales',
  'return',
  'receipt',
  'quote',
  'history',
  'debtStatement',
  'debtSummary'
] as const;

export const DOCUMENT_PAGE_SPECS: Record<PrintDocumentKind, PrintPageSpec> = {
  sales: { paperSize: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, aspectRatio: 148 / 210 },
  return: { paperSize: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, aspectRatio: 148 / 210 },
  receipt: { paperSize: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, aspectRatio: 148 / 210 },
  quote: { paperSize: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, aspectRatio: 148 / 210 },
  history: { paperSize: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, aspectRatio: 148 / 210 },
  debtStatement: { paperSize: 'A4', orientation: 'landscape', widthMm: 297, heightMm: 210, aspectRatio: 297 / 210 },
  debtSummary: { paperSize: 'A4', orientation: 'landscape', widthMm: 297, heightMm: 210, aspectRatio: 297 / 210 }
};

export const DEFAULT_PRINT_FONT_FAMILY = '\'Lexend\', -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "SF Pro", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export interface PrintTableColumn {
  key: string;
  label: string;
  excelWidth?: number;
  widthPercent: number;
  align: 'left' | 'center' | 'right';
  headerAlign: 'left' | 'center' | 'right';
  visible?: boolean;
}

export interface PrintElement {
  id: string;
  type: 'text' | 'table' | 'image' | 'line' | 'container' | 'grid' | 'spacer';
  name: string;
  x?: number;
  y?: number;
  width?: string | number;
  height?: string | number;
  text?: string;
  dataBinding?: string;
  fontFamily?: string;
  fontSize?: number; // in pt
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  color?: string;
  background?: string;
  border?: string;
  padding?: string | number;
  margin?: string | number;
  visible?: boolean;
  zIndex?: number;
  columns?: PrintTableColumn[];
  tableType?: string;
  children?: PrintElement[];
  meta?: Record<string, any>;
}

export interface PrintTemplate {
  id: string;
  name: string;
  documentKind: PrintDocumentKind;
  version: number;
  fontFamily: string;
  page: PrintPageConfig;
  elements: PrintElement[];
  updatedAt?: string;

  // Direct section access for backward compatibility and fast editing
  company?: {
    name: string;
    fontSizePt: number;
    bold: boolean;
    align: 'left' | 'center' | 'right';
    details: string;
    detailsFontSizePt: number;
    visible?: boolean;
  };
  title?: {
    text: string;
    fontSizePt: number;
    bold: boolean;
    align: 'left' | 'center' | 'right';
    visible?: boolean;
  };
  date?: {
    prefix: string;
    fontSizePt: number;
    align: 'left' | 'center' | 'right';
    visible?: boolean;
  };
  customerInfo?: {
    fontSizePt: number;
    labels: Record<string, string>;
    visible?: boolean;
  };
  table?: {
    headerFontSizePt: number;
    rowFontSizePt: number;
    rowMinHeightPt: number;
    columns: PrintTableColumn[];
    totalLabelFontSizePt?: number;
    totalValueFontSizePt?: number;
    noteFontSizePt?: number;
    visible?: boolean;
  };
  summary?: {
    amountInWordsPrefix?: string;
    fontSizePt?: number;
    bold?: boolean;
    visible?: boolean;
  };
  notes?: {
    text: string;
    fontSizePt: number;
    visible?: boolean;
  };
  signatures?: {
    buyerTitle?: string;
    sellerTitle?: string;
    subtitle?: string;
    fontSizePt?: number;
    columns?: Array<{ title: string; subtitle: string }>;
    visible?: boolean;
  };
}

export interface StoreCompanyInfo {
  name: string;
  details: string;
  hotline?: string;
  address?: string;
}

export interface PrintRenderOptions {
  isPreview?: boolean;
  isTemplateEditor?: boolean;
}
