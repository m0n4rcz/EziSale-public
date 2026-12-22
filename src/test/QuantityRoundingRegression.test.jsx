/** @vitest-environment node */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore, roundQuantity as storeRoundQuantity } from '../server/store/posDocuments.js';
import { roundQuantity as libRoundQuantity, parseQuantityInput, recalculateLineItems, calculateDocumentTotals, updateLineQuantity, calculateLineTotal } from '../lib/pos';
import { roundQuantity as invRoundQuantity, applyInventoryMovement } from '../lib/inventory';
import { applyInventoryMovement as storeApplyMovement } from '../server/store/inventoryRuntime.js';
import { formatQuantity } from '../lib/format';

describe('Quantity Normalization & Rounding Regression Tests', () => {
  const tempDirs = [];

  const createTestStore = () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ezisale-test-qty-round-'));
    tempDirs.push(tempDir);
    const testDbPath = join(tempDir, 'test.sqlite');
    return new PosDocumentsStore({ runtimeFilePath: testDbPath });
  };

  afterEach(() => {
    tempDirs.splice(0).forEach((dir) => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
    });
  });

  // 1. 0.24 * 3 -> 0.72
  it('1. Normalizes 0.24 * 3 to 0.72 across all helper exports', () => {
    const rawValue = 0.24 * 3;
    expect(storeRoundQuantity(rawValue)).toBe(0.72);
    expect(libRoundQuantity(rawValue)).toBe(0.72);
    expect(invRoundQuantity(rawValue)).toBe(0.72);
  });

  // 2. 1.00 - 0.28 -> 0.72
  it('2. Normalizes 1.00 - 0.28 to exactly 0.72', () => {
    const rawValue = 1.00 - 0.28;
    expect(storeRoundQuantity(rawValue)).toBe(0.72);
    expect(libRoundQuantity(rawValue)).toBe(0.72);
  });

  // 3. 30.72 - 30 -> 0.72
  it('3. Normalizes 30.72 - 30 to 0.72 (fixes JavaScript IEEE 754 0.7199999999999989)', () => {
    const rawValue = 30.72 - 30;
    expect(rawValue).not.toBe(0.72); // Raw IEEE 754 float64 error is present in JS
    expect(storeRoundQuantity(rawValue)).toBe(0.72);
    expect(libRoundQuantity(rawValue)).toBe(0.72);
  });

  // 4. 167.04 - 132 -> 35.04
  it('4. Normalizes 167.04 - 132 to 35.04 (fixes 35.03999999999999)', () => {
    const rawValue = 167.04 - 132;
    expect(rawValue).not.toBe(35.04);
    expect(storeRoundQuantity(rawValue)).toBe(35.04);
    expect(libRoundQuantity(rawValue)).toBe(35.04);
  });

  // 5. remaining quantity trong return flow đúng 0.72
  it('5. Remaining quantity in return flow evaluates to exactly 0.72', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-line-4080-rem',
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 3072000,
      paidAmount: 3072000
    });
    const completedSale = store.completeDocument(sale.id);

    const returnDraft1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });
    store.updateDocument(returnDraft1.id, {
      items: [{ ...returnDraft1.items[0], quantity: 30 }]
    });
    store.completeDocument(returnDraft1.id);

    const remainingDraftItems = store.getReturnDraftItems(completedSale.id);
    expect(remainingDraftItems).toHaveLength(1);
    expect(remainingDraftItems[0].originQuantity).toBe(0.72);
  });

  // 6. originQuantity trong return draft đúng 0.72
  it('6. originQuantity in return draft is strictly 0.72 and not 0.7199999999999989', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-line-4080-orig',
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 3072000,
      paidAmount: 3072000
    });
    const completedSale = store.completeDocument(sale.id);

    const returnDraft1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });
    store.updateDocument(returnDraft1.id, {
      items: [{ ...returnDraft1.items[0], quantity: 30 }]
    });
    store.completeDocument(returnDraft1.id);

    const remainingDraftItems = store.getReturnDraftItems(completedSale.id);
    expect(remainingDraftItems[0].originQuantity).toBe(0.72);
    expect(remainingDraftItems[0].originQuantity).not.toBe(0.7199999999999989);
  });

  // 7. quantityHint hiển thị đúng "/ 0.72", không còn 0.7199999999999989
  it('7. quantityHint renders strictly "/ 0.72" without float residue', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'sale-line-4080-hint',
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 3072000,
      paidAmount: 3072000
    });
    const completedSale = store.completeDocument(sale.id);

    const returnDraft1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });
    store.updateDocument(returnDraft1.id, {
      items: [{ ...returnDraft1.items[0], quantity: 30 }]
    });
    store.completeDocument(returnDraft1.id);

    const remainingDraftItems = store.getReturnDraftItems(completedSale.id);
    expect(remainingDraftItems[0].quantityHint).toBe('/ 0.72');
    expect(remainingDraftItems[0].quantityHint).not.toContain('0.7199999999999989');
  });

  // 8. Entering return quantity = 0.72 is accepted without over-limit error
  it('8. Accepts entering return quantity = 0.72 without throwing RETURN_QUANTITY_EXCEEDS_ORIGIN', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    const lineId = 'sale-line-4080-exact';
    store.updateDocument(sale.id, {
      items: [
        {
          id: lineId,
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 3072000,
      paidAmount: 3072000
    });
    const completedSale = store.completeDocument(sale.id);

    // First return: 30
    const ret1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });
    store.updateDocument(ret1.id, {
      items: [{ ...ret1.items[0], quantity: 30 }]
    });
    store.completeDocument(ret1.id);

    // Second return: 0.72
    const ret2 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });

    // Update document with exactly 0.72
    expect(() => {
      store.updateDocument(ret2.id, {
        items: [{ ...ret2.items[0], quantity: 0.72 }]
      });
    }).not.toThrow();

    // Client updateLineQuantity also must not throw
    expect(() => {
      updateLineQuantity(ret2, ret2.items[0].id, 0.72);
    }).not.toThrow();

    // Complete document with 0.72
    const completedRet2 = store.completeDocument(ret2.id);
    expect(completedRet2.status).toBe('completed');
    expect(completedRet2.items[0].quantity).toBe(0.72);
  });

  // 9. Entering return quantity = 0.73 is strictly blocked
  it('9. Strictly blocks entering return quantity = 0.73 (0.73 > 0.72) with RETURN_QUANTITY_EXCEEDS_ORIGIN', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.updateDocument(sale.id, {
      items: [
        {
          id: 'line-over',
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 3072000,
      paidAmount: 3072000
    });
    const completedSale = store.completeDocument(sale.id);

    // Return 30 first
    const ret1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });
    store.updateDocument(ret1.id, {
      items: [{ ...ret1.items[0], quantity: 30 }]
    });
    store.completeDocument(ret1.id);

    // Try to return 0.73
    const ret2 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });

    // Server updateDocument rejects
    expect(() => {
      store.updateDocument(ret2.id, {
        items: [{ ...ret2.items[0], quantity: 0.73 }]
      });
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');

    // Client updateLineQuantity rejects
    expect(() => {
      updateLineQuantity(ret2, ret2.items[0].id, 0.73);
    }).toThrow('RETURN_QUANTITY_EXCEEDS_ORIGIN');
  });

  // 10. Duplicate product line (4080 line 1 & line 2) preserves fixed behavior
  it('10. Duplicate product lines maintain independent quotas and rounded remaining quantities', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'A LONG LONG THỚI', code: 'KH000131' });
    const product4080 = store.createProduct({ name: '4080', code: 'SP000014', price: 100000 });

    const sale = store.createDocument({ kind: 'sales', customerId: customer.id });
    const line1Id = 'line-1';
    const line2Id = 'line-2';

    store.updateDocument(sale.id, {
      items: [
        {
          id: line1Id,
          index: 1,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 11.52,
          price: 100000,
          total: 1152000
        },
        {
          id: line2Id,
          baseLineId: line1Id, // inherited from copy in sales
          index: 2,
          productId: product4080.id,
          code: product4080.code,
          name: '4080',
          unit: 'thùng',
          quantity: 30.72,
          price: 100000,
          total: 3072000
        }
      ],
      receivedAmount: 4224000,
      paidAmount: 4224000
    });
    const completedSale = store.completeDocument(sale.id);

    // Return line 2 with 30
    const ret1 = store.createDocument({
      kind: 'return',
      customerId: customer.id,
      referenceDocumentId: completedSale.id,
      items: store.getReturnDraftItems(completedSale.id)
    });

    const retLine2 = ret1.items.find((item) => item.id === line2Id);
    expect(retLine2.baseLineId).toBe(line2Id);
    expect(retLine2.originQuantity).toBe(30.72);

    store.updateDocument(ret1.id, {
      items: [
        { ...ret1.items.find((item) => item.id === line1Id), quantity: 0 },
        { ...retLine2, quantity: 30 }
      ]
    });
    store.completeDocument(ret1.id);

    // Next return draft: line 1 has 11.52 left, line 2 has 0.72 left
    const ret2Draft = store.getReturnDraftItems(completedSale.id);
    const line1Draft = ret2Draft.find((i) => i.id === line1Id);
    const line2Draft = ret2Draft.find((i) => i.id === line2Id);

    expect(line1Draft.originQuantity).toBe(11.52);
    expect(line2Draft.originQuantity).toBe(0.72);
    expect(line2Draft.quantityHint).toBe('/ 0.72');
  });

  // 11. Inventory movements do not produce float64 artifacts like 173.51999999999998
  it('11. Inventory movements produce clean rounded stockOnHand (no 173.51999999999998)', () => {
    const snapshot = {
      productId: 'prod-4080',
      warehouseCode: 'KHO_CHUNG',
      stockOnHand: 172.8
    };

    const movement = {
      kind: 'sales-return',
      quantity: 0.72
    };

    const result = applyInventoryMovement(snapshot, movement);
    expect(result.stockOnHand).toBe(173.52);
    expect(result.stockOnHand).not.toBe(173.51999999999998);

    const storeResult = storeApplyMovement(snapshot, movement);
    expect(storeResult.stockOnHand).toBe(173.52);
  });

  // 12. parseQuantityInput works correctly with '0.72', '0.7199999999999989', '1,5'
  it('12. parseQuantityInput normalizes strings and float decimals', () => {
    expect(parseQuantityInput('0.72')).toBe(0.72);
    expect(parseQuantityInput('0.7199999999999989')).toBe(0.72);
    expect(parseQuantityInput(0.7199999999999989)).toBe(0.72);
    expect(parseQuantityInput('1,5')).toBe(1.5);
    expect(parseQuantityInput('1,000.50')).toBe(1000.5);
    expect(parseQuantityInput('')).toBe(0);
    expect(parseQuantityInput('abc')).toBe(0);
  });

  // 13. recalculateLineItems maintains correct quantity and lineTotal
  it('13. recalculateLineItems maintains clean rounded quantity and accurate lineTotal', () => {
    const items = [
      {
        id: 'item-1',
        index: 1,
        code: 'SP1',
        name: 'Sản phẩm 1',
        unit: 'cái',
        quantity: 0.7199999999999989,
        originQuantity: 0.7199999999999989,
        quantityHint: '/ 0.7199999999999989',
        price: 100000,
        total: 0
      }
    ];

    const recalculated = recalculateLineItems(items);
    expect(recalculated[0].quantity).toBe(0.72);
    expect(recalculated[0].originQuantity).toBe(0.72);
    expect(recalculated[0].quantityHint).toBe('/ 0.72');
    // 0.72 * 100000 = 72000
    expect(recalculated[0].total).toBe(72000);
  });

  // 14. calculateDocumentTotals calculates correct totalQuantity
  it('14. calculateDocumentTotals calculates correct totalQuantity without float precision errors', () => {
    const document = {
      kind: 'sales',
      items: [
        { id: '1', quantity: 0.24, price: 10000 },
        { id: '2', quantity: 0.24, price: 10000 },
        { id: '3', quantity: 0.24, price: 10000 }
      ],
      discount: 0,
      fee: 0,
      paidAmount: 0,
      receivedAmount: 0
    };

    const totals = calculateDocumentTotals(document);
    // 0.24 * 3 = 0.72
    expect(totals.totalQuantity).toBe(0.72);
    expect(totals.grossTotal).toBe(7200);
  });

  // 15. Money amounts (VND) remain unaffected by quantity rules
  it('15. VND money calculations remain integer-rounded and unaffected by quantity rounding', () => {
    // Large integer VND totals
    const item = { quantity: 0.72, price: 155555 };
    const lineTotal = calculateLineTotal(item);
    // 0.72 * 155555 = 111999.6 -> Math.round -> 112000
    expect(lineTotal).toBe(112000);
    expect(Number.isInteger(lineTotal)).toBe(true);
  });

  // 16. In-memory healing of legacy document with float64 artifacts
  it('16. Automatically heals legacy documents with float64 precision errors on in-memory load', () => {
    const store = createTestStore();
    const customer = store.createCustomer({ name: 'Khách A', code: 'KH999999' });

    // Directly seed a document containing IEEE 754 precision artifacts
    const legacyDoc = {
      id: 'legacy-return-draft',
      code: 'TH_LEGACY',
      kind: 'return',
      status: 'draft',
      customer,
      items: [
        {
          id: 'legacy-line-1',
          index: 1,
          code: 'SP000014',
          name: '4080',
          unit: 'thùng',
          quantity: 0.7199999999999989,
          originQuantity: 0.7199999999999989,
          quantityHint: '/ 0.7199999999999989',
          stockOnHand: 173.51999999999998,
          price: 100000,
          total: 72000
        }
      ]
    };

    store.documents.set(legacyDoc.id, legacyDoc);

    // Fetch via getById
    const loaded = store.getById(legacyDoc.id);
    expect(loaded).toBeDefined();
    expect(loaded.items[0].quantity).toBe(0.72);
    expect(loaded.items[0].originQuantity).toBe(0.72);
    expect(loaded.items[0].quantityHint).toBe('/ 0.72');
    expect(loaded.items[0].stockOnHand).toBe(173.52);
  });

  // 17. Numeric values preservation (1 -> 1, 1.2 -> 1.2, 1.25 -> 1.25, 0.72 -> 0.72, 30.72 -> 30.72)
  it('17. Preserves exact numeric decimal quantities and integer values without truncation', () => {
    expect(storeRoundQuantity(1)).toBe(1);
    expect(storeRoundQuantity(2)).toBe(2);
    expect(storeRoundQuantity(10)).toBe(10);
    expect(storeRoundQuantity(30)).toBe(30);
    expect(storeRoundQuantity(1.2)).toBe(1.2);
    expect(storeRoundQuantity(1.25)).toBe(1.25);
    expect(storeRoundQuantity(0.72)).toBe(0.72);
    expect(storeRoundQuantity(30.72)).toBe(30.72);

    expect(libRoundQuantity(1)).toBe(1);
    expect(libRoundQuantity(1.2)).toBe(1.2);
    expect(libRoundQuantity(1.25)).toBe(1.25);
    expect(libRoundQuantity(0.72)).toBe(0.72);
    expect(libRoundQuantity(30.72)).toBe(30.72);
  });

  // 18. Floating-point subtraction fix verification
  it('18. Floating-point subtraction fixes remain valid (30.72 - 30 -> 0.72, 167.04 - 132 -> 35.04)', () => {
    expect(storeRoundQuantity(30.72 - 30)).toBe(0.72);
    expect(storeRoundQuantity(167.04 - 132)).toBe(35.04);
    expect(libRoundQuantity(30.72 - 30)).toBe(0.72);
    expect(libRoundQuantity(167.04 - 132)).toBe(35.04);
  });

  // 19. formatQuantity UI formatter test
  it('19. formatQuantity formats integers without trailing zeros and decimals up to 2 places', () => {
    expect(formatQuantity(1)).toBe('1');
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(10)).toBe('10');
    expect(formatQuantity(30)).toBe('30');
    expect(formatQuantity(1.2)).toBe('1.2');
    expect(formatQuantity(1.25)).toBe('1.25');
    expect(formatQuantity(0.72)).toBe('0.72');
    expect(formatQuantity(30.72)).toBe('30.72');
    // Normalizes float precision artifacts
    expect(formatQuantity(0.7199999999999989)).toBe('0.72');
    expect(formatQuantity(1.0000000000000002)).toBe('1');
    expect(formatQuantity(2.2999999999999998)).toBe('2.3');
    // String inputs
    expect(formatQuantity('1')).toBe('1');
    expect(formatQuantity('1.25')).toBe('1.25');
    expect(formatQuantity('0.72')).toBe('0.72');
    expect(formatQuantity('')).toBe('0');
    expect(formatQuantity(null)).toBe('0');
    expect(formatQuantity(undefined)).toBe('0');
  });

  // 20. Excel template generation and COM print payload preserves decimals
  it('20. Print payload and template generation preserves decimal quantities (0.72, 1.25, 30.72)', async () => {
    const { createExcelTemplateBuffer } = await import('../server/services/excelTemplateService.js');
    const doc = {
      id: 'test-print-doc',
      code: 'HD_TEST_PRINT',
      kind: 'sales',
      items: [
        { code: 'SP1', name: 'Item 1', quantity: 0.72, price: 10000, total: 7200 },
        { code: 'SP2', name: 'Item 2', quantity: 1.25, price: 20000, total: 25000 },
        { code: 'SP3', name: 'Item 3', quantity: 30.72, price: 10000, total: 307200 },
        { code: 'SP4', name: 'Item 4', quantity: 1, price: 50000, total: 50000 }
      ],
      discount: 0,
      fee: 0,
      amount: 389400
    };

    const buffer = createExcelTemplateBuffer({
      document: doc,
      templateName: 'phieugiaohang.xlsx',
      exportKind: 'standard'
    });
    expect(buffer).toBeDefined();
    expect(buffer.length).toBeGreaterThan(1000);

    // Verify sheet1.xml has exact float quantity values
    const AdmZip = (await import('adm-zip')).default;
    const { writeFileSync, unlinkSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const tempFile = join(tmpdir(), `test_qty_export_${Date.now()}.xlsx`);
    writeFileSync(tempFile, buffer);
    try {
      const zip = new AdmZip(tempFile);
      const sheetXml = zip.readAsText('xl/worksheets/sheet1.xml');
      expect(sheetXml).toContain('<v>0.72</v>');
      expect(sheetXml).toContain('<v>1.25</v>');
      expect(sheetXml).toContain('<v>30.72</v>');
      expect(sheetXml).toContain('<v>1</v>');
    } finally {
      try { unlinkSync(tempFile); } catch {}
    }
  });

  // 21. printExcelTemplate.ps1 Set-QuantityValue script definition uses smart NumberFormat
  it('21. Set-QuantityValue in printExcelTemplate.ps1 uses smart #,##0 for int and #,##0.## for decimal', async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const scriptPath = resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1');
    if (!existsSync(scriptPath)) return;
    const content = readFileSync(scriptPath, 'utf8');

    expect(content).toContain('function Set-QuantityValue {');
    expect(content).toContain('$target.NumberFormat = "#,##0"');
    expect(content).toContain('$target.NumberFormat = "#,##0.##"');
  });

  // 22. LIVE EXCEL COM: Phieu_Tra_Hang.xlsx renders decimal quantities (0.72, 1.25) as "0.72", "1.25" not "1"
  it('22. LIVE EXCEL COM: Phieu_Tra_Hang.xlsx outputs exact decimal quantity strings "0.72" and "1.25", and integer "1"', async () => {
    const { existsSync, copyFileSync, unlinkSync, writeFileSync } = await import('node:fs');
    const { resolve, join } = await import('node:path');
    const { execFileSync } = await import('node:child_process');
    const { tmpdir } = await import('node:os');

    const templatePath = resolve(process.cwd(), 'Template/Phieu_Tra_Hang.xlsx');
    const scriptPath = resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1');

    if (!existsSync(templatePath) || !existsSync(scriptPath)) return;

    const tempTemplatePath = join(tmpdir(), `test_qty_tmpl_${Date.now()}.xlsx`);
    const tempOutputPath = join(tmpdir(), `test_qty_out_${Date.now()}.xlsx`);
    const tempPayloadPath = join(tmpdir(), `test_qty_pay_${Date.now()}.json`);

    copyFileSync(templatePath, tempTemplatePath);

    const payload = {
      templatePath: tempTemplatePath,
      outputPath: tempOutputPath,
      templateName: 'Phieu_Tra_Hang.xlsx',
      businessKind: 'return',
      date: '08/09/2026',
      header: {
        date: '08/09/2026',
        customerName: 'KHÁCH HÀNG TEST',
        address: 'Bến Lức, Long An',
        phone: '0901234567'
      },
      sections: [
        {
          key: 'return',
          title: 'TRẢ HÀNG',
          lines: [
            {
              index: 1,
              productName: 'Hàng trả lẻ',
              unit: 'hộp',
              quantity: 0.72,
              unitPrice: 100000,
              discountAmount: 0,
              lineTotal: 72000
            },
            {
              index: 2,
              productName: 'Hàng trả nguyên',
              unit: 'thùng',
              quantity: 1,
              unitPrice: 200000,
              discountAmount: 0,
              lineTotal: 200000
            }
          ],
          totalAmount: 272000
        },
        {
          key: 'exchange',
          title: 'ĐỔI HÀNG',
          lines: [
            {
              index: 1,
              productName: 'Hàng đổi lẻ',
              unit: 'hộp',
              quantity: 1.25,
              unitPrice: 100000,
              discountAmount: 0,
              lineTotal: 125000
            }
          ],
          totalAmount: 125000
        }
      ],
      summary: {
        returnTotal: 272000,
        exchangeTotal: 125000,
        balanceAmount: 147000,
        paymentMethod: 'Tiền mặt',
        paidAmount: 147000
      }
    };

    writeFileSync(tempPayloadPath, JSON.stringify(payload), 'utf8');

    try {
      execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-PayloadPath', tempPayloadPath], {
        encoding: 'utf8',
        timeout: 30000
      });

      expect(existsSync(tempOutputPath), 'Output workbook must be created').toBe(true);

      const checkScript = `
        $excel = New-Object -ComObject Excel.Application
        $excel.Visible = $false
        $excel.DisplayAlerts = $false
        try {
          $wb = $excel.Workbooks.Open('${tempOutputPath.replace(/\\/g, '\\\\')}')
          $ws = $wb.Worksheets.Item(1)
          $cellE12 = $ws.Range("E12")
          $cellE13 = $ws.Range("E13")
          $result = [PSCustomObject]@{
            E12_Format = [string]$cellE12.NumberFormat
            E12_Value2 = [double]$cellE12.Value2
            E12_Text   = [string]$cellE12.Text
            E13_Format = [string]$cellE13.NumberFormat
            E13_Value2 = [double]$cellE13.Value2
            E13_Text   = [string]$cellE13.Text
          }
          $wb.Close($false)
          Write-Output ($result | ConvertTo-Json -Compress)
        } finally {
          $excel.Quit()
          [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
          [System.GC]::Collect()
          [System.GC]::WaitForPendingFinalizers()
        }
      `;

      const output = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', checkScript], {
        encoding: 'utf8',
        timeout: 30000
      }).trim();

      const parsed = JSON.parse(output);
      // E12 is decimal quantity 0.72
      expect(parsed.E12_Value2).toBe(0.72);
      expect(parsed.E12_Text).toBe('0.72');
      expect(parsed.E12_Text).not.toBe('1');

      // E13 is integer quantity 1
      expect(parsed.E13_Value2).toBe(1);
      expect(parsed.E13_Text).toBe('1');
      expect(parsed.E13_Text).not.toBe('1.00');
      expect(parsed.E13_Text).not.toBe('1.');
    } finally {
      [tempTemplatePath, tempOutputPath, tempPayloadPath, `${tempPayloadPath}.pid`].forEach((f) => {
        if (existsSync(f)) {
          try { unlinkSync(f); } catch {}
        }
      });
    }
  }, 35000);

  it('23. LIVE EXCEL COM: sales and customer history use the same decimal-safe quantity renderer', async () => {
    const { existsSync, unlinkSync, writeFileSync } = await import('node:fs');
    const { resolve, join } = await import('node:path');
    const { execFileSync } = await import('node:child_process');
    const { tmpdir } = await import('node:os');
    const scriptPath = resolve(process.cwd(), 'src/server/scripts/printExcelTemplate.ps1');
    if (!existsSync(scriptPath)) return;

    const runTemplate = (templateName, kind, businessKind) => {
      const templatePath = resolve(process.cwd(), 'Template', templateName);
      if (!existsSync(templatePath)) return null;

      const suffix = `${templateName.replace(/\W/g, '_')}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const outputPath = join(tmpdir(), `test_qty_${suffix}.xlsx`);
      const payloadPath = join(tmpdir(), `test_qty_${suffix}.json`);
      const payload = {
        templatePath,
        outputPath,
        templateName,
        kind,
        businessKind,
        date: '08/09/2026',
        header: { customerName: 'KHÁCH HÀNG TEST', address: '', phone: '' },
        lines: [
          { index: 1, productName: 'Decimal 0.72', unit: 'hộp', quantity: 0.72, unitPrice: 100000, lineTotal: 72000 },
          { index: 2, productName: 'Decimal 1.25', unit: 'hộp', quantity: 1.25, unitPrice: 100000, lineTotal: 125000 },
          { index: 3, productName: 'Integer 1', unit: 'hộp', quantity: 1, unitPrice: 100000, lineTotal: 100000 }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 297000,
          previousBalance: 0,
          discountAmount: 0,
          grandTotal: 297000,
          paidAmount: 297000,
          remainingBalance: 0,
          amountText: 'Hai trăm chín mươi bảy nghìn đồng'
        }
      };
      writeFileSync(payloadPath, JSON.stringify(payload), 'utf8');

      try {
        execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-PayloadPath', payloadPath], {
          encoding: 'utf8',
          timeout: 30000
        });
        const escapedOutputPath = outputPath.replace(/'/g, "''");
        const checkScript = `
          $excel = New-Object -ComObject Excel.Application
          $excel.Visible = $false
          $excel.DisplayAlerts = $false
          try {
            $wb = $excel.Workbooks.Open('${escapedOutputPath}')
            $ws = $wb.Worksheets.Item(1)
            $result = @('E11', 'E12', 'E13') | ForEach-Object {
              $cell = $ws.Range($_)
              [PSCustomObject]@{ Address = $_; Format = [string]$cell.NumberFormat; Value2 = [double]$cell.Value2; Text = [string]$cell.Text }
            }
            $wb.Close($false)
            Write-Output ($result | ConvertTo-Json -Compress)
          } finally {
            $excel.Quit()
            [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
            [System.GC]::Collect()
            [System.GC]::WaitForPendingFinalizers()
          }
        `;
        return JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', checkScript], {
          encoding: 'utf8',
          timeout: 30000
        }).trim());
      } finally {
        [outputPath, payloadPath, `${payloadPath}.pid`].forEach((filePath) => {
          if (existsSync(filePath)) {
            try { unlinkSync(filePath); } catch {}
          }
        });
      }
    };

    for (const [templateName, kind, businessKind] of [
      ['phieugiaohang.xlsx', 'standard', 'sales'],
      ['lichsu.xlsx', 'history', 'sales']
    ]) {
      const cells = runTemplate(templateName, kind, businessKind);
      if (!cells) continue;
      expect(cells).toEqual([
        { Address: 'E11', Format: '#,##0.##', Value2: 0.72, Text: '0.72' },
        { Address: 'E12', Format: '#,##0.##', Value2: 1.25, Text: '1.25' },
        { Address: 'E13', Format: '#,##0', Value2: 1, Text: '1' }
      ]);
    }
  }, 70000);

  it('24. Sales, return, and customer history COM payload builders preserve 0.72, 1.25, and 1', async () => {
    const { buildPosPrintPayload, buildCustomerHistoryPrintPayload } = await import('../server/services/printPayloadService.js');
    const quantities = [0.72, 1.25, 1];
    const items = quantities.map((quantity, index) => ({
      id: `payload-line-${index}`,
      name: `Payload item ${index}`,
      unit: 'hộp',
      quantity,
      price: 100000,
      total: quantity * 100000,
      lineKind: index === 1 ? 'exchange' : 'return'
    }));

    const salesPayload = buildPosPrintPayload({ kind: 'sales', code: 'HD-QTY', customer: {}, items });
    expect(salesPayload.lines.map((line) => line.quantity)).toEqual(quantities);

    const returnPayload = buildPosPrintPayload({ kind: 'return', code: 'TH-QTY', customer: {}, items });
    expect(returnPayload.lines.map((line) => line.quantity)).toEqual(quantities);

    const historyPayload = buildCustomerHistoryPrintPayload({}, items.map((item) => ({
      ...item,
      productName: item.name,
      unitPrice: item.price,
      lineTotal: item.total,
      isReturn: false
    })));
    expect(historyPayload.lines.map((line) => line.quantity)).toEqual(quantities);
  });
});
