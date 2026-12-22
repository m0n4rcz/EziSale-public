/** @vitest-environment node */
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AdmZip from 'adm-zip';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { buildPaymentReceiptPayload as buildBrowserPayload } from '../lib/printEngine/payloadBuilders';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { getTemplate } from '../lib/printEngine/templateStorage';
import { buildPaymentReceiptPayload as buildExcelPayload } from '../server/services/printPayloadService.js';
import { createExcelTemplateBuffer } from '../server/services/excelTemplateService.js';

const tempDirs = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createFixture(debt = 1_000_000) {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-receipt-balance-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-${Math.random()}`, name: 'Khách phiếu thu' });
  if (debt > 0) {
    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    const updated = store.updateDocument(sale.id, {
      items: [{ id: 'line-debt', code: 'SP001', name: 'Hàng nợ', unit: 'Cái', quantity: 1, price: debt, total: debt }],
      receivedAmount: 0,
      paidAmount: 0
    });
    store.completeDocument(updated.id);
  }
  return { store, customer, runtimeFilePath };
}

function createReceipt(debt, payment) {
  const fixture = createFixture(debt);
  const paymentResult = fixture.store.createCustomerPayment({
    customerId: fixture.customer.id,
    amount: payment,
    paymentMethod: 'Tiền mặt',
    idempotencyKey: `receipt-${debt}-${payment}`
  });
  const detail = fixture.store.getPaymentReceiptPrintDetail(paymentResult.entry.id);
  return { ...fixture, paymentResult, detail };
}

function readCellXml(xml, address) {
  const match = xml.match(new RegExp(`<c\\b[^>]*\\br="${address}"[^>]*>([\\s\\S]*?)<\\/c>`));
  return match?.[0] || '';
}

describe('BUG A ReceiptDebtCreditBalancePrintRegression', () => {
  it.each([
    ['full payment', 1_000_000, 1_000_000, 0, 0],
    ['partial payment', 1_000_000, 400_000, 600_000, 0],
    ['overpayment', 1_000_000, 4_000_000, 0, 3_000_000],
    ['reported 5M debt / 10M receipt case', 5_000_000, 10_000_000, 0, 5_000_000],
    ['credit deposit with no debt', 0, 400_000, 0, 400_000]
  ])('%s preserves Nợ/Thu and the ending debt or credit', (_name, debt, payment, debtAfter, creditAfter) => {
    const { store, customer, detail } = createReceipt(debt, payment);
    expect(detail).toMatchObject({ debtBefore: debt, paymentAmount: payment, debtAfter, creditAfter });
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: debtAfter,
      availableCredit: Math.max(0, payment - debt)
    });

    for (const payload of [buildBrowserPayload(detail), buildExcelPayload(detail)]) {
      expect(payload).toMatchObject({ debtBefore: debt, paymentAmount: payment, debtAfter, creditAfter });
      expect(payload.summary).toMatchObject({ debtBefore: debt, paymentAmount: payment, debtAfter, creditAfter });
    }
  });

  it('reload preserves the three receipt balances', () => {
    const { runtimeFilePath, paymentResult, detail } = createReceipt(1_000_000, 4_000_000);
    const reopened = new PosDocumentsStore({ runtimeFilePath });
    expect(reopened.getPaymentReceiptPrintDetail(paymentResult.entry.id)).toMatchObject({
      debtBefore: detail.debtBefore,
      paymentAmount: detail.paymentAmount,
      debtAfter: detail.debtAfter,
      creditAfter: detail.creditAfter,
      netBalanceAfter: detail.netBalanceAfter
    });
  });

  it('reprinting an old receipt keeps its historical Dư có after later credit use', () => {
    const { store, customer, paymentResult } = createReceipt(5_000_000, 10_000_000);
    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    const updated = store.updateDocument(sale.id, {
      items: [{ id: 'line-credit-use', code: 'SP002', name: 'Hàng dùng dư có', unit: 'Cái', quantity: 1, price: 5_000_000, total: 5_000_000 }],
      receivedAmount: 0,
      paidAmount: 0,
      useCredit: true,
      creditUsed: 5_000_000
    });
    store.completeDocument(updated.id);

    expect(store.getCustomerDebtSummary(customer.id).availableCredit).toBe(0);
    expect(store.getPaymentReceiptPrintDetail(paymentResult.entry.id)).toMatchObject({
      debtBefore: 5_000_000,
      paymentAmount: 10_000_000,
      debtAfter: 0,
      creditAfter: 5_000_000,
      netBalanceAfter: -5_000_000
    });
  });

  it('HTML receipt renders Dư có when the payment exceeds debt', () => {
    const payload = buildBrowserPayload(createReceipt(1_000_000, 4_000_000).detail);
    const html = renderPaymentReceiptHtml(getTemplate('receipt'), payload);
    expect(html).toContain('>Nợ</td>');
    expect(html).toContain('>Thu</td>');
    expect(html).toContain('>Dư có</td>');
    expect(html).toContain('1.000.000');
    expect(html).toContain('4.000.000');
    expect(html).toContain('3.000.000');
  });

  it('legacy xlsx renderer writes A8/C8, A10/C10 and A13/C13 correctly', () => {
    const buffer = createExcelTemplateBuffer({
      templateName: 'phieuthu.xlsx',
      exportKind: 'receipt',
      document: {
        id: 'PT-TEST',
        createdAt: '2026-09-14T12:00:00.000Z',
        customer: { name: 'Khách Test' },
        debtBefore: 5_000_000,
        paymentAmount: 10_000_000,
        debtAfter: 0,
        creditAfter: 5_000_000
      }
    });
    const sheetXml = new AdmZip(buffer).readAsText('xl/worksheets/sheet1.xml');
    expect(readCellXml(sheetXml, 'A8')).toContain('Nợ');
    expect(readCellXml(sheetXml, 'C8')).toContain('<v>5000000</v>');
    expect(readCellXml(sheetXml, 'A10')).toContain('Thu');
    expect(readCellXml(sheetXml, 'C10')).toContain('<v>10000000</v>');
    expect(readCellXml(sheetXml, 'A13')).toContain('Dư có');
    expect(readCellXml(sheetXml, 'C13')).toContain('<v>5000000</v>');
  });

  it('template and COM mapping reuse the ending-balance row for Dư có', () => {
    const templatePath = resolve(process.cwd(), 'Template/phieuthu.xlsx');
    const templateBytes = readFileSync(templatePath);
    expect(templateBytes.length).toBeGreaterThan(0);
    const scriptPath = resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1');
    if (existsSync(scriptPath)) {
      const script = readFileSync(scriptPath, 'utf8');
      expect(script).toContain('Set-CellValue $Worksheet "A8" "Nợ"');
      expect(script).toContain('Set-CellValue $Worksheet "A10" "Thu"');
      expect(script).toContain('Set-CellValue $Worksheet "A13" "Còn nợ"');
      expect(script).toContain('Set-CellValue $Worksheet "A13" "Dư có"');
      expect(script).not.toContain('Set-CellValue $Worksheet "A14" "Credit"');
    }
  });
});
