import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { calculateDocumentTotals, setDocumentChangeAmount } from '../lib/pos';
import { PosDocumentsStore } from '../server/store/posDocuments.js';

const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function salesDocument(overrides = {}) {
  return {
    id: 'qol-change-all',
    kind: 'sales',
    status: 'draft',
    customer: { id: 'customer-1', code: 'KH001', name: 'Khách hàng', debt: 0, credit: 0 },
    items: [{ id: 'line-1', name: 'Hàng hóa', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000 }],
    discount: 0,
    fee: 0,
    paymentMethod: 'cash',
    receivedAmount: 1_000_000,
    paidAmount: 1_000_000,
    changeAmount: 0,
    ...overrides
  };
}

function SidebarHarness({ initialDocument, onChangeRequested = vi.fn(), onComplete = vi.fn() }) {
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
        onChangeAmountChange={(value) => {
          onChangeRequested(value);
          setDocument((current) => setDocumentChangeAmount(current, value));
        }}
        onComplete={onComplete}
      />
      <output data-testid="settlement-state">
        {JSON.stringify({
          changeAmount: totals.changeAmount,
          grossExcess: totals.grossExcess,
          retainedExcess: totals.retainedExcess,
          debtReduction: totals.debtReduction,
          creditDeposit: totals.creditDeposit
        })}
      </output>
    </>
  );
}

function readSettlement() {
  return JSON.parse(screen.getByTestId('settlement-state').textContent);
}

