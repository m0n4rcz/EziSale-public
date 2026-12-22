import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentSidebar } from '../components/sales/PaymentSidebar';
import { selectedCustomer } from '../data/salesMock';

test('allows editing payment inputs on the sales sidebar', async () => {
  const user = userEvent.setup();
  const onDiscountChange = vi.fn();
  const onPaidAmountChange = vi.fn();
  const onPaymentMethodChange = vi.fn();

  render(
    <PaymentSidebar
      mode="sales"
      customer={selectedCustomer}
      customers={[selectedCustomer]}
      totals={{
        lineCount: 1,
        totalQuantity: 2,
        grossTotal: 300000,
        discountTotal: 0,
        feeTotal: 0,
        netTotal: 300000,
        paidAmount: 0,
        remainingAmount: 300000
      }}
      paymentMethod="cash"
      onDiscountChange={onDiscountChange}
      onPaidAmountChange={onPaidAmountChange}
      onPaymentMethodChange={onPaymentMethodChange}
    />
  );

  await user.clear(screen.getByLabelText(/giảm giá/i));
  await user.type(screen.getByLabelText(/giảm giá/i), '50000');

  await user.clear(screen.getByLabelText(/khách đưa/i));
  await user.type(screen.getByLabelText(/khách đưa/i), '180000');

  await user.selectOptions(screen.getByLabelText(/phương thức thanh toán/i), 'bank');

  expect(onDiscountChange).toHaveBeenLastCalledWith(50000);
  expect(onPaidAmountChange).toHaveBeenLastCalledWith(180000);
  expect(onPaymentMethodChange).toHaveBeenLastCalledWith('bank');
});

test('allows editing return fee and paid amount on the return sidebar', async () => {
  const user = userEvent.setup();
  const onDiscountChange = vi.fn();
  const onFeeChange = vi.fn();
  const onPaidAmountChange = vi.fn();
  const onPaymentMethodChange = vi.fn();

  render(
    <PaymentSidebar
      mode="return"
      customer={selectedCustomer}
      totals={{
        lineCount: 1,
        totalQuantity: 1,
        grossTotal: 200000,
        discountTotal: 0,
        feeTotal: 0,
        netTotal: 200000,
        paidAmount: 0,
        remainingAmount: 200000
      }}
      paymentMethod="cash"
      onDiscountChange={onDiscountChange}
      onFeeChange={onFeeChange}
      onPaidAmountChange={onPaidAmountChange}
      onPaymentMethodChange={onPaymentMethodChange}
    />
  );

  await user.clear(screen.getByLabelText(/giảm giá/i));
  await user.type(screen.getByLabelText(/giảm giá/i), '25000');

  await user.clear(screen.getByLabelText(/phí trả hàng/i));
  await user.type(screen.getByLabelText(/phí trả hàng/i), '10000');

  await user.clear(screen.getByLabelText(/khách trả thêm/i));
  await user.type(screen.getByLabelText(/khách trả thêm/i), '120000');

  await user.selectOptions(screen.getByLabelText(/phương thức thanh toán/i), 'bank');

  expect(onDiscountChange).toHaveBeenLastCalledWith(25000);
  expect(onFeeChange).toHaveBeenLastCalledWith(10000);
  expect(onPaidAmountChange).toHaveBeenLastCalledWith(120000);
  expect(onPaymentMethodChange).toHaveBeenLastCalledWith('bank');
});

test('shows return cash refund after customer debt offset', () => {
  render(
    <PaymentSidebar
      mode="return"
      customer={{
        ...selectedCustomer,
        debt: 150000
      }}
      totals={{
        lineCount: 1,
        totalQuantity: 1,
        grossTotal: 200000,
        returnValue: 200000,
        exchangeValue: 0,
        discountTotal: 0,
        feeTotal: 0,
        netTotal: 200000,
        paidAmount: 0,
        remainingAmount: 200000,
        returnBalance: 200000
      }}
      allocationMode="split"
      debtOffsetAmount={150000}
      refundAmount={50000}
      paymentMethod="cash"
    />
  );

  expect(screen.getByText('150.000')).toBeInTheDocument();
  expect(screen.getAllByText('50.000')).toHaveLength(2);
});

test('calls direct print handler from the sidebar without using a print link', async () => {
  const user = userEvent.setup();
  const onPrint = vi.fn().mockResolvedValue(undefined);

  render(
    <PaymentSidebar
      mode="sales"
      customer={selectedCustomer}
      customers={[selectedCustomer]}
      totals={{
        lineCount: 1,
        totalQuantity: 1,
        grossTotal: 100000,
        discountTotal: 0,
        feeTotal: 0,
        netTotal: 100000,
        paidAmount: 0,
        remainingAmount: 100000
      }}
      paymentMethod="cash"
      onPrint={onPrint}
    />
  );

  await user.click(screen.getByRole('button', { name: /^IN$/i }));

  expect(onPrint).toHaveBeenCalledTimes(1);
  expect(await screen.findByText(/Đã tải file in/i)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /^IN$/i })).not.toBeInTheDocument();
});
