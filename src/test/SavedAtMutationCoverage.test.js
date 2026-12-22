import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlinkSync, existsSync } from 'node:fs';
import './testEnvGuard.js';

describe('SavedAtMutationCoverage - Verify savedAt updates on every mutation path', () => {
  let store;
  let testDbPath;
  let baseProduct;

  beforeEach(() => {
    testDbPath = join(tmpdir(), `ezisale-test-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
    store = new PosDocumentsStore({ runtimeFilePath: testDbPath });
    // Seed one valid product for document tests
    baseProduct = store.createProduct({
      code: 'BASE_PROD_001',
      name: 'Sản phẩm cơ sở',
      unit: 'Cái',
      basePrice: 50000,
      costPrice: 20000
    });
  });

  afterEach(() => {
    try {
      if (testDbPath && existsSync(testDbPath)) {
        unlinkSync(testDbPath);
      }
    } catch {
      // ignore cleanup error
    }
  });

  function verifyMutationAdvancesSavedAt(mutationFn) {
    const beforeSavedAt = store.savedAt;
    const beforeRevision = store.revision || 0;
    expect(beforeSavedAt).toBeDefined();

    mutationFn();

    const afterSavedAt = store.savedAt;
    const afterRevision = store.revision;
    expect(afterSavedAt).toBeDefined();
    expect(afterSavedAt).not.toBe(beforeSavedAt);
    expect(afterRevision).toBe(beforeRevision + 1);
  }

  describe('1. Sales Documents (create, update, complete, cancel)', () => {
    it('advances savedAt on createDocument (draft sales order)', () => {
      let draft;
      verifyMutationAdvancesSavedAt(() => {
        draft = store.createDocument({
          kind: 'sales',
          items: [{ productId: baseProduct.id, quantity: 1, price: 50000 }]
        });
      });
      expect(draft?.id).toBeDefined();
    });

    it('advances savedAt on updateDocument (draft update)', () => {
      const draft = store.createDocument({
        kind: 'sales',
        items: [{ productId: baseProduct.id, quantity: 1, price: 50000 }]
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateDocument(draft.id, {
          items: [{ productId: baseProduct.id, quantity: 3, price: 50000 }]
        });
      });
    });

    it('advances savedAt on completeDocument (checkout completed)', () => {
      const draft = store.createDocument({
        kind: 'sales',
        items: [{ productId: baseProduct.id, quantity: 1, price: 50000 }]
      });
      store.updateDocument(draft.id, {
        paymentMethod: 'cash',
        paidAmount: 50000,
        receivedAmount: 50000
      });

      verifyMutationAdvancesSavedAt(() => {
        store.completeDocument(draft.id);
      });
    });

    it('advances savedAt on cancelPosDocument (cancel completed invoice)', () => {
      const draft = store.createDocument({
        kind: 'sales',
        items: [{ productId: baseProduct.id, quantity: 1, price: 50000 }]
      });
      store.updateDocument(draft.id, {
        paymentMethod: 'cash',
        paidAmount: 50000,
        receivedAmount: 50000
      });
      const completed = store.completeDocument(draft.id);

      verifyMutationAdvancesSavedAt(() => {
        store.cancelPosDocument(completed.id, {
          reason: 'Khách đổi ý',
          cancelledBy: 'Quản trị viên'
        });
      });
    });
  });

  describe('2. Return Documents (create, update, complete)', () => {
    it('advances savedAt on return draft creation, update, and completion', () => {
      const salesDraft = store.createDocument({
        kind: 'sales',
        items: [{ productId: baseProduct.id, quantity: 2, price: 50000 }]
      });
      store.updateDocument(salesDraft.id, {
        paymentMethod: 'cash',
        paidAmount: 100000,
        receivedAmount: 100000
      });
      const salesInvoice = store.completeDocument(salesDraft.id);

      let returnDraft;
      verifyMutationAdvancesSavedAt(() => {
        returnDraft = store.createDocument({
          kind: 'return',
          referenceDocumentId: salesInvoice.id,
          items: [{
            baseLineId: salesInvoice.items[0]?.id,
            productId: baseProduct.id,
            quantity: 1,
            price: 50000
          }]
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateDocument(returnDraft.id, {
          note: 'Trả hàng lỗi nhẹ',
          paidAmount: 50000,
          receivedAmount: 50000,
          paymentMethod: 'cash'
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.completeDocument(returnDraft.id);
      });
    });
  });

  describe('3. Products & Price Edits (create, update price/cost)', () => {
    it('advances savedAt on createProduct', () => {
      let product;
      verifyMutationAdvancesSavedAt(() => {
        product = store.createProduct({
          code: 'TEST_PROD_001',
          name: 'Sản phẩm thử nghiệm',
          unit: 'Cái',
          basePrice: 50000,
          costPrice: 30000
        });
      });
      expect(product?.id).toBeDefined();
    });

    it('advances savedAt on updateProduct (price change)', () => {
      const product = store.createProduct({
        code: 'TEST_PROD_002',
        name: 'Sản phẩm đổi giá',
        unit: 'Cái',
        basePrice: 50000
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateProduct(product.id, {
          basePrice: 65000
        });
      });
    });
  });

  describe('4. Customers (create, update, activate, deactivate, delete)', () => {
    it('advances savedAt on createCustomer, updateCustomer, deactivate, activate, delete', () => {
      let customer;
      verifyMutationAdvancesSavedAt(() => {
        customer = store.createCustomer({
          code: 'KH_TEST_001',
          name: 'Khách hàng thử nghiệm',
          phone: '0901234999'
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateCustomer(customer.id, { address: '123 Đường Test' });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.deactivateCustomer(customer.id);
      });

      verifyMutationAdvancesSavedAt(() => {
        store.activateCustomer(customer.id);
      });

      verifyMutationAdvancesSavedAt(() => {
        store.deleteCustomer(customer.id);
      });
    });
  });

  describe('5. Suppliers & Purchase Documents (Stock In)', () => {
    it('advances savedAt on createSupplier and updateSupplier', () => {
      let supplier;
      verifyMutationAdvancesSavedAt(() => {
        supplier = store.createSupplier({
          code: 'NCC_TEST_001',
          name: 'Nhà cung cấp ABC',
          phone: '0909999888'
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateSupplier(supplier.id, { phone: '0909999777' });
      });
    });

    it('advances savedAt on create, update, and complete purchase document', () => {
      const supplier = store.createSupplier({
        code: 'NCC_TEST_002',
        name: 'Nhà cung cấp Nhập kho'
      });

      let purchase;
      verifyMutationAdvancesSavedAt(() => {
        purchase = store.createPurchaseDocument({
          supplierId: supplier.id,
          paidAmount: 0,
          items: [{ productId: baseProduct.id, quantity: 10, price: 20000 }]
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updatePurchaseDocument(purchase.id, { note: 'Cập nhật ghi chú nhập' });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.completePurchaseDocument(purchase.id); // creates 200,000 debt
      });
    });

    it('advances savedAt on createSupplierPayment', () => {
      const supplier = store.createSupplier({
        code: 'NCC_TEST_003',
        name: 'Nhà cung cấp Chi tiền'
      });
      const purchase = store.createPurchaseDocument({
        supplierId: supplier.id,
        paidAmount: 0,
        items: [{ productId: baseProduct.id, quantity: 10, price: 20000 }]
      });
      store.completePurchaseDocument(purchase.id); // creates 200,000 debt

      verifyMutationAdvancesSavedAt(() => {
        store.createSupplierPayment({
          supplierId: supplier.id,
          amount: 50000,
          paymentMethod: 'cash',
          note: 'Trả bớt nợ NCC'
        });
      });
    });
  });

  describe('6. Purchase Returns (Stock Out Return)', () => {
    it('advances savedAt on purchase return workflow', () => {
      const supplier = store.createSupplier({ code: 'NCC_TEST_004', name: 'NCC Trả hàng' });
      const purchase = store.createPurchaseDocument({
        supplierId: supplier.id,
        paidAmount: 100000,
        items: [{ productId: baseProduct.id, quantity: 5, price: 20000 }]
      });
      const completedPurchase = store.completePurchaseDocument(purchase.id);

      let purchaseReturn;
      verifyMutationAdvancesSavedAt(() => {
        purchaseReturn = store.createPurchaseReturn({
          purchaseDocumentId: completedPurchase.id,
          supplierId: supplier.id,
          items: [{
            baseLineId: completedPurchase.items[0]?.id,
            productId: baseProduct.id,
            quantity: 2,
            price: 20000
          }]
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updatePurchaseReturn(purchaseReturn.id, { note: 'Ghi chú sửa' });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.completePurchaseReturn(purchaseReturn.id);
      });
    });
  });

  describe('7. Inventory Checks (Kiểm kho)', () => {
    it('advances savedAt on create, update, and complete inventory check', () => {
      let check;
      verifyMutationAdvancesSavedAt(() => {
        check = store.createInventoryCheck({
          warehouseCode: 'DEFAULT',
          items: [{ productId: baseProduct.id, countedQuantity: 100 }]
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateInventoryCheck(check.id, {
          items: [{ productId: baseProduct.id, countedQuantity: 105 }]
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.completeInventoryCheck(check.id);
      });
    });
  });

  describe('8. Customer Debt & Payments (Công nợ khách)', () => {
    it('advances savedAt on create, update, cancel customer payment', () => {
      const customer = store.createCustomer({
        code: 'KH_DEBT_001',
        name: 'Khách nợ test'
      });

      // Create a sales invoice with debt
      const draft = store.createDocument({
        kind: 'sales',
        customerId: customer.id,
        items: [{ productId: baseProduct.id, quantity: 2, price: 50000 }]
      });
      store.updateDocument(draft.id, {
        paymentMethod: 'cash',
        paidAmount: 20000,
        receivedAmount: 20000 // 80,000 remaining debt
      });
      store.completeDocument(draft.id);

      let paymentResult;
      verifyMutationAdvancesSavedAt(() => {
        paymentResult = store.createCustomerPayment({
          customerId: customer.id,
          amount: 30000,
          paymentMethod: 'Tiền mặt',
          note: 'Thu nợ đợt 1'
        });
      });

      const entryId = paymentResult?.entry?.id;
      expect(entryId).toBeDefined();

      verifyMutationAdvancesSavedAt(() => {
        store.updateCustomerPayment(customer.id, entryId, { amount: 35000, note: 'Sửa ghi chú thu nợ' });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.cancelCustomerPayment(customer.id, entryId, { reason: 'Ghi nhầm' });
      });
    });
  });

  describe('9. Cashbook (Sổ quỹ)', () => {
    it('advances savedAt on createCashbookEntry', () => {
      verifyMutationAdvancesSavedAt(() => {
        store.createCashbookEntry({
          type: 'receipt',
          amount: 100000,
          category: 'Thu khác',
          partnerName: 'Người nộp test',
          paymentMethod: 'Tiền mặt'
        });
      });
    });
  });

  describe('10. Staff & Warehouses (Nhân viên & Kho)', () => {
    it('advances savedAt on createStaff, updateStaff, deleteStaff', () => {
      let staff;
      verifyMutationAdvancesSavedAt(() => {
        staff = store.createStaff({
          code: 'NV_TEST_001',
          name: 'Nhân viên test',
          role: 'cashier',
          pin: '1234'
        });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.updateStaff(staff.id, { name: 'Nhân viên test sửa' });
      });

      verifyMutationAdvancesSavedAt(() => {
        store.deleteStaff(staff.id);
      });
    });

    it('advances savedAt on createWarehouse', () => {
      verifyMutationAdvancesSavedAt(() => {
        store.createWarehouse({
          code: 'KHO_PHU_01',
          name: 'Kho phụ 01'
        });
      });
    });
  });
});
