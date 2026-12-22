import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p2-wide-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({ runtimeFilePath: join(dir, 'runtime.sqlite') });
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe('P2 wide bug-hunt store regressions', () => {
  it('returns total purchases for each supplier from completed purchase documents', () => {
    const store = createStore();
    const supplier = store.createSupplier({ code: 'NCC-P2-TOTAL', name: 'NCC Tổng mua' });
    const product = store.createProduct({ code: 'SP-P2-TOTAL', name: 'Hàng nhập', unit: 'cái', basePrice: 150000 });
    const purchase = store.createPurchaseDocument({ supplierId: supplier.id });
    store.updatePurchaseDocument(purchase.id, {
      items: [{ id: 'line-1', productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 2, price: 150000, total: 300000 }]
    });

    expect(store.getSupplierById(supplier.id).totalPurchases).toBe(0);
    store.completePurchaseDocument(purchase.id);
    expect(store.getSupplierById(supplier.id).totalPurchases).toBe(300000);
  });

  it('stores invoice metadata and enforces unique supplier codes case-insensitively', () => {
    const store = createStore();
    const supplier = store.createSupplier({
      code: 'NCC-P2-UNIQUE',
      name: 'NCC Một',
      companyName: 'Công ty Một',
      taxCode: '0312345678'
    });
    expect(supplier.companyName).toBe('Công ty Một');
    expect(supplier.taxCode).toBe('0312345678');
    expect(() => store.createSupplier({ code: 'ncc-p2-unique', name: 'NCC Trùng' })).toThrow('SUPPLIER_CODE_EXISTS');

    const another = store.createSupplier({ code: 'NCC-P2-OTHER', name: 'NCC Hai' });
    expect(() => store.updateSupplier(another.id, { code: 'NCC-P2-UNIQUE' })).toThrow('SUPPLIER_CODE_EXISTS');
  });

  it('persists a real inactive supplier state and rejects it for new purchases', () => {
    const store = createStore();
    const supplier = store.createSupplier({ code: 'NCC-P2-INACTIVE', name: 'NCC ngừng' });
    const inactive = store.updateSupplier(supplier.id, { active: false });

    expect(inactive.active).toBe(false);
    expect(store.getSupplierById(supplier.id).active).toBe(false);
    expect(() => store.createPurchaseDocument({ supplierId: supplier.id })).toThrow('SUPPLIER_INACTIVE');
  });

  it('persists customer invoice fields instead of discarding the invoice tab', () => {
    const store = createStore();
    const customer = store.createCustomer({ code: 'KH-P2-INVOICE', name: 'Khách hóa đơn' });
    const updated = store.updateCustomer(customer.id, {
      invoiceCustomerType: 'organization',
      buyerName: 'Công ty Khách',
      taxCode: '0300000001',
      invoiceEmail: 'invoice@example.com',
      bankAccount: '123456789'
    });

    expect(updated.invoiceCustomerType).toBe('organization');
    expect(store.getCustomerById(customer.id)).toMatchObject({
      buyerName: 'Công ty Khách',
      taxCode: '0300000001',
      invoiceEmail: 'invoice@example.com',
      bankAccount: '123456789'
    });
  });
});
