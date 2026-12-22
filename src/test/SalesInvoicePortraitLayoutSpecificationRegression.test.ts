import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml, generateReturnPrintDocument } from '../lib/printEngine/renderers/returnRenderer';
import { renderCustomerHistoryHtml, generateCustomerHistoryPrintDocument } from '../lib/printEngine/customerHistoryRenderer';
import { UNIFIED_PORTRAIT_TOKENS } from '../lib/printEngine/renderers/commonStyles';

describe('Sales Invoice Portrait Layout Specification (Phiếu Giao Hàng - Revised)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const samplePayload = {
    date: '14/10/2026',
    customer: {
      name: 'ANH BÌNH NHẬT CHÁNH - KHÁCH HÀNG VIP ĐẶC BIỆT',
      address: 'SỐ NHÀ 123, ẤP 3, TUYẾN TỈNH LỘ 832, XÃ NHẬT CHÁNH, HUYỆN BẾN LỨC, TỈNH LONG AN, VIỆT NAM',
      phone: '0908123456'
    },
    lines: [
      {
        index: 1,
        productName: 'GẠCH ỐP LÁT MEN BÓNG KÍNH 60x120 CAO CẤP LOẠI 1 MÀU XÁM KÈM_MA_SAN_PHAM_RAT_DAI_LIEN_TUC_KHONG_KHOANG_TRANG_1234567890',
        note: 'GIAO BUỔI SÁNG SỚM TRƯỚC 9H CHO CÔNG TRÌNH ĐANG CHỜ',
        unit: 'Thùng carton',
        quantity: 66.06,
        unitPrice: 1234567890,
        discountAmount: 0,
        lineTotal: 12345678900
      }
    ],
    summary: {
      totalLabel: 'CỘNG',
      linesTotal: 12345678900,
      previousDebt: 5000000,
      discountAmount: 100000,
      grandTotal: 12245678900,
      paidAmount: 2245678900,
      remainingDebt: 15000000000,
      amountInWords: 'Mười lăm tỷ đồng'
    }
  };

  it('1. SỐ DÒNG HÀNG: số dòng dữ liệu đúng bằng số mặt hàng (1, 2, 12 mặt hàng, không dòng trống)', () => {
    const template = getTemplate('sales');

    // Case 1: 1 line
    const html1 = renderSalesInvoiceHtml(template, { lines: [samplePayload.lines[0]] });
    const rows1 = (html1.match(/<tr class="data-row">/g) || []).length;
    expect(rows1).toBe(1);
    expect(html1).not.toContain('data-row-empty');

    // Case 2: 2 lines
    const html2 = renderSalesInvoiceHtml(template, {
      lines: [
        samplePayload.lines[0],
        { ...samplePayload.lines[0], index: 2, productName: 'KEO CHÀ RON WEBER' }
      ]
    });
    const rows2 = (html2.match(/<tr class="data-row">/g) || []).length;
    expect(rows2).toBe(2);
    expect(html2).not.toContain('data-row-empty');

    // Case 3: 12 lines
    const twelveLines = Array.from({ length: 12 }, (_, i) => ({
      ...samplePayload.lines[0],
      index: i + 1,
      productName: `MẶT HÀNG SỐ ${i + 1}`
    }));
    const html12 = renderSalesInvoiceHtml(template, { lines: twelveLines });
    const rows12 = (html12.match(/<tr class="data-row">/g) || []).length;
    expect(rows12).toBe(12);
    expect(html12).not.toContain('data-row-empty');

    // Table rows protect from page breaks
    expect(html12).toContain('page-break-inside: avoid;');
  });

  it('2. THÔNG TIN DÀI TRONG BẢNG: Tên hàng 60+ ký tự, từ liền dài 30+ ký tự, Ghi chú 40+ ký tự xuống dòng tự nhiên, không tràn vạch', () => {
    const template = getTemplate('sales');
    const html = renderSalesInvoiceHtml(template, samplePayload);

    // Text cells wrap with overflow-wrap: anywhere and word-break: break-word
    expect(html).toContain('overflow-wrap: anywhere;');
    expect(html).toContain('word-break: break-word;');
    expect(html).toContain('white-space: normal;');

    // Minimum height 5.4cqw and cell padding (0.8cqw vertical, 1.2cqw horizontal)
    expect(html).toContain('min-height: 5.4cqw;');
    expect(html).toContain('padding: 0.8cqw 1.2cqw;');

    // Vertical align middle for cells
    expect(html).toContain('vertical-align: middle;');
  });

  it('3. THÔNG TIN KHÁCH HÀNG: Tên khách dài và Địa chỉ 80+ ký tự xuống dòng từ 24% W đến 100% W, nhãn căn trên dòng đầu', () => {
    const template = getTemplate('sales');
    const html = renderSalesInvoiceHtml(template, samplePayload);

    // Customer info label pinned to top
    expect(html).toContain('align-items: flex-start;');
    expect(html).toContain('width: 24cqw;');

    // Customer value occupies 76cqw with auto-wrap
    expect(html).toContain('width: 76cqw;');
    expect(html).toContain('overflow-wrap: anywhere;');
    expect(html).toContain('min-height: 4.1cqw;');
  });

  it('4. Ô SỐ: SL thập phân (66.06), Đơn giá 9 số, Tổng tiền 10 số nowrap, tự giảm cỡ chữ khi dài', () => {
    const template = getTemplate('sales');
    const html = renderSalesInvoiceHtml(template, samplePayload);

    // Numbers never wrap
    expect(html).toContain('white-space: nowrap !important;');

    // Font reduction classes applied for 9+ digit price and 10+ digit total
    expect(html).toContain('.sales-invoice-portrait .data-cell-very-dense-number {\n      font-size: 1.84cqw !important;');
  });

  it('5. CHỮ "CỘNG" TO VÀ ĐẬM: font 3.2cqw, font-weight 700, số tổng 3.0cqw, cao tối thiểu 6.2cqw', () => {
    const template = getTemplate('sales');
    const html = renderSalesInvoiceHtml(template, samplePayload);

    // Total label has bold 700 and 3.2cqw
    expect(html).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-label {\n      font-size: 3.2cqw !important;\n      font-weight: 700 !important;');
    // Total value has bold 700 and 3.0cqw
    expect(html).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-value {\n      font-size: 3.0cqw !important;\n      font-weight: 700 !important;');
    // Row min-height 6.2cqw
    expect(html).toContain('min-height: 6.2cqw;');
  });

  it('6. TÊN CỬA HÀNG: hiển thị một khối liền mạch trong 0-55% W, không tách sai hay đè tiêu đề', () => {
    const template = getTemplate('sales');
    template.company = {
      name: 'SHOWROOM\tTRUNG TÂM\nBẾN LỨC',
      details: 'HOTLINE: 0867833686\nĐC: BẾN LỨC, LONG AN',
      fontSizePt: 15,
      detailsFontSizePt: 10,
      bold: true,
      align: 'left',
      visible: true
    };

    const html = renderSalesInvoiceHtml(template, samplePayload);

    // Whitespace normalized into single spaces, no \t or multi-spaces
    expect(html).toContain('SHOWROOM TRUNG TÂM BẾN LỨC');
    expect(html).not.toContain('SHOWROOM\t');

    // Company block is strictly 0-55% W
    expect(html).toContain('width: 55cqw; max-width: 55cqw;');

    // Title block is at 57%-100% W (margin-left: 2cqw)
    expect(html).toContain('width: 43cqw; max-width: 43cqw; margin-left: 2cqw;');
  });

  it('7. SỐ LIỆU TÀI CHÍNH & LOGIC: giữ nguyên toàn bộ cách tính tiền và định dạng số', () => {
    const template = getTemplate('sales');
    const doc = generateSalesInvoicePrintDocument(template, samplePayload);

    // Financial calculations and formatting preserved
    expect(doc).toContain('5.000.000'); // Nợ cũ
    expect(doc).toContain('100.000');   // Trừ chiết khấu
    expect(doc).toContain('12.245.678.900'); // Tổng tiền
    expect(doc).toContain('2.245.678.900');  // Trả
    expect(doc).toContain('15.000.000.000'); // Còn nợ
    expect(doc).toContain('Mười lăm tỷ đồng');
  });

  it('8. VIỆC 1 - DÒNG CỘNG: chữ "CỘNG" đậm 3.2cqw, số tổng đậm 3.0cqw, cao tối thiểu 6.2cqw, tự co giãn khi số dài', () => {
    const template = getTemplate('sales');

    // Case 1: Standard number (< 10 chars)
    const payloadStandard = {
      ...samplePayload,
      lines: [
        { ...samplePayload.lines[0], lineTotal: 500000 }
      ],
      summary: { ...samplePayload.summary, linesTotal: 500000 }
    };
    const htmlStandard = renderSalesInvoiceHtml(template, payloadStandard);
    expect(htmlStandard).toContain('500.000');
    expect(htmlStandard).toContain('class="data-cell-number total-value data-cell-total"');
    expect(htmlStandard).not.toContain('class="data-cell-number total-value data-cell-total total-value-dense"');
    expect(htmlStandard).not.toContain('class="data-cell-number total-value data-cell-total total-value-very-dense"');

    // Case 2: 10-11 chars formatted money (e.g. 100.000.000)
    const payloadDense = {
      ...samplePayload,
      lines: [
        { ...samplePayload.lines[0], lineTotal: 100000000 }
      ],
      summary: { ...samplePayload.summary, linesTotal: 100000000 }
    };
    const htmlDense = renderSalesInvoiceHtml(template, payloadDense);
    expect(htmlDense).toContain('100.000.000');
    expect(htmlDense).toContain('class="data-cell-number total-value data-cell-total total-value-dense"');

    // Case 3: 10 digits / 12+ chars formatted money (e.g. 1.234.567.890 -> 13 chars, scales to minimum 2.3cqw)
    const payload10Digits = {
      ...samplePayload,
      lines: [
        { ...samplePayload.lines[0], lineTotal: 1234567890 }
      ],
      summary: { ...samplePayload.summary, linesTotal: 1234567890 }
    };
    const html10Digits = renderSalesInvoiceHtml(template, payload10Digits);
    expect(html10Digits).toContain('1.234.567.890');
    expect(html10Digits).toContain('class="data-cell-number total-value data-cell-total total-value-very-dense"');

    // Typography rules in CSS
    expect(html10Digits).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-label {\n      font-size: 3.2cqw !important;\n      font-weight: 700 !important;');
    expect(html10Digits).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-value {\n      font-size: 3.0cqw !important;\n      font-weight: 700 !important;');
    expect(html10Digits).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-value.total-value-dense {\n      font-size: 2.6cqw !important;');
    expect(html10Digits).toContain('.sales-invoice-portrait .data-table tr.total-row td.total-value.total-value-very-dense {\n      font-size: 2.3cqw !important;');
  });

  it('9. VIỆC 2 - ĐỒNG BỘ PHIẾU TRẢ/ĐỔI HÀNG: A5 portrait, margins 4/4/6/6, header, customer, table, CỘNG, khối tổng tiền 12% W, chữ ký không nghiêng', () => {
    const returnTemplate = getTemplate('return');
    expect(returnTemplate.page.paperSize).toBe('A5');
    expect(returnTemplate.page.orientation).toBe('portrait');
    expect(returnTemplate.page.marginTopMm).toBe(4);
    expect(returnTemplate.page.marginBottomMm).toBe(4);
    expect(returnTemplate.page.marginLeftMm).toBe(6);
    expect(returnTemplate.page.marginRightMm).toBe(6);

    const returnPayload = {
      date: '14/10/2026',
      customer: {
        name: 'KHÁCH TRẢ HÀNG A',
        address: '123 ĐƯỜNG ABC, THÀNH PHỐ HỒ CHÍ MINH',
        phone: '0912345678'
      },
      returnLines: [
        {
          index: 1,
          productName: 'GẠCH MEN TRẢ 60x60',
          unit: 'Thùng',
          quantity: 5,
          unitPrice: 150000,
          discountAmount: 0,
          lineTotal: 750000
        }
      ],
      exchangeLines: [
        {
          index: 1,
          productName: 'GẠCH MEN ĐỔI 80x80',
          unit: 'Thùng',
          quantity: 2,
          unitPrice: 250000,
          discountAmount: 0,
          lineTotal: 500000
        }
      ],
      summary: {
        previousDebt: 1000000,
        returnValue: 750000,
        exchangeValue: 500000,
        difference: 250000,
        paidAmount: 250000,
        netBalanceAfter: 1000000,
        amountInWords: 'Hai trăm năm mươi nghìn đồng'
      }
    };

    const doc = generateReturnPrintDocument(returnTemplate, returnPayload);

    // Page styling
    expect(doc).toContain('@page {\n      size: A5 portrait;\n      margin: 4mm 6mm 4mm 6mm;\n    }');

    // Header 0-55% and 57-100%
    expect(doc).toContain('width: 55cqw; max-width: 55cqw;');
    expect(doc).toContain('width: 43cqw; max-width: 43cqw; margin-left: 2cqw;');

    // Customer info
    expect(doc).toContain('width: 24cqw;');
    expect(doc).toContain('width: 76cqw;');
    expect(doc).toContain('min-height: 4.1cqw;');

    // Table & CỘNG row
    expect(doc).toContain('min-height: 6.2cqw;');
    expect(doc).toContain('font-size: 3.2cqw;');
    expect(doc).toContain('font-size: 3.0cqw;');

    // Financial summary: margin-top 2.5cqw, row 5.4cqw, label 74cqw, value 26cqw
    expect(doc).toContain('.return-invoice-portrait .financial-summary-wrapper {\n      width: 100%;\n      margin-top: 2.5cqw;\n      page-break-inside: avoid !important;\n      break-inside: avoid !important;\n    }');
    expect(doc).toContain('.return-invoice-portrait .financial-row,\n    .return-invoice-portrait .return-financial-row {\n      display: flex !important;\n      grid-template-columns: none !important;\n      column-gap: 0 !important;\n      height: 5.4cqw;');
    expect(doc).toContain('.return-invoice-portrait .financial-label {\n      width: 74cqw;');
    expect(doc).toContain('.return-invoice-portrait .financial-value,\n    .return-invoice-portrait .return-financial-row span.nowrap {\n      width: 26cqw;');

    // Signatures: 23% and 69% center, non-italic subtitle
    expect(doc).toContain('.return-invoice-portrait .signature-subtitle {\n      font-style: normal !important;\n    }');
    expect(doc).toContain('padding-left: 8cqw; padding-right: 16cqw;');
  });

  it('10. VIỆC 2 - ĐỒNG BỘ PHIẾU LỊCH SỬ MUA HÀNG: A5 portrait, margins 4/4/6/6, header, customer, table, CỘNG, chữ ký không nghiêng', () => {
    const historyPayload = {
      date: '14/10/2026',
      header: {
        customerName: 'KHÁCH HÀNG THÂN THIẾT B',
        address: '456 ĐƯỜNG XYZ, HUYỆN BẾN LỨC, LONG AN',
        phone: '0987654321'
      },
      lines: [
        {
          index: 1,
          productName: 'KEO DÁN GẠCH CAO CẤP',
          note: 'Giao đợt 1',
          unit: 'Bao',
          quantity: 10,
          unitPrice: 120000,
          discountAmount: 0,
          lineTotal: 1200000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 1200000,
        amountInWords: 'Một triệu hai trăm nghìn đồng'
      }
    };

    const doc = generateCustomerHistoryPrintDocument(undefined, historyPayload);

    // Page styling A5 portrait 4/4/6/6
    expect(doc).toContain('@page {\n      size: A5 portrait;\n      margin: 4mm 6mm 4mm 6mm;\n    }');

    // Header 0-55% and 57-100%
    expect(doc).toContain('width: 55cqw; max-width: 55cqw;');
    expect(doc).toContain('width: 43cqw; max-width: 43cqw; margin-left: 2cqw;');

    // Customer info
    expect(doc).toContain('width: 24cqw;');
    expect(doc).toContain('width: 76cqw;');
    expect(doc).toContain('min-height: 4.1cqw;');

    // Table & CỘNG row
    expect(doc).toContain('min-height: 6.2cqw;');
    expect(doc).toContain('font-size: 3.2cqw;');
    expect(doc).toContain('font-size: 3.0cqw;');

    // Signatures non-italic subtitle
    expect(doc).toContain('.customer-history-portrait .signature-subtitle {\n      font-style: normal !important;\n    }');
    expect(doc).toContain('padding-left: 8cqw; padding-right: 16cqw;');
  });

  it('11. GOM THÔNG SỐ CHUNG: cả 3 phiếu cùng sử dụng UNIFIED_PORTRAIT_TOKENS thống nhất', () => {
    expect(UNIFIED_PORTRAIT_TOKENS.page.paperSize).toBe('A5');
    expect(UNIFIED_PORTRAIT_TOKENS.page.orientation).toBe('portrait');
    expect(UNIFIED_PORTRAIT_TOKENS.page.marginTopMm).toBe(4);
    expect(UNIFIED_PORTRAIT_TOKENS.page.marginBottomMm).toBe(4);
    expect(UNIFIED_PORTRAIT_TOKENS.page.marginLeftMm).toBe(6);
    expect(UNIFIED_PORTRAIT_TOKENS.page.marginRightMm).toBe(6);

    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.body).toBe('2.3cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.companyName).toBe('3.0cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.title).toBe('4.3cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.date).toBe('2.0cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.totalLabel).toBe('3.2cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.fontSize.totalValue).toBe('3.0cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.rowHeight.tableHeader).toBe('5.4cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.rowHeight.tableRowMin).toBe('5.4cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.rowHeight.totalRowMin).toBe('6.2cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.rowHeight.customerRowMin).toBe('4.1cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.rowHeight.financialRow).toBe('5.4cqw');
    expect(UNIFIED_PORTRAIT_TOKENS.gap.totalToFinancial).toBe('2.5cqw');
  });
  it('12. GHI CHÚ: Dòng "Lưu ý..." không bị thụt vào so với dòng "Đổi hàng...", không chứa khoảng trắng thừa đầu dòng trong pre-wrap', () => {
    const template = getTemplate('sales');
    const html = renderSalesInvoiceHtml(template, samplePayload);
    expect(html).toMatch(/<div class="notes-block"[^>]*>Lưu ý:/);
    expect(html).not.toMatch(/<div class="notes-block"[^>]*>\s+Lưu ý:/);

    const historyTpl = getTemplate('history');
    const historyHtml = renderCustomerHistoryHtml(historyTpl as any, samplePayload as any);
    expect(historyHtml).toMatch(/<div class="notes-block"[^>]*>Lưu ý:/);
    expect(historyHtml).not.toMatch(/<div class="notes-block"[^>]*>\s+Lưu ý:/);

    const returnTpl = getTemplate('return');
    const returnHtml = renderReturnHtml(returnTpl, { ...samplePayload, returnLines: samplePayload.lines, exchangeLines: [] });
    expect(returnHtml).toMatch(/<div class="notes-block"[^>]*>Lưu ý:/);
    expect(returnHtml).not.toMatch(/<div class="notes-block"[^>]*>\s+Lưu ý:/);
  });
});