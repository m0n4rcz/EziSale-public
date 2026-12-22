import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
// @ts-expect-error JS route module without .d.ts
import { createPosApiHandler } from '../server/routes/posApi.js';
// @ts-expect-error JS store module without .d.ts
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import {
  clearAllFailedPinAttempts,
  generateAuthToken,
  resetTokenVersionsForTest,
  syncTokenVersionsFromStore,
  updateStoreAdminPassword,
  verifyAuthToken,
  verifyStoreCredentials
// @ts-expect-error JS auth module without .d.ts
} from '../server/services/authService.js';
// @ts-expect-error JS tenant manager without .d.ts
import { ensureTenantStaff } from '../server/store/tenantStoreManager.js';
// @ts-expect-error JS print payload service without .d.ts
import { buildPosPrintPayload } from '../server/services/printPayloadService.js';
// @ts-expect-error JS history renderer without .d.ts
import { getCustomerHistoryStyles, renderCustomerHistoryHtml } from '../server/services/printEngine/customerHistoryRenderer.js';
// @ts-expect-error JS pdf service without .d.ts
import { runWithPdfRenderSlot } from '../server/services/htmlPdfService.js';
import {
  escapeRegExp,
  getBasePrintStyles,
  getUnifiedPrintPortraitStyles
} from '../lib/printEngine/renderers/commonStyles';
import { renderCustomerHistoryHtml as renderCustomerHistoryClientHtml, getCustomerHistoryStyles as getCustomerHistoryClientStyles } from '../lib/printEngine/customerHistoryRenderer';
import { renderReturnHtml } from '../lib/printEngine/renderers/returnRenderer';
import { renderDebtStatementHtml } from '../lib/printEngine/renderers/debtStatementRenderer';
import { renderPaymentReceiptHtml } from '../lib/printEngine/renderers/paymentReceiptRenderer';
import { renderDebtSummaryHtml } from '../lib/printEngine/renderers/debtSummaryRenderer';
import { clearTemplateCache, DEFAULT_TEMPLATES_REGISTRY, getDefaultTemplate, getTemplate } from '../lib/printEngine/templateStorage';
import { DEFAULT_CUSTOMER_HISTORY_TEMPLATE } from '../lib/printEngine/customerHistoryTemplate';
import { BroadcastNotificationModal } from '../components/modals/BroadcastNotificationModal';
import { getDateRangeForPreset } from '../components/common/IosDateFilterPopover';
import { MobileReturnCheckoutSheet } from '../components/mobile/MobileReturnCheckoutSheet';
import { ReturnPage } from '../pages/ReturnPage';
import { calculateDocumentTotals } from '../lib/pos';
import type { Customer, PosDocumentTotals } from '../types/sales';

const createdTempDirs: string[] = [];

function createTempStore() {
  const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-batch4-test-'));
  createdTempDirs.push(tempDir);
  return new PosDocumentsStore({ runtimeFilePath: join(tempDir, 'test.sqlite') });
}

async function invokeApi(
  handler: any,
  method: string,
  url: string,
  options: { headers?: Record<string, string>; body?: any } = {}
) {
  const payload = options.body !== undefined ? JSON.stringify(options.body) : '';
  const req = {
    method,
    url,
    headers: options.headers || {},
    [Symbol.asyncIterator]: async function* () {
      if (payload) yield Buffer.from(payload);
    }
  };
  let rawBody = '';
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    setHeader: (k: string, v: string) => {
      res.headers[k.toLowerCase()] = v;
    },
    writeHead: (code: number, hdrs?: Record<string, string>) => {
      res.statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          res.headers[k.toLowerCase()] = v;
        }
      }
    },
    end: (chunk?: any) => {
      if (chunk) rawBody += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    }
  };
  await handler(req, res);
  let json: any = null;
  try {
    json = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    json = rawBody;
  }
  return { status: res.statusCode, headers: res.headers, body: json };
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust-1',
    code: 'KH0001',
    name: 'Khách Kiểm Tra',
    phone: '0909123456',
    address: '123 Test',
    debt: 0,
    credit: 0,
    creator: 'admin',
    createdAt: '2026-11-27T00:00:00.000Z',
    ...overrides
  };
}

