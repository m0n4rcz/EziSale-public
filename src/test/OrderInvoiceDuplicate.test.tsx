import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { createPosDocument, patchPosDocument } from '../lib/api';

test('duplicates an inline invoice into a new POS sales tab', async () => {
  const doc = await createPosDocument({ kind: 'sales' });
  await patchPosDocument(doc.id, {
    code: 'HD_TAM_001',
    items: [
      {
        id: 'line-1',
        index: 1,
        code: 'SP001',
        name: 'Keo chà ron Weber 1kg',
        unit: 'bịch',
        quantity: 1,
        price: 50000,
        basePrice: 50000,
        total: 50000,
        productId: 'prod-keo'
      }
    ]
  });
  const user = userEvent.setup();
  render(<App />);

  expect(await screen.findByText('Hóa đơn 1')).toBeInTheDocument();
  await user.click(await screen.findByTestId('pos-quick-switcher-to-management'));
  await user.click(await screen.findByRole('button', { name: /^đơn hàng$/i }));
  await user.click(await screen.findByRole('button', { name: /hd_tam_001/i }));
  await user.click(screen.getByRole('button', { name: /sao chép/i }));

  expect(await screen.findByText(/hóa đơn 2/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/tìm hàng hóa/i)).toBeInTheDocument();
  expect(screen.getByText(/keo chà ron weber 1kg/i)).toBeInTheDocument();
});
