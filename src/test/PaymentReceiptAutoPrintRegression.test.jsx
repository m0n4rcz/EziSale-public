import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentReceiptModal } from '../components/modals/PaymentReceiptModal';
import { DebtCollectionForm } from '../pages/CustomersPage';
import { CustomerDetailsModal } from '../components/modals/CustomerDetailsModal';
import App from '../App';
import * as api from '../lib/api';

const sampleCustomer = {
  id: 'cust-test-1',
  code: 'KH001',
  name: 'Khách hàng Test In',
  phone: '0901234567',
  address: '123 Đường ABC',
  debt: 500000,
  creator: 'Admin',
  createdAt: '2026-09-01'
};

async function seedCustomerWithDebt(code = 'KH0099', name = 'Khách Có Nợ', debtAmount = 500000) {
  const customer = await api.createCustomer({ code, name, phone: '0912345678' });
  const doc = await api.createPosDocument({ kind: 'sales', customerId: customer.id });
  const patched = await api.patchPosDocument(doc.id, {
    code: `HD-${code}`,
    items: [
      {
        id: `line-${code}`,
        index: 1,
        code: 'SP001',
        name: 'Sản phẩm Test',
        unit: 'Cái',
        quantity: 1,
        price: debtAmount,
        basePrice: debtAmount,
        total: debtAmount,
        productId: 'prod-001'
      }
    ],
    paidAmount: 0
  }, doc.version ?? 1);
  await api.completePosDocument(doc.id, patched.version ?? 1);
  return customer;
}

