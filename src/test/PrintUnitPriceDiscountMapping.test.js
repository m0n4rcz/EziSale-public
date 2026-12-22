/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import AdmZip from 'adm-zip';
import { buildPosPrintPayload } from '../server/services/printPayloadService.js';
import { createExcelTemplateBuffer } from '../server/services/excelTemplateService.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

describe('Print Unit Price and Discount Mapping', () => {
  it('Scenario 1: Percent discount (195,000 with 15% discount -> unitPrice 195,000, CK "15%", total 165,750)', () => {
    const document = {
      id: 'doc-percent-1',
      code: 'HD00001',
      kind: 'sales',
      customer: { name: 'Khách Hàng Test', phone: '0901234567' },
      items: [
        {
          code: 'SP001',
          name: 'Sản phẩm mẫu 1',
          unit: 'Cái',
          quantity: 1,
          basePrice: 195000,
          price: 165750,
          discountType: 'percent',
          discountValue: 15,
          discountAmount: 29250,
          total: 165750
        }
      ]
    };

    const payload = buildPosPrintPayload(document);
    expect(payload.lines).toHaveLength(1);
    const line = payload.lines[0];

    expect(line.unitPrice).toBe(195000);
    expect(line.discountType).toBe('percent');
    expect(line.discountRate).toBe(15);
    expect(line.discountText).toBe('15%');
    expect(line.lineTotal).toBe(165750);
  });

  it('Scenario 2: Amount discount (195,000 with 30,000 discount -> unitPrice 195,000, CK 30,000, total 165,000)', () => {
    const document = {
      id: 'doc-amount-1',
      code: 'HD00002',
      kind: 'sales',
      customer: { name: 'Khách Hàng Test 2', phone: '0901234567' },
      items: [
        {
          code: 'SP002',
          name: 'Sản phẩm mẫu 2',
          unit: 'Hộp',
          quantity: 1,
          basePrice: 195000,
          price: 165000,
          discountType: 'amount',
          discountValue: 30000,
          discountAmount: 30000,
          total: 165000
        }
      ]
    };

    const payload = buildPosPrintPayload(document);
    expect(payload.lines).toHaveLength(1);
    const line = payload.lines[0];

    expect(line.unitPrice).toBe(195000);
    expect(line.discountType).toBe('amount');
    expect(line.discountRate).toBe(30000);
    expect(line.discountText).toBe('30.000');
    expect(line.lineTotal).toBe(165000);
  });

  it('Scenario 3: No discount (195,000 with 0 discount -> unitPrice 195,000, CK 0, total 195,000)', () => {
    const document = {
      id: 'doc-none-1',
      code: 'HD00003',
      kind: 'sales',
      customer: { name: 'Khách Hàng Test 3' },
      items: [
        {
          code: 'SP003',
          name: 'Sản phẩm mẫu 3',
          unit: 'Cái',
          quantity: 1,
          basePrice: 195000,
          price: 195000,
          discountType: 'none',
          discountValue: 0,
          total: 195000
        }
      ]
    };

    const payload = buildPosPrintPayload(document);
    expect(payload.lines).toHaveLength(1);
    const line = payload.lines[0];

    expect(line.unitPrice).toBe(195000);
    expect(line.discountType).toBe('none');
    expect(line.discountRate).toBe(0);
    expect(line.lineTotal).toBe(195000);
  });

  it('Scenario 4: Decimal quantity with percent discount (2.5 qty * 165,750 -> unitPrice 195,000, CK 15%, total 414,375)', () => {
    const document = {
      id: 'doc-dec-1',
      code: 'HD00004',
      kind: 'sales',
      customer: { name: 'Khách Hàng Test 4' },
      items: [
        {
          code: 'SP004',
          name: 'Sản phẩm mẫu 4',
          unit: 'Kg',
          quantity: 2.5,
          basePrice: 195000,
          price: 165750,
          discountType: 'percent',
          discountValue: 15,
          discountAmount: 73125,
          total: 414375
        }
      ]
    };

    const payload = buildPosPrintPayload(document);
    expect(payload.lines).toHaveLength(1);
    const line = payload.lines[0];

    expect(line.quantity).toBe(2.5);
    expect(line.unitPrice).toBe(195000);
    expect(line.discountType).toBe('percent');
    expect(line.discountText).toBe('15%');
    expect(line.lineTotal).toBe(414375);
  });

  it('Scenario 5: excelTemplateService generates valid workbook XML with unitPrice and discount', () => {
    const document = {
      id: 'doc-tmpl-1',
      code: 'HD00005',
      kind: 'sales',
      date: '2026-09-07',
      customer: { name: 'Khách Hàng XML', phone: '0901112233' },
      items: [
        {
          code: 'SP001',
          name: 'Sản phẩm 1',
          unit: 'Cái',
          quantity: 1,
          basePrice: 195000,
          price: 165750,
          discountType: 'percent',
          discountValue: 15,
          discountAmount: 29250,
          total: 165750
        },
        {
          code: 'SP002',
          name: 'Sản phẩm 2',
          unit: 'Hộp',
          quantity: 1,
          basePrice: 195000,
          price: 165000,
          discountType: 'amount',
          discountValue: 30000,
          discountAmount: 30000,
          total: 165000
        }
      ]
    };

    const buffer = createExcelTemplateBuffer({
      document,
      templateName: 'phieugiaohang.xlsx',
      exportKind: 'standard'
    });

    expect(buffer).toBeDefined();
    expect(buffer.length).toBeGreaterThan(0);

    const zip = new AdmZip(buffer);
    const entry = zip.getEntry('xl/worksheets/sheet1.xml');
    expect(entry).toBeDefined();
    const sheetXml = entry.getData().toString('utf8');

    // Row 11: F11 should have 195000, G11 should have 15%, H11 should have 165750
    expect(sheetXml).toContain('195000');
    expect(sheetXml).toContain('15%');
    expect(sheetXml).toContain('165750');
    // Row 12: G12 should have 30000, H12 should have 165000
    expect(sheetXml).toContain('30000');
    expect(sheetXml).toContain('165000');
  });

  it('Scenario 6: Return document preserves section structure and line pricing', () => {
    const returnDocument = {
      id: 'doc-return-1',
      code: 'TH00001',
      kind: 'return',
      customer: { name: 'Khách Hàng Trả', phone: '0988776655' },
      items: [
        {
          code: 'SP001',
          name: 'Hàng trả',
          unit: 'Cái',
          quantity: 1,
          basePrice: 195000,
          price: 165750,
          discountType: 'percent',
          discountValue: 15,
          discountAmount: 29250,
          total: 165750,
          lineKind: 'return'
        },
        {
          code: 'SP002',
          name: 'Hàng đổi',
          unit: 'Hộp',
          quantity: 1,
          basePrice: 195000,
          price: 165000,
          discountType: 'amount',
          discountValue: 30000,
          discountAmount: 30000,
          total: 165000,
          lineKind: 'exchange'
        }
      ]
    };

    const payload = buildPosPrintPayload(returnDocument);
    expect(payload.sections).toHaveLength(2);
    expect(payload.sections[0].title).toBe('HÀNG TRẢ');
    expect(payload.sections[0].lines[0].unitPrice).toBe(195000);
    expect(payload.sections[0].lines[0].discountText).toBe('15%');
    expect(payload.sections[0].lines[0].lineTotal).toBe(165750);

    expect(payload.sections[1].title).toBe('HÀNG ĐỔI');
    expect(payload.sections[1].lines[0].unitPrice).toBe(195000);
    expect(payload.sections[1].lines[0].discountRate).toBe(30000);
    expect(payload.sections[1].lines[0].lineTotal).toBe(165000);
  });
});
