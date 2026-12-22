import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { generateAuthToken } from '../server/services/authService.js';
import {
  createCustomerDebtStatementPreview
} from '../server/services/printPayloadService.js';

describe('Customer Debt Report & Statement Regression Tests', () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-debt-test-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return {
      store: new PosDocumentsStore({ runtimeFilePath: testDbPath }),
      runtimeFilePath: testDbPath
    };
  };

  const startTestServer = async (options = {}) => {
    const store = options.store;
    const services = options.services ?? {};
    const handler = createPosApiHandler(store, services);
    const server = createServer(async (request, response) => {
      if (await handler(request, response)) {
        return;
      }
      response.statusCode = 404;
      response.end();
    });

    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    return {
      baseUrl: `http://127.0.0.1:${address.port}`,
      server
    };
  };

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (s) =>
          new Promise((resolve) => {
            s.close(resolve);
          })
      )
    );
    for (const dir of tempDirs.splice(0)) {
      try {
        if (existsSync(dir)) {
          rmSync(dir, { recursive: true, force: true });
        }
      } catch {}
    }
  });

  function createCompletedInvoice(store, { customer, items, paidAmount, invoiceDate }) {
    const doc = store.createDocument({
      kind: 'sales',
      customer: { id: customer.id, code: customer.code, name: customer.name }
    });
    store.updateDocument(doc.id, {
      items: items.map((item, idx) => ({
        id: `line-${idx + 1}`,
        productId: item.product.id,
        code: item.product.code,
        name: item.product.name,
        quantity: item.quantity,
        originQuantity: item.quantity,
        price: item.price,
        unit: item.product.unit || 'Cái',
        unitConversionRate: 1,
        subtotal: item.quantity * item.price
      })),
      paidAmount,
      receivedAmount: paidAmount,
      invoiceDate
    });
    const completed = store.completeDocument(doc.id);
    if (invoiceDate) {
      store.updateDocument(completed.id, { invoiceDate });
    }
    return completed;
  }

  it('verifies Case A, B, C debt math: no fake payment row, partial payment effect, debt receipt', () => {
    const { store } = createTempStore();

    const customer = store.createCustomer({
      name: 'Nguyễn Văn Test',
      code: 'KH001',
      phone: '0901234567',
      address: '123 Test Street'
    });
    const p1 = store.createProduct({ code: 'SP1', name: 'Sản phẩm 1', price: 500000, unit: 'Cái' });
    const p2 = store.createProduct({ code: 'SP2', name: 'Sản phẩm 2', price: 1000000, unit: 'Cái' });

    // Case A: Invoice fully paid in cash at checkout (Total 1,000,000, Paid 1,000,000)
    // Generates 0 debt, no debt entries created
    createCompletedInvoice(store, {
      customer,
      items: [{ product: p1, quantity: 2, price: 500000 }],
      paidAmount: 1000000,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });

    let statement = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
    expect(statement.rows.length).toBe(1); // Row 0 is opening balance
    expect(statement.rows[0].documentType).toBe('opening');
    expect(statement.closingBalance).toBe(0);

    // Case B: Invoice partially paid in cash (Total 1,000,000, Paid 700,000 -> Debt +300,000)
    const invB = createCompletedInvoice(store, {
      customer,
      items: [{ product: p2, quantity: 1, price: 1000000 }],
      paidAmount: 700000,
      invoiceDate: '2026-03-05T09:00:00.000Z'
    });

    statement = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
    expect(statement.transactions.length).toBe(1);
    expect(statement.rows.filter((r) => r.rowKind === 'transaction').length).toBe(1);
    expect(statement.rows[1].documentCode).toBe(invB.code);
    expect(statement.rows[1].displayAmount).toBe(1000000);
    expect(statement.rows[1].paidAmount).toBe(700000);
    expect(statement.rows[1].financialEffect).toBe(300000);
    expect(statement.rows[1].runningBalanceAfter).toBe(300000);
    expect(statement.closingBalance).toBe(300000);

    // Case C: Customer makes debt payment (Phiếu thu 300,000)
    store.createCustomerPayment({
      customerId: customer.id,
      amount: 300000,
      paymentMethod: 'Tiền mặt',
      note: 'Thu nợ đợt 1'
    });

    // Query up to end of year to include today's payment
    statement = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-12-31' });
    expect(statement.transactions.length).toBe(2);
    const paymentRow = statement.rows.find((r) => r.documentType === 'payment');
    expect(paymentRow).toBeTruthy();
    expect(paymentRow.paidAmount).toBe(300000);
    expect(paymentRow.financialEffect).toBe(-300000);
    expect(paymentRow.runningBalanceAfter).toBe(0);
    expect(statement.closingBalance).toBe(0);
  });

  it('verifies Detailed Statement: Multi-item invoice produces 1 transaction header with full invoice total, paid amount, and net debt effect, plus item detail rows with 0 debt effect', () => {
    const { store } = createTempStore();

    const customer = store.createCustomer({
      name: 'Trần Thị Một Dòng',
      code: 'KH002',
      phone: '0912345678'
    });

    const p1 = store.createProduct({ code: 'SP1', name: 'Sắt cây phi 10', price: 100000, unit: 'Cây' });
    const p2 = store.createProduct({ code: 'SP2', name: 'Xi măng Hà Tiên', price: 100000, unit: 'Bao' });

    // Invoice with 2 items: 400k + 600k = 1,000,000. Customer paid 700k. Net debt = +300k.
    const inv = createCompletedInvoice(store, {
      customer,
      items: [
        { product: p1, quantity: 4, price: 100000 },
        { product: p2, quantity: 6, price: 100000 }
      ],
      paidAmount: 700000,
      invoiceDate: '2026-03-10T10:00:00.000Z'
    });

    const statement = store.getCustomerDebtStatement({ customerId: customer.id, fromDate: '2026-03-01', toDate: '2026-03-31' });
    // Exactly 1 transaction in statement.transactions
    expect(statement.transactions.length).toBe(1);

    // Row breakdown in statement.rows: row 0 is opening, row 1 is transaction header, rows 2-3 are item detail rows
    const txRows = statement.rows.filter((r) => r.rowKind === 'transaction');
    const itemRows = statement.rows.filter((r) => r.rowKind === 'item');
    expect(txRows.length).toBe(1);
    expect(itemRows.length).toBe(2);

    // Transaction header row
    expect(txRows[0].documentCode).toBe(inv.code);
    expect(txRows[0].displayAmount).toBe(1000000);
    expect(txRows[0].paidAmount).toBe(700000);
    expect(txRows[0].financialEffect).toBe(300000);
    expect(txRows[0].runningBalanceAfter).toBe(300000);

    // Item detail rows must have NO financial effect
    expect(itemRows.every((r) => r.debtIncrease === null && r.debtDecrease === null && r.financialEffect === 0)).toBe(true);

    // Document totals
    expect(statement.totalSales).toBe(1000000);
    expect(statement.totalPaid).toBe(700000);
    expect(statement.closingBalance).toBe(300000);
  });

  it('verifies date-range period filtering and opening balance continuity', () => {
    const { store } = createTempStore();

    const customer = store.createCustomer({
      name: 'Lê Văn Kỳ Hạn',
      code: 'KH003',
      phone: '0988888888'
    });

    const p1 = store.createProduct({ code: 'SP1', name: 'Hàng tháng 2', price: 500000, unit: 'Cái' });
    const p2 = store.createProduct({ code: 'SP2', name: 'Hàng tháng 3', price: 400000, unit: 'Cái' });

    // Transaction 1: in February (before period)
    createCompletedInvoice(store, {
      customer,
      items: [{ product: p1, quantity: 1, price: 500000 }],
      paidAmount: 200000, // debt +300k
      invoiceDate: '2026-02-15T10:00:00.000Z'
    });

    // Transaction 2: in March (inside period)
    const invMar = createCompletedInvoice(store, {
      customer,
      items: [{ product: p2, quantity: 1, price: 400000 }],
      paidAmount: 100000, // debt +300k
      invoiceDate: '2026-03-15T10:00:00.000Z'
    });

    // Query for March 2026
    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    expect(statement.openingBalance).toBe(300000); // From Feb
    expect(statement.transactions.length).toBe(1);
    expect(statement.rows.filter((r) => r.rowKind === 'transaction').length).toBe(1);
    expect(statement.rows[1].documentCode).toBe(invMar.code);
    expect(statement.rows[1].runningBalanceAfter).toBe(600000); // 300k + 300k
    expect(statement.closingBalance).toBe(600000);
  });

  it('verifies technical reversal and adjustment entries are HIDDEN from visible rows while runningBalance continuously reflects their financial effect', () => {
    const { store } = createTempStore();

    const customer = store.createCustomer({
      name: 'Nguyễn Văn Cân Bằng Nợ',
      code: 'KH-NO-TECH',
      phone: '0933333333'
    });

    const p1 = store.createProduct({ code: 'SP-10M', name: 'Đơn hàng 10 triệu', price: 10000000, unit: 'Bộ' });
    const p2 = store.createProduct({ code: 'SP-5M', name: 'Đơn hàng 5 triệu', price: 5000000, unit: 'Bộ' });

    // 1. HD001: 10,000,000, Paid 0 -> Debt +10,000,000
    const inv1 = createCompletedInvoice(store, {
      customer,
      items: [{ product: p1, quantity: 1, price: 10000000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });

    // 2. Technical debt adjustment/reversal entry of -2,000,000 (exists in ledger to balance books)
    store.customerDebtEntries.push({
      id: `${inv1.id}-revision-1-debt-reversal`,
      customerId: customer.id,
      documentId: inv1.id,
      documentCode: inv1.code,
      entryType: 'return_reduction',
      amount: 2000000,
      direction: 'decrease',
      createdAt: '2026-03-05T10:00:00.000Z',
      note: 'Đảo nợ kỹ thuật phục vụ cân bằng ledger'
    });

    // 3. HD002: 5,000,000, Paid 0 -> Debt +5,000,000
    const inv2 = createCompletedInvoice(store, {
      customer,
      items: [{ product: p2, quantity: 1, price: 5000000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-10T12:00:00.000Z'
    });

    // 4. Debt payment: 3,000,000
    const payment = store.createCustomerPayment({
      customerId: customer.id,
      amount: 3000000,
      paymentMethod: 'Chuyển khoản',
      note: 'Thu tiền công nợ đợt 1'
    });
    // Set payment date inside March
    payment.entry.createdAt = '2026-03-15T15:00:00.000Z';

    // 5. Genuine Return reduction: 2,000,000
    store.customerDebtEntries.push({
      id: `ret-001-return-reduction`,
      customerId: customer.id,
      documentId: 'ret-001',
      documentCode: 'TH000001',
      entryType: 'return_reduction',
      amount: 2000000,
      direction: 'decrease',
      createdAt: '2026-03-20T16:00:00.000Z',
      note: 'Giảm công nợ từ chứng từ trả hàng TH000001'
    });

    // Query statement for March 2026
    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    // Check transactions and visible rows:
    expect(statement.transactions.length).toBe(4);
    const txRows = statement.rows.filter((r) => r.rowKind === 'transaction');
    expect(txRows.length).toBe(4);

    expect(statement.rows[0].documentType).toBe('opening');
    expect(statement.rows[0].runningBalanceAfter).toBe(0);

    expect(txRows[0].documentCode).toBe(inv1.code);
    expect(txRows[0].documentType).toBe('sales');
    expect(txRows[0].displayAmount).toBe(10000000);
    expect(txRows[0].paidAmount).toBe(null);
    expect(txRows[0].runningBalanceAfter).toBe(10000000);

    expect(txRows[1].documentCode).toBe(inv2.code);
    expect(txRows[1].documentType).toBe('sales');
    expect(txRows[1].displayAmount).toBe(5000000);
    expect(txRows[1].paidAmount).toBe(null);
    expect(txRows[1].runningBalanceAfter).toBe(13000000); // Continuous math verified!

    expect(txRows[2].documentType).toBe('payment');
    expect(txRows[2].paidAmount).toBe(3000000);
    expect(txRows[2].runningBalanceAfter).toBe(10000000);

    expect(txRows[3].documentType).toBe('return');
    expect(txRows[3].paidAmount).toBe(2000000);
    expect(txRows[3].runningBalanceAfter).toBe(8000000);

    expect(statement.closingBalance).toBe(8000000);

    // Verify ABSOLUTELY NO technical reversal row is rendered
    const hasReversalRow = statement.rows.some(
      (r) => r.documentType === 'reversal' || String(r.description).toLowerCase().includes('đảo nợ')
    );
    expect(hasReversalRow).toBe(false);

    // Verify ledger itself STILL HAS the technical entry (ledger integrity preserved!)
    const ledger = store.getCustomerLedger(customer.id);
    const hasReversalInLedger = ledger.debtLedger.some((e) => e.id.includes('revision-1-debt-reversal'));
    expect(hasReversalInLedger).toBe(true);
  });

  it('verifies revision and cancellation workflows hide technical reversal entries while updating statement balance', () => {
    const { store } = createTempStore();

    const customer = store.createCustomer({
      name: 'Trần Văn Revision',
      code: 'KH-REV',
      phone: '0977777777'
    });

    const p1 = store.createProduct({ code: 'SP-A', name: 'Sản phẩm A', price: 1000000, unit: 'Cái' });

    // 1. Create invoice for 2,000,000 (debt 2M)
    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p1, quantity: 2, price: 1000000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });

    // 2. Revise invoice to 3,000,000 (quantity: 3)
    const revised = store.revisePosDocument(inv.id, {
      items: [{
        productId: p1.id,
        code: p1.code,
        name: p1.name,
        quantity: 3,
        originQuantity: 3,
        price: 1000000,
        unit: 'Cái',
        unitConversionRate: 1,
        subtotal: 3000000
      }],
      paidAmount: 0,
      invoiceDate: '2026-03-05T08:00:00.000Z'
    });

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    // The statement should show:
    // - Opening balance
    // - Revised invoice row (3M, runningBalanceAfter = 2M - 2M + 3M = 3M)
    // - Superseded invoice (2M) is HIDDEN!
    // - Debt reversal (-2M) is HIDDEN!
    expect(statement.rows.some((r) => r.documentType === 'reversal')).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === inv.code)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === revised.code)).toBe(true);
    expect(statement.totalSales).toBe(3000000);
    expect(statement.closingBalance).toBe(3000000);
    const txRow = statement.rows.find((r) => r.documentCode === revised.code && r.rowKind === 'transaction');
    expect(txRow.runningBalanceAfter).toBe(3000000);
  });

  it('verifies Debt Summary Report across multiple customers', () => {
    const { store } = createTempStore();

    const custA = store.createCustomer({ name: 'Khách A', code: 'KH-A', phone: '0901' });
    const custB = store.createCustomer({ name: 'Khách B', code: 'KH-B', phone: '0902' });

    const p1 = store.createProduct({ code: 'SP1', name: 'Hàng A', price: 1000000, unit: 'Cái' });
    const p2 = store.createProduct({ code: 'SP2', name: 'Hàng B', price: 2000000, unit: 'Cái' });

    // Cust A: invoice 1,000,000, paid 400,000 -> net debt +600,000
    createCompletedInvoice(store, {
      customer: custA,
      items: [{ product: p1, quantity: 1, price: 1000000 }],
      paidAmount: 400000,
      invoiceDate: '2026-03-10T10:00:00.000Z'
    });

    // Cust B: invoice 2,000,000, paid 2,000,000 -> net debt 0
    createCompletedInvoice(store, {
      customer: custB,
      items: [{ product: p2, quantity: 1, price: 2000000 }],
      paidAmount: 2000000,
      invoiceDate: '2026-03-12T10:00:00.000Z'
    });

    const summaryReport = store.getCustomerDebtSummaryReport({
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    expect(summaryReport.totalSales).toBe(600000);
    expect(summaryReport.totalPaid).toBe(0);
    expect(summaryReport.totalClosingDebt).toBe(600000);

    const itemA = summaryReport.customers.find((c) => c.code === 'KH-A');
    expect(itemA.periodSales).toBe(600000);
    expect(itemA.periodPaid).toBe(0);
    expect(itemA.closingDebt).toBe(600000);

    const itemB = summaryReport.customers.find((c) => c.code === 'KH-B');
    expect(itemB).toBeUndefined(); // Cust B has 0 debt and 0 activity in credit ledger
  });

  it('verifies HTTP API endpoints for debt statement, summary, and print preview lifecycle', async () => {
    const { store } = createTempStore();

    const cust = store.createCustomer({ name: 'Khách API', code: 'KH-API', phone: '0909999999' });
    const p = store.createProduct({ code: 'SP1', name: 'Hàng Test', price: 500000, unit: 'Cái' });

    createCompletedInvoice(store, {
      customer: cust,
      items: [{ product: p, quantity: 2, price: 500000 }],
      paidAmount: 500000,
      invoiceDate: '2026-03-10T10:00:00.000Z'
    });

    const { baseUrl } = await startTestServer({ store });

    // 1. GET /api/pos/debt-reports/statement
    const resStmt = await fetch(`${baseUrl}/api/pos/debt-reports/statement?customerId=${cust.id}&fromDate=2026-03-01&toDate=2026-03-31`);
    expect(resStmt.status).toBe(200);
    const stmtData = await resStmt.json();
    expect(stmtData.customer.name).toBe('Khách API');
    expect(stmtData.totalSales).toBe(1000000);
    expect(stmtData.totalPaid).toBe(500000);
    expect(stmtData.closingBalance).toBe(500000);

    // 2. GET /api/pos/debt-reports/summary
    const adminToken = generateAuthToken({ id: 'admin-1', username: 'admin', role: 'admin' }, store.storeCode || 'CS01');
    const resSum = await fetch(`${baseUrl}/api/pos/debt-reports/summary?fromDate=2026-03-01&toDate=2026-03-31`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    expect(resSum.status).toBe(200);
    const sumData = await resSum.json();
    expect(sumData.totalSales).toBe(500000);
    expect(sumData.totalPaid).toBe(0);
    expect(sumData.totalClosingDebt).toBe(500000);

    // Legacy Excel preview/print endpoints are intentionally retired. The UI
    // prints these reports through the HTML renderer instead.
    const resPrevStmt = await fetch(`${baseUrl}/api/print-preview/debt-statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId: cust.id, fromDate: '2026-03-01', toDate: '2026-03-31' })
    });
    expect(resPrevStmt.status).toBe(410);
    const prevStmtData = await resPrevStmt.json();
    expect(prevStmtData.error).toBe('LEGACY_PRINT_REMOVED');

    const resPrevSum = await fetch(`${baseUrl}/api/print-preview/debt-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2026-03-01', toDate: '2026-03-31' })
    });
    expect(resPrevSum.status).toBe(410);
    const prevSumData = await resPrevSum.json();
    expect(prevSumData.error).toBe('LEGACY_PRINT_REMOVED');

    const printStatement = await fetch(`${baseUrl}/api/print/debt-statement`, { method: 'POST' });
    const printSummary = await fetch(`${baseUrl}/api/print/debt-summary`, { method: 'POST' });
    expect(printStatement.status).toBe(410);
    expect(printSummary.status).toBe(410);
  }, 90000);

  it('retires debt preview endpoints consistently even for long report payloads', async () => {
    const { store } = createTempStore();

    // Customer with 80+ char name and 100+ char address
    const longNameCust = store.createCustomer({
      name: 'CÔNG TY TNHH ĐẦU TƯ VÀ PHÁT TRIỂN XÂY DỰNG BÌNH MINH - TỔNG ĐẠI LÝ PHÂN PHỐI MIỀN NAM',
      code: 'KH-LONG',
      phone: 'demo_cs02_pass - 02723812345',
      address: 'Số 123, Ấp 4, Tuyến Quốc Lộ 1A, Xã An Thạnh, Huyện Bến Lức, Tỉnh Long An'
    });

    const p = store.createProduct({
      code: 'SP-LONG',
      name: 'Gạch men vi tính Catalan 80x80 men kim cương vàng ánh kim loại 1 cao cấp nhập khẩu châu Âu',
      price: 350000,
      unit: 'Hộp'
    });

    createCompletedInvoice(store, {
      customer: longNameCust,
      items: [{ product: p, quantity: 10, price: 350000 }],
      paidAmount: 1500000,
      invoiceDate: '2026-03-15T10:00:00.000Z'
    });

    const { baseUrl } = await startTestServer({ store });

    const resStmt = await fetch(`${baseUrl}/api/print-preview/debt-statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId: longNameCust.id, fromDate: '2026-03-01', toDate: '2026-03-31' })
    });
    expect(resStmt.status).toBe(410);
    expect(await resStmt.json()).toMatchObject({ error: 'LEGACY_PRINT_REMOVED' });

    const resSum = await fetch(`${baseUrl}/api/print-preview/debt-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2026-03-01', toDate: '2026-03-31' })
    });
    expect(resSum.status).toBe(410);
    expect(await resSum.json()).toMatchObject({ error: 'LEGACY_PRINT_REMOVED' });
  }, 90000);

  it('verifies multi-revision lineage only shows the latest active invoice in debt statement', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Đa Sửa Đổi', code: 'KH-MULTI' });
    const p = store.createProduct({ code: 'SP-M', name: 'Sản phẩm M', price: 100000 });

    // Original: 10 * 100k = 1,000,000
    let current = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 10, price: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });
    const originalCode = current.code;

    // DC1: 5 * 100k = 500,000
    current = store.revisePosDocument(current.id, {
      items: [{ productId: p.id, code: p.code, name: p.name, quantity: 5, price: 100000, unit: 'Cái', subtotal: 500000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-02T08:00:00.000Z'
    });
    const dc1Code = current.code;

    // DC2: 2 * 100k = 200,000
    current = store.revisePosDocument(current.id, {
      items: [{ productId: p.id, code: p.code, name: p.name, quantity: 2, price: 100000, unit: 'Cái', subtotal: 200000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-03T08:00:00.000Z'
    });
    const dc2Code = current.code;

    // DC3: 8 * 100k = 800,000
    current = store.revisePosDocument(current.id, {
      items: [{ productId: p.id, code: p.code, name: p.name, quantity: 8, price: 100000, unit: 'Cái', subtotal: 800000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-04T08:00:00.000Z'
    });
    const dc3Code = current.code;

    // DC4: 1 * 100k = 100,000 (final active invoice)
    current = store.revisePosDocument(current.id, {
      items: [{ productId: p.id, code: p.code, name: p.name, quantity: 1, price: 100000, unit: 'Cái', subtotal: 100000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-05T08:00:00.000Z'
    });
    const dc4Code = current.code;

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    // Should only show Opening balance + DC4 transaction
    expect(statement.transactions.length).toBe(1);
    expect(statement.rows.filter((r) => r.rowKind === 'transaction').length).toBe(1);
    expect(statement.rows[0].documentType).toBe('opening');
    const dc4Row = statement.rows.find((r) => r.rowKind === 'transaction');
    expect(dc4Row.documentCode).toBe(dc4Code);
    expect(dc4Row.displayAmount).toBe(100000);
    expect(dc4Row.runningBalanceAfter).toBe(100000);

    // Ensure all superseded revisions are completely hidden
    expect(statement.rows.some((r) => r.documentCode === originalCode)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === dc1Code)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === dc2Code)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === dc3Code)).toBe(false);

    expect(statement.totalSales).toBe(100000);
    expect(statement.closingBalance).toBe(100000);
  });

  it('hides cancelled return documents from debt statement rows while preserving balance', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Trả Hàng Hủy', code: 'KH-RET-CANCEL' });
    const p = store.createProduct({ code: 'SP-R', name: 'Sản phẩm R', price: 500000 });

    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 2, price: 500000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });
    const salesItemId = inv.items[0].id;

    // Create a return document
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      customer: { id: customer.id, code: customer.code, name: customer.name },
      referenceDocumentId: inv.id,
      warehouseCode: 'DEFAULT'
    });
    store.updateDocument(retDoc.id, {
      items: [{
        id: 'ret-item-1',
        baseLineId: salesItemId,
        productId: p.id,
        code: p.code,
        name: p.name,
        unit: 'Cái',
        quantity: 1,
        price: 500000,
        basePrice: 500000,
        total: 500000,
        lineKind: 'return'
      }],
      paidAmount: 0,
      debtReductionAmount: 500000
    });
    store.completeDocument(retDoc.id);

    // Cancel the completed return
    store.reverseCompletedReturn(retDoc.id);

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    // The cancelled return should NOT appear in visible rows
    expect(statement.rows.some((r) => r.documentCode === retDoc.code)).toBe(false);
    expect(statement.rows.some((r) => r.documentType === 'return')).toBe(false);
    // The sales invoice is active and visible
    expect(statement.rows.some((r) => r.documentCode === inv.code)).toBe(true);
    expect(statement.closingBalance).toBe(1000000);
  });

  it('reproduces HD_TAM_596 payment + return + revision scenario without losing payment credit', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách 596 Test', code: 'KH-596' });
    const p = store.createProduct({ code: 'SP-596', name: 'Hàng 596', price: 1250000 });

    // 1. Invoice 1,250,000
    const inv = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 1, price: 1250000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-01T08:00:00.000Z'
    });
    const salesItemId = inv.items[0].id;

    // 2. Customer pays 400,000 (debt_payment)
    store.customerDebtEntries.push({
      id: 'pay-2',
      customerId: customer.id,
      documentId: inv.id,
      documentCode: 'PT000002',
      entryType: 'debt_payment',
      direction: 'decrease',
      amount: 400000,
      note: 'Thu nợ khách hàng (Tiền mặt)',
      createdAt: '2026-03-02T08:00:00.000Z'
    });

    // 3. Customer returns 850,000
    const retDoc = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      customer: { id: customer.id, code: customer.code, name: customer.name },
      referenceDocumentId: inv.id,
      warehouseCode: 'DEFAULT'
    });
    store.updateDocument(retDoc.id, {
      items: [{
        id: 'ret-item-1',
        baseLineId: salesItemId,
        productId: p.id,
        code: p.code,
        name: p.name,
        unit: 'Cái',
        quantity: 1,
        price: 850000,
        basePrice: 850000,
        total: 850000,
        lineKind: 'return'
      }],
      paidAmount: 0,
      debtReductionAmount: 850000
    });
    store.completeDocument(retDoc.id);

    // 4. Revise invoice to 100,000 (this cancels the return and reverses the original 1.25M)
    const revised = store.revisePosDocument(inv.id, {
      items: [{
        productId: p.id,
        code: p.code,
        name: p.name,
        quantity: 1,
        originQuantity: 1,
        price: 100000,
        unit: 'Cái',
        unitConversionRate: 1,
        subtotal: 100000
      }],
      paidAmount: 0,
      invoiceDate: '2026-03-04T08:00:00.000Z'
    });

    // Customer paid 400,000 for an invoice that is now only 100,000, so the
    // revision issues a real 300,000 cash refund. The refunded amount must not
    // remain available as customer credit.
    const revisionRefund = store.getCashbookEntries().find(
      (entry) => entry.sourceId === revised.id && entry.sourceType === 'pos-revision-refund'
    );
    expect(revisionRefund).toMatchObject({ type: 'payment', amount: 300000 });
    expect(store.getCustomerDebtSummary(customer.id)).toMatchObject({
      receivableDebt: 0,
      availableCredit: 0,
      netBalance: 0
    });

    // Now customer buys another invoice for 500,000:
    const inv2 = createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 1, price: 500000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-05T08:00:00.000Z'
    });
    // Expected closing debt = 500,000 because the earlier 300,000 was refunded.

    const statement = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    const summaryReport = store.getCustomerDebtSummaryReport({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    const summary = store.getCustomerDebtSummary(customer.id);

    // All three calculations must match exactly
    expect(statement.closingBalance).toBe(500000);
    expect(summaryReport.customers[0].closingBalance).toBe(500000);
    expect(summary.receivableDebt).toBe(500000);

    // Difference between statement and summary must be 0
    expect(statement.closingBalance - summary.receivableDebt).toBe(0);
    expect(statement.closingBalance - summaryReport.customers[0].closingBalance).toBe(0);

    // Visible rows: Opening, Payment PT000002, Revised HD-DC1 (100k), and Inv2 (500k)
    // Original 1.25M invoice and cancelled return must NOT be visible
    expect(statement.rows.some((r) => r.documentCode === inv.code)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === retDoc.code)).toBe(false);
    expect(statement.rows.some((r) => r.documentCode === revised.code)).toBe(true);
    expect(statement.rows.some((r) => r.documentCode === inv2.code)).toBe(true);
    expect(statement.totalSales).toBe(600000); // 100k + 500k
    expect(statement.totalPaid).toBe(400000);
  });

  it('verifies openingBalance and period linear continuity when fromDate filter is applied', () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: 'Khách Kỳ Kế Toán', code: 'KH-PERIOD' });
    const p = store.createProduct({ code: 'SP-P', name: 'Sản phẩm P', price: 1000000 });

    // In February: buy 2M, pay 2.5M -> overpaid 500k (balance = -500k)
    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 2, price: 1000000 }],
      paidAmount: 0,
      invoiceDate: '2026-02-15T08:00:00.000Z'
    });
    store.customerDebtEntries.push({
      id: 'pay-feb',
      customerId: customer.id,
      documentId: '',
      documentCode: 'PT-FEB',
      entryType: 'debt_payment',
      direction: 'decrease',
      amount: 2500000,
      createdAt: '2026-02-16T08:00:00.000Z'
    });

    // In March: buy 1M
    createCompletedInvoice(store, {
      customer,
      items: [{ product: p, quantity: 1, price: 1000000 }],
      paidAmount: 0,
      invoiceDate: '2026-03-10T08:00:00.000Z'
    });

    // Check statement for March
    const statementMar = store.getCustomerDebtStatement({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    const summaryReportMar = store.getCustomerDebtSummaryReport({
      customerId: customer.id,
      fromDate: '2026-03-01',
      toDate: '2026-03-31'
    });

    // Closing debt in March should be 1,000,000 - 500,000 = 500,000
    expect(statementMar.closingBalance).toBe(500000);
    expect(summaryReportMar.customers[0].closingBalance).toBe(500000);
  });

  it('verifies exact ANH TEST fixture statement has 1 visible row for HD_TAM_620 and 0 discrepancy with Debt Summary', () => {
    const dbPath = join(process.cwd(), '.runtime-data', 'banhang.sqlite');
    if (!existsSync(dbPath)) return;
    const db = new DatabaseSync(`file:${dbPath.replace(/\\/g, '/')}?immutable=1`, { readOnly: true });
    const row = db.prepare("SELECT snapshot_json FROM app_state WHERE id = 1").get();
    db.close();
    if (!row?.snapshot_json) return;

    const snapshot = JSON.parse(row.snapshot_json);
    const { store } = createTempStore();
    store.hydrateFromSnapshot(snapshot);

    const customerId = 'kh-000135'; // ANH TEST
    const targetCustomer = snapshot.customers?.find((c) => c.id === customerId && c.name === 'ANH TEST');
    if (!targetCustomer) return;

    const statement = store.getCustomerDebtStatement({ customerId });
    const summaryReport = store.getCustomerDebtSummaryReport({ customerId });
    const summary = store.getCustomerDebtSummary(customerId);

    // 1. HD_TAM_620 lineage has strictly 1 row: HD_TAM_620-DC4
    const rows620 = statement.rows.filter((r) => r.documentCode && r.documentCode.includes('620'));
    expect(rows620.length).toBe(1);
    expect(rows620[0].documentCode).toBe('HD_TAM_620-DC4');
    expect(rows620[0].displayAmount).toBe(119100);

    // 2. HD_TAM_619 lineage has strictly 1 row: HD_TAM_619-DC6
    const rows619 = statement.rows.filter((r) => r.documentCode && r.documentCode.includes('619'));
    expect(rows619.length).toBe(1);
    expect(rows619[0].documentCode).toBe('HD_TAM_619-DC6');

    // 3. Statement closing balance must match Debt Summary and Debt Summary Report
    expect(statement.closingBalance).toBe(43847900);
    expect(summaryReport.customers[0].closingBalance).toBe(43847900);
    expect(summary.receivableDebt).toBe(43847900);

    // 4. Difference is exactly 0
    expect(statement.closingBalance - summary.receivableDebt).toBe(0);
    expect(statement.closingBalance - summaryReport.customers[0].closingBalance).toBe(0);

    // 5. Total sales matches sum of active invoices
    expect(statement.totalSales).toBe(44247900);
    expect(statement.totalPaid).toBe(400000);
  });

  it('direct legacy debt preview service fails explicitly after Excel COM removal', async () => {
    const testStatement = {
      customer: {
        id: 'kh-test-long',
        name: 'Khách Hàng Test Mã Dài',
        phone: '0901234567',
        address: '123 Bến Lức, Long An'
      },
      fromDate: '2026-03-01',
      toDate: '2026-03-31',
      openingBalance: 0,
      closingBalance: 10000000,
      totalSales: 10000000,
      totalPaid: 0,
      rows: [
        {
          date: '2026-03-01',
          documentCode: 'HD001',
          description: 'Hóa đơn ngắn thông thường',
          displayAmount: 1000000,
          paidAmount: 0,
          runningBalanceAfter: 1000000,
          documentType: 'invoice'
        },
        {
          date: '2026-03-05',
          documentCode: 'HD_TAM_571-DC1-DC2-DC3-DC4-DC5-DC6',
          description: 'Hóa đơn sửa đổi 6 lần mã dài',
          displayAmount: 2000000,
          paidAmount: 0,
          runningBalanceAfter: 3000000,
          documentType: 'invoice'
        },
        {
          date: '2026-03-10',
          documentCode: 'HD_TAM_571-DC1-DC2-DC3-DC4-DC5-DC6-DC7-DC8',
          description: 'Gạch men vi tính Catalan 80x80 men kim cương vàng ánh kim loại 1 cao cấp nhập khẩu châu Âu kèm ke góc',
          displayAmount: 3000000,
          paidAmount: 0,
          runningBalanceAfter: 6000000,
          documentType: 'invoice'
        },
        {
          date: '2026-03-15',
          documentCode: 'PT_DEBT_PAYMENT_20260315_REF_TAM_571',
          description: 'Thu nợ chuyển khoản ngân hàng',
          displayAmount: null,
          paidAmount: 500000,
          runningBalanceAfter: 5500000,
          documentType: 'payment'
        },
        {
          date: '2026-03-20',
          documentCode: 'TH_RETURN_20260320_HD_TAM_571_DC6',
          description: 'Trả hàng thừa công trình',
          displayAmount: 500000,
          paidAmount: 0,
          runningBalanceAfter: 5000000,
          documentType: 'return'
        },
        {
          date: '2026-03-25',
          documentCode: 'HD_TAM_999-DC1-DC2-DC3-DC4-DC5-DC6',
          description: 'Hóa đơn dài liên tiếp tiếp theo',
          displayAmount: 5000000,
          paidAmount: 0,
          runningBalanceAfter: 10000000,
          documentType: 'invoice'
        }
      ]
    };

    await expect(createCustomerDebtStatementPreview(testStatement)).rejects.toMatchObject({
      code: 'LEGACY_PRINT_REMOVED'
    });
  }, 90000);
});
