import { describe, it, expect } from 'vitest';
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

import { buildSalesInvoicePayload, buildReturnInvoicePayload, buildPaymentReceiptPayload } from '../lib/printEngine/payloadBuilders';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import { DEFAULT_RETURN_TEMPLATE } from '../lib/printEngine/templates/returnTemplate';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { openDatabase } from '../server/store/runtimePersistence';

describe('Generate Print Engine Screenshots', () => {
  it('renders all key test cases and saves screenshots', async () => {
    const artifactDir = 'C:/Users/Admin/.gemini/antigravity/brain/46123236-dda2-4e4b-b395-8debc1b21402';
    const salesTemplate = DEFAULT_SALES_INVOICE_TEMPLATE;
    const returnTemplate = DEFAULT_RETURN_TEMPLATE;
    const receiptTemplate = getTemplate('receipt');

    const cases = [
      {
        name: 'print_case_a_debt_to_debt',
        type: 'sales',
        doc: {
          id: 'case-a',
          code: 'HD-CASE-A',
          kind: 'sales',
          status: 'completed',
          previousBalance: 50000000,
          netBalanceAfter: 70000000,
          paidAmount: 0,
          customer: { name: 'Công ty TNHH Xây Dựng Hải Nam', address: '123 Lê Lợi, Q.1, TP.HCM', phone: '0901234567' },
          items: [
            { name: 'Gạch Ốp Tường 30x60 Granite', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }
          ]
        }
      },
      {
        name: 'print_case_b_credit_to_credit',
        type: 'sales',
        doc: {
          id: 'case-b',
          code: 'HD-CASE-B',
          kind: 'sales',
          status: 'completed',
          previousBalance: -50000000,
          netBalanceAfter: -30000000,
          paidAmount: 0,
          customer: { name: 'Công ty Cổ Phần Kiến Trúc Á Đông', address: '456 Nguyễn Huệ, Q.1, TP.HCM', phone: '0912345678' },
          items: [
            { name: 'Gạch Lát Nền 80x80 Bóng Kiếng', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }
          ]
        }
      },
      {
        name: 'print_case_c_credit_to_debt',
        type: 'sales',
        doc: {
          id: 'case-c',
          code: 'HD-CASE-C',
          kind: 'sales',
          status: 'completed',
          previousBalance: -10000000,
          netBalanceAfter: 10000000,
          paidAmount: 0,
          customer: { name: 'Anh Minh (Đại lý VLXD Minh Quân)', address: '789 Xô Viết Nghệ Tĩnh, Bình Thạnh', phone: '0988776655' },
          items: [
            { name: 'Bộ Thiết Bị Vệ Sinh Cao Cấp Inax', quantity: 1, price: 20000000, total: 20000000, unit: 'Bộ' }
          ]
        }
      },
      {
        name: 'print_case_d_debt_partial_paid',
        type: 'sales',
        doc: {
          id: 'case-d',
          code: 'HD-CASE-D',
          kind: 'sales',
          status: 'completed',
          previousBalance: 20000000,
          paidAmount: 20000000,
          netBalanceAfter: 20000000,
          customer: { name: 'Chị Lan (Nhà Thầu Lan Anh)', address: '12 Võ Văn Kiệt, Q.5', phone: '0933221100' },
          items: [
            { name: 'Gạch Trang Trí Mosaic Thủy Tinh', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }
          ]
        }
      },
      {
        name: 'print_case_e_zero_prev_balance',
        type: 'sales',
        doc: {
          id: 'case-e',
          code: 'HD-CASE-E',
          kind: 'sales',
          status: 'completed',
          previousBalance: 0,
          netBalanceAfter: 20000000,
          paidAmount: 0,
          customer: { name: 'Khách Hàng Mới (Trần Văn Bình)', address: '55 Hoàng Hoa Thám, Tân Bình', phone: '0944556677' },
          items: [
            { name: 'Keo Dán Gạch Weber Cao Cấp', quantity: 100, price: 200000, total: 20000000, unit: 'Bao' }
          ]
        }
      },
      {
        name: 'print_return_case_debt_to_credit',
        type: 'return',
        doc: {
          id: 'ret-case-2',
          code: 'TH-002',
          kind: 'return',
          previousBalance: 10000000,
          netBalanceAfter: -5000000,
          paidAmount: 0,
          customer: { name: 'Công ty TNHH Cơ Khí & Xây Dựng Nam Phát', address: '88 Quốc Lộ 1A, Bình Tân', phone: '0966778899' },
          items: [
            { name: 'Gạch Lát Nền 60x60 (Hàng thừa trả lại)', quantity: 15, price: 1000000, total: 15000000, unit: 'Thùng', lineKind: 'return' }
          ]
        }
      },
      {
        name: 'print_receipt_overpayment_to_credit',
        type: 'receipt',
        doc: {
          code: 'PT-OVERPAY-50M',
          customer: { id: 'c-1', name: 'Nguyễn Văn Đại Gia', address: 'Biệt Thự Chateau, Phú Mỹ Hưng, Q.7', phone: '0909999999' },
          previousBalance: 50000000,
          paidAmount: 100000000,
          netBalanceAfter: -50000000,
          note: 'Khách thanh toán dư 50M chuyển vào Nợ Có (Credit)'
        }
      }
    ];

    // Also add real document HD_TAM_609
    const db = openDatabase('.runtime-data/banhang.sqlite', { readOnly: true, immutable: true });
    const row = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
    if (row) {
      const state = JSON.parse(row.snapshot_json);
      const doc609 = state.documents.find((d) => d.code === 'HD_TAM_609' || d.id === 'sales-609');
      if (doc609) {
        cases.push({
          name: 'print_real_doc_hd_tam_609',
          type: 'sales',
          doc: doc609
        });
      }
    }

    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 850, height: 1100 } });

    for (const c of cases) {
      let html = '';
      if (c.type === 'sales') {
        const payload = buildSalesInvoicePayload(c.doc);
        html = renderSalesInvoiceHtml(salesTemplate, payload);
      } else if (c.type === 'return') {
        const payload = buildReturnInvoicePayload(c.doc);
        html = renderReturnHtml(returnTemplate, payload);
      } else if (c.type === 'receipt') {
        const payload = buildPaymentReceiptPayload(c.doc);
        html = renderPaymentReceiptHtml(receiptTemplate, payload);
      }

      await page.setContent(html, { waitUntil: 'load' });
      await page.addStyleTag({
        content: `
          body {
            background-color: #f3f4f6;
            padding: 20px;
            display: flex;
            justify-content: center;
          }
          .print-page {
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
            border-radius: 4px;
            overflow: hidden;
            background: #ffffff;
          }
        `
      });

      const outPath = path.join(artifactDir, `${c.name}.png`);
      const element = await page.$('.print-page') || page;
      await element.screenshot({ path: outPath, type: 'png' });
      expect(fs.existsSync(outPath)).toBe(true);
    }

    await browser.close();
  }, 60000);
});