describe('Batch 4 Comprehensive Bug-Fix & Hardening Regression Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearAllFailedPinAttempts();
    resetTokenVersionsForTest();
    localStorage.clear();
    while (createdTempDirs.length > 0) {
      const dir = createdTempDirs.pop()!;
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore transient cleanup lock on Windows
      }
    }
  });

  it('1. Blocks cross-store x-store-code spoofing on change-password and logout-other-devices', async () => {
    const store = createTempStore();
    ensureTenantStaff(store, 'CS01');
    const handler = createPosApiHandler(store, {}, { authEnforced: true });

    const cs01Admin = verifyStoreCredentials('CS01', 'admin_cs01', '6868', store) as any;
    expect(cs01Admin?.username).toBe('admin_cs01');
    expect(cs01Admin?.locked).toBeUndefined();
    const token = generateAuthToken(cs01Admin, 'CS01', store);

    const changePwdRes = await invokeApi(handler, 'POST', '/api/auth/change-password', {
      headers: {
        authorization: `Bearer ${token}`,
        'x-store-code': 'CS02'
      },
      body: { targetRole: 'admin', oldPassword: 'demo_cs01_pass', newPassword: 'newpassword123' }
    });
    expect(changePwdRes.status).toBe(403);
    expect(changePwdRes.body?.error).toBe('FORBIDDEN_CROSS_STORE');

    const logoutAllRes = await invokeApi(handler, 'POST', '/api/auth/logout-other-devices', {
      headers: {
        authorization: `Bearer ${token}`,
        'x-store-code': 'CS02'
      },
      body: {}
    });
    expect(logoutAllRes.status).toBe(403);
    expect(logoutAllRes.body?.error).toBe('FORBIDDEN_CROSS_STORE');
  });

  it('2. Eliminates PIN lockout oracle so both valid and invalid PINs receive identical lockout response after 5 failures', () => {
    const store = createTempStore();
    ensureTenantStaff(store, 'CS01');

    for (let i = 0; i < 5; i++) {
      const wrong = verifyStoreCredentials('CS01', 'cashier_cs01', '9999', store);
      expect(wrong).toBeNull();
    }

    const lockedValidPin = verifyStoreCredentials('CS01', 'cashier_cs01', '1111', store) as any;
    const lockedWrongPin = verifyStoreCredentials('CS01', 'cashier_cs01', '7777', store) as any;
    expect(lockedValidPin?.locked).toBe(true);
    expect(lockedWrongPin?.locked).toBe(true);
    expect(lockedValidPin?.message).toBe(lockedWrongPin?.message);

    // Password still works and resets the PIN lock
    const passwordUnlock = verifyStoreCredentials('CS01', 'cashier_cs01', 'demo_cs01_pass', store) as any;
    expect(passwordUnlock?.username).toBe('cashier_cs01');
  });

  it('3. Persists tokenVersion inside store staff across restarts and rejects revoked tokens', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-tokver-'));
    createdTempDirs.push(tempDir);
    const dbPath = join(tempDir, 'persist.sqlite');

    const store1 = new PosDocumentsStore({ runtimeFilePath: dbPath });
    ensureTenantStaff(store1, 'CS01');
    const loginRes = verifyStoreCredentials('CS01', 'admin_cs01', 'demo_cs01_pass', store1) as any;
    expect(loginRes?.username).toBe('admin_cs01');
    const oldToken = generateAuthToken(loginRes, 'CS01', store1);

    const pwdUpdate = updateStoreAdminPassword('CS01', 'admin_cs01', 'demo_cs01_pass', 'nm@admin2027', null, store1);
    expect(pwdUpdate.ok).toBe(true);
    store1.flushPersistence?.();

    // Simulate process restart by wiping in-memory tokenVersion map and opening a fresh store from same SQLite
    resetTokenVersionsForTest();
    const store2 = new PosDocumentsStore({ runtimeFilePath: dbPath });
    ensureTenantStaff(store2, 'CS01');
    syncTokenVersionsFromStore(store2, 'CS01');

    const verifiedOld = verifyAuthToken(oldToken, store2);
    expect(verifiedOld).toBeNull();

    const relogin = verifyStoreCredentials('CS01', 'admin_cs01', 'nm@admin2027', store2) as any;
    expect(relogin?.username).toBe('admin_cs01');
    const newToken = generateAuthToken(relogin, 'CS01', store2);
    expect((verifyAuthToken(newToken, store2) as any)?.username).toBe('admin_cs01');
  });

  it('4. Blocks cashier from deactivating/activating customers and strips costPriceAtSale on complete', async () => {
    const store = createTempStore();
    ensureTenantStaff(store, 'CS01');
    const handler = createPosApiHandler(store, {}, { authEnforced: true });

    const cashierLogin = verifyStoreCredentials('CS01', 'cashier_cs01', '1111', store) as any;
    expect(cashierLogin?.username).toBe('cashier_cs01');
    const cashierToken = generateAuthToken(cashierLogin, 'CS01', store);

    const customer = store.createCustomer({ name: 'Khách A', phone: '0901234567' });
    const product = store.createProduct({ code: 'SP1', name: 'Gạch Test', unit: 'Viên', basePrice: 100000, costPrice: 60000, stockOnHand: 10 });

    const deactRes = await invokeApi(handler, 'POST', `/api/customers/${customer.id}/deactivate`, {
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
      body: {}
    });
    expect(deactRes.status).toBe(403);

    const patchActiveRes = await invokeApi(handler, 'PATCH', `/api/pos/customers/${customer.id}`, {
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
      body: { active: false }
    });
    expect(patchActiveRes.status).toBe(403);

    const draftRes = await invokeApi(handler, 'POST', '/api/pos/documents', {
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
      body: {
        kind: 'sales',
        customerId: customer.id
      }
    });
    expect(draftRes.status).toBe(201);
    const draftId = draftRes.body?.id;
    expect(draftId).toBeTruthy();

    const patchRes = await invokeApi(handler, 'PATCH', `/api/pos/documents/${draftId}`, {
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
      body: {
        expectedVersion: draftRes.body?.version ?? 1,
        items: [{ productId: product.id, quantity: 1, price: 100000, costPriceAtSale: 999999 }]
      }
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.items[0].costPriceAtSale).toBeUndefined();

    const completeRes = await invokeApi(handler, 'POST', `/api/pos/documents/${draftId}/complete`, {
      headers: { authorization: `Bearer ${cashierToken}`, 'x-store-code': 'CS01' },
      body: {
        expectedVersion: patchRes.body?.version ?? 2,
        paidAmount: 100000,
        items: [{ id: patchRes.body.items[0].id, productId: product.id, quantity: 1, price: 100000, costPriceAtSale: 1 }]
      }
    });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.items[0].costPriceAtSale).toBeUndefined();
    expect(completeRes.body.profit).toBeUndefined();
  });

  it('5. Supports dynamic CS03+ tenants cleanly in backend auth, notifications, print templates & BroadcastModal', async () => {
    const prevAdminPass = process.env.TENANT_CS03_ADMIN_PASSWORD;
    const prevCashierPin = process.env.TENANT_CS03_CASHIER_PIN;
    process.env.TENANT_CS03_ADMIN_PASSWORD = 'cs03_init_password';
    process.env.TENANT_CS03_CASHIER_PIN = '3456';
    try {
      const store = createTempStore();
      ensureTenantStaff(store, 'CS03');

      // Does NOT leak CS01/CS02 default accounts into CS03
      expect(verifyStoreCredentials('CS03', 'admin_cs02', 'demo_cs02_pass', store)).toBeNull();
      expect((verifyStoreCredentials('CS03', 'admin_cs03', 'cs03_init_password', store) as any)?.role).toBe('admin');
      expect((verifyStoreCredentials('CS03', 'cashier_cs03', '3456', store) as any)?.role).toBe('cashier');

      const pwdRes = updateStoreAdminPassword('CS03', 'admin_cs03', 'cs03_init_password', 'cs03@newpass', null, store);
      expect(pwdRes.ok).toBe(true);

      const notif = store.addNotification({
        title: 'Thông báo CS03',
        content: 'Kiểm tra cơ sở 3',
        target_store: 'CS03',
        priority: 'important'
      });
      expect(notif.target_store).toBe('CS03');

    // Legacy CS01 / CS02 localStorage must not contaminate CS03
    clearTemplateCache();
    localStorage.setItem('ezisale_print_tpl_sales', JSON.stringify({ company: { name: 'EZISALE SHOWROOM THỦ ĐỨC' } }));
    localStorage.setItem('pos_store_info', JSON.stringify({ code: 'CS03', name: 'Chi nhánh Bình Thạnh' }));
    const cs03Tpl = getTemplate('sales', 'CS03');
    expect(cs03Tpl.company?.name).not.toContain('THỦ ĐỨC');
    expect(cs03Tpl.company?.name).toBe('CHI NHÁNH BÌNH THẠNH');
    expect(getDefaultTemplate('sales', 'CS03').company?.name).toBe('CHI NHÁNH BÌNH THẠNH');

    // BroadcastNotificationModal loads CS03 dynamically from /api/auth/tenants
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          tenants: [
            { code: 'CS01', name: 'Chi nhánh Trung tâm' },
            { code: 'CS02', name: 'Chi nhánh Thủ Đức' },
            { code: 'CS03', name: 'Cơ sở Miền Nam' }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const onBroadcast = vi.fn().mockResolvedValue(undefined);
    render(
      <BroadcastNotificationModal
        isOpen={true}
        onClose={vi.fn()}
        onBroadcast={onBroadcast}
        currentStoreCode="ADMIN"
      />
    );

    const cs03Btn = await screen.findByRole('button', { name: 'CS Miền Nam' });
    fireEvent.click(cs03Btn);
    fireEvent.change(screen.getByLabelText(/Tiêu đề thông báo/i), { target: { value: 'Lịch kiểm kho' } });
    fireEvent.change(screen.getByLabelText(/Nội dung chi tiết/i), { target: { value: 'Nội dung CS03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Phát thông báo ngay' }));

    await waitFor(() => expect(onBroadcast).toHaveBeenCalledTimes(1));
    expect(onBroadcast.mock.calls[0][0].target_store).toBe('CS03');
    } finally {
      if (prevAdminPass === undefined) delete process.env.TENANT_CS03_ADMIN_PASSWORD;
      else process.env.TENANT_CS03_ADMIN_PASSWORD = prevAdminPass;
      if (prevCashierPin === undefined) delete process.env.TENANT_CS03_CASHIER_PIN;
      else process.env.TENANT_CS03_CASHIER_PIN = prevCashierPin;
    }
  });

  it('6. Preserves negative stock on edit/valuation and restores Trừ vào Dư có & draft balance cleanly', () => {
    const store = createTempStore();
    const product = store.createProduct({ code: 'NEG1', name: 'Hàng Âm Kho', unit: 'Cái', basePrice: 50000, costPrice: 30000, stockOnHand: 0 });

    // Oversell 5 units with allowNegativeStock so authoritative stockOnHand is -5
    const cust = store.createCustomer({ name: 'Khách Dư Có', credit: 200000, debt: 0 });
    const saleDraft = store.createDocument({
      kind: 'sales',
      customerId: cust.id,
      items: [{ productId: product.id, quantity: 5, price: 50000 }]
    });
    store.completeDocument(saleDraft.id, { paidAmount: 250000 }, { allowNegativeStock: true });

    const afterOversell = store.getProducts().find((p: any) => p.id === product.id);
    expect(afterOversell.stockOnHand).toBe(-5);

    const updated = store.updateProduct(product.id, { basePrice: 55000 });
    expect(updated.stockOnHand).toBe(-5);
    expect(updated.basePrice).toBe(55000);

    const valuation = store.getInventoryValuation();
    expect(valuation.totalQuantity).toBe(-5);
    const card = store.getInventoryCard(product.id);
    expect(card.product.stockOnHand).toBe(-5);

    // Re-enabling Trừ vào Dư có with creditUsed: null restores full available credit
    const cust2 = store.createCustomer({ name: 'Khách Dư Có 2' });
    store.createCustomerPayment({ customerId: cust2.id, amount: 200000, paymentMethod: 'cash', note: 'Ứng trước' });
    const createdDraft = store.createDocument({
      kind: 'sales',
      customerId: cust2.id
    });
    const draft = store.updateDocument(createdDraft.id, {
      items: [{ productId: product.id, quantity: 3, price: 50000 }] // 150,000
    });
    expect(draft.creditUsed).toBeUndefined();

    const disabled = store.updateDocument(draft.id, { useCredit: false, creditUsed: 0 });
    expect(disabled.useCredit).toBe(false);
    expect(disabled.creditUsed).toBe(0);

    const reEnabled = store.updateDocument(draft.id, { useCredit: true, creditUsed: null });
    expect(reEnabled.useCredit).toBe(true);
    expect(reEnabled.creditUsed).toBeUndefined();

    const completedWithRestoredCredit = store.completeDocument(reEnabled.id, { paidAmount: 0 }, { allowNegativeStock: true });
    expect(completedWithRestoredCredit.creditUsed).toBe(150000);

    // Draft print payload reflects credit as negative previousBalance even when partner.debt === 0
    const draftPayload = buildPosPrintPayload({
      kind: 'sales',
      status: 'draft',
      customer: { name: 'Khách Dư Có', debt: 0, credit: 200000 },
      items: [{ productName: 'Gạch', unit: 'Hộp', quantity: 1, unitPrice: 300000, lineTotal: 300000 }],
      netTotal: 300000
    });
    expect(draftPayload.summary.previousBalance).toBe(-200000);
  });

  it('7. Sanitizes XSS and CSS/RegExp injections across backend & client print renderers', () => {
    const cssPayload = '10pt; } body { background: url(https://evil.test) !important; /*';
    const baseStyles = getBasePrintStyles({ paperSize: 'A5; } * {}' as any, orientation: 'portrait; }' as any, marginTopMm: cssPayload as any }, 'Arial; }');
    expect(baseStyles).not.toContain('evil.test');
    expect(baseStyles).toContain('size: A5 portrait;');

    const unified = getUnifiedPrintPortraitStyles('doc" onclick="alert(1)');
    expect(unified).not.toContain('onclick=');

    expect(() => new RegExp(`^${escapeRegExp('[unclosed(')}`)).not.toThrow();

    const dirtyReturn = renderReturnHtml(
      {
        ...DEFAULT_TEMPLATES_REGISTRY.return,
        table: {
          ...DEFAULT_TEMPLATES_REGISTRY.return.table,
          columns: [{ key: 'discount', label: 'CK', widthPercent: '12; } body {}' as any, align: 'right', headerAlign: 'center; }' as any }]
        }
      } as any,
      {
        returnLines: [{ productName: 'SP', unit: 'Cái', quantity: 1, unitPrice: 10000, discountText: '<script>xss()</script>', lineTotal: 10000 }]
      }
    );
    expect(dirtyReturn).not.toContain('<script>xss()</script>');
    expect(dirtyReturn).toContain('&lt;script&gt;xss()&lt;/script&gt;');
    expect(dirtyReturn).not.toContain('center; }');

    const dirtyDebt = renderDebtStatementHtml(
      { ...DEFAULT_TEMPLATES_REGISTRY.return, company: { name: 'Co', details: '', fontSizePt: cssPayload as any, detailsFontSizePt: cssPayload as any, align: 'left', bold: true } } as any,
      {
        printDate: '<img src=x onerror=alert(1)>',
        rows: [{ rowKind: 'item', productName: 'Gạch', discountText: '<svg onload=alert(2)>', vat: '10" onclick="y()' }]
      }
    );
    expect(dirtyDebt).not.toContain('<img src=x');
    expect(dirtyDebt).not.toContain('<svg onload=');
    expect(dirtyDebt).not.toContain('evil.test');

    const dirtyReceipt = renderPaymentReceiptHtml(
      { ...DEFAULT_TEMPLATES_REGISTRY.receipt, company: { ...DEFAULT_TEMPLATES_REGISTRY.receipt.company, align: 'left; background:url(x)' as any } } as any,
      { header: { customerName: 'Anh A' }, payment: { paidAmount: 50000 } }
    );
    expect(dirtyReceipt).not.toContain('background:url(x)');

    const dirtySummary = renderDebtSummaryHtml(
      { ...DEFAULT_TEMPLATES_REGISTRY.return, summary: { fontSizePt: cssPayload as any, amountInWordsPrefix: 'Tổng' } } as any,
      { customers: [] }
    );
    expect(dirtySummary).not.toContain('evil.test');

    const serverCss = getCustomerHistoryStyles({
      table: { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.table, rowFontSizePt: cssPayload as any, columns: [{ key: 'index', label: 'STT', widthPercent: '8; }' as any, headerAlign: 'center; }' as any }] }
    });
    expect(serverCss).not.toContain('evil.test');
    const serverHtml = renderCustomerHistoryHtml(
      { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE, table: { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.table, columns: [{ key: 'index', label: 'STT', widthPercent: '8; }' as any, headerAlign: 'center; }' as any }] } },
      { lines: [] }
    );
    expect(serverHtml).not.toContain('center; }');

    const clientHistCss = getCustomerHistoryClientStyles({
      ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
      page: { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page, marginTopMm: cssPayload as any },
      fontFamily: cssPayload
    });
    expect(clientHistCss).not.toContain('evil.test');

    expect(() =>
      renderCustomerHistoryClientHtml(
        { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE, summary: { ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.summary, amountInWordsPrefix: '[broken(' } },
        { header: { customerName: 'Khách A' }, lines: [], summary: { totalLabel: 'CỘNG', linesTotal: 100000, amountText: 'Bằng chữ: Một trăm nghìn đồng' } }
      )
    ).not.toThrow();
  });

  it('8. Enforces PDF render concurrency limit without microtask race across parallel callers', async () => {
    let active = 0;
    let maxConcurrent = 0;

    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        runWithPdfRenderSlot(async () => {
          active += 1;
          maxConcurrent = Math.max(maxConcurrent, active);
          await Promise.resolve();
          await new Promise((r) => setTimeout(r, 15));
          active -= 1;
          return i;
        })
      )
    );

    expect(maxConcurrent).toBe(1);
  });

  it('9. Fixes LAST_7_DAYS inclusive range, MobileReturnCheckoutSheet Nợ/Dư & ReturnPage F9/double-submit/lineKind', async () => {
    const range = getDateRangeForPreset('LAST_7_DAYS');
    const diffDays = Math.round((new Date(`${range.endDate}T00:00:00Z`).getTime() - new Date(`${range.startDate}T00:00:00Z`).getTime()) / 86400000);
    expect(diffDays).toBe(6);

    const creditCustomer = makeCustomer({ id: 'c-cred', name: 'Chị Lan Dư', debt: 0, credit: 350000 });
    const zeroTotals: PosDocumentTotals = {
      lineCount: 1,
      totalQuantity: 1,
      grossTotal: 100000,
      discountTotal: 0,
      feeTotal: 0,
      netTotal: 100000,
      paidAmount: 0,
      changeAmount: 0,
      remainingAmount: 100000
    };

    render(
      <MobileReturnCheckoutSheet
        isOpen={true}
        onClose={vi.fn()}
        customer={creditCustomer}
        customers={[creditCustomer]}
        totals={zeroTotals}
        paymentMethod="cash"
        onPaymentMethodChange={vi.fn()}
        onComplete={vi.fn()}
      />
    );
    expect(screen.getByText('Nợ/Dư:')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-return-customer-balance')).toHaveTextContent('Dư 350.000 ₫');

    // ReturnPage: legacy undefined lineKind stays under return section & F9 respects dialog + double-submit lock
    let resolveComplete!: () => void;
    const onCompleteDocument = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveComplete = resolve;
        })
    );
    const items = [
      { id: 'r1', index: 1, productId: 'p1', code: 'G1', name: 'Gạch Trả Legacy', unit: 'Hộp', quantity: 1, price: 100000, total: 100000 }
    ];
    const totals = calculateDocumentTotals({ kind: 'return', items, discount: 0, fee: 0, customer: creditCustomer } as any);

    const { unmount } = render(
      <div>
        <div role="dialog" aria-modal="true">Modal open</div>
        <ReturnPage
          tabs={[{ id: 'rt1', documentId: 'rt1', label: 'Trả hàng 1', kind: 'return' }]}
          activeTabId="rt1"
          menuOpen={false}
          items={items}
          customer={creditCustomer}
          customers={[creditCustomer]}
          products={[]}
          totals={totals}
          status="draft"
          paymentMethod="cash"
          onToggleMenu={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchReturnProduct={vi.fn()}
          onSearchExchangeProduct={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onFeeChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={onCompleteDocument}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
        />
      </div>
    );

    // Blocked while dialog exists
    fireEvent.keyDown(window, { key: 'F9' });
    expect(onCompleteDocument).not.toHaveBeenCalled();

    // Verify legacy item rendered cleanly without exchange tint
    expect(screen.getByText('Gạch Trả Legacy')).toBeInTheDocument();
    const row = screen.getByText('Gạch Trả Legacy').closest('tr');
    expect(row?.className).not.toContain('bg-emerald-500');

    // Remove modal & verify double-submit lock
    document.querySelector('[role="dialog"]')?.remove();
    const submitBtn = screen.getByRole('button', { name: 'Đổi trả' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    fireEvent.keyDown(window, { key: 'F9' });
    expect(onCompleteDocument).toHaveBeenCalledTimes(1);

    resolveComplete();
    unmount();
  });
});
