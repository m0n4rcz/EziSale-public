import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-customer-atomicity-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'test.sqlite');
  return { store: new PosDocumentsStore({ runtimeFilePath }), runtimeFilePath };
}

function matchingCode(store, code) {
  const normalized = code.trim().toLowerCase();
  return store.customers.filter((customer) => (customer.code ?? '').trim().toLowerCase() === normalized);
}

describe('DuplicateCustomerCodeAtomicityRegression', () => {
  it('1. rejects a duplicate customer code cleanly before persistence', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });

    expect(() => store.createCustomer({ code: 'C001', name: 'Duplicate' })).toThrow('CUSTOMER_CODE_EXISTS');
  });

  it('2. duplicate create does not mutate in-memory customer state', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    const before = structuredClone(store.customers);
    expect(() => store.createCustomer({ code: 'C001', name: 'Duplicate' })).toThrow();

    expect(store.customers).toEqual(before);
    expect(matchingCode(store, 'C001')).toHaveLength(1);
  });

  it('3. duplicate update does not mutate code lookup or the target customer', () => {
    const { store } = createStore();
    const c1 = store.createCustomer({ code: 'C001', name: 'Customer 1' });
    const c2 = store.createCustomer({ code: 'C002', name: 'Customer 2' });
    expect(() => store.updateCustomer(c2.id, { code: c1.code })).toThrow('CUSTOMER_CODE_EXISTS');

    expect(matchingCode(store, 'C001')).toHaveLength(1);
    expect(store.getCustomerById(c2.id).code).toBe('C002');
  });

  it('4. duplicate attempts do not advance the customer sequence or consume an ID', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    const sequenceBefore = store.customerSequence;
    expect(() => store.createCustomer({ code: 'C001', name: 'Duplicate' })).toThrow();
    expect(store.customerSequence).toBe(sequenceBefore);

    const valid = store.createCustomer({ code: 'C002', name: 'Customer 2' });
    expect(valid.id).toBe(`kh-${String(sequenceBefore + 1).padStart(6, '0')}`);
  });

  it('5. valid create immediately after duplicate rejection succeeds', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    expect(() => store.createCustomer({ code: 'C001', name: 'Duplicate' })).toThrow();

    expect(store.createCustomer({ code: 'C002', name: 'Customer 2' })).toMatchObject({ code: 'C002' });
  });

  it('6. valid update immediately after duplicate rejection succeeds', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    const c2 = store.createCustomer({ code: 'C002', name: 'Customer 2' });
    expect(() => store.updateCustomer(c2.id, { code: 'C001' })).toThrow();

    expect(store.updateCustomer(c2.id, { name: 'Customer 2 updated' }).name).toBe('Customer 2 updated');
  });

  it('7. customer list/search remains correct immediately after rejection', () => {
    const { store } = createStore();
    const c1 = store.createCustomer({ code: 'C001', name: 'Alpha searchable' });
    expect(() => store.createCustomer({ code: 'C001', name: 'Ghost duplicate' })).toThrow();

    const results = store.getCustomers().filter((customer) => customer.name.toLowerCase().includes('searchable'));
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe(c1.id);
    expect(store.getCustomerById(c1.id)).not.toBeNull();
  });

  it('8. reload contains exactly one C001 and one valid C002', () => {
    const { store, runtimeFilePath } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    expect(() => store.createCustomer({ code: 'C001', name: 'Duplicate' })).toThrow();
    store.createCustomer({ code: 'C002', name: 'Customer 2' });
    const reloaded = new PosDocumentsStore({ runtimeFilePath });

    expect(matchingCode(reloaded, 'C001')).toHaveLength(1);
    expect(matchingCode(reloaded, 'C002')).toHaveLength(1);
  });

  it('9. simulated create and update persistence failures roll back all customer-related state', () => {
    const { store } = createStore();
    const customer = store.createCustomer({ code: 'C001', name: 'Original' });
    const document = store.createDocument({ kind: 'sales', customerId: customer.id });
    store.businessOrders.push({ id: 'order-atomicity', code: 'ORDER', status: 'draft', customer, items: [] });
    store.persist();

    const snapshot = () => ({
      sequence: store.customerSequence,
      customers: structuredClone(store.customers),
      documentCustomer: structuredClone(store.documents.get(document.id).customer),
      orderCustomer: structuredClone(store.businessOrders[0].customer)
    });
    const before = snapshot();
    const realPersist = store.persist;
    store.persist = () => { throw new Error('SIMULATED_PERSIST_FAILURE'); };

    expect(() => store.createCustomer({ code: 'CIO', name: 'Should roll back' })).toThrow('SIMULATED_PERSIST_FAILURE');
    expect(snapshot()).toEqual(before);
    expect(() => store.updateCustomer(customer.id, { code: 'CNEW', name: 'Should roll back' })).toThrow('SIMULATED_PERSIST_FAILURE');
    expect(snapshot()).toEqual(before);

    store.persist = realPersist;
  });

  it('10. repeated duplicate attempts never wedge the store', () => {
    const { store, runtimeFilePath } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    for (let index = 0; index < 5; index += 1) {
      expect(() => store.createCustomer({ code: 'C001', name: `Duplicate ${index}` })).toThrow('CUSTOMER_CODE_EXISTS');
    }
    store.createCustomer({ code: 'C002', name: 'Customer 2' });
    store.persist();

    const reloaded = new PosDocumentsStore({ runtimeFilePath });
    expect(matchingCode(reloaded, 'C001')).toHaveLength(1);
    expect(matchingCode(reloaded, 'C002')).toHaveLength(1);
  });

  it('11. duplicate comparison is trimmed and case-insensitive for create and update', () => {
    const { store } = createStore();
    store.createCustomer({ code: 'C001', name: 'Customer 1' });
    const c2 = store.createCustomer({ code: 'C002', name: 'Customer 2' });

    expect(() => store.createCustomer({ code: ' c001 ', name: 'Duplicate create' })).toThrow('CUSTOMER_CODE_EXISTS');
    expect(() => store.updateCustomer(c2.id, { code: ' c001 ' })).toThrow('CUSTOMER_CODE_EXISTS');
  });

  it('12. concurrent duplicate creates yield one success, one rejection, and one persisted row', async () => {
    const { store, runtimeFilePath } = createStore();
    const results = await Promise.allSettled([
      Promise.resolve().then(() => store.createCustomer({ code: 'CRACE', name: 'Race A' })),
      Promise.resolve().then(() => store.createCustomer({ code: 'CRACE', name: 'Race B' }))
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(matchingCode(store, 'CRACE')).toHaveLength(1);
    expect(matchingCode(new PosDocumentsStore({ runtimeFilePath }), 'CRACE')).toHaveLength(1);
  });
});
