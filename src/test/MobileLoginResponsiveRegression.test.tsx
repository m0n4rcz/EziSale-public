import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { LoginPage } from '../pages/LoginPage';
import App from '../App';
import * as api from '../lib/api';

describe('Mobile Login & Auth Lifecycle Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();

    // Default mock APIs for App
    vi.spyOn(api, 'listStaff').mockResolvedValue([
      { id: 's1', name: 'Quản trị viên', role: 'admin', active: true } as any
    ]);
    vi.spyOn(api, 'listWarehouses').mockResolvedValue([]);
    vi.spyOn(api, 'listInventoryChecks').mockResolvedValue([]);
    vi.spyOn(api, 'getDashboardReport').mockResolvedValue({ invoiceCount: 0, revenue: 0 } as any);
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({} as any);
    vi.spyOn(api, 'listCashbookEntries').mockResolvedValue([]);
    vi.spyOn(api, 'listProducts').mockResolvedValue([]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([]);
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // =========================================================================
  // TEST 1: Mobile Viewport Minimalist UI Display & Touch Responsiveness
  // =========================================================================
  it('1. Mobile Viewport (375x667): Renders polished minimalist login UI with 16px inputs and accessible touch button', async () => {
    // Set mobile viewport dimensions
    window.innerWidth = 375;
    window.innerHeight = 667;

    render(<LoginPage />);

    // Root container must be locked to 100% viewport (h-screen h-dvh max-h-screen overflow-hidden) without vertical scrollbars
    const loginContainer = screen.getByTestId('login-page');
    expect(loginContainer).toBeInTheDocument();
    expect(loginContainer.tagName).toBe('MAIN');
    expect(loginContainer.className).toContain('overflow-hidden');
    expect(loginContainer.className).toContain('h-screen');

    // Brand header: only EziSALE title, no slogans or descriptions
    expect(screen.getByText('EziSALE')).toBeInTheDocument();
    expect(screen.queryByText('Hệ thống Bán lẻ & Quản lý Đa cơ sở')).toBeNull();

    // Verify all clutter and decorative stats/cheat sheets are completely removed
    expect(screen.queryByText(/hóa đơn cũ/i)).toBeNull();
    expect(screen.queryByText(/Quản trị viên:/i)).toBeNull();
    expect(screen.queryByText('Dữ liệu SQLite đồng bộ tức thì')).toBeNull();

    // Username input: has text-base (16px) on mobile to prevent iOS Safari auto-zoom and is strictly empty
    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i) as HTMLInputElement;
    expect(usernameInput).toBeInTheDocument();
    expect(usernameInput.className).toContain('text-base');
    expect(usernameInput.value).toBe('');

    // Password input: has text-base on mobile
    const passwordInput = screen.getByPlaceholderText(/Nhập mật khẩu/i) as HTMLInputElement;
    expect(passwordInput).toBeInTheDocument();
    expect(passwordInput.type).toBe('password');
    expect(passwordInput.className).toContain('text-base');

    // Password show/hide toggle button
    const toggleButton = screen.getByRole('button', { name: /Hiện mật khẩu|Ẩn mật khẩu/i });
    expect(toggleButton).toBeInTheDocument();

    // Submit button: min-h-[48px] for accessible mobile touch target and named "Đăng nhập"
    const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });
    expect(submitBtn).toBeInTheDocument();
    expect(submitBtn.className).toContain('min-h-[48px]');
  });

  // =========================================================================
  // TEST 2: Multi-tenant seamless authentication resolution
  // =========================================================================
  it('2. Seamlessly authenticates users to their respective store without manual store selection', async () => {
    const loginSpy = vi.spyOn(api, 'login').mockResolvedValue({
      token: 'mock_token',
      user: { username: 'admin_cs02', role: 'admin' },
      store: { code: 'CS02', name: 'Chi nhánh Thủ Đức' }
    });

    render(<LoginPage />);

    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i);
    const passwordInput = screen.getByPlaceholderText(/Nhập mật khẩu/i);
    const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });

    // Enter CS02 credentials
    fireEvent.change(usernameInput, { target: { value: 'admin_cs02' } });
    fireEvent.change(passwordInput, { target: { value: '8686' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith('CS02', 'admin_cs02', '8686');
    });
  });

  // =========================================================================
  // TEST 3: Multi-tab concurrency & unauthenticated access without instance lock
  // =========================================================================
  it('3. Concurrently renders LoginPage across tabs without instance lock trap or blocking screen', async () => {
    localStorage.setItem('pos_auth_token', 'false');

    render(
      <LoginPage />
    );

    // LoginPage should mount immediately without any instance guard blocking or waiting spinner
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.queryByTestId('duplicate-instance-screen')).toBeNull();
    expect(screen.queryByText('Đang kiểm tra phiên làm việc...')).toBeNull();
    expect(screen.queryByText('EziSale đang được mở ở tab khác')).toBeNull();
  });

  // =========================================================================
  // TEST 4: Login Failure Handling
  // =========================================================================
  it('4. Failed login displays inline error message clearly on mobile', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new Error('Mật khẩu không chính xác cho tài khoản admin_cs01.')
    );

    render(<LoginPage />);

    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i) as HTMLInputElement;
    expect(usernameInput.value).toBe('');
    fireEvent.change(usernameInput, { target: { value: 'admin_cs01' } });

    const passwordInput = screen.getByPlaceholderText(/Nhập mật khẩu/i);
    fireEvent.change(passwordInput, { target: { value: '9999' } });

    const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText('Mật khẩu không chính xác cho tài khoản admin_cs01.')
      ).toBeInTheDocument();
    });

    // Form inputs remain accessible for retry
    expect(passwordInput).toBeInTheDocument();
    expect(submitBtn).not.toBeDisabled();
  });

  // =========================================================================
  // TEST 5: Login Success Flow
  // =========================================================================
  it('5. Successful login persists token and fires auth_change event', async () => {
    const authChangeSpy = vi.fn();
    window.addEventListener('auth_change', authChangeSpy);

    const loginSpy = vi.spyOn(api, 'login').mockImplementation(async (store, user, pin) => {
      localStorage.setItem('pos_store_code', store);
      localStorage.setItem('pos_auth_token', 'mock_jwt_token_123');
      localStorage.setItem('pos_auth_user', JSON.stringify({ username: user, role: 'admin' }));
      window.dispatchEvent(new Event('auth_change'));
      return {
        token: 'mock_jwt_token_123',
        user: { username: user, role: 'admin' },
        store: { code: store, name: 'Chi nhánh Trung tâm' }
      };
    });

    render(<LoginPage />);

    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i);
    const passwordInput = screen.getByPlaceholderText(/Nhập mật khẩu/i);
    fireEvent.change(usernameInput, { target: { value: 'admin_cs01' } });
    fireEvent.change(passwordInput, { target: { value: '6868' } });

    const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith('CS01', 'admin_cs01', '6868');
      expect(localStorage.getItem('pos_auth_token')).toBe('mock_jwt_token_123');
      expect(authChangeSpy).toHaveBeenCalled();
    });

    window.removeEventListener('auth_change', authChangeSpy);
  });

  // =========================================================================
  // TEST 6: Complete Auth Lifecycle: Login -> POS App -> Reload -> Logout -> Login
  // =========================================================================
  it('6. Full Lifecycle: Unauthenticated App shows LoginPage -> Login transitions to POS -> Logout returns to LoginPage', async () => {
    // 1. Unauthenticated state
    localStorage.setItem('pos_auth_token', 'false');

    const { unmount } = render(<App />);

    // Should display LoginPage
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.queryByText('Hóa đơn 1')).toBeNull();

    // 2. Perform Login
    act(() => {
      localStorage.setItem('pos_auth_token', 'token_cs01_admin');
      localStorage.setItem('pos_auth_user', JSON.stringify({ username: 'admin_cs01', role: 'admin' }));
      window.dispatchEvent(new Event('auth_change'));
    });

    // App transitions to POS interface
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('login-page')).toBeNull();

    // 3. Test Reload Persistence (simulate remounting App with token intact)
    unmount();
    const { unmount: unmountReloaded } = render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // 4. Test Logout
    act(() => {
      api.logout();
    });

    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });
    expect(screen.queryByText('Hóa đơn 1')).toBeNull();
    expect(localStorage.getItem('pos_auth_token')).toBeNull();

    unmountReloaded();
  });

  // =========================================================================
  // TEST 7: Security - Username is strictly empty upon load and reload
  // =========================================================================
  it('7. Security: Username is strictly empty upon initial load and reload, never pre-filling default credentials or localStorage', () => {
    // 1. Even if localStorage contains residual saved credentials or store codes
    localStorage.setItem('pos_saved_username', 'admin_cs01');
    localStorage.setItem('pos_store_code', 'CS01');

    const { unmount } = render(<LoginPage />);
    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i) as HTMLInputElement;
    expect(usernameInput.value).toBe('');

    // 2. Submitting empty form blocks login and displays required validation
    fireEvent.submit(usernameInput.closest('form')!);
    expect(screen.getByText('Vui lòng nhập tên đăng nhập.')).toBeInTheDocument();

    unmount();

    // 3. Test CS02 facility in localStorage - must still remain empty
    localStorage.setItem('pos_store_code', 'CS02');
    localStorage.setItem('pos_saved_username', 'admin_cs02');

    const { unmount: unmount2 } = render(<LoginPage />);
    const usernameInputCS02 = screen.getByPlaceholderText(/Nhập tên đăng nhập/i) as HTMLInputElement;
    expect(usernameInputCS02.value).toBe('');
    unmount2();
  });
});
