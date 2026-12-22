/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderCustomerHistoryHtml } from '../lib/printEngine/customerHistoryRenderer';
import { generateUniversalPrintDocument } from '../lib/printEngine/renderers/universalRenderer';

describe('Print Template Width Rebalancing & Adaptive Columns Regression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Return template renders 8-column layout matching sales invoice structure with 30% note column', () => {
    const template = getTemplate('return');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'GẠCH MEN OP TUONG 30X60 TRANG MEN BONG CAO CAP',
          note: 'Giao tại công trình',
          unit: 'Thùng',
          quantity: 20,
          unitPrice: 195000,
          discountAmount: 0,
          lineTotal: 3900000,
          isReturn: true
        }
      ]
    };

    const html = renderReturnHtml(template, payload, { isPreview: false });
    
    // Return invoice matches sales invoice column structure
    expect(html).toContain('width: 30%;');
    expect(html).toContain('width: 15.5%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 14%;');
    expect(html).toContain('width: 14.5%;');
    expect(html).toContain('width: 5%;');
    // Long product name receives compact styling class
    expect(html).toContain('data-cell-long-text');
  });

  it('2. Return template retains 30% note and 15.5% name column width matching sales invoice when discount is present', () => {
    const template = getTemplate('return');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'KEO CHÀ RON WEBER COLOR CLASSIC',
          note: 'Hàng nguyên bao',
          unit: 'Bao',
          quantity: 5,
          unitPrice: 35000,
          discountAmount: 5000,
          lineTotal: 170000,
          isReturn: true
        }
      ]
    };

    const html = renderReturnHtml(template, payload, { isPreview: false });
    
    // Matches sales invoice note=30%, name=15.5%, unit=7.5%, ck=6%
    expect(html).toContain('width: 30%;');
    expect(html).toContain('width: 15.5%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 6%;');
    expect(html).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
  });

  it('3. Sales invoice template renders 8-column layout with CK column even when no discount is present', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'XI MĂNG HÀ TIÊN ĐA DỤNG PCB40',
          unit: 'Bao',
          quantity: 50,
          unitPrice: 92000,
          discountAmount: 0,
          lineTotal: 4600000
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    
    expect(html).toContain('width: 5%;');
    expect(html).toContain('width: 15.5%;');
    expect(html).toContain('width: 30%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 14%;');
    expect(html).toContain('width: 6%;');
    expect(html).toContain('width: 14.5%;');
    expect(html).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
  });

  it('4. Sales invoice template retains CK column and allocates 15.5% to productName when discount is present', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'XI MĂNG HÀ TIÊN ĐA DỤNG PCB40',
          unit: 'Bao',
          quantity: 50,
          unitPrice: 92000,
          discountAmount: 100000,
          lineTotal: 4500000
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    
    expect(html).toContain('width: 15.5%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 30%;');
    expect(html).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
  });

  it('5. Debt statement allocates 18.0% to description with sum exactly 100%', () => {
    const template = getTemplate('debtStatement');
    const cols = template.table?.columns || [];
    const descCol = cols.find((c) => c.key === 'description');
    expect(descCol?.widthPercent).toBe(18.0);

    const totalWidth = cols.reduce((sum, c) => sum + c.widthPercent, 0);
    expect(totalWidth).toBeCloseTo(100, 5);
  });

  it('6. Customer history allocates 25.5% to productName with sum exactly 100%', () => {
    const template = getTemplate('history');
    const cols = template.table?.columns || [];
    const nameCol = cols.find((c) => c.key === 'productName');
    expect(nameCol?.widthPercent).toBe(25.5);

    const totalWidth = cols.reduce((sum, c) => sum + c.widthPercent, 0);
    expect(totalWidth).toBeCloseTo(100, 5);
  });

  it('7. Auto-migrates old localStorage template (v1 with 18.5% width) to v10 while preserving store info', () => {
    // Simulate user having an old version 1 template in localStorage with customized company info
    const oldSavedTemplate = {
      documentKind: 'sales',
      version: 1,
      company: {
        name: 'VẬT LIỆU XÂY DỰNG BA SƠN',
        details: 'HOTLINE: 0987654321',
        fontSizePt: 15,
        bold: true,
        align: 'left'
      },
      table: {
        columns: [
          { key: 'index', label: 'STT', widthPercent: 6.5 },
          { key: 'productName', label: 'Tên Hàng', widthPercent: 18.5 },
          { key: 'note', label: 'Ghi chú', widthPercent: 15.0 },
          { key: 'unit', label: 'ĐVT', widthPercent: 8.0 },
          { key: 'quantity', label: 'SL', widthPercent: 9.0 },
          { key: 'unitPrice', label: 'Đơn giá', widthPercent: 14.5 },
          { key: 'discount', label: 'CK', widthPercent: 13.0 },
          { key: 'lineTotal', label: 'T.Tiền', widthPercent: 15.5 }
        ]
      }
    };
    localStorage.setItem('ezisale_print_template_sales', JSON.stringify(oldSavedTemplate));

    // Calling getTemplate should automatically migrate to version 10 with rebalanced columns
    const migrated = getTemplate('sales');
    expect(migrated.version).toBe(10);
    // Preserves store information!
    expect(migrated.company?.name).toBe('VẬT LIỆU XÂY DỰNG BA SƠN');
    expect(migrated.company?.details).toBe('HOTLINE: 0987654321');
    // Upgrades column widths!
    const productNameCol = migrated.table?.columns.find((c) => c.key === 'productName');
    expect(productNameCol?.widthPercent).toBe(15.5);
    const noteCol = migrated.table?.columns.find((c) => c.key === 'note');
    expect(noteCol?.widthPercent).toBe(30.0);
    const unitCol = migrated.table?.columns.find((c) => c.key === 'unit');
    expect(unitCol?.widthPercent).toBe(7.5);
    const qtyCol = migrated.table?.columns.find((c) => c.key === 'quantity');
    expect(qtyCol?.widthPercent).toBe(7.5);
    const indexCol = migrated.table?.columns.find((c) => c.key === 'index');
    expect(indexCol?.widthPercent).toBe(5.0);

    // Verify localStorage was updated to version 10
    const updatedRaw = localStorage.getItem('ezisale_print_template_sales');
    const updatedParsed = JSON.parse(updatedRaw!);
    expect(updatedParsed.version).toBe(10);
  });

  it('8. Large financial amounts, large quantities and long unit names apply dense formatting classes to prevent overlap', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'GẠCH MEN OP TUONG 60X120 CAO CAP THỦ ĐỨC',
          unit: 'Bao 50kg',
          quantity: 12500,
          unitPrice: 15500000,
          discountAmount: 0,
          lineTotal: 193750000000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 193750000000
      }
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    // Long unit receives dense unit styling
    expect(html).toContain('data-cell-dense-unit');
    // Large values receive dense number styling
    expect(html).toContain('data-cell-dense-number');
    expect(html).toContain('193.750.000.000');
  });

  it('9. Exact user test case: 13-digit numbers (1.231.231.231) apply very-dense class and overflow:hidden is applied to table cells', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'Xi măng Insee Đa Dụng PCB40',
          unit: 'Bao 50kg',
          quantity: 1,
          unitPrice: 89000,
          discountAmount: 0,
          lineTotal: 89000
        },
        {
          index: 2,
          productName: '6060',
          unit: 'MÉT',
          quantity: 1,
          unitPrice: 1231231231,
          discountAmount: 0,
          lineTotal: 1231231231
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 1231320231
      }
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });
    // Unit "Bao 50kg" has 8 chars, gets dense unit styling
    expect(html).toContain('data-cell-dense-unit');
    // Price "1.231.231.231" has 13 chars, gets very-dense styling
    expect(html).toContain('data-cell-very-dense-number');
    expect(html).toContain('1.231.231.231');

    const fullDoc = generateUniversalPrintDocument(template, payload, { isPreview: false });
    // Base styles contain overflow: hidden on td
    expect(fullDoc).toContain('overflow: hidden;');
  });
});