describe('QOL-001 — Thối tất cả', () => {
  it('full payment has no change shortcut because maximum change is zero', () => {
    render(<SidebarHarness initialDocument={salesDocument()} />);
    expect(screen.queryByRole('button', { name: /Thối (hết|tất cả)/i })).not.toBeInTheDocument();
    expect(readSettlement()).toMatchObject({ grossExcess: 0, changeAmount: 0 });
  });

  it('click fills the current settlement grossExcess exactly', async () => {
    const user = userEvent.setup();
    render(<SidebarHarness initialDocument={salesDocument({ receivedAmount: 1_300_000, paidAmount: 1_000_000 })} />);
    await user.click(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(screen.getByTestId('change-amount-input')).toHaveValue('300.000');
    expect(readSettlement()).toMatchObject({ grossExcess: 300_000, changeAmount: 300_000, retainedExcess: 0 });
  });

  it('never exceeds either grossExcess or the amount received', async () => {
    const user = userEvent.setup();
    render(<SidebarHarness initialDocument={salesDocument({ receivedAmount: 1_050_000, paidAmount: 1_000_000 })} />);
    await user.click(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(readSettlement().changeAmount).toBe(50_000);
    expect(readSettlement().changeAmount).toBeLessThanOrEqual(1_050_000);
  });

  it('uses existing debt settlement semantics without creating another action', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<SidebarHarness
      initialDocument={salesDocument({
        customer: { id: 'customer-debt', code: 'KH-DEBT', name: 'Khách nợ', debt: 200_000, credit: 0 },
        receivedAmount: 1_300_000,
        paidAmount: 1_000_000
      })}
      onComplete={onComplete}
    />);
    expect(readSettlement()).toMatchObject({ grossExcess: 300_000, debtReduction: 200_000, creditDeposit: 100_000 });
    await user.click(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(readSettlement()).toMatchObject({ changeAmount: 300_000, debtReduction: 0, creditDeposit: 0 });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('respects credit-adjusted amount due', async () => {
    const user = userEvent.setup();
    render(<SidebarHarness initialDocument={salesDocument({
      customer: { id: 'customer-credit', code: 'KH-CREDIT', name: 'Khách credit', debt: 0, credit: 200_000 },
      creditUsed: 200_000,
      receivedAmount: 1_000_000,
      paidAmount: 800_000
    })} />);
    expect(readSettlement().grossExcess).toBe(200_000);
    await user.click(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(readSettlement().changeAmount).toBe(200_000);
  });

  it('guest/KH_MOI remains automatically fully changed and the shortcut is disabled', () => {
    render(<SidebarHarness initialDocument={salesDocument({
      customer: { id: 'KH_MOI', code: 'KH_MOI', name: 'Khách lẻ', debt: 0, credit: 500_000 },
      receivedAmount: 1_300_000,
      paidAmount: 1_000_000,
      changeAmount: undefined
    })} />);
    expect(readSettlement()).toMatchObject({ grossExcess: 300_000, changeAmount: 300_000, retainedExcess: 0 });
    expect(screen.getByRole('button', { name: /Thối (hết|tất cả)/i })).toBeDisabled();
  });

  it('return/exchange payment UI does not expose the sales-only shortcut', () => {
    const returnDocument = {
      ...salesDocument(),
      kind: 'return',
      items: [
        { id: 'return-line', name: 'Hàng trả', unit: 'Cái', quantity: 1, price: 1_000_000, total: 1_000_000, lineKind: 'return' },
        { id: 'exchange-line', name: 'Hàng đổi', unit: 'Cái', quantity: 1, price: 800_000, total: 800_000, lineKind: 'exchange' }
      ],
      receivedAmount: 0,
      paidAmount: 0
    };
    render(<SidebarHarness initialDocument={returnDocument} />);
    expect(screen.queryByRole('button', { name: /Thối (hết|tất cả)/i })).not.toBeInTheDocument();
  });

  it('double click only changes draft UI state once and never completes a transaction', async () => {
    const user = userEvent.setup();
    const onChangeRequested = vi.fn();
    const onComplete = vi.fn();
    render(<SidebarHarness
      initialDocument={salesDocument({ receivedAmount: 1_300_000, paidAmount: 1_000_000 })}
      onChangeRequested={onChangeRequested}
      onComplete={onComplete}
    />);
    await user.dblClick(screen.getByRole('button', { name: /Thối (hết|tất cả)/i }));
    expect(onChangeRequested).toHaveBeenCalledTimes(1);
    expect(onChangeRequested).toHaveBeenCalledWith(300_000);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('TEMP DB draft save/reload persists only change state and creates no ledger/cashbook entry', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ezisale-qol-change-all-'));
    tempDirs.push(dir);
    const runtimeFilePath = join(dir, 'banhang.sqlite');
    const store = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    const customer = store.createCustomer({ code: 'KH-QOL', name: 'Khách QOL' });
    const product = store.createProduct({ code: 'SP-QOL', name: 'Hàng QOL', unit: 'Cái', basePrice: 1_000_000, stockOnHand: 10 });
    const draft = store.createDocument({
      kind: 'sales', customer,
      items: [{ productId: product.id, code: product.code, name: product.name, unit: product.unit, quantity: 1, price: 1_000_000, total: 1_000_000 }],
      receivedAmount: 1_300_000,
      paidAmount: 1_000_000,
      changeAmount: 0
    });
    const maximumChange = calculateDocumentTotals(draft).grossExcess;
    const changedDraft = setDocumentChangeAmount(draft, maximumChange);
    const ledgerBefore = store.getCustomerDebtLedger(customer.id).length;
    const cashbookBefore = store.getCashbookEntries().length;
    store.updateDocument(draft.id, { changeAmount: changedDraft.changeAmount });
    expect(store.getCustomerDebtLedger(customer.id)).toHaveLength(ledgerBefore);
    expect(store.getCashbookEntries()).toHaveLength(cashbookBefore);

    const reloaded = new PosDocumentsStore({ runtimeFilePath, seedDocuments: [] });
    expect(reloaded.getById(draft.id).changeAmount).toBe(300_000);
    expect(reloaded.getCustomerDebtLedger(customer.id)).toHaveLength(ledgerBefore);
    expect(reloaded.getCashbookEntries()).toHaveLength(cashbookBefore);
  });
});
