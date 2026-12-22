import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { listPosDocumentDetails, listCustomers, listProducts } from '../lib/api';

describe('Phase 6Q — Remove Production Login Screen', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    expect(localStorage.getItem('pos_auth_token')).toBeNull();
    expect(localStorage.getItem('pos_auth_user')).toBeNull();
  });

  it('renders directly without pos_auth_token and without pos_auth_user in clean environment', async () => {
    render(<App />);

    // LoginPage should NOT be rendered
    expect(screen.queryByText('Đăng nhập hệ thống POS')).toBeNull();
    expect(screen.queryByLabelText(/Mã nhân viên/i)).toBeNull();
    expect(screen.queryByLabelText(/Mã PIN/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đăng nhập' })).toBeNull();

    // Main app should be rendered
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });
  });

  it('initializes the first POS sales tab immediately without auth gate', async () => {
    render(<App />);

    // Wait for the sales tab to be created and active
    const tab1 = await screen.findByText('Hóa đơn 1');
    expect(tab1).toBeInTheDocument();

    // Sales controls are accessible
    expect(screen.getByPlaceholderText(/Tìm hàng hóa/i)).toBeInTheDocument();
  });

  it('navigates to other pages without any login requirement or auth challenge', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText('Hóa đơn 1');

    // Click on menu to open admin navigation if available
    const menuButton = screen.queryByRole('button', { name: /quản lý|menu|hệ thống/i });
    if (menuButton) {
      await user.click(menuButton);
    }

    // Ensure no login dialog or redirect to login occurs
    expect(screen.queryByText('Đăng nhập hệ thống POS')).toBeNull();
  });

  it('executes API requests successfully without Authorization header or token', async () => {
    expect(localStorage.getItem('pos_auth_token')).toBeNull();

    const [docs, customers, products] = await Promise.all([
      listPosDocumentDetails(),
      listCustomers(),
      listProducts()
    ]);

    expect(Array.isArray(docs)).toBe(true);
    expect(Array.isArray(customers)).toBe(true);
    expect(Array.isArray(products)).toBe(true);
  });

  it('persists clean environment without re-injecting auth tokens into localStorage', async () => {
    render(<App />);

    await screen.findByText('Hóa đơn 1');

    // Verify localStorage remains clean of any auth keys
    expect(localStorage.getItem('pos_auth_token')).toBeNull();
    expect(localStorage.getItem('pos_auth_user')).toBeNull();
  });
});
