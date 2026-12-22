import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';

test('opens supplier inline details from the suppliers page row using the supplier block', async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(await screen.findByRole('button', { name: /mở menu/i }));
  await user.click(await screen.findByRole('button', { name: /nhà cung cấp/i }));

  expect(screen.queryByRole('button', { name: /n.*c.*n tr.*nh.*cung.*p/i })).not.toBeInTheDocument();

  await user.click((await screen.findAllByText('GRISTON'))[0]);

  expect((await screen.findAllByText('GRISTON')).length).toBeGreaterThan(1);
  expect(await screen.findByRole('button', { name: /n.*c.*n tr.*nh.*cung.*p/i })).toBeInTheDocument();
  expect((await screen.findAllByText(/ceramics/i)).length).toBeGreaterThan(0);
});
