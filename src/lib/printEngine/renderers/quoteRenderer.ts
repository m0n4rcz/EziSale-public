import { PrintTemplate } from '../types';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from './salesInvoiceRenderer';

export function renderQuoteHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  return renderSalesInvoiceHtml(template, payload, options);
}

export function generateQuotePrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean } = {}
): string {
  return generateSalesInvoicePrintDocument(template, payload, options);
}
