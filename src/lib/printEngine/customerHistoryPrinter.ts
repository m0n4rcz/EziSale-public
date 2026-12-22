import {
  CustomerHistoryTemplateModel,
  DEFAULT_CUSTOMER_HISTORY_TEMPLATE
} from './customerHistoryTemplate';
import {
  renderCustomerHistoryHtml,
  getCustomerHistoryStyles
} from './customerHistoryRenderer';
import { escapeHtml } from './renderers/commonStyles';
import { fetchCustomerHistoryPrintData } from '../api';
import { printHtmlDirectly } from './directPrinter';

import { getTemplate } from './templateStorage';

/**
 * Direct print utility for Customer History (Template/lichsu.xlsx prototype):
 * 1. Fetches SQLite print payload via fast JSON endpoint (/api/print-engine/customer-history/:id).
 * 2. Compiles HTML/CSS with exact lichsu.xlsx formatting.
 * 3. Sends the rendered document through the shared serialized browser print queue.
 * 4. Bypasses in-app modal preview completely.
 */
export async function printCustomerHistoryDirectly(
  customerId: string,
  fromDate: string,
  toDate: string,
  filter: 'all' | 'sales' | 'return' = 'all',
  customTemplate?: CustomerHistoryTemplateModel,
  storeCode?: string
): Promise<void> {
  // 1. Resolve template (custom from param, or scoped from getTemplate('history', storeCode))
  let template = customTemplate;
  if (!template && typeof window !== 'undefined') {
    try {
      const unified = getTemplate('history', storeCode);
      if (unified) {
        template = unified as unknown as CustomerHistoryTemplateModel;
      }
    } catch {
      // ignore
    }
  }
  if (!template) {
    template = DEFAULT_CUSTOMER_HISTORY_TEMPLATE;
  }

  // 2. Fetch Customer History print data
  const res = await fetchCustomerHistoryPrintData(customerId, fromDate, toDate, filter, template);
  const payload = res.payload;

  // 3. Render print document HTML & CSS styles
  const cssStyles = getCustomerHistoryStyles(template);
  const bodyContent = renderCustomerHistoryHtml(template, payload, { isPreview: false });
  const printDocHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(template.title?.text || 'Lịch sử mua hàng')} - ${escapeHtml(payload?.header?.customerName || '')}</title>
  <style>${cssStyles}</style>
</head>
<body>
  ${bodyContent}
</body>
</html>`;

  // 4. Use the shared serialized print queue so this document cannot overwrite
  // another invoice/report that is still waiting for fonts or the print dialog.
  await printHtmlDirectly(printDocHtml);
}
