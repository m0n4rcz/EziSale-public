import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const servers = [];
const tempDirs = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        })
    )
  );

  tempDirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });

  vi.restoreAllMocks();
});

function createTempStore() {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-pos-b004-g001-'));
  tempDirs.push(dir);
  return new PosDocumentsStore({
    runtimeFilePath: join(dir, 'pos-runtime.json')
  });
}

async function startTestServer(options = {}) {
  const store = options.store ?? createTempStore();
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

  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve test server address');
  }

  return { baseUrl: `http://127.0.0.1:${address.port}`, store };
}

describe('B004: Clean Vietnamese note for exchange debt entry', () => {
  it('creates exchange-debt entry with note "Công nợ phát sinh từ đổi hàng" and no mojibake', () => {
    const store = createTempStore();
    const customer = store.createCustomer({
      name: 'Khach doi hang phat sinh cong no'
    });

    const productReturn = store.createProduct({
      name: 'Sản phẩm trả',
      code: 'SPTRA01',
      retailPrice: 100000,
      stockOnHand: 50
    });

    const productExchange = store.createProduct({
      name: 'Sản phẩm đổi',
      code: 'SPDOI01',
      retailPrice: 300000,
      stockOnHand: 50
    });

    // 1. Create a return draft with both a return item and an exchange item
    // where exchangeValue > returnValue, creating extraDebtAmount
    const returnDraft = store.createDocument({
      kind: 'return',
      customerId: customer.id
    });

    store.updateDocument(returnDraft.id, {
      items: [
        {
          id: 'ret-line-1',
          index: 1,
          lineKind: 'return',
          productId: productReturn.id,
          code: productReturn.code,
          name: productReturn.name,
          productType: productReturn.productType,
          unit: productReturn.unit,
          quantity: 1,
          price: 100000 // Return value = 100,000
        },
        {
          id: 'exc-line-2',
          index: 2,
          lineKind: 'exchange',
          productId: productExchange.id,
          code: productExchange.code,
          name: productExchange.name,
          productType: productExchange.productType,
          unit: productExchange.unit,
          quantity: 2,
          price: 300000 // Exchange value = 600,000
        }
      ],
      paidAmount: 0,
      receivedAmount: 0
    });

    const completed = store.completeDocument(returnDraft.id);
    expect(completed.extraDebtAmount).toBe(500000);

    const exchangeDebt = store.customerDebtEntries.find(
      (entry) => entry.id === `${returnDraft.id}-exchange-debt`
    );

    expect(exchangeDebt).toBeDefined();
    expect(exchangeDebt.direction).toBe('increase');
    expect(exchangeDebt.entryType).toBe('sales_debt');
    expect(exchangeDebt.amount).toBe(500000);

    // Strict assertions for B004:
    expect(exchangeDebt.note).toBe('Công nợ phát sinh từ đổi hàng');
    expect(exchangeDebt.note).not.toContain('\uFFFD');
    expect(exchangeDebt.note).not.toContain('\x18');

    for (let i = 0; i < exchangeDebt.note.length; i++) {
      const code = exchangeDebt.note.charCodeAt(i);
      expect(code).not.toBe(65533);
      expect(code).toBeGreaterThanOrEqual(32);
    }
  });
});

describe('G001: Remove debug console.log in POST /api/print/customer-history/:id', () => {
  it('does not log [DEBUG PATCH] to console when requesting customer history print', async () => {
    const store = createTempStore();
    const customer = store.createCustomer({
      name: 'Khach in lich su mua hang'
    });
    const product = store.createProduct({
      name: 'Sản phẩm bán',
      code: 'SPBAN01',
      retailPrice: 100000,
      stockOnHand: 50
    });

    // Create and complete a sales document so customer has transaction history
    const salesDoc = store.createDocument({
      kind: 'sales',
      customerId: customer.id
    });
    store.updateDocument(salesDoc.id, {
      items: [
        {
          id: 'sale-line-1',
          index: 1,
          productId: product.id,
          code: product.code,
          name: product.name,
          productType: product.productType,
          unit: product.unit,
          quantity: 1,
          price: 100000
        }
      ],
      paidAmount: 100000,
      receivedAmount: 100000
    });
    store.completeDocument(salesDoc.id);

    const printCustomerHistoryMock = vi.fn().mockResolvedValue({ ok: true, printed: true });
    const consoleSpy = vi.spyOn(console, 'log');

    const { baseUrl } = await startTestServer({
      store,
      services: {
        printCustomerHistory: printCustomerHistoryMock
      }
    });

    const response = await fetch(`${baseUrl}/api/print/customer-history/${customer.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate: '2020-01-01', toDate: '2030-12-31' })
    });

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(printCustomerHistoryMock).toHaveBeenCalled();

    // Verify console.log was never called with [DEBUG PATCH]
    for (const call of consoleSpy.mock.calls) {
      const logString = call.map((arg) => String(arg)).join(' ');
      expect(logString).not.toContain('[DEBUG PATCH]');
    }
  });
});
