import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { calculateDocumentTotals, setDocumentChangeAmount, setPaidAmount } from '../lib/pos';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const customer = { id: 'reset-customer', code: 'KH-RESET', name: 'Khách Reset', debt: 200_000, credit: 0 };

function sale(overrides = {}) {
  return {
    id: 'reset-sale', kind: 'sales', status: 'draft', customer,
    items: [{ id: 'sale-line', name: 'Hàng bán', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000 }],
    discount: 0, fee: 0, paymentMethod: 'cash',
    receivedAmount: 1_300_000, paidAmount: 1_000_000, changeAmount: 300_000,
    ...overrides
  };
}

function returned(overrides = {}) {
  return {
    id: 'reset-return', kind: 'return', status: 'draft', customer,
    items: [{ id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000, lineKind: 'return' }],
    discount: 0, fee: 0, paymentMethod: 'cash',
    receivedAmount: 250_000, paidAmount: 250_000, changeAmount: 0,
    allocationMode: 'split', debtOffsetAmount: 200_000, refundAmount: 800_000,
    ...overrides
  };
}

function resetPayment(document) {
  return setDocumentChangeAmount(setPaidAmount(document, 0), 0);
}

function ResetHarness({ initialDocument, onResetRequested = vi.fn(), onComplete = vi.fn(), isReadOnly = false }) {
  const [document, setDocument] = useState(initialDocument);
  const totals = calculateDocumentTotals(document);
  return (
    <>
      <PaymentSidebar
        mode={document.kind}
        customer={document.customer}
        totals={totals}
        status={document.status}
        paymentMethod={document.paymentMethod}
        useCredit={document.useCredit}
        creditUsed={document.creditUsed}
        allocationMode={document.allocationMode}
        debtOffsetAmount={document.debtOffsetAmount}
        refundAmount={document.refundAmount}
        isReadOnly={isReadOnly}
        onPaidAmountChange={(value) => {
          if (value === 0) {
            onResetRequested();
            setDocument((current) => resetPayment(current));
          } else {
            setDocument((current) => setPaidAmount(current, value));
          }
        }}
        onChangeAmountChange={(value) => setDocument((current) => setDocumentChangeAmount(current, value))}
        onResetPayment={() => {
          onResetRequested();
          setDocument((current) => resetPayment(current));
        }}
        onComplete={() => onComplete(document)}
      />
      <output data-testid="document-state">{JSON.stringify(document)}</output>
      <output data-testid="totals-state">{JSON.stringify(totals)}</output>
    </>
  );
}

function state() {
  return JSON.parse(screen.getByTestId('document-state').textContent);
}

function totals() {
  return JSON.parse(screen.getByTestId('totals-state').textContent);
}

