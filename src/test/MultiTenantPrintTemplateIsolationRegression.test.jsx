import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getTemplate,
  saveCustomTemplate,
  resetTemplate,
  getDefaultTemplate,
  getTemplateStorageKey,
  normalizeStoreCode
} from '../lib/printEngine/templateStorage';
import { renderSalesInvoiceHtml } from '../lib/printEngine/renderers/salesInvoiceRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { getMockPayloadForTemplate } from '../lib/printEngine/mockPrintData';
import { buildPosDocumentPrintHtml } from '../lib/printEngine';
import { createPosApiHandler } from '../server/routes/posApi';
import { PosDocumentsStore } from '../server/store/posDocuments';
import { generateAuthToken } from '../server/services/authService';

describe('CRITICAL MULTI-TENANT ISOLATION: Print Templates & Store Scoping', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('1. Storage keys are strictly scoped per store code (CS01 vs CS02)', () => {
    expect(getTemplateStorageKey('sales', 'CS01')).toBe('ezisale_print_template_CS01_sales');
    expect(getTemplateStorageKey('sales', 'CS02')).toBe('ezisale_print_template_CS02_sales');
    expect(getTemplateStorageKey('return', 'CS01')).toBe('ezisale_print_template_CS01_return');
    expect(getTemplateStorageKey('receipt', 'CS02')).toBe('ezisale_print_template_CS02_receipt');
    expect(getTemplateStorageKey('history', 'CS01')).toBe('ezisale_print_template_CS01_history');
    expect(getTemplateStorageKey('debtStatement', 'CS02')).toBe('ezisale_print_template_CS02_debtStatement');
  });

  it('2. Default company headers are tenant-aware (CS01 is Chi nhánh Trung tâm, CS02 is Chi nhánh Thủ Đức)', () => {
    const cs01Default = getDefaultTemplate('sales', 'CS01');
    const cs02Default = getDefaultTemplate('sales', 'CS02');

    expect(cs01Default.company?.name).toContain('TRUNG TÂM');
    expect(cs01Default.company?.details).toContain('0901000101');

    expect(cs02Default.company?.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');
    expect(cs02Default.company?.details).toContain('0902000202');
    expect(cs02Default.company?.details).toContain('0902000203');
  });

  it('3. Editing print template at Chi nhánh Trung tâm (CS01) does NOT affect Chi nhánh Thủ Đức (CS02)', () => {
    // Step A: In CS01, user loads default sales template
    localStorage.setItem('pos_store_code', 'CS01');
    const cs01Template = getTemplate('sales', 'CS01');
    expect(cs01Template.company?.name).toContain('TRUNG TÂM');

    // Step B: User edits template at CS01
    const modifiedCS01 = {
      ...cs01Template,
      company: {
        ...cs01Template.company,
        name: 'CHI NHÁNH TRUNG TÂM (KHO CHÍNH)',
        details: 'HOTLINE TRUNG TÂM: 0901000101\nĐC: 120 Nguyễn Huệ, Quận 1, TP.HCM'
      },
      notes: {
        text: 'Lưu ý riêng của Chi nhánh Trung tâm: Hàng xuất kho không đổi trả sau 7 ngày.',
        fontSizePt: 11
      }
    };
    saveCustomTemplate('sales', modifiedCS01, 'CS01');

    // Step C: Verify CS01 persisted strictly to CS01 key
    expect(localStorage.getItem('ezisale_print_template_CS01_sales')).not.toBeNull();
    expect(localStorage.getItem('ezisale_print_template_CS02_sales')).toBeNull();

    // Step D: Simulate switching/logging into CS02 (Chi nhánh Thủ Đức)
    localStorage.setItem('pos_store_code', 'CS02');
    const cs02Loaded = getTemplate('sales', 'CS02');

    // VERIFICATION: CS02 MUST retain its own store profile and NOT use CS01's edit!
    expect(cs02Loaded.company?.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');
    expect(cs02Loaded.company?.name).not.toContain('TRUNG TÂM');
    expect(cs02Loaded.notes?.text).not.toContain('Lưu ý riêng của Chi nhánh Trung tâm');

    // Step E: Render HTML for both stores and verify 100% independence
    const payload = getMockPayloadForTemplate('sales');
    const htmlCS01 = renderSalesInvoiceHtml(getTemplate('sales', 'CS01'), payload);
    const htmlCS02 = renderSalesInvoiceHtml(getTemplate('sales', 'CS02'), payload);

    expect(htmlCS01).toContain('CHI NHÁNH TRUNG TÂM (KHO CHÍNH)');
    expect(htmlCS01).toContain('Lưu ý riêng của Chi nhánh Trung tâm');

    expect(htmlCS02).toContain('EZISALE SHOWROOM THỦ ĐỨC');
    expect(htmlCS02).not.toContain('TRUNG TÂM');
    expect(htmlCS02).not.toContain('Lưu ý riêng của Chi nhánh Trung tâm');
  });

  it('4. Two-way editing: Both facilities can have independent custom templates simultaneously', () => {
    // CS01 custom edit
    const tpl1 = getTemplate('sales', 'CS01');
    tpl1.company.name = 'TRUNG TÂM STORE #1';
    saveCustomTemplate('sales', tpl1, 'CS01');

    // CS02 custom edit
    const tpl2 = getTemplate('sales', 'CS02');
    tpl2.company.name = 'EZISALE SHOWROOM THỦ ĐỨC SHOWROOM';
    saveCustomTemplate('sales', tpl2, 'CS02');

    // Reload both independently
    const reloaded1 = getTemplate('sales', 'CS01');
    const reloaded2 = getTemplate('sales', 'CS02');

    expect(reloaded1.company?.name).toBe('TRUNG TÂM STORE #1');
    expect(reloaded2.company?.name).toBe('EZISALE SHOWROOM THỦ ĐỨC SHOWROOM');
  });

  it('5. Resetting template at one facility does NOT reset or touch the other facility', () => {
    // Setup custom templates in both
    const tpl1 = getTemplate('return', 'CS01');
    tpl1.company.name = 'TRẢ HÀNG TRUNG TÂM';
    saveCustomTemplate('return', tpl1, 'CS01');

    const tpl2 = getTemplate('return', 'CS02');
    tpl2.company.name = 'TRẢ HÀNG THỦ ĐỨC';
    saveCustomTemplate('return', tpl2, 'CS02');

    // Reset CS02 only
    const resetResultCS02 = resetTemplate('return', 'CS02');
    expect(resetResultCS02.company?.name).toBe('EZISALE SHOWROOM THỦ ĐỨC');

    // Confirm CS01 remains custom
    const cs01After = getTemplate('return', 'CS01');
    expect(cs01After.company?.name).toBe('TRẢ HÀNG TRUNG TÂM');

    // Confirm CS02 localStorage entry was removed while CS01 remains
    expect(localStorage.getItem('ezisale_print_template_CS02_return')).toBeNull();
    expect(localStorage.getItem('ezisale_print_template_CS01_return')).not.toBeNull();
  });

  it('6. buildPosDocumentPrintHtml respects tenant code parameter', () => {
    // Custom edit at CS01
    const tpl1 = getTemplate('sales', 'CS01');
    tpl1.company.name = 'TRUNG TÂM TỔNG ĐẠI LÝ';
    saveCustomTemplate('sales', tpl1, 'CS01');

    const mockDoc = { id: 'inv-test-1', kind: 'sales', items: [], status: 'completed' };

    const html1 = buildPosDocumentPrintHtml(mockDoc, undefined, 'CS01');
    const html2 = buildPosDocumentPrintHtml(mockDoc, undefined, 'CS02');

    expect(html1).toContain('TRUNG TÂM TỔNG ĐẠI LÝ');
    expect(html2).toContain('EZISALE SHOWROOM THỦ ĐỨC');
    expect(html2).not.toContain('TRUNG TÂM');
  });

  it('7. Backend Print Templates API stores and retrieves templates per tenant strictly', async () => {
    const storeCS01 = new PosDocumentsStore();
    storeCS01.tenantCode = 'CS01';
    storeCS01.settings = { allowNegativeStock: true, requirePinForPos: true, printTemplates: {} };

    const storeCS02 = new PosDocumentsStore();
    storeCS02.tenantCode = 'CS02';
    storeCS02.settings = { allowNegativeStock: true, requirePinForPos: true, printTemplates: {} };

    // Mock provided store router
    const handlerCS01 = createPosApiHandler(storeCS01, {}, { authEnforced: false });
    const handlerCS02 = createPosApiHandler(storeCS02, {}, { authEnforced: false });

    // 1. Save custom template in CS01 via API
    const adminToken = generateAuthToken({ id: 'admin-1', username: 'admin', role: 'admin', storeCode: 'CS01' }, 'CS01');
    const saveReqCS01 = {
      url: '/api/print-templates/sales',
      method: 'PUT',
      headers: {
        'x-store-code': 'CS01',
        'authorization': `Bearer ${adminToken}`
      },
      [Symbol.asyncIterator]: async function* () {
        yield Buffer.from(JSON.stringify({
          template: {
            id: 'sales-default',
            documentKind: 'sales',
            company: { name: 'TRUNG TÂM API SAVED' }
          }
        }));
      }
    };
    let responseBodyCS01 = '';
    const saveResCS01 = {
      statusCode: 200,
      setHeader: () => {},
      end: (data) => { responseBodyCS01 = data; }
    };

    await handlerCS01(saveReqCS01, saveResCS01);
    expect(saveResCS01.statusCode).toBe(200);
    expect(JSON.parse(responseBodyCS01).ok).toBe(true);
    expect(storeCS01.settings?.printTemplates?.sales?.company?.name).toBe('TRUNG TÂM API SAVED');

    // 2. Fetch templates from CS02 via API - must NOT see CS01's template!
    const getReqCS02 = {
      url: '/api/print-templates',
      method: 'GET',
      headers: { 'x-store-code': 'CS02' }
    };
    let responseBodyCS02 = '';
    const getResCS02 = {
      statusCode: 200,
      setHeader: () => {},
      end: (data) => { responseBodyCS02 = data; }
    };

    await handlerCS02(getReqCS02, getResCS02);
    expect(getResCS02.statusCode).toBe(200);
    const parsedCS02 = JSON.parse(responseBodyCS02);
    expect(parsedCS02.storeCode).toBe('CS02');
    expect(parsedCS02.templates?.sales).toBeUndefined();
    expect(storeCS02.settings?.printTemplates?.sales).toBeUndefined();
  });
});
