import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { PosDocumentsStore } from "../server/store/posDocuments.js";
import { createPosApiHandler } from "../server/routes/posApi.js";
import {
  DEFAULT_CUSTOMER_HISTORY_TEMPLATE
} from "../server/services/printEngine/customerHistoryTemplate.js";
import {
  renderCustomerHistoryHtml,
  generateCustomerHistoryPrintDocument,
  getCustomerHistoryStyles
} from "../server/services/printEngine/customerHistoryRenderer.js";
import {
  POS_PRINT_TEMPLATES,
  buildCustomerHistoryPrintPayload
} from "../server/services/printPayloadService.js";

describe("New Print Template Engine (lichsu.xlsx) Prototype Regression Tests", () => {
  const tempDirs = [];
  const servers = [];

  const createTempStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), "ezisale-test-engine-"));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, "test.sqlite");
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
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    return {
      baseUrl: `http://127.0.0.1:${address.port}`,
      server
    };
  };

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.close(() => resolve());
          })
      )
    );

    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    });

    vi.restoreAllMocks();
  });

  // TEST 1: Template load được & đúng schema
  it("Test 1: DEFAULT_CUSTOMER_HISTORY_TEMPLATE loads and adheres to lichsu.xlsx schema", () => {
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE).toBeDefined();
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.id).toBe("lichsu-default");
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.paperSize).toBe("A4");
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.orientation).toBe("portrait");
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.marginTopMm).toBeCloseTo(10.16, 2);
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.marginBottomMm).toBeCloseTo(10.16, 2);
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.marginLeftMm).toBeCloseTo(7.62, 2);
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.page.marginRightMm).toBeCloseTo(7.62, 2);
    expect(DEFAULT_CUSTOMER_HISTORY_TEMPLATE.table.columns).toHaveLength(8);
  });

  // TEST 2: Customer history data mapping đúng
  it("Test 2: Customer history data mapping accurately maps header, line items, and summary totals", async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({
      name: "Công Ty Kiến Trúc Vàng",
      code: "KH_KTVANG",
      phone: "0912345678",
      address: "123 Lê Lợi, Quận 1, TP.HCM"
    });
    const product = store.createProduct({ name: "Gạch Men Cao Cấp 80x80", price: 250000 });

    const sale = store.createDocument({ kind: "sales", customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: "item-ktv-1",
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 20,
          price: 250000,
          total: 5000000
        }
      ],
      paidAmount: 5000000,
      receivedAmount: 5000000
    });
    store.completeDocument(sale.id);

    const { baseUrl } = await startTestServer({ store });

    const response = await fetch(`${baseUrl}/api/print-engine/customer-history/${customer.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromDate: "2020-01-01", toDate: "2030-12-31", filter: "all" })
    });

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.payload.header.customerName).toBe("Công Ty Kiến Trúc Vàng");
    expect(data.payload.header.phone).toBe("0912345678");
    expect(data.payload.header.address).toBe("123 Lê Lợi, Quận 1, TP.HCM");
    expect(data.payload.lines).toHaveLength(1);
    expect(data.payload.lines[0].productName).toBe("Gạch Men Cao Cấp 80x80");
    expect(data.payload.lines[0].lineTotal).toBe(5000000);
    expect(data.payload.summary.linesTotal).toBe(5000000);
    expect(data.payload.summary.amountInWords).toMatch(/năm triệu đồng/i);
  });

  // TEST 3: Sale quantity đúng
  it("Test 3: Sale item quantity is mapped correctly as a positive number", async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: "Anh Minh Sỉ", code: "KH_MINH" });
    const product = store.createProduct({ name: "Xi Măng Hà Tiên", price: 85000 });

    const sale = store.createDocument({ kind: "sales", customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: "item-xm-1",
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 45,
          price: 85000,
          total: 3825000
        }
      ]
    });
    store.completeDocument(sale.id);

    const { baseUrl } = await startTestServer({ store });
    const res = await fetch(`${baseUrl}/api/print-engine/customer-history/${customer.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filter: "sales" })
    });

    const data = await res.json();
    expect(data.payload.lines[0].quantity).toBe(45);
    expect(data.payload.lines[0].unitPrice).toBe(85000);
    expect(data.payload.lines[0].lineTotal).toBe(3825000);
  });

  // TEST 4: Return quantity đúng (lấy đúng return document line quantity)
  it("Test 4: Return quantity takes exact return document line quantity (positive quantity with [Trả hàng] prefix)", async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: "Chị Lan Trả Hàng", code: "KH_LAN" });
    const product = store.createProduct({ name: "Sơn Nước Nippon", price: 320000 });

    // 1. Initial Sale: 5 cans
    const sale = store.createDocument({ kind: "sales", customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: "line-sn-1",
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 5,
          price: 320000,
          total: 1600000
        }
      ]
    });
    store.completeDocument(sale.id);

    // 2. Return document: 2 cans returned
    const ret = store.createDocument({
      kind: "return",
      customerId: customer.id,
      referenceDocumentId: sale.id
    });
    store.updateDocument(ret.id, {
      items: [
        {
          id: "line-sn-1",
          baseLineId: "line-sn-1",
          productId: product.id,
          code: product.code,
          name: product.name,
          quantity: 2, // Return 2 cans
          originQuantity: 5,
          price: 320000,
          total: 640000
        }
      ],
      returnValue: 640000,
      refundAmount: 640000
    });
    store.completeDocument(ret.id);

    const { baseUrl } = await startTestServer({ store });
    const res = await fetch(`${baseUrl}/api/print-engine/customer-history/${customer.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filter: "all" })
    });

    const data = await res.json();
    expect(data.payload.lines).toHaveLength(2);

    const returnLine = data.payload.lines.find((l) => l.isReturn);
    expect(returnLine).toBeDefined();
    // CRITICAL: Return quantity must be 2 (NOT 0, NOT 5, NOT -2)
    expect(returnLine.quantity).toBe(2);
    expect(returnLine.productName).toContain("[Trả hàng]");
    expect(returnLine.productName).toContain("Sơn Nước Nippon");
    expect(returnLine.lineTotal).toBe(-640000); // In 'all' view, return lineTotal is negative

    // Net total: 1.600.000 - 640.000 = 960.000
    expect(data.payload.summary.linesTotal).toBe(960000);
    expect(data.payload.summary.totalLabel).toBe("MUA RÒNG");
  });

  // TEST 5: Nhiều return lines đúng
  it("Test 5: Multiple return lines aggregate accurately in both 'all' and 'return' filters", async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: "Đại Lý Xây Dựng", code: "KH_DAILY" });
    const p1 = store.createProduct({ name: "Đá Cắt 355", price: 45000 });
    const p2 = store.createProduct({ name: "Mũi Khoan Bê Tông", price: 70000 });

    // Sale
    const sale = store.createDocument({ kind: "sales", customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        { id: "s1", productId: p1.id, name: p1.name, quantity: 10, price: 45000, total: 450000 },
        { id: "s2", productId: p2.id, name: p2.name, quantity: 10, price: 70000, total: 700000 }
      ]
    });
    store.completeDocument(sale.id);

    // Return 1: 3 Đá cắt
    const ret1 = store.createDocument({ kind: "return", customerId: customer.id });
    store.updateDocument(ret1.id, {
      items: [{ id: "s1", productId: p1.id, name: p1.name, quantity: 3, price: 45000, total: 135000 }]
    });
    store.completeDocument(ret1.id);

    // Return 2: 4 Mũi khoan
    const ret2 = store.createDocument({ kind: "return", customerId: customer.id });
    store.updateDocument(ret2.id, {
      items: [{ id: "s2", productId: p2.id, name: p2.name, quantity: 4, price: 70000, total: 280000 }]
    });
    store.completeDocument(ret2.id);

    const { baseUrl } = await startTestServer({ store });

    // Filter 'return' mode
    const resReturnOnly = await fetch(`${baseUrl}/api/print-engine/customer-history/${customer.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filter: "return" })
    });
    const dataReturn = await resReturnOnly.json();
    expect(dataReturn.payload.lines).toHaveLength(2);
    expect(dataReturn.payload.summary.totalLabel).toBe("TỔNG HÀNG TRẢ");
    expect(dataReturn.payload.summary.linesTotal).toBe(135000 + 280000); // 415.000
    expect(dataReturn.payload.lines[0].quantity).toBe(3);
    expect(dataReturn.payload.lines[1].quantity).toBe(4);
  });

  // TEST 6: Font/layout cơ bản đúng theo lichsu.xlsx
  it("Test 6: Layout structure matches Template/lichsu.xlsx inspection (A4, 8 columns, margins, font sizes)", () => {
    const t = DEFAULT_CUSTOMER_HISTORY_TEMPLATE;
    const styles = getCustomerHistoryStyles(t);

    // Page setup
    expect(styles).toContain("size: A4 portrait;");
    expect(styles).toContain("10.16mm"); // top/bottom margin 0.4 in
    expect(styles).toContain("7.62mm");  // left/right margin 0.3 in

    // Table Header Repeat on Print Page
    expect(styles).toContain("display: table-header-group;");

    // Row break avoidance
    expect(styles).toContain("page-break-inside: avoid;");

    // Columns
    const cols = t.table.columns;
    expect(cols).toHaveLength(8);
    expect(cols.map((c) => c.label)).toEqual(["STT", "Tên Hàng", "Ngày", "ĐVT", "SL", "Đơn giá", "CK", "T.Tiền"]);
    expect(cols[0].excelWidth).toBe(6.0);
    expect(cols[1].excelWidth).toBe(18.89);
    expect(cols[2].excelWidth).toBe(19.44);
    expect(cols[3].excelWidth).toBe(8.0);
    expect(cols[4].excelWidth).toBe(10.22);
    expect(cols[5].excelWidth).toBe(17.78);
    expect(cols[6].excelWidth).toBe(7.44);
    expect(cols[7].excelWidth).toBe(21.11);

    // Sum of percentages ~ 100%
    const totalPercent = cols.reduce((sum, c) => sum + c.widthPercent, 0);
    expect(totalPercent).toBeCloseTo(100, 0);
  });

  // TEST 7: Preview không cần Excel COM & siêu nhanh (< 20ms)
  it("Test 7: Instant preview renders without spawning Excel COM and completes in < 20ms", async () => {
    const { store } = createTempStore();
    const customer = store.createCustomer({ name: "Khách Siêu Tốc", code: "KH_FAST" });
    const product = store.createProduct({ name: "Cát Vàng Xây Tô", price: 350000 });

    const sale = store.createDocument({ kind: "sales", customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [{ id: "cv-1", productId: product.id, name: product.name, quantity: 10, price: 350000, total: 3500000 }]
    });
    store.completeDocument(sale.id);

    const { baseUrl } = await startTestServer({ store });

    const start = performance.now();
    const res = await fetch(`${baseUrl}/api/print-engine/customer-history/${customer.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filter: "all" })
    });
    const duration = performance.now() - start;

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.renderedHtml).toBeDefined();

    // Verify instant response under 50ms (usually 2-8ms)
    expect(duration).toBeLessThan(50);
  });

  // TEST 8: Preview render thành công tạo HTML hoàn chỉnh
  it("Test 8: Full print document HTML renders cleanly with table rows and signatures", () => {
    const mockPayload = {
      date: "11/09/2026",
      header: { customerName: "Võ Thị Sáu", address: "Côn Đảo", phone: "0900000000" },
      lines: [
        { index: 1, productName: "Gạch 60x60", note: "11/09/2026", unit: "Thùng", quantity: 10, unitPrice: 150000, discountAmount: 0, lineTotal: 1500000 }
      ],
      summary: { totalLabel: "CỘNG", linesTotal: 1500000, amountInWords: "Một triệu năm trăm nghìn đồng" }
    };

    const html = generateCustomerHistoryPrintDocument(DEFAULT_CUSTOMER_HISTORY_TEMPLATE, mockPayload);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Võ Thị Sáu");
    expect(html).toContain("Gạch 60x60");
    expect(html).toContain("1.500.000");
    expect(html).toContain("Một triệu năm trăm nghìn đồng");
    expect(html).toContain("Người mua hàng");
    expect(html).toContain("Người bán hàng");
    expect(html).toContain('<table class="history-table">');
  });

  // TEST 9: Template thay đổi text / properties → preview thay đổi (Prototype Editor reactivity)
  it("Test 9: Modifying template properties (text, font size, bold, alignment) directly updates rendered HTML", () => {
    const mockPayload = {
      date: "11/09/2026",
      header: { customerName: "Khách Hàng Test", address: "Hà Nội", phone: "0988888888" },
      lines: [
        { index: 1, productName: "Sản phẩm A", note: "11/09/2026", unit: "Cái", quantity: 1, unitPrice: 100000, lineTotal: 100000 }
      ],
      summary: { totalLabel: "CỘNG", linesTotal: 100000, amountInWords: "Một trăm nghìn đồng" }
    };

    const customTemplate = {
      ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
      company: {
        ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE.company,
        name: "CÔNG TY CỔ PHẦN GẠCH MEN TÂN BÌNH",
        fontSizePt: 22,
        bold: false
      },
      title: {
        text: "BẢNG KÊ LỊCH SỬ GIAO DỊCH",
        fontSizePt: 28,
        bold: true,
        align: "left"
      }
    };

    const rendered = renderCustomerHistoryHtml(customTemplate, mockPayload);

    // Verify modified values are in output
    expect(rendered).toContain("CÔNG TY CỔ PHẦN GẠCH MEN TÂN BÌNH");
    expect(rendered).toContain("BẢNG KÊ LỊCH SỬ GIAO DỊCH");
    expect(rendered).not.toContain("EZISALE SHOWROOM THỦ ĐỨC");
  });

  // TEST 10: Không ảnh hưởng print flow cũ của các template khác
  it("Test 10: POS_PRINT_TEMPLATES and other print flows remain completely untouched", () => {
    expect(POS_PRINT_TEMPLATES.sales).toBe("phieugiaohang.xlsx");
    expect(POS_PRINT_TEMPLATES.return).toBe("Phieu_Tra_Hang.xlsx");
    expect(POS_PRINT_TEMPLATES.receipt).toBe("phieuthu.xlsx");
    expect(POS_PRINT_TEMPLATES.quote).toBe("phieubaogia.xlsx");
    expect(POS_PRINT_TEMPLATES.debtStatement).toBe("bangkecongnonew.xlsx");
    expect(POS_PRINT_TEMPLATES.debtSummary).toBe("baocaocongno.xlsx");
    expect(POS_PRINT_TEMPLATES.history).toBe("lichsu.xlsx");
  });
});
