import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';

test('opens purchase orders page from mua hàng menu and then opens purchase entry page', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole('button', { name: /mở menu/i }));
  await user.click(await screen.findByRole('button', { name: /nhà cung cấp/i }));

  const inboundSubtab = await screen.findByRole('button', { name: /đơn nhập hàng/i });
  await user.click(inboundSubtab);

  expect(await screen.findByRole('heading', { name: /nhập hàng/i })).toBeInTheDocument();
  expect(await screen.findByPlaceholderText(/theo mã phiếu nhập/i)).toBeInTheDocument();

  await user.click(await screen.findByRole('button', { name: /\+ nhập hàng/i }));

  expect(await screen.findByRole('heading', { name: /nhập hàng/i })).toBeInTheDocument();
  expect(await screen.findByPlaceholderText(/tìm hàng hóa theo mã hoặc tên/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /chevron-right/i })).not.toBeInTheDocument();
});