describe('QOL-004 — simplified payment input', () => {
  it('resets received and change amounts, updates preview when clearing payment input to 0', async () => {
    render(<ResetHarness initialDocument={sale()} />);
    expect(screen.getByTestId('change-amount-input')).toHaveValue('300.000');
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();

    const paidInput = screen.getByLabelText('Khách đưa');
    fireEvent.change(paidInput, { target: { value: '0' } });

    expect(state()).toMatchObject({ receivedAmount: 0, paidAmount: 0, changeAmount: 0 });
    expect(screen.getByLabelText('Khách đưa')).toHaveValue('0');
    expect(screen.queryByTestId('change-amount-input')).not.toBeInTheDocument();
    expect(screen.getByTestId('settlement-preview-Khách đưa')).toHaveTextContent('0');
    expect(screen.getByTestId('settlement-preview-Còn nợ')).toHaveTextContent('1.000.000');
  });

  it('does not change merchandise, document identity, customer debt, or customer credit', () => {
    const document = sale({ customer: { ...customer, debt: 200_000, credit: 75_000 }, useCredit: true, creditUsed: 75_000 });
    render(<ResetHarness initialDocument={document} />);
    const before = state();

    fireEvent.change(screen.getByLabelText('Khách đưa'), { target: { value: '0' } });

    expect(state()).toMatchObject({
      id: before.id,
      items: before.items,
      customer: before.customer,
      useCredit: true,
      creditUsed: 75_000
    });
    expect(screen.getByTestId('settlement-preview-Credit sử dụng')).toHaveTextContent('75.000');
    expect(totals().netTotal).toBe(1_000_000);
  });

  it('preserves a valid return allocation while clearing the shared payment input', () => {
    render(<ResetHarness initialDocument={returned()} />);
    fireEvent.change(screen.getByLabelText('Khách trả thêm'), { target: { value: '0' } });

    expect(state()).toMatchObject({
      receivedAmount: 0,
      paidAmount: 0,
      changeAmount: 0,
      allocationMode: 'split',
      debtOffsetAmount: 200_000,
      refundAmount: 800_000
    });
    expect(screen.getByTestId('settlement-preview-Cấn công nợ')).toHaveTextContent('200.000');
    expect(screen.getByTestId('settlement-preview-Hoàn tiền')).toHaveTextContent('800.000');
  });

  it('uses the same zero-payment reset for exchange overpayment without changing items', () => {
    const exchange = returned({
      items: [
        { id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 500_000, total: 500_000, lineKind: 'return' },
        { id: 'exchange-line', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 800_000, total: 800_000, lineKind: 'exchange' }
      ],
      receivedAmount: 400_000,
      paidAmount: 300_000,
      changeAmount: 100_000,
      allocationMode: undefined,
      debtOffsetAmount: undefined,
      refundAmount: undefined
    });
    render(<ResetHarness initialDocument={exchange} />);
    const itemsBefore = state().items;
    fireEvent.change(screen.getByLabelText('Khách trả thêm'), { target: { value: '0' } });

    expect(state()).toMatchObject({ receivedAmount: 0, paidAmount: 0, changeAmount: 0, items: itemsBefore });
    expect(totals()).toMatchObject({ extraPaidAmount: 0, extraDebtAmount: 300_000, changeAmount: 0 });
  });

  it('keeps guest settlement semantics and only clears temporary money fields', () => {
    const guest = { id: 'KH_MOI', code: 'KH_MOI', name: 'Khách lẻ', debt: 0, credit: 0 };
    render(<ResetHarness initialDocument={sale({ customer: guest })} />);
    fireEvent.change(screen.getByLabelText('Khách đưa'), { target: { value: '0' } });
    expect(state()).toMatchObject({ customer: guest, receivedAmount: 0, paidAmount: 0, changeAmount: 0 });
    expect(totals()).toMatchObject({ grossExcess: 0, retainedExcess: 0, debtReduction: 0, creditDeposit: 0 });
  });

  it('disables payment input when read-only and ensures quick action buttons are removed', () => {
    render(<ResetHarness initialDocument={sale()} isReadOnly />);
    expect(screen.getByLabelText('Khách đưa')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đúng giá' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nợ 100%' })).not.toBeInTheDocument();
  });

  it('cannot double-confirm while confirmation is in flight', async () => {
    const user = userEvent.setup();
    let finish;
    const onComplete = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<ResetHarness initialDocument={sale()} onComplete={onComplete} />);
    await user.click(screen.getByRole('button', { name: 'THANH TOÁN' }));
    expect(screen.getByRole('button', { name: 'ĐANG XỬ LÝ' })).toBeDisabled();
    expect(state()).toMatchObject({ receivedAmount: 1_300_000, changeAmount: 300_000 });
    await act(async () => finish());
  });

  it('confirms quick action buttons (Đúng giá, Ghi nợ 100%, Xóa) are removed from payment section', () => {
    render(<ResetHarness initialDocument={sale()} />);
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đúng giá' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nợ 100%' })).not.toBeInTheDocument();
  });

  it('confirm after setting zero payment receives the current zero-payment settlement exactly once', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<ResetHarness initialDocument={sale()} onComplete={onComplete} />);
    fireEvent.change(screen.getByLabelText('Khách đưa'), { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: 'THANH TOÁN' }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toMatchObject({ receivedAmount: 0, paidAmount: 0, changeAmount: 0 });
  });

  it('TEMP DB reload preserves only the reset draft values and creates no financial or inventory movement', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-payment-reset-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'banhang.sqlite');
    const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const storedCustomer = store.createCustomer({ code: 'KH-RESET-DB', name: 'Khách Reset DB', debt: 200_000, credit: 75_000 });
    const product = store.createProduct({ code: 'SP-RESET', name: 'Hàng Reset', unit: 'Cái', basePrice: 1_000_000, stockOnHand: 10 });
    const draft = store.createDocument({
      kind: 'sales', customer: storedCustomer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 1_000_000, total: 1_000_000 }],
      receivedAmount: 1_300_000, paidAmount: 1_000_000, changeAmount: 300_000,
      useCredit: true, creditUsed: 75_000
    });
    const ledgerBefore = store.getCustomerDebtLedger(storedCustomer.id).length;
    const cashbookBefore = store.getCashbookEntries().length;
    const movementsBefore = store.getInventoryMovements().length;
    const customerBefore = store.getCustomerById(storedCustomer.id);

    store.updateDocument(draft.id, { receivedAmount: 0, paidAmount: 0, changeAmount: 0 });

    expect(store.getCustomerDebtLedger(storedCustomer.id)).toHaveLength(ledgerBefore);
    expect(store.getCashbookEntries()).toHaveLength(cashbookBefore);
    expect(store.getInventoryMovements()).toHaveLength(movementsBefore);
    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const reloadedDraft = reloaded.getById(draft.id);
    expect(reloadedDraft).toMatchObject({
      receivedAmount: 0, paidAmount: 0, changeAmount: 0,
      useCredit: true, creditUsed: 75_000
    });
    expect(reloadedDraft.items.map(({ productId, quantity, price, total }) => ({ productId, quantity, price, total })))
      .toEqual(draft.items.map(({ productId, quantity, price, total }) => ({ productId, quantity, price, total })));
    expect(reloaded.getCustomerById(storedCustomer.id)).toMatchObject({
      debt: customerBefore.debt,
      credit: customerBefore.credit
    });
    expect(reloaded.getCustomerDebtLedger(storedCustomer.id)).toHaveLength(ledgerBefore);
    expect(reloaded.getCashbookEntries()).toHaveLength(cashbookBefore);
    expect(reloaded.getInventoryMovements()).toHaveLength(movementsBefore);
  });
});
