export * from './types';
export * from './templateStorage';
export * from './directPrinter';
export * from './mockPrintData';
export * from './renderers/universalRenderer';
export * from './renderers/salesInvoiceRenderer';
export * from './renderers/returnRenderer';
export * from './renderers/paymentReceiptRenderer';
export * from './renderers/quoteRenderer';
export * from './renderers/debtStatementRenderer';
export * from './renderers/debtSummaryRenderer';
export * from './customerHistoryRenderer';
export * from './customerHistoryTemplate';
export * from './payloadBuilders';

import { getTemplate } from './templateStorage';
import { printHtmlDirectly } from './directPrinter';
import { generateUniversalPrintDocument } from './renderers/universalRenderer';
import {
  buildSalesInvoicePayload,
  buildReturnInvoicePayload,
  buildPaymentReceiptPayload,
  buildQuotePayload,
  buildDebtStatementPayload,
  buildDebtSummaryPayload
} from './payloadBuilders';

/** Build the same HTML used by the normal sales/return print flow. */
export function buildPosDocumentPrintHtml(
  document: any,
  customer?: any,
  storeCode?: string,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = { isPreview: false }
): string {
  if (document?.kind === 'return') {
    const template = getTemplate('return', storeCode);
    const payload = buildReturnInvoicePayload(document, customer);
    return generateUniversalPrintDocument(template, payload, options);
  }

  const template = getTemplate('sales', storeCode);
  const payload = buildSalesInvoicePayload(document, customer);
  return generateUniversalPrintDocument(template, payload, options);
}

/**
 * Direct Print Action for Sales Invoice with raw payload
 */
export async function directPrintSalesInvoice(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('sales', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Sales Invoice directly from PosDocumentState
 */
export async function printSalesInvoiceDirectly(document: any, customer?: any, storeCode?: string): Promise<void> {
  const payload = buildSalesInvoicePayload(document, customer);
  await directPrintSalesInvoice(payload, storeCode);
}

/**
 * Direct Print Action for Return Invoice
 */
export async function directPrintReturnInvoice(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('return', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Return Invoice directly from PosDocumentState
 */
export async function printReturnInvoiceDirectly(document: any, customer?: any, storeCode?: string): Promise<void> {
  const payload = buildReturnInvoicePayload(document, customer);
  await directPrintReturnInvoice(payload, storeCode);
}

/**
 * Direct Print Action for Payment Receipt
 */
export async function directPrintPaymentReceipt(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('receipt', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Payment Receipt directly
 */
export async function printPaymentReceiptDirectly(receipt: any, customer?: any, storeCode?: string): Promise<void> {
  const payload = buildPaymentReceiptPayload(receipt, customer);
  await directPrintPaymentReceipt(payload, storeCode);
}

/**
 * Direct Print Action for Quote
 */
export async function directPrintQuote(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('quote', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Quote directly
 */
export async function printQuoteDirectly(document: any, customer?: any, storeCode?: string): Promise<void> {
  const payload = buildQuotePayload(document, customer);
  await directPrintQuote(payload, storeCode);
}

/**
 * Direct Print Action for Debt Statement
 */
export async function directPrintDebtStatement(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('debtStatement', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Debt Statement directly
 */
export async function printDebtStatementDirectly(statement: any, storeCode?: string): Promise<void> {
  const payload = buildDebtStatementPayload(statement);
  await directPrintDebtStatement(payload, storeCode);
}

/**
 * Direct Print Action for Debt Summary
 */
export async function directPrintDebtSummary(payload: any, storeCode?: string): Promise<void> {
  const template = getTemplate('debtSummary', storeCode);
  const html = generateUniversalPrintDocument(template, payload, { isPreview: false });
  await printHtmlDirectly(html);
}

/**
 * Convenience helper to print Debt Summary directly
 */
export async function printDebtSummaryDirectly(report: any, storeCode?: string): Promise<void> {
  const payload = buildDebtSummaryPayload(report);
  await directPrintDebtSummary(payload, storeCode);
}
