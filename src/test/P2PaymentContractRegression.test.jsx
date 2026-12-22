import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { CustomerInlinePanel } from '../components/sales/CustomerInlinePanel';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import { calculateDocumentTotals } from '../lib/pos';
import { createPosApiHandler } from '../server/routes/posApi.js';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];
const servers = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function createStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ezisale-p2-payment-'));
  tempDirs.push(dir);
  const runtimeFilePath = join(dir, 'runtime.sqlite');
  const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
  const customer = store.createCustomer({ code: `KH-P2-${Date.now()}-${Math.random()}`, name: 'Khach P2' });
  return { runtimeFilePath, store, customer };
}

function financialState(store, customerId) {
  return structuredClone({
    paymentSequence: store.paymentSequence,
    entries: store.customerDebtEntries,
    cashbook: store.getCashbookEntries(),
    summary: store.getCustomerDebtSummary(customerId)
  });
}

async function startServer(store) {
  const handler = createPosApiHandler(store, {});
  const server = createServer(async (request, response) => {
    if (await handler(request, response)) return;
    response.statusCode = 404;
    response.end();
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

const customer = {
  id: 'customer-p2-ui',
  code: 'KH-P2-UI',
  name: 'Khach P2 UI',
  debt: 100000,
  credit: 50000,
  active: true
};

const ledger = {
  summary: {
    totalSales: 100000,
    totalReturns: 0,
    netRevenue: 100000,
    outstandingDebt: 100000,
    receivableDebt: 100000,
    availableCredit: 50000,
    netBalance: 50000
  },
  history: [],
  debtLedger: []
};

function sale(overrides = {}) {
  return {
    id: 'sale-p2',
    kind: 'sales',
    status: 'completed',
    customer,
    items: [{ id: 'line-p2', name: 'Hang P2', unit: 'Cai', quantity: 1, price: 100000, total: 100000 }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 120000,
    paidAmount: 100000,
    changeAmount: 20000,
    ...overrides
  };
}

function returned(overrides = {}) {
  return {
    id: 'return-p2',
    kind: 'return',
    status: 'completed',
    customer,
    items: [{ id: 'return-line-p2', name: 'Hang tra P2', unit: 'Cai', quantity: 1, price: 100000, total: 100000, lineKind: 'return' }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 100000,
    changeAmount: 0,
    ...overrides
  };
}

describe('P2 payment contract regressions', () => {
  it('replays an exact receipt after restart and rejects a changed payment method or note', () => {
    const { runtimeFilePath, store, customer: storedCustomer } = createStore();
    const request = {
      customerId: storedCustomer.id,
      amount: 150000,
      paymentMethod: 'Tiền mặt',
      note: 'Dot thu P2',
      idempotencyKey: 'p2-payment-fingerprint'
    };

    store.createCustomerPayment(request);
    const restarted = new PosDocumentsStore({ runtimeFilePath });
    const before = financialState(restarted, storedCustomer.id);

    expect(restarted.createCustomerPayment(request).isIdempotentReplay).toBe(true);
    expect(financialState(restarted, storedCustomer.id)).toEqual(before);

    expect(() => restarted.createCustomerPayment({ ...request, paymentMethod: 'Chuyển khoản' }))
      .toThrowError(expect.objectContaining({ message: 'IDEMPOTENCY_PAYLOAD_MISMATCH' }));
    expect(() => restarted.createCustomerPayment({ ...request, note: 'Noi dung khac' }))
      .toThrowError(expect.objectContaining({ message: 'IDEMPOTENCY_PAYLOAD_MISMATCH' }));
    expect(financialState(restarted, storedCustomer.id)).toEqual(before);
  });

  it('rejects unsupported receipt methods before any financial mutation', () => {
    const { store, customer: storedCustomer } = createStore();
    const before = financialState(store, storedCustomer.id);

    expect(() => store.createCustomerPayment({
      customerId: storedCustomer.id,
      amount: 50000,
      paymentMethod: 'Bitcoin',
      note: 'invalid method',
      idempotencyKey: 'p2-invalid-method'
    })).toThrowError(expect.objectContaining({ message: 'PAYMENT_METHOD_INVALID' }));

    expect(financialState(store, storedCustomer.id)).toEqual(before);
  });

  it('returns a precise HTTP 400 for an unsupported receipt method without mutation', async () => {
    const { store, customer: storedCustomer } = createStore();
    const before = financialState(store, storedCustomer.id);
    const origin = await startServer(store);

    const response = await fetch(`${origin}/api/customers/${storedCustomer.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 50000, paymentMethod: 'Bitcoin', note: 'invalid API method' })
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: 'PAYMENT_METHOD_INVALID',
      details: { requestedMethod: 'Bitcoin' }
    });
    expect(financialState(store, storedCustomer.id)).toEqual(before);
  });

  it('locks all payment controls and autofocus for a completed sale', () => {
    const document = sale();
    render(
      <PaymentSidebar
        mode="sales"
        customer={customer}
        totals={calculateDocumentTotals(document)}
        status="completed"
        paymentMethod="cash"
      />
    );

    expect(screen.getByLabelText('Khách đưa')).toBeDisabled();
    expect(screen.getByLabelText('Khách đưa')).not.toHaveFocus();
    expect(screen.getByLabelText('Phương thức thanh toán')).toBeDisabled();
    expect(screen.getByLabelText('Giảm giá')).toBeDisabled();
    expect(screen.getByTestId('use-credit-checkbox')).toBeDisabled();
    expect(screen.getByTestId('change-amount-input')).toBeDisabled();
    expect(screen.queryByLabelText('Xem trước kết quả thanh toán')).not.toBeInTheDocument();
  });

  it('locks a completed return but keeps completed-adjustment mode editable', () => {
    const document = returned();
    const totals = calculateDocumentTotals(document);
    const { rerender } = render(
      <PaymentSidebar
        mode="return"
        customer={customer}
        totals={totals}
        status="completed"
        paymentMethod="cash"
      />
    );

    expect(screen.getByLabelText('Khách trả thêm')).toBeDisabled();
    expect(screen.getByLabelText('Phí trả hàng')).toBeDisabled();
    expect(screen.getByLabelText('Phương thức thanh toán')).toBeDisabled();
    expect(screen.getByLabelText('Khách trả thêm')).not.toHaveFocus();

    rerender(
      <PaymentSidebar
        mode="return"
        customer={customer}
        totals={totals}
        status="completed"
        paymentMethod="cash"
        canCompleteCompleted
      />
    );
    expect(screen.getByLabelText('Khách trả thêm')).toBeEnabled();
    expect(screen.getByLabelText('Phí trả hàng')).toBeEnabled();
    expect(screen.getByLabelText('Khách trả thêm')).toHaveFocus();
  });

  it('routes the inline debt tab to the shared receipt flow without legacy mutation', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    const onReceivePayment = vi.fn();
    render(
      <CustomerInlinePanel
        customer={customer}
        ledger={ledger}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
        onReceivePayment={onReceivePayment}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Nợ cần thu từ khách' }));
    expect(screen.queryByRole('button', { name: 'Thu nợ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
    expect(onReceivePayment).not.toHaveBeenCalled();
  });

  it('routes the customer modal debt tab to the shared receipt flow without legacy mutation', async () => {
    const user = userEvent.setup();
    const onOpenPaymentReceipt = vi.fn();
    const onReceivePayment = vi.fn();
    render(
      <CustomerDetailsModal
        customer={customer}
        ledger={ledger}
        onClose={vi.fn()}
        onOpenPaymentReceipt={onOpenPaymentReceipt}
        onReceivePayment={onReceivePayment}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Dư nợ' }));
    expect(screen.queryByRole('button', { name: 'Thu nợ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
    expect(onOpenPaymentReceipt).toHaveBeenCalledWith(customer);
    expect(onReceivePayment).not.toHaveBeenCalled();
  });
});
