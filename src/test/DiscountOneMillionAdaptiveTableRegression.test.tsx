/** @vitest-environment jsdom */
import { describe, expect, it, beforeEach } from 'vitest';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml, generateSalesInvoicePrintDocument } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderQuoteHtml } from '../lib/printEngine/renderers/quoteRenderer';
import { renderCustomerHistoryHtml } from '../lib/printEngine/customerHistoryRenderer';

describe('Discount 1,000,000 VND Adaptive Table Columns & Cell Fit Regression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Sales invoice: 1,000,000 VND discount dynamically flexes CK column to 10% and note to 26% without clipping', () => {
    const template = getTemplate('sales');
    const payload = {
      date: '31/10/2026',
      customer: {
        name: 'ANH HOÀNG VẬT LIỆU',
        phone: '0909123456',
        address: 'Bình Chánh, TP.HCM'
      },
      lines: [
        {
          index: 1,
          productName: 'GẠCH MEN BÓNG KÍNH 80X80 CAO CẤP',
          note: 'Giao lầu 2, cẩn thận vỡ góc',
          unit: 'Hộp',
          quantity: 20,
          unitPrice: 350000,
          discountType: 'amount',
          discountValue: 1000000,
          discountAmount: 1000000,
          lineTotal: 6000000
        }
      ],
      summary: {
        totalLabel: 'CỘNG',
        linesTotal: 6000000,
        amountInWords: 'Sáu triệu đồng'
      }
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // CK column has dynamically flexed to 10% to accommodate "1.000.000"
    expect(html).toContain('width: 10%;');
    // Note column has lent 4% and now has 26%
    expect(html).toContain('width: 26%;');
    // Other columns remain stable
    expect(html).toContain('width: 5%;');    // STT
    expect(html).toContain('width: 15.5%;'); // Tên hàng
    expect(html).toContain('width: 7.5%;');  // ĐVT
    expect(html).toContain('width: 7.5%;');  // SL
    expect(html).toContain('width: 14%;');   // Đơn giá
    expect(html).toContain('width: 14.5%;'); // T.Tiền

    // Value 1.000.000 is rendered with ultra dense styling
    expect(html).toContain('>1.000.000<');
    expect(html).toContain('data-cell-ultra-dense-discount');
    expect(html).toContain('data-cell-very-dense-number');
  });

  it('2. Sales invoice: 10,000,000 VND discount dynamically flexes CK column to 11% and note to 25%', () => {
    const template = getTemplate('sales');
    const payload = {
      date: '31/10/2026',
      customer: { name: 'DỰ ÁN BIỆT THỰ THẢO ĐIỀN' },
      lines: [
        {
          index: 1,
          productName: 'HỆ THỐNG CỬA NHÔM XINGFA NHẬP KHẨU',
          note: 'Thi công hoàn thiện tại công trình',
          unit: 'Bộ',
          quantity: 1,
          unitPrice: 150000000,
          discountType: 'amount',
          discountValue: 10000000,
          discountAmount: 10000000,
          lineTotal: 140000000
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // CK column expands to 11% for 10-character amount "10.000.000"
    expect(html).toContain('width: 11%;');
    // Note column flexes to 25%
    expect(html).toContain('width: 25%;');
    expect(html).toContain('>10.000.000<');
    expect(html).toContain('data-cell-ultra-dense-discount');
  });

  it('3. Standard percent discount (30%) retains default 6% CK and 30% Note column layout', () => {
    const template = getTemplate('sales');
    const payload = {
      lines: [
        {
          index: 1,
          productName: 'SƠN LÓT CHỐNG KIỀM DULUX',
          note: 'Thùng 18L nguyên seal',
          unit: 'Thùng',
          quantity: 10,
          unitPrice: 1200000,
          discountType: 'percent',
          discountValue: 30,
          discountAmount: 3600000,
          lineTotal: 8400000
        }
      ]
    };

    const html = renderSalesInvoiceHtml(template, payload, { isPreview: false });

    // Percent discount (30%) is only 3 chars -> stays at default 6% CK and 30% note
    expect(html).toContain('width: 6%;');
    expect(html).toContain('width: 30%;');
    expect(html).toContain('>30%<');
  });

  it('4. Return invoice: 1,000,000 VND discount flexes CK column to 10% and displays cleanly', () => {
    const template = getTemplate('return');
    const payload = {
      date: '31/10/2026',
      customer: { name: 'CHỊ HƯƠNG TÂN BÌNH' },
      lines: [
        {
          index: 1,
          productName: 'THIẾT BỊ VỆ SINH TOTO CAO CẤP',
          note: 'Khách đổi mẫu lavabo đặt bàn',
          unit: 'Bộ',
          quantity: 1,
          unitPrice: 8500000,
          discountType: 'amount',
          discountValue: 1000000,
          discountAmount: 1000000,
          lineTotal: 7500000,
          isReturn: true
        }
      ]
    };

    const html = renderReturnHtml(template, payload, { isPreview: false });

    expect(html).toContain('width: 10%;');
    expect(html).toContain('width: 26%;');
    expect(html).toContain('>1.000.000<');
    expect(html).toContain('data-cell-ultra-dense-discount');
  });

  it('5. Quote: 1,000,000 VND discount flexes CK column to 10% matching sales invoice parity', () => {
    const template = getTemplate('quote');
    const payload = {
      date: '31/10/2026',
      customer: { name: 'CÔNG TY XÂY DỰNG MINH PHÁT' },
      lines: [
        {
          index: 1,
          productName: 'GẠCH LÁT NỀN 60X60 VÂN ĐÁ',
          note: 'Báo giá theo khối lượng dự toán',
          unit: 'm2',
          quantity: 150,
          unitPrice: 220000,
          discountType: 'amount',
          discountValue: 1000000,
          discountAmount: 1000000,
          lineTotal: 32000000
        }
      ]
    };

    const html = renderQuoteHtml(template, payload, { isPreview: false });

    expect(html).toContain('width: 10%;');
    expect(html).toContain('width: 26%;');
    expect(html).toContain('>1.000.000<');
  });

  it('6. Customer History: 1,000,000 VND discount cell applies ultra dense styling', () => {
    const template = getTemplate('history');
    const payload = {
      date: '31/10/2026',
      customer: { name: 'ANH BÌNH' },
      lines: [
        {
          date: '30/10/2026',
          productName: 'GẠCH MEN OP TUONG',
          note: 'Đơn số HD-001',
          unit: 'Thùng',
          quantity: 10,
          unitPrice: 200000,
          discountAmount: 1000000,
          lineTotal: 1000000
        }
      ]
    };

    const html = renderCustomerHistoryHtml(template as any, payload as any, { isPreview: false });
    expect(html).toContain('>1.000.000<');
    expect(html).toContain('data-cell-ultra-dense-discount');
  });

  it('7. Print document CSS contains explicit responsive rules for ultra-dense discounts', () => {
    const template = getTemplate('sales');
    const doc = generateSalesInvoicePrintDocument(template, { lines: [] });

    expect(doc).toContain('.data-cell-discount.data-cell-ultra-dense-discount');
    expect(doc).toContain('.data-cell-discount.data-cell-very-dense-number');
    expect(doc).toContain('letter-spacing: -0.04em !important;');
  });
});
