/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderQuoteHtml } from '../lib/printEngine/renderers/quoteRenderer';
import {
  buildSalesInvoicePayload,
  buildReturnInvoicePayload,
  buildQuotePayload
} from '../lib/printEngine/payloadBuilders';
import type { PosDocumentState } from '../types/sales';

describe('Invoice Print Unit Price & Discount Cutoff Regression (Real Print Photo Verification)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Real invoice from photo: Đơn giá 2.100.000 and 3.720.000 render fully with 14% width and dense class (no cutoff)', () => {
    const template = getTemplate('sales');
    const payload = {
      date: '12/10/2026',
      customer: {
        name: 'A BÌNH NHẬT CHÁNH',
        address: 'TRUONG CAP 2 NHAT CHANH',
        phone: '0818124268'
      },
      lines: [
        {
          index: 1,
          productName: 'KEO DAN GACH WEBER',
          unit: 'B',
          quantity: 12,
          unitPrice: 280000,
          discountAmount: 0,
          lineTotal: 3360000
        },
        {
          index: 2,
          productName: 'QUẠT TRẦN',
          unit: 'cái',
          quantity: 1,
          unitPrice: 2100000,
          discountAmount: 0,
          lineTotal: 2100000
        },
        {
          index: 3,
          productName: 'QUẠT TRẦN',
          unit: 'cái',
          quantity: 2,
          unitPrice: 3720000,
          discountType: 'percent',
          discountValue: 40,
          discountAmount: 0,
          lineTotal: 7440000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 12900000,
        discountAmount: 0,
        grandTotal: 12900000,
        paidAmount: 0,
        remainingDebt: 12900000,
        amountInWords: 'Mười hai triệu chín trăm nghìn đồng'
      }
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // Verify column widths: STT 5.0%, Tên hàng 15.5%, Ghi chú 30.0%, ĐVT 7.5%, SL 7.5%, Đơn giá 14.0%, CK 6.0%, T.Tiền 14.5%
    expect(html).toContain('width: 5%;');
    expect(html).toContain('width: 15.5%;');
    expect(html).toContain('width: 30%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 7.5%;');
    expect(html).toContain('width: 14%;');
    expect(html).toContain('width: 14.5%;');

    // Verify full numbers rendered in the HTML without truncation
    expect(html).toContain('2.100.000');
    expect(html).toContain('3.720.000');
    expect(html).toContain('280.000');
    expect(html).toContain('3.360.000');
    expect(html).toContain('7.440.000');
    expect(html).toContain('12.900.000');

    // Both 2.100.000 and 3.720.000 have 9 chars and must apply data-cell-dense-number to prevent overflow
    expect(html).toContain('class="data-cell-number data-cell-price data-cell-dense-number">2.100.000</td>');
    expect(html).toContain('class="data-cell-number data-cell-price data-cell-dense-number">3.720.000</td>');

    // Percent discount renders as "40%" in CK column
    expect(html).toContain('>40%<');

    // Summary and footer preserved
    expect(html).toContain('CỘNG');
    expect(html).toContain('Mười hai triệu chín trăm nghìn đồng');
    expect(html).toContain('A BÌNH NHẬT CHÁNH');
  });

  it('2. Amount discount (Chiết khấu tiền) and long unit price: fits cleanly with compact padding and dense classes', () => {
    const template = getTemplate('sales');
    const payload = {
      date: '12/10/2026',
      customer: { name: 'Khách Hàng VIP' },
      lines: [
        {
          index: 1,
          productName: 'BỘ BÀN ĂN GỖ SỒI CAO CẤP',
          unit: 'Bộ',
          quantity: 1,
          unitPrice: 15500000,
          discountType: 'amount',
          discountValue: 500000,
          discountAmount: 500000,
          lineTotal: 15000000
        },
        {
          index: 2,
          productName: 'TỦ BẾP ACRYLIC AN CƯỜNG',
          unit: 'Mét',
          quantity: 3,
          unitPrice: 125000000,
          discountType: 'amount',
          discountValue: 1500000,
          discountAmount: 1500000,
          lineTotal: 373500000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 388500000,
        amountInWords: 'Ba trăm tám mươi tám triệu năm trăm nghìn đồng'
      }
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // Long prices receive dense styling
    expect(html).toContain('15.500.000');
    expect(html).toContain('125.000.000');
    expect(html).toContain('data-cell-dense-number">15.500.000</td>');
    expect(html).toContain('data-cell-very-dense-number">125.000.000</td>');

    // Amount discount values formatted as currency in CK column
    expect(html).toContain('>500.000<');
    expect(html).toContain('>1.500.000<');
    expect(html).toContain('data-cell-very-dense-number">1.500.000</td>');
  });

  it('3. Sales invoice retains all 8 columns including CK column even when no discount is present', () => {
    const template = getTemplate('sales');
    const payload = {
      date: '12/10/2026',
      customer: { name: 'Khách Không Giảm Giá' },
      lines: [
        {
          index: 1,
          productName: 'SƠN NƯỚC NGOẠI THẤT DULUX WEATHER SHIELD',
          unit: 'Thùng',
          quantity: 5,
          unitPrice: 2850000,
          discountAmount: 0,
          lineTotal: 14250000
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // CK column is retained
    expect(html).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);

    // 8 column widths according to specification
    expect(html).toContain('width: 5%;');   // STT
    expect(html).toContain('width: 15.5%;');  // Tên hàng
    expect(html).toContain('width: 30%;');  // Ghi chú
    expect(html).toContain('width: 7.5%;'); // ĐVT
    expect(html).toContain('width: 7.5%;');   // SL
    expect(html).toContain('width: 14%;');  // Đơn giá
    expect(html).toContain('width: 6%;');   // CK
    expect(html).toContain('width: 14.5%;'); // T.Tiền
  });

  it('4. Generated print document CSS includes compact padding for data-cell-price and numeric columns', () => {
    const template = getTemplate('sales');
    const doc = generateSalesInvoicePrintDocument(template, { lines: [] });

    expect(doc).toContain('.data-cell-price');
    expect(doc).toContain('.data-cell-total');
    expect(doc).toContain('.data-cell-discount');
    expect(doc).toContain('padding-left: 2px !important;');
    expect(doc).toContain('padding-right: 3px !important;');
    expect(doc).toContain('font-variant-numeric: tabular-nums;');
  });

  it('5. Auto-migrates saved template with old 11.5% unitPrice column up to 14.0%', () => {
    const savedOldTemplate = {
      documentKind: 'sales',
      version: 5,
      company: {
        name: 'SHOWROOM TRUNG TÂM BẾN LỨC',
        details: 'HOTLINE: 0867833686'
      },
      table: {
        columns: [
          { key: 'index', label: 'STT', widthPercent: 6.0 },
          { key: 'productName', label: 'Tên Hàng', widthPercent: 26.0 },
          { key: 'note', label: 'Ghi chú', widthPercent: 12.0 },
          { key: 'unit', label: 'ĐVT', widthPercent: 8.5 },
          { key: 'quantity', label: 'SL', widthPercent: 6.5 },
          { key: 'unitPrice', label: 'Đơn giá', widthPercent: 11.5 },
          { key: 'discount', label: 'CK', widthPercent: 10.0 },
          { key: 'lineTotal', label: 'T.Tiền', widthPercent: 19.5 }
        ]
      }
    };
    localStorage.setItem('ezisale_print_template_CS01_sales', JSON.stringify(savedOldTemplate));

    const migrated = getTemplate('sales', 'CS01');
    const priceCol = migrated.table?.columns.find((c) => c.key === 'unitPrice');
    expect(priceCol?.widthPercent).toBe(14.0);

    const qtyCol = migrated.table?.columns.find((c) => c.key === 'quantity');
    expect(qtyCol?.widthPercent).toBe(7.5);

    const totalCol = migrated.table?.columns.find((c) => c.key === 'lineTotal');
    expect(totalCol?.widthPercent).toBe(14.5);

    // Preserves store information
    expect(migrated.company?.name).toBe('SHOWROOM TRUNG TÂM BẾN LỨC');
  });

  it('6. Quote and Return templates also benefit from rebalanced columns and dense price classes', () => {
    const quoteTemplate = getTemplate('quote');
    const returnTemplate = getTemplate('return');

    const quoteCols = quoteTemplate.table?.columns || [];
    const returnCols = returnTemplate.table?.columns || [];

    expect(quoteCols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);
    expect(returnCols.find((c) => c.key === 'unitPrice')?.widthPercent).toBe(14.0);

    const payload = {
      lines: [
        {
          index: 1,
          productName: 'QUẠT TRẦN',
          unit: 'cái',
          quantity: 2,
          unitPrice: 3720000,
          discountAmount: 100000,
          lineTotal: 7340000
        }
      ]
    };

    const quoteHtml = renderQuoteHtml(quoteTemplate, payload);
    const returnHtml = renderReturnHtml(returnTemplate, payload);

    expect(quoteHtml).toContain('class="data-cell-number data-cell-price data-cell-dense-number">3.720.000</td>');
    expect(returnHtml).toContain('class="data-cell-number data-cell-price data-cell-dense-number">3.720.000</td>');
  });

  it('7. Cột Đơn giá hiển thị đúng đơn giá gốc trước chiết khấu (basePrice), cột CK hiển thị riêng theo % hoặc VND, và T.Tiền đúng', () => {
    const template = getTemplate('sales');
    const doc = {
      id: 'doc-original-unitprice',
      code: 'HD_TEST_ORIG_PRICE',
      kind: 'sales',
      status: 'completed',
      customer: {
        id: 'c1',
        name: 'ĐẠI LÝ NGUYỄN VĂN A',
        address: 'Bình Chánh, TP.HCM',
        phone: '0908123456'
      },
      items: [
        // 1. Chiết khấu theo phần trăm: Đơn giá gốc 200.000, giảm 20%, SL 2 -> Giá bán 160.000, T.Tiền 320.000
        {
          index: 1,
          id: 'item-pct',
          productId: 'p-pct',
          code: 'SP-01',
          name: 'GẠCH CERAMIC BÓNG KIẾNG 60X60',
          unit: 'Hộp',
          quantity: 2,
          basePrice: 200000,
          price: 160000,
          discountType: 'percent' as const,
          discountValue: 20,
          total: 320000
        },
        // 2. Chiết khấu theo số tiền VND: Đơn giá gốc 500.000, giảm 50.000, SL 3 -> Giá bán 450.000, T.Tiền 1.350.000
        {
          index: 2,
          id: 'item-amt',
          productId: 'p-amt',
          code: 'SP-02',
          name: 'KEO DÁN GẠCH CHUYÊN DỤNG WEBER',
          unit: 'Bao',
          quantity: 3,
          basePrice: 500000,
          price: 450000,
          discountType: 'amount' as const,
          discountValue: 50000,
          total: 1350000
        },
        // 3. Không có chiết khấu: Đơn giá gốc 280.000, SL 1 -> Giá bán 280.000, T.Tiền 280.000
        {
          index: 3,
          id: 'item-none',
          productId: 'p-none',
          code: 'SP-03',
          name: 'SƠN NƯỚC NỘI THẤT CAO CẤP DULUX',
          unit: 'Thùng',
          quantity: 1,
          basePrice: 280000,
          price: 280000,
          discountValue: 0,
          total: 280000
        }
      ],
      discount: 0,
      fee: 0,
      paidAmount: 1950000,
      paymentMethod: 'cash',
      createdAt: '2026-10-12T14:00:00Z'
    } as unknown as PosDocumentState;

    const payload = buildSalesInvoicePayload(doc);
    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // 1. Cột Đơn giá phải hiển thị đơn giá gốc (basePrice) trước chiết khấu
    // Gạch ceramic: 200.000 (KHÔNG phải giá sau CK 160.000)
    expect(html).toContain('class="data-cell-number data-cell-price">200.000</td>');
    // Keo dán gạch: 500.000 (KHÔNG phải giá sau CK 450.000)
    expect(html).toContain('class="data-cell-number data-cell-price">500.000</td>');
    // Sơn nước: 280.000
    expect(html).toContain('class="data-cell-number data-cell-price">280.000</td>');
    // Tuyệt đối không hiển thị giá sau CK ở cột Đơn giá
    expect(html).not.toContain('class="data-cell-number data-cell-price">160.000</td>');
    expect(html).not.toContain('class="data-cell-number data-cell-price">450.000</td>');

    // 2. Cột CK hiển thị riêng đúng loại % hoặc VND
    expect(html).toContain('>20%<');
    expect(html).toContain('class="data-cell-number data-cell-discount data-cell-dense-number">50.000</td>');

    // 3. Cột T.Tiền giữ nguyên tính đúng sau chiết khấu
    expect(html).toContain('class="data-cell-number data-cell-total">320.000</td>');
    expect(html).toContain('class="data-cell-number data-cell-total data-cell-dense-number">1.350.000</td>');
    expect(html).toContain('class="data-cell-number data-cell-total">280.000</td>');

    // 4. Tổng tiền giữ nguyên
    expect(html).toContain('1.950.000');
  });

  it('8. buildSalesInvoicePayload, buildReturnInvoicePayload, buildQuotePayload map unitPrice to basePrice without altering debt or totals', () => {
    // A. Sales Invoice Payload
    const salesDoc = {
      id: 'doc-payload-check',
      code: 'HD00099',
      kind: 'sales',
      status: 'completed',
      customer: { id: 'c2', name: 'Khách Đại Lý', phone: '0909999888' },
      items: [
        {
          index: 1,
          productId: 'p-1',
          name: 'GẠCH CERAMIC',
          quantity: 2,
          basePrice: 200000,
          price: 160000,
          discountType: 'percent' as const,
          discountValue: 20,
          total: 320000
        }
      ],
      discount: 20000,
      paidAmount: 250000,
      createdAt: '2026-10-12T10:00:00Z'
    } as unknown as PosDocumentState;
    const salesPayload = buildSalesInvoicePayload(salesDoc);
    expect(salesPayload.lines[0].unitPrice).toBe(200000); // Original base price
    expect(salesPayload.lines[0].salePrice).toBe(160000); // Post-discount price
    expect(salesPayload.lines[0].lineTotal).toBe(320000); // Untouched line total
    expect(salesPayload.summary.linesTotal).toBe(320000);
    expect(salesPayload.summary.grandTotal).toBe(300000); // 320.000 - 20.000
    expect(salesPayload.summary.paidAmount).toBe(250000);

    // B. Return Invoice Payload
    const returnDoc = {
      id: 'ret-doc-check',
      code: 'TH00099',
      kind: 'return',
      status: 'completed',
      customer: { id: 'c3', name: 'Khách Đổi Trả', phone: '0901112222' },
      items: [
        {
          index: 1,
          productId: 'p-ret',
          name: 'HÀNG TRẢ LẠI',
          quantity: 2,
          basePrice: 300000,
          price: 270000,
          discountType: 'percent' as const,
          discountValue: 10,
          total: 540000,
          lineKind: 'return'
        },
        {
          index: 2,
          productId: 'p-exc',
          name: 'HÀNG ĐỔI / MUA THÊM',
          quantity: 1,
          basePrice: 400000,
          price: 380000,
          discountType: 'amount' as const,
          discountValue: 20000,
          total: 380000,
          lineKind: 'exchange'
        }
      ],
      discount: 0,
      paidAmount: 160000,
      createdAt: '2026-10-12T10:00:00Z'
    } as unknown as PosDocumentState;
    const returnPayload = buildReturnInvoicePayload(returnDoc);
    const returnLine = returnPayload.sections[0].lines[0];
    const exchangeLine = returnPayload.sections[1].lines[0];

    expect(returnLine.unitPrice).toBe(300000); // Original base price
    expect(returnLine.discountText).toBe('10%');
    expect(returnLine.lineTotal).toBe(540000);

    expect(exchangeLine.unitPrice).toBe(400000); // Original base price
    expect(exchangeLine.discountText).toBe('20.000');
    expect(exchangeLine.lineTotal).toBe(380000);

    // C. Quote Payload
    const quotePayload = buildQuotePayload(salesDoc);
    expect(quotePayload.lines[0].unitPrice).toBe(200000);
    expect(quotePayload.lines[0].salePrice).toBe(160000);
    expect(quotePayload.lines[0].lineTotal).toBe(320000);
  });

  it('9. Hóa đơn không có chiết khấu: duy trì đủ 8 cột bao gồm CK, đơn giá hiển thị đầy đủ ở độ rộng 15.0%', () => {
    const template = getTemplate('sales');
    const doc = {
      id: 'doc-no-discount',
      code: 'HD_NO_DISCOUNT',
      kind: 'sales',
      status: 'completed',
      customer: { id: 'c4', name: 'Khách Mua Chuẩn' },
      items: [
        {
          index: 1,
          productId: 'p-std',
          name: 'GẠCH CERAMIC PRIME 60X60',
          quantity: 10,
          basePrice: 350000,
          price: 350000,
          discountValue: 0,
          total: 3500000
        }
      ],
      discount: 0,
      paidAmount: 3500000,
      createdAt: '2026-10-12T11:00:00Z'
    } as unknown as PosDocumentState;

    const payload = buildSalesInvoicePayload(doc);
    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // CK column is retained
    expect(html).toMatch(/<th[^>]*>\s*CK\s*<\/th>/);
    // Unit price is 350.000 with 14% column
    expect(html).toContain('width: 14%;');
    expect(html).toContain('class="data-cell-number data-cell-price">350.000</td>');
    expect(html).toContain('3.500.000');
  });
});