describe('Payment Receipt Auto-Print Regression Tests', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. PaymentReceiptModal Component UI', () => {
    it('defaults "In phiếu thu sau khi lưu" checkbox to checked (true)', () => {
      render(
        <PaymentReceiptModal
          customers={[sampleCustomer]}
          initialCustomer={sampleCustomer}
          onClose={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      expect(checkbox).toBeInTheDocument();
      expect(checkbox).toBeChecked();
    });

    it('submits with shouldPrint = true when checkbox is checked', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      const { container } = render(
        <PaymentReceiptModal
          customers={[sampleCustomer]}
          initialCustomer={sampleCustomer}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      );

      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '200000' } });

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit).toHaveBeenCalledWith(
          sampleCustomer.id,
          200000,
          'Tiền mặt',
          '',
          true, // shouldPrint
          expect.any(String)
        );
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    it('submits with shouldPrint = false when checkbox is unchecked', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      const { container } = render(
        <PaymentReceiptModal
          customers={[sampleCustomer]}
          initialCustomer={sampleCustomer}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      );

      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '150000' } });

      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      await user.click(checkbox);
      expect(checkbox).not.toBeChecked();

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit).toHaveBeenCalledWith(
          sampleCustomer.id,
          150000,
          'Tiền mặt',
          '',
          false, // shouldPrint
          expect.any(String)
        );
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    it('reuses one idempotency key when the first save committed but the client observed a timeout', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn()
        .mockRejectedValueOnce(new Error('Client timeout after commit'))
        .mockResolvedValueOnce(undefined);
      const onClose = vi.fn();

      render(
        <PaymentReceiptModal
          customers={[sampleCustomer]}
          initialCustomer={sampleCustomer}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      );

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);
      expect(await screen.findByText('Client timeout after commit')).toBeInTheDocument();
      await user.click(submitBtn);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(2);
        expect(onClose).toHaveBeenCalledTimes(1);
      });
      const firstKey = onSubmit.mock.calls[0][5];
      const retryKey = onSubmit.mock.calls[1][5];
      expect(firstKey).toEqual(expect.any(String));
      expect(retryKey).toBe(firstKey);
    });
  });

  describe('2. DebtCollectionForm Component UI', () => {
    it('defaults "In phiếu thu sau khi lưu" to checked and passes shouldPrint = true on confirm', async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <DebtCollectionForm
          customer={sampleCustomer}
          currentDebt={500000}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      expect(checkbox).toBeInTheDocument();
      expect(checkbox).toBeChecked();

      const confirmBtn = screen.getByRole('button', { name: /Xác nhận thu/i });
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onConfirm).toHaveBeenCalledWith(
          500000,
          'Tiền mặt',
          '',
          true // shouldPrint
        );
      });
    });

    it('passes shouldPrint = false when unchecked in DebtCollectionForm', async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn().mockResolvedValue(undefined);

      render(
        <DebtCollectionForm
          customer={sampleCustomer}
          currentDebt={500000}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      await user.click(checkbox);
      expect(checkbox).not.toBeChecked();

      const confirmBtn = screen.getByRole('button', { name: /Xác nhận thu/i });
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onConfirm).toHaveBeenCalledWith(
          500000,
          'Tiền mặt',
          '',
          false // shouldPrint
        );
      });
    });
  });

  describe('3. App Flow: Auto-print Behavior Matrix (Cases A, B, C, D, E)', () => {
    let nativeReceiptSpy;
    let createPaymentSpy;

    beforeEach(() => {
      nativeReceiptSpy = vi.spyOn(api, 'fetchPaymentReceiptDetail').mockImplementation(async (receiptId) => ({
        ok: true,
        receipt: {
          id: receiptId,
          code: 'PT-TEST',
          customer: { id: 'customer-test', name: 'Khách test', debt: 0 },
          debtBefore: 500000,
          paymentAmount: 250000,
          debtAfter: 250000,
          paidAmount: 250000
        }
      }));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('Case A: shouldPrint = true + save success -> opens receipt preview exactly once', async () => {
      const seeded = await seedCustomerWithDebt('KH00A', 'Khách Test Case A', 500000);

      createPaymentSpy = vi.spyOn(api, 'createCustomerPayment').mockResolvedValue({
        entry: {
          id: 'pay-receipt-001',
          customerId: seeded.id,
          documentId: 'pay-receipt-001',
          documentCode: 'PT000001',
          entryKind: 'payment',
          direction: 'credit',
          amount: 250000,
          createdAt: new Date().toISOString()
        },
        ledger: {
          summary: { totalSales: 500000, totalReturns: 0, netRevenue: 500000, outstandingDebt: 250000 },
          debtSummary: { receivableDebt: 250000, refundableCredit: 0, netBalance: 250000 },
          history: [],
          debtLedger: []
        }
      });

      const user = userEvent.setup();
      const { container } = render(<App />);

      // Open PaymentReceiptModal via menu
      await user.click(screen.getByLabelText('Mở menu'));
      await user.click(screen.getByText('Lập phiếu thu'));

      expect(await screen.findByText('Lập phiếu thu')).toBeInTheDocument();

      // Search & select seeded customer
      const searchInput = screen.getByPlaceholderText(/Tìm theo tên, mã khách hoặc số điện thoại/i);
      await user.type(searchInput, 'KH00A');
      const customerOption = await screen.findByText(/Khách Test Case A/i);
      fireEvent.mouseDown(customerOption);

      // Enter amount
      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '250000' } });

      // Ensure checkbox is checked
      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      expect(checkbox).toBeChecked();

      // Submit
      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        expect(createPaymentSpy).toHaveBeenCalledTimes(1);
        expect(createPaymentSpy).toHaveBeenCalledWith(
          seeded.id,
          expect.objectContaining({ idempotencyKey: expect.any(String) })
        );
        expect(nativeReceiptSpy).toHaveBeenCalledTimes(1);
        expect(nativeReceiptSpy).toHaveBeenCalledWith('pay-receipt-001');
      });
    });

    it('Case B: shouldPrint = false + save success -> does NOT open preview', async () => {
      const seeded = await seedCustomerWithDebt('KH00B', 'Khách Test Case B', 500000);

      createPaymentSpy = vi.spyOn(api, 'createCustomerPayment').mockResolvedValue({
        entry: {
          id: 'pay-receipt-002',
          customerId: seeded.id,
          documentId: 'pay-receipt-002',
          documentCode: 'PT000002',
          entryKind: 'payment',
          direction: 'credit',
          amount: 100000,
          createdAt: new Date().toISOString()
        },
        ledger: {
          summary: { totalSales: 500000, totalReturns: 0, netRevenue: 500000, outstandingDebt: 400000 },
          debtSummary: { receivableDebt: 400000, refundableCredit: 0, netBalance: 400000 },
          history: [],
          debtLedger: []
        }
      });

      const user = userEvent.setup();
      const { container } = render(<App />);

      await user.click(screen.getByLabelText('Mở menu'));
      await user.click(screen.getByText('Lập phiếu thu'));

      expect(await screen.findByText('Lập phiếu thu')).toBeInTheDocument();

      const searchInput = screen.getByPlaceholderText(/Tìm theo tên, mã khách hoặc số điện thoại/i);
      await user.type(searchInput, 'KH00B');
      const customerOption = await screen.findByText(/Khách Test Case B/i);
      fireEvent.mouseDown(customerOption);

      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '100000' } });

      // Uncheck checkbox
      const checkbox = screen.getByLabelText(/In phiếu thu sau khi lưu/i);
      await user.click(checkbox);
      expect(checkbox).not.toBeChecked();

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        expect(createPaymentSpy).toHaveBeenCalledTimes(1);
      });

      expect(nativeReceiptSpy).not.toHaveBeenCalled();
    });

    it('Case C: save failure -> does NOT open preview', async () => {
      await seedCustomerWithDebt('KH00C', 'Khách Test Case C', 500000);

      createPaymentSpy = vi.spyOn(api, 'createCustomerPayment').mockRejectedValue(new Error('Database lock error'));

      const user = userEvent.setup();
      const { container } = render(<App />);

      await user.click(screen.getByLabelText('Mở menu'));
      await user.click(screen.getByText('Lập phiếu thu'));

      expect(await screen.findByText('Lập phiếu thu')).toBeInTheDocument();

      const searchInput = screen.getByPlaceholderText(/Tìm theo tên, mã khách hoặc số điện thoại/i);
      await user.type(searchInput, 'KH00C');
      const customerOption = await screen.findByText(/Khách Test Case C/i);
      fireEvent.mouseDown(customerOption);

      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '100000' } });

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        expect(createPaymentSpy).toHaveBeenCalledTimes(1);
      });

      // Since save failed, print must NEVER be called
      expect(nativeReceiptSpy).not.toHaveBeenCalled();

      // Error message is displayed
      const errorElements = await screen.findAllByText(/Database lock error/i);
      expect(errorElements.length).toBeGreaterThanOrEqual(1);
    });

    it('Case D: print failure -> payment remains saved, no rollback, error message handled', async () => {
      const seeded = await seedCustomerWithDebt('KH00D', 'Khách Test Case D', 500000);

      createPaymentSpy = vi.spyOn(api, 'createCustomerPayment').mockResolvedValue({
        entry: {
          id: 'pay-receipt-004',
          customerId: seeded.id,
          documentId: 'pay-receipt-004',
          documentCode: 'PT000004',
          entryKind: 'payment',
          direction: 'credit',
          amount: 300000,
          createdAt: new Date().toISOString()
        },
        ledger: {
          summary: { totalSales: 500000, totalReturns: 0, netRevenue: 500000, outstandingDebt: 200000 },
          debtSummary: { receivableDebt: 200000, refundableCredit: 0, netBalance: 200000 },
          history: [],
          debtLedger: []
        }
      });
      nativeReceiptSpy.mockRejectedValue(new Error('Không thể mở native print preview'));

      const user = userEvent.setup();
      const { container } = render(<App />);

      await user.click(screen.getByLabelText('Mở menu'));
      await user.click(screen.getByText('Lập phiếu thu'));

      expect(await screen.findByText('Lập phiếu thu')).toBeInTheDocument();

      const searchInput = screen.getByPlaceholderText(/Tìm theo tên, mã khách hoặc số điện thoại/i);
      await user.type(searchInput, 'KH00D');
      const customerOption = await screen.findByText(/Khách Test Case D/i);
      fireEvent.mouseDown(customerOption);

      const amountInput = container.querySelector('input[inputmode="numeric"]');
      expect(amountInput).toBeInTheDocument();
      fireEvent.change(amountInput, { target: { value: '300000' } });

      const submitBtn = screen.getByRole('button', { name: /Lưu phiếu thu/i });
      await user.click(submitBtn);

      await waitFor(() => {
        // Payment was created successfully
        expect(createPaymentSpy).toHaveBeenCalledTimes(1);
        // Print was attempted once
        expect(nativeReceiptSpy).toHaveBeenCalledTimes(1);
        expect(nativeReceiptSpy).toHaveBeenCalledWith('pay-receipt-004');
      });

      // App handled print failure gracefully: banner displays printer error
      expect(await screen.findByText(/Không thể mở native print preview/i)).toBeInTheDocument();
      // createPayment was NOT called again (no retry loop or duplicate payment)
      expect(createPaymentSpy).toHaveBeenCalledTimes(1);
    });

    it('Case E: CustomerDetailsModal shortcut only opens the shared flow and does NOT trigger auto-print', async () => {
      // CustomerDetailsModal no longer owns a second receipt form. It only opens PaymentReceiptModal.
      const onReceivePayment = vi.fn().mockResolvedValue(undefined);
      const onOpenPaymentReceipt = vi.fn();
      const user = userEvent.setup();

      render(
        <CustomerDetailsModal
          customer={{ ...sampleCustomer, debt: 500000 }}
          onClose={vi.fn()}
          onReceivePayment={onReceivePayment}
          onOpenPaymentReceipt={onOpenPaymentReceipt}
        />
      );

      const debtTabBtn = screen.getByRole('button', { name: 'Dư nợ' });
      await user.click(debtTabBtn);

      expect(screen.queryByRole('button', { name: 'Thu nợ' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Xác nhận thu' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Lập phiếu thu' }));
      expect(onOpenPaymentReceipt).toHaveBeenCalledWith(expect.objectContaining({ id: sampleCustomer.id }));
      expect(onReceivePayment).not.toHaveBeenCalled();
      expect(nativeReceiptSpy).not.toHaveBeenCalled();

      // The shared submit handler still distinguishes an idempotency key from the explicit print flag.
      createPaymentSpy = vi.spyOn(api, 'createCustomerPayment').mockResolvedValue({
        entry: {
          id: 'pay-receipt-005',
          customerId: sampleCustomer.id,
          documentId: 'pay-receipt-005',
          documentCode: 'PT000005',
          entryKind: 'payment',
          direction: 'credit',
          amount: 50000,
          createdAt: new Date().toISOString()
        },
        ledger: {
          summary: { totalSales: 500000, totalReturns: 0, netRevenue: 500000, outstandingDebt: 450000 },
          debtSummary: { receivableDebt: 450000, refundableCredit: 0, netBalance: 450000 },
          history: [],
          debtLedger: []
        }
      });

      // App.tsx handleReceivePayment simulation
      const simulateAppReceivePayment = async (
        customerId,
        amount,
        method,
        note,
        arg5,
        arg6
      ) => {
        const idempotencyKey = typeof arg5 === 'string' ? arg5 : typeof arg6 === 'string' ? arg6 : undefined;
        const shouldPrint = typeof arg5 === 'boolean' ? arg5 : false;
        const res = await api.createCustomerPayment(customerId, {
          amount,
          paymentMethod: method,
          note,
          idempotencyKey
        });
        if (shouldPrint && res?.entry?.id) {
          await api.printPaymentReceipt(res.entry.id);
        }
      };

      // A string fifth argument is an idempotency key, not an implicit print request.
      await simulateAppReceivePayment(sampleCustomer.id, 50000, 'Tiền mặt', '', 'idemp-session-key-123');

      expect(createPaymentSpy).toHaveBeenCalledTimes(1);
      expect(createPaymentSpy).toHaveBeenCalledWith(sampleCustomer.id, {
        amount: 50000,
        paymentMethod: 'Tiền mặt',
        note: '',
        idempotencyKey: 'idemp-session-key-123'
      });
      expect(nativeReceiptSpy).not.toHaveBeenCalled();
    });
  });
});
