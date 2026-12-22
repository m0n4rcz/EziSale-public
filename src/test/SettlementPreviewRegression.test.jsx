import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PaymentSidebar, getSettlementPreviewRows } from '../components/sales/PaymentSidebar';
import {
  calculateDocumentTotals,
  setDocumentChangeAmount,
  setDocumentCreditUsed,
  setPaidAmount
} from '../lib/pos';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function sale(overrides = {}) {
  return {
    id: 'preview-sale',
    kind: 'sales',
    status: 'draft',
    customer: { id: 'customer-1', code: 'KH1', name: 'Khách hàng', debt: 0, credit: 0 },
    items: [{ id: 'line-1', name: 'Hàng', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000 }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 1_000_000,
    paidAmount: 1_000_000,
    changeAmount: 0,
    ...overrides
  };
}

function returned(overrides = {}) {
  return {
    id: 'preview-return',
    kind: 'return',
    status: 'draft',
    customer: { id: 'customer-return', code: 'KHR', name: 'Khách trả', debt: 300_000, credit: 0 },
    items: [{ id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000, lineKind: 'return' }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 0,
    paidAmount: 0,
    allocationMode: 'refund',
    debtOffsetAmount: 0,
    refundAmount: 1_000_000,
    changeAmount: 0,
    ...overrides
  };
}

function PreviewHarness({ initialDocument }) {
  const [document, setDocument] = useState(initialDocument);
  const totals = calculateDocumentTotals(document);
  return (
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
      onPaidAmountChange={(value) => setDocument((current) => setPaidAmount(current, value))}
      onChangeAmountChange={(value) => setDocument((current) => setDocumentChangeAmount(current, value))}
      onCreditUsedChange={(value) => setDocument((current) => setDocumentCreditUsed(current, value))}
    />
  );
}

function previewValue(label) {
  return screen.getByTestId(`settlement-preview-${label}`).textContent;
}

describe('QOL-002 — settlement preview before confirm', () => {
  it('sale full payment shows the exact current totals immediately before confirm', () => {
    render(<PreviewHarness initialDocument={sale()} />);
    const preview = screen.getByTestId('settlement-preview');
    expect(previewValue('Tiền hàng')).toBe('1.000.000');
    expect(previewValue('Khách đưa')).toBe('1.000.000');
    expect(previewValue('Tiền thối')).toBe('0');
    expect(within(preview).queryByText('Còn nợ')).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'THANH TOÁN' });
    expect(preview.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sale partial payment shows remaining debt from settlement totals', () => {
    render(<PreviewHarness initialDocument={sale({ receivedAmount: 700_000, paidAmount: 700_000 })} />);
    expect(previewValue('Khách đưa')).toBe('700.000');
    expect(previewValue('Còn nợ')).toBe('300.000');
  });

  it('sale overpayment updates preview when change input changes', async () => {
    const user = userEvent.setup();
    render(<PreviewHarness initialDocument={sale({ receivedAmount: 1_300_000, paidAmount: 1_000_000 })} />);
    expect(previewValue('Tiền thối')).toBe('0');
    expect(previewValue('Nạp credit')).toBe('300.000');
    await user.click(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(previewValue('Tiền thối')).toBe('300.000');
    expect(screen.queryByTestId('settlement-preview-Nạp credit')).not.toBeInTheDocument();
  });

  it('credit settlement displays credit and amount due supplied by calculateDocumentTotals', () => {
    const document = sale({
      customer: { id: 'customer-credit', code: 'KHC', name: 'Khách credit', debt: 0, credit: 250_000 },
      creditUsed: 250_000,
      receivedAmount: 500_000,
      paidAmount: 500_000
    });
    const totals = calculateDocumentTotals(document);
    render(<PreviewHarness initialDocument={document} />);
    expect(previewValue('Credit sử dụng')).toBe('250.000');
    expect(previewValue('Phải thu sau credit')).toBe('750.000');
    expect(previewValue('Còn nợ')).toBe('250.000');
    expect(getSettlementPreviewRows('sales', totals).map((row) => row.value)).toContain(totals.amountDueAfterCredit);
  });

  it('return refund shows only applicable refund settlement fields', () => {
    const totals = calculateDocumentTotals(returned());
    render(<PaymentSidebar mode="return" customer={returned().customer} totals={totals} allocationMode="refund" />);
    expect(previewValue('Giá trị trả hàng')).toBe('1.000.000');
    expect(previewValue('Hoàn tiền')).toBe('1.000.000');
    expect(previewValue('Tổng phải xử lý')).toBe('1.000.000');
    expect(screen.queryByTestId('settlement-preview-Cấn công nợ')).not.toBeInTheDocument();
  });

  it('return debt offset and split display exact allocation totals', () => {
    const offsetTotals = calculateDocumentTotals(returned({ allocationMode: 'debt_offset', debtOffsetAmount: 300_000, refundAmount: 700_000 }));
    const offsetRows = getSettlementPreviewRows('return', offsetTotals);
    expect(offsetRows).toContainEqual({ label: 'Cấn công nợ', value: 300_000, emphasis: 'positive' });
    expect(offsetRows).toContainEqual({ label: 'Hoàn tiền', value: 700_000, emphasis: 'positive' });

    const splitTotals = calculateDocumentTotals(returned({ allocationMode: 'split', debtOffsetAmount: 125_000, refundAmount: 875_000 }));
    render(<PaymentSidebar mode="return" customer={returned().customer} totals={splitTotals} allocationMode="split" debtOffsetAmount={125_000} refundAmount={875_000} />);
    expect(previewValue('Cấn công nợ')).toBe('125.000');
    expect(previewValue('Hoàn tiền')).toBe('875.000');
  });

  it('exchange shows signed difference, payment, change and debt effect without return-only fields', () => {
    const document = returned({
      items: [
        { id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 500_000, total: 500_000, lineKind: 'return' },
        { id: 'exchange-line', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 800_000, total: 800_000, lineKind: 'exchange' }
      ],
      allocationMode: undefined,
      debtOffsetAmount: undefined,
      refundAmount: undefined,
      receivedAmount: 200_000,
      paidAmount: 200_000
    });
    const totals = calculateDocumentTotals(document);
    render(<PaymentSidebar mode="return" customer={document.customer} totals={totals} />);
    expect(previewValue('Chênh lệch')).toBe('-300.000');
    expect(previewValue('Khách thanh toán')).toBe('200.000');
    expect(previewValue('Ghi nợ thêm')).toBe('100.000');
    expect(screen.queryByTestId('settlement-preview-Hoàn tiền')).not.toBeInTheDocument();
  });

  it('decimal quantity affects merchandise value normally but does not alter money settlement rules', () => {
    const totals = calculateDocumentTotals(sale({
      items: [{ id: 'decimal-line', name: 'Hàng lẻ', unit: 'm²', quantity: 0.72, price: 1_000_000, total: 720_000 }],
      receivedAmount: 720_000,
      paidAmount: 720_000
    }));
    expect(totals.totalQuantity).toBe(0.72);
    expect(getSettlementPreviewRows('sales', totals)).toContainEqual({ label: 'Tiền hàng', value: 720_000 });
  });

  it('invalid and rapidly changing received input is clamped and preview never becomes stale', async () => {
    const user = userEvent.setup();
    render(<PreviewHarness initialDocument={sale()} />);
    const received = screen.getByLabelText('Khách đưa');
    await user.clear(received);
    await user.type(received, 'abc');
    expect(previewValue('Khách đưa')).toBe('0');
    expect(previewValue('Còn nợ')).toBe('1.000.000');
    await user.clear(received);
    await user.type(received, '400000');
    await user.clear(received);
    await user.type(received, '850000');
    expect(previewValue('Khách đưa')).toBe('850.000');
    expect(previewValue('Còn nợ')).toBe('150.000');
  });

  it('TEMP DB preview is side-effect free; double confirm creates exactly one matching transaction', async () => {
    const user = userEvent.setup();
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-settlement-preview-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'banhang.sqlite');
    const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const customer = store.createCustomer({ code: 'KH-PREVIEW', name: 'Khách Preview' });
    const product = store.createProduct({ code: 'SP-PREVIEW', name: 'Hàng Preview', unit: 'Cái', basePrice: 1_000_000, stockOnHand: 10 });
    const draft = store.createDocument({
      kind: 'sales', customer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 1_000_000, total: 1_000_000 }],
      receivedAmount: 1_300_000,
      paidAmount: 1_000_000,
      changeAmount: 300_000
    });
    const previewTotals = calculateDocumentTotals(draft);
    const ledgerBefore = store.getCustomerDebtLedger(customer.id).length;
    const cashbookBefore = store.getCashbookEntries().length;
    const movementsBefore = store.getInventoryMovements().length;
    let completed;
    let confirmCalls = 0;
    render(
      <PaymentSidebar
        mode="sales"
        customer={draft.customer}
        totals={previewTotals}
        onComplete={async () => {
          confirmCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 20));
          completed = store.completeDocument(draft.id);
        }}
      />
    );
    expect(store.getCustomerDebtLedger(customer.id)).toHaveLength(ledgerBefore);
    expect(store.getCashbookEntries()).toHaveLength(cashbookBefore);
    expect(store.getInventoryMovements()).toHaveLength(movementsBefore);

    await user.dblClick(screen.getByRole('button', { name: 'THANH TOÁN' }));
    await waitFor(() => expect(completed).toBeDefined());
    expect(confirmCalls).toBe(1);
    expect(completed).toMatchObject({
      amountDueAfterCredit: previewTotals.amountDueAfterCredit,
      receivedAmount: previewTotals.receivedAmount,
      paidAmount: previewTotals.paidAmount,
      grossExcess: previewTotals.grossExcess,
      changeAmount: previewTotals.changeAmount,
      retainedExcess: previewTotals.retainedExcess,
      debtReduction: previewTotals.debtReduction,
      creditDeposit: previewTotals.creditDeposit
    });
    const cashbookAfterConfirm = store.getCashbookEntries().length;
    const movementsAfterConfirm = store.getInventoryMovements().length;
    expect(store.getCashbookEntries()).toHaveLength(cashbookAfterConfirm);
    expect(store.getInventoryMovements()).toHaveLength(movementsAfterConfirm);

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getById(completed.id).changeAmount).toBe(previewTotals.changeAmount);
    expect(reloaded.getCashbookEntries()).toHaveLength(cashbookAfterConfirm);
  });
});
