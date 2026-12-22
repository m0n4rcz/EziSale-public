import { PrintTemplate } from '../types';
import { DOCUMENT_REGISTRY } from '../templateStorage';

function ensureTemplatePage(template: PrintTemplate): PrintTemplate {
  if (template?.page?.paperSize && template?.page?.orientation) {
    return template;
  }
  const kind = template?.documentKind || 'sales';
  const def = DOCUMENT_REGISTRY[kind] || DOCUMENT_REGISTRY.sales;
  const defaultPage = def?.defaultTemplate?.page || {
    paperSize: def?.pageSpec?.paperSize || 'A5',
    orientation: def?.pageSpec?.orientation || 'portrait',
    marginTopMm: 4,
    marginBottomMm: 4,
    marginLeftMm: 6,
    marginRightMm: 6
  };
  return {
    ...template,
    page: {
      ...defaultPage,
      ...(template?.page || {})
    }
  };
}

export function renderDocumentHtml(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const safeTemplate = ensureTemplatePage(template);
  const def = DOCUMENT_REGISTRY[safeTemplate.documentKind] || DOCUMENT_REGISTRY.sales;
  return def.renderer(safeTemplate, payload, options);
}

export function generateUniversalPrintDocument(
  template: PrintTemplate,
  payload: any,
  options: { isPreview?: boolean; isTemplateEditor?: boolean } = {}
): string {
  const safeTemplate = ensureTemplatePage(template);
  const def = DOCUMENT_REGISTRY[safeTemplate.documentKind] || DOCUMENT_REGISTRY.sales;
  return def.documentGenerator(safeTemplate, payload, options);
}
