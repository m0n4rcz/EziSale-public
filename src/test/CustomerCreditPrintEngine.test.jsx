import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSalesInvoicePayload, buildReturnInvoicePayload, buildPaymentReceiptPayload } from '../lib/printEngine/payloadBuilders';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { DEFAULT_SALES_INVOICE_TEMPLATE } from '../lib/printEngine/templates/salesInvoiceTemplate';
import { DEFAULT_RETURN_TEMPLATE } from '../lib/printEngine/templates/returnTemplate';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { openDatabase } from '../server/store/runtimePersistence';

describe('Customer Credit / Nợ Có in Print Engine', () => {
  const salesTemplate = DEFAULT_SALES_INVOICE_TEMPLATE;
  const returnTemplate = DEFAULT_RETURN_TEMPLATE;
  const receiptTemplate = getTemplate('receipt');

  // Helper to extract financial summary labels and formatted values from sales invoice HTML
  function extractSalesSummaryLines(html) {
    const summaryRegex = /<div class="financial-row[^"]*"[^>]*>\s*<span[^>]*>([^<]+)<\/span>\s*<span class="financial-value">([^<]+)<\/span>\s*<\/div>/g;
    const lines = [];
    let match;
    while ((match = summaryRegex.exec(html)) !== null) {
      lines.push({ label: match[1].trim(), value: match[2].trim() });
    }
    return lines;
  }

  // Helper to extract financial summary lines from return invoice HTML
  function extractReturnSummaryLines(html) {
    const summaryRegex = /<div class="return-financial-row[^"]*"[^>]*>\s*<span[^>]*>([^<]+)<\/span>\s*<span class="nowrap">([^<]+)<\/span>\s*<\/div>/g;
    const lines = [];
    let match;
    while ((match = summaryRegex.exec(html)) !== null) {
      lines.push({ label: match[1].trim(), value: match[2].trim() });
    }
    return lines;
  }

  describe('1. Canonical Cases A through F (Sales Invoices)', () => {
    it('Case A: Khách nợ cũ 50M, mua 20M, chưa trả -> Nợ cũ: 50.000.000, Tổng tiền: 20.000.000, Còn nợ: 70.000.000', () => {
      const doc = {
        id: 'case-a',
        code: 'HD-CASE-A',
        kind: 'sales',
        status: 'completed',
        previousBalance: 50000000,
        netBalanceAfter: 70000000,
        paidAmount: 0,
        items: [{ name: 'Gạch Ốp Tường', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.summary.previousBalance).toBe(50000000);
      expect(payload.summary.grandTotal).toBe(20000000);
      expect(payload.summary.remainingBalance).toBe(70000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Nợ cũ:', value: '50.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '0' },
        { label: 'Còn nợ:', value: '70.000.000' }
      ]);
      expect(html).not.toContain('Dư có:');
      expect(html).not.toContain('Credit sử dụng');
      expect(html).not.toContain('Trừ credit');
    });

    it('Case B: Khách có 50M (credit), mua 20M -> Dư có: 50.000.000, Tổng tiền: 20.000.000, Dư có: 30.000.000', () => {
      const doc = {
        id: 'case-b',
        code: 'HD-CASE-B',
        kind: 'sales',
        status: 'completed',
        previousBalance: -50000000,
        netBalanceAfter: -30000000,
        paidAmount: 0,
        items: [{ name: 'Gạch Lát Nền', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.summary.previousBalance).toBe(-50000000);
      expect(payload.summary.grandTotal).toBe(20000000);
      expect(payload.summary.remainingBalance).toBe(-30000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Dư có:', value: '50.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '0' },
        { label: 'Dư có:', value: '30.000.000' }
      ]);
      expect(html).not.toContain('Nợ cũ:');
      expect(html).not.toContain('Còn nợ:');
      expect(html).not.toContain('-50.000.000');
      expect(html).not.toContain('-30.000.000');
    });

    it('Case C: Khách có 10M (credit), mua 20M -> Dư có: 10.000.000, Tổng tiền: 20.000.000, Còn nợ: 10.000.000', () => {
      const doc = {
        id: 'case-c',
        code: 'HD-CASE-C',
        kind: 'sales',
        status: 'completed',
        previousBalance: -10000000,
        netBalanceAfter: 10000000,
        paidAmount: 0,
        items: [{ name: 'Thiết Bị Vệ Sinh', quantity: 1, price: 20000000, total: 20000000, unit: 'Bộ' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.summary.previousBalance).toBe(-10000000);
      expect(payload.summary.grandTotal).toBe(20000000);
      expect(payload.summary.remainingBalance).toBe(10000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Dư có:', value: '10.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '0' },
        { label: 'Còn nợ:', value: '10.000.000' }
      ]);
      expect(html).not.toContain('Nợ cũ:');
      expect(html).not.toContain('-10.000.000');
    });

    it('Case D: Khách nợ cũ 20M, mua 20M, trả 20M -> Nợ cũ: 20.000.000, Tổng tiền: 20.000.000, Trả: 20.000.000, Còn nợ: 20.000.000', () => {
      const doc = {
        id: 'case-d',
        code: 'HD-CASE-D',
        kind: 'sales',
        status: 'completed',
        previousBalance: 20000000,
        paidAmount: 20000000,
        netBalanceAfter: 20000000,
        items: [{ name: 'Gạch Trang Trí', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Nợ cũ:', value: '20.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '20.000.000' },
        { label: 'Còn nợ:', value: '20.000.000' }
      ]);
    });

    it('Case D (Paid In Full): Khách nợ cũ 20M, mua 20M, trả 40M -> Còn nợ: 0', () => {
      const doc = {
        id: 'case-d-full',
        code: 'HD-CASE-D-FULL',
        kind: 'sales',
        status: 'completed',
        previousBalance: 20000000,
        paidAmount: 40000000,
        netBalanceAfter: 0,
        items: [{ name: 'Gạch Trang Trí', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Nợ cũ:', value: '20.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '40.000.000' },
        { label: 'Còn nợ:', value: '0' }
      ]);
    });

    it('Case E: Khách không nợ (previousBalance = 0), mua 20M, chưa trả -> Không có Nợ cũ, Còn nợ: 20.000.000', () => {
      const doc = {
        id: 'case-e',
        code: 'HD-CASE-E',
        kind: 'sales',
        status: 'completed',
        previousBalance: 0,
        netBalanceAfter: 20000000,
        paidAmount: 0,
        items: [{ name: 'Gạch Men', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      // Top row (Nợ cũ) is included with 0 when previousBalance is 0
      expect(summaryLines).toEqual([
        { label: 'Nợ cũ:', value: '0' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '0' },
        { label: 'Còn nợ:', value: '20.000.000' }
      ]);
      expect(html).toContain('Nợ cũ:');
      expect(html).not.toContain('Dư có:');
    });

    it('Case F: Khách không nợ (previousBalance = 0), mua 20M, trả 20M -> Còn nợ: 0', () => {
      const doc = {
        id: 'case-f',
        code: 'HD-CASE-F',
        kind: 'sales',
        status: 'completed',
        previousBalance: 0,
        netBalanceAfter: 0,
        paidAmount: 20000000,
        items: [{ name: 'Gạch Men', quantity: 100, price: 200000, total: 20000000, unit: 'Thùng' }]
      };

      const payload = buildSalesInvoicePayload(doc);
      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const summaryLines = extractSalesSummaryLines(html);

      expect(summaryLines).toEqual([
        { label: 'Nợ cũ:', value: '0' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '20.000.000' },
        { label: 'Trả:', value: '20.000.000' },
        { label: 'Còn nợ:', value: '0' }
      ]);
    });
  });

  describe('2. Balance Transitions & Fallback Compatibility', () => {
    it('handles document with previousNetBalance and netBalanceAfter snapshot fields directly', () => {
      const doc = {
        id: 'snap-doc',
        kind: 'sales',
        status: 'completed',
        previousBalance: 0,
        previousCredit: 45000000,
        previousNetBalance: -45000000,
        netBalanceAfter: -15000000,
        paidAmount: 0,
        items: [{ name: 'Sản phẩm A', quantity: 1, price: 30000000, total: 30000000 }]
      };

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.summary.previousBalance).toBe(-45000000);
      expect(payload.summary.remainingBalance).toBe(-15000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const lines = extractSalesSummaryLines(html);
      expect(lines).toEqual([
        { label: 'Dư có:', value: '45.000.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '30.000.000' },
        { label: 'Trả:', value: '0' },
        { label: 'Dư có:', value: '15.000.000' }
      ]);
    });

    it('handles draft document with customer having netBalance credit', () => {
      const draftDoc = {
        id: 'draft-doc',
        kind: 'sales',
        status: 'draft',
        customer: { id: 'cust-credit', name: 'Khách Vip', debt: 0, credit: 50000000, netBalance: -50000000 },
        paidAmount: 0,
        items: [{ name: 'Gạch 80x80', quantity: 10, price: 500000, total: 5000000 }]
      };

      const payload = buildSalesInvoicePayload(draftDoc);
      expect(payload.summary.previousBalance).toBe(-50000000);
      // Fallback: -50M + 5M - 0 = -45M
      expect(payload.summary.remainingBalance).toBe(-45000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const lines = extractSalesSummaryLines(html);
      expect(lines[0]).toEqual({ label: 'Dư có:', value: '50.000.000' });
      expect(lines[lines.length - 1]).toEqual({ label: 'Dư có:', value: '45.000.000' });
    });

    it('fallback computation when netBalanceAfter is missing computes correctly from previousBalance', () => {
      const docWithoutAfter = {
        id: 'legacy-doc',
        kind: 'sales',
        status: 'completed',
        previousBalance: -30000000,
        paidAmount: 5000000,
        items: [{ name: 'Xi măng', quantity: 100, price: 100000, total: 10000000 }]
      };

      const payload = buildSalesInvoicePayload(docWithoutAfter);
      // -30M (prev) + 10M (grandTotal) - 5M (paid) = -25M
      expect(payload.summary.remainingBalance).toBe(-25000000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const lines = extractSalesSummaryLines(html);
      expect(lines[0]).toEqual({ label: 'Dư có:', value: '30.000.000' });
      expect(lines[lines.length - 1]).toEqual({ label: 'Dư có:', value: '25.000.000' });
    });
  });

  describe('3. Return / Exchange Invoices (Phieu_Tra_Hang.xlsx)', () => {
    it('Return Case 1: Customer has credit, returns items -> Credit increases', () => {
      const returnDoc = {
        id: 'ret-case-1',
        code: 'TH-001',
        kind: 'return',
        previousBalance: -20000000,
        netBalanceAfter: -25000000,
        paidAmount: 0,
        items: [
          { name: 'Gạch trả lại', quantity: 10, price: 500000, total: 5000000, lineKind: 'return' }
        ]
      };

      const payload = buildReturnInvoicePayload(returnDoc);
      expect(payload.summary.previousBalance).toBe(-20000000);
      expect(payload.summary.remainingBalance).toBe(-25000000);

      const html = renderReturnHtml(returnTemplate, payload);
      const lines = extractReturnSummaryLines(html);

      expect(lines).toContainEqual({ label: 'Dư có:', value: '20.000.000' });
      expect(lines).toContainEqual({ label: 'Giá trị hàng trả:', value: '5.000.000' });
      expect(lines).toContainEqual({ label: 'Chênh lệch (trả - đổi):', value: '5.000.000' });
      expect(lines[lines.length - 1]).toEqual({ label: 'Dư có:', value: '25.000.000' });
      expect(html).not.toContain('Nợ cũ:');
      expect(html).not.toContain('Còn nợ:');
    });

    it('Return Case 2: Customer has debt 10M, returns 15M -> Debt fully paid, credit 5M created', () => {
      const returnDoc = {
        id: 'ret-case-2',
        code: 'TH-002',
        kind: 'return',
        previousBalance: 10000000,
        netBalanceAfter: -5000000,
        paidAmount: 0,
        items: [
          { name: 'Gạch trả lại', quantity: 15, price: 1000000, total: 15000000, lineKind: 'return' }
        ]
      };

      const payload = buildReturnInvoicePayload(returnDoc);
      expect(payload.summary.previousBalance).toBe(10000000);
      expect(payload.summary.remainingBalance).toBe(-5000000);

      const html = renderReturnHtml(returnTemplate, payload);
      const lines = extractReturnSummaryLines(html);

      expect(lines).toContainEqual({ label: 'Nợ cũ:', value: '10.000.000' });
      expect(lines).toContainEqual({ label: 'Giá trị hàng trả:', value: '15.000.000' });
      expect(lines[lines.length - 1]).toEqual({ label: 'Dư có:', value: '5.000.000' });
    });

    it('Return Case 3: Customer has debt 20M, returns 5M -> Remaining debt 15M', () => {
      const returnDoc = {
        id: 'ret-case-3',
        code: 'TH-003',
        kind: 'return',
        previousBalance: 20000000,
        netBalanceAfter: 15000000,
        paidAmount: 0,
        items: [
          { name: 'Gạch trả lại', quantity: 5, price: 1000000, total: 5000000, lineKind: 'return' }
        ]
      };

      const payload = buildReturnInvoicePayload(returnDoc);
      const html = renderReturnHtml(returnTemplate, payload);
      const lines = extractReturnSummaryLines(html);

      expect(lines).toContainEqual({ label: 'Nợ cũ:', value: '20.000.000' });
      expect(lines[lines.length - 1]).toEqual({ label: 'Còn nợ:', value: '15.000.000' });
    });
  });

  describe('4. Payment Receipts (phieuthu.xlsx)', () => {
    it('Receipt Case 1: Customer owes 50M, pays 100M -> Nợ: 50M, Thu: 100M, Dư có: 50M', () => {
      const receipt = {
        code: 'PT-OVERPAY',
        customer: { id: 'c-1', name: 'Nguyễn Văn Overpay' },
        previousBalance: 50000000,
        paidAmount: 100000000,
        debtAfter: 0,
        note: 'Khách thanh toán dư'
      };

      const payload = buildPaymentReceiptPayload(receipt);
      expect(payload.summary.debtBefore).toBe(50000000);
      expect(payload.summary.paymentAmount).toBe(100000000);
      expect(payload.summary.debtAfter).toBe(0);
      expect(payload.summary.creditAfter).toBe(50000000);

      const html = renderPaymentReceiptHtml(receiptTemplate, payload);
      expect(html).toContain('>Nợ</td>');
      expect(html).toContain('50.000.000');
      expect(html).toContain('>Thu</td>');
      expect(html).toContain('100.000.000');
      expect(html).toContain('>Dư có</td>');
      expect(html).toContain('50.000.000');
      expect(html).not.toContain('-50.000.000');
    });

    it('Receipt Case 2: Customer already has credit 20M, deposits 30M -> Nợ: 0, Thu: 30M, Dư có: 50M', () => {
      const receipt = {
        code: 'PT-DEPOSIT',
        customer: { id: 'c-2', name: 'Khách Đặt Cọc', credit: 20000000 },
        debtBefore: 0,
        paidAmount: 30000000,
        debtAfter: 0,
        note: 'Nộp thêm tiền cọc'
      };

      const payload = buildPaymentReceiptPayload(receipt);
      expect(payload.summary.debtBefore).toBe(0);
      expect(payload.summary.paymentAmount).toBe(30000000);
      expect(payload.summary.debtAfter).toBe(0);
      expect(payload.summary.creditAfter).toBe(50000000);

      const html = renderPaymentReceiptHtml(receiptTemplate, payload);
      expect(html).toContain('>Nợ</td>');
      expect(html).toContain('>Thu</td>');
      expect(html).toContain('30.000.000');
      expect(html).toContain('>Dư có</td>');
      expect(html).toContain('50.000.000');
    });
  });

  describe('5. Real Database Document Audit (HD_TAM_609)', () => {
    it('reads real document HD_TAM_609 from read-only SQLite database and verifies exact print output', () => {
      const dbPath = resolve(process.cwd(), '.runtime-data/banhang.sqlite');
      if (!existsSync(dbPath)) return;
      const db = openDatabase(dbPath, { readOnly: true, immutable: true });
      const row = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
      expect(row).toBeDefined();

      const state = JSON.parse(row.snapshot_json);
      const doc = state.documents?.find((d) => d.code === 'HD_TAM_609' || d.id === 'sales-609');
      if (!doc) return;

      expect(doc).toBeDefined();
      expect(doc.code).toBe('HD_TAM_609');
      expect(doc.previousBalance).toBe(3500000);
      expect(doc.debtAfter).toBe(3500000);

      const payload = buildSalesInvoicePayload(doc);
      expect(payload.summary.previousBalance).toBe(3500000);
      expect(payload.summary.remainingBalance).toBe(3500000);

      const html = renderSalesInvoiceHtml(salesTemplate, payload);
      const lines = extractSalesSummaryLines(html);

      // Verify exact values for HD_TAM_609:
      // prevDebt = 3.500.000 -> Nợ cũ: 3.500.000
      // The historical document has zero-priced goods; debt stays separate from merchandise total.
      // paidAmount = 0 -> Trả: 0
      // remainingDebt = 3.500.000 -> Còn nợ: 3.500.000
      expect(lines).toEqual([
        { label: 'Nợ cũ:', value: '3.500.000' },
        { label: 'Trừ chiết khấu:', value: '0' },
        { label: 'Tổng tiền:', value: '0' },
        { label: 'Trả:', value: '0' },
        { label: 'Còn nợ:', value: '3.500.000' }
      ]);
      expect(html).not.toContain('Dư có:');
    });
  });
});
