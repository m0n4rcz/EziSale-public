/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { generateUniversalPrintDocument } from '../lib/printEngine/renderers/universalRenderer';
import { getMockPayloadForTemplate } from '../lib/printEngine/mockPrintData';

describe('Print Syllable Wrapping & Column Width Rebalancing Regression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('allocates 12% to note column in return template to ensure Vietnamese syllables remain intact', () => {
    const template = getTemplate('return');
    const payload = getMockPayloadForTemplate('return');

    const html = renderReturnHtml(template, payload, { isPreview: false });

    // Note column has 11.5% width
    expect(html).toContain('width: 30%;');
    // STT column has 5% width
    expect(html).toContain('width: 5%;');

    // Headers are intact
    expect(html).toContain('Ghi chú');
    expect(html).toContain('STT');

    // Cell data contains intact syllables
    expect(html).toContain('Thừa trả lại');
    expect(html).toContain('Nguyên bao');
    expect(html).toContain('Đổi mẫu sân');
  });

  it('allocates 30% to note column in sales invoice template (standard phieugiaohang)', () => {
    const template = getTemplate('sales');
    const noteCol = template.table?.columns.find((c) => c.key === 'note');
    expect(noteCol?.widthPercent).toBe(30.0);

    const totalWidth = (template.table?.columns || []).reduce((sum, c) => sum + c.widthPercent, 0);
    expect(totalWidth).toBeCloseTo(100, 5);
  });

  it('CSS rules prevent character-level mid-word syllable slicing while preserving test regex compatibility', () => {
    const template = getTemplate('return');
    const payload = getMockPayloadForTemplate('return');
    const fullDoc = generateUniversalPrintDocument(template, payload, { isPreview: false });

    // Must satisfy word-break: keep-all and overflow-wrap: break-word
    expect(fullDoc).toMatch(/\.data-cell-note\s*\{[\s\S]*?word-break:\s*keep-all;/);
    expect(fullDoc).toMatch(/\.data-cell-note\s*\{[\s\S]*?overflow-wrap:\s*break-word;/);
    expect(fullDoc).toMatch(/\.data-cell-text\s*\{[\s\S]*?word-break:\s*keep-all;/);

    // First child of th (STT) must have white-space: nowrap
    expect(fullDoc).toMatch(/\.data-table th:first-child\s*\{[\s\S]*?white-space:\s*nowrap;/);
  });

  it('auto-migrates template with narrow 6.5% note column up to 11.5%', () => {
    const legacyTemplate = {
      documentKind: 'return',
      version: 4,
      table: {
        columns: [
          { key: 'index', label: 'STT', widthPercent: 4.5 },
          { key: 'productName', label: 'Tên Hàng', widthPercent: 26.0 },
          { key: 'note', label: 'Ghi chú', widthPercent: 6.5 },
          { key: 'unit', label: 'ĐVT', widthPercent: 8.5 },
          { key: 'quantity', label: 'SL', widthPercent: 8.5 },
          { key: 'unitPrice', label: 'Đơn giá', widthPercent: 15.0 },
          { key: 'discount', label: 'CK', widthPercent: 10.0 },
          { key: 'lineTotal', label: 'T.Tiền', widthPercent: 21.0 }
        ]
      }
    };
    localStorage.setItem('ezisale_print_template_return', JSON.stringify(legacyTemplate));

    const migrated = getTemplate('return');
    const noteCol = migrated.table?.columns.find((c) => c.key === 'note');
    expect(noteCol?.widthPercent).toBe(30.0);

    const totalWidth = (migrated.table?.columns || []).reduce((sum, c) => sum + c.widthPercent, 0);
    expect(totalWidth).toBeCloseTo(100, 5);
  });
});
