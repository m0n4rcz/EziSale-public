import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';

const customer = {
  id: 'customer-auto-print',
  code: 'KH-AUTO',
  name: 'Khách auto print',
  debt: 1_000_000,
  creator: 'Admin',
  createdAt: '2026-09-14'
};

function renderModal(onSubmit, onClose = vi.fn()) {
  const view = render(
    <PaymentReceiptModal customers={[customer]} initialCustomer={customer} onClose={onClose} onSubmit={onSubmit} />
  );
  fireEvent.change(view.container.querySelector('input[inputmode="numeric"]'), { target: { value: '400000' } });
  return { ...view, onClose };
}

describe('BUG B ReceiptAutoPrintPreviewRegression', () => {
  it('checkbox OFF saves without requesting print', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal(onSubmit);
    await userEvent.click(screen.getByLabelText(/In phiếu thu sau khi lưu/i));
    await userEvent.click(screen.getByRole('button', { name: /Lưu phiếu thu/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
      customer.id,
      400000,
      'Tiền mặt',
      '',
      false,
      expect.any(String)
    ));
  });

  it('checkbox ON carries one preview request flag and closes after success', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { onClose } = renderModal(onSubmit);
    await userEvent.click(screen.getByRole('button', { name: /Lưu phiếu thu/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(customer.id, 400000, 'Tiền mặt', '', true, expect.any(String));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('save failure does not close or retry the receipt', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('SAVE_FAILED'));
    const { onClose } = renderModal(onSubmit);
    await userEvent.click(screen.getByRole('button', { name: /Lưu phiếu thu/i }));
    expect(await screen.findByText('SAVE_FAILED')).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('double submit is guarded while the first save/print flow is pending', async () => {
    let release;
    const onSubmit = vi.fn(() => new Promise((resolve) => { release = resolve; }));
    renderModal(onSubmit);
    const form = document.getElementById('payment-receipt-form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.queryByText('Đang lưu...')).not.toBeInTheDocument());
  });

  it('App save callback routes the created receipt id through native print', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain('await printPaymentReceiptNative(paymentResult.entry.id);');
    expect(appSource).not.toContain('await printPaymentReceipt(paymentResult.entry.id);');
    expect(appSource).not.toContain('requestPaymentReceiptPreview');
  });
});
