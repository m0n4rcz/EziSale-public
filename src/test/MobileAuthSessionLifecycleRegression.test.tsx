import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../App';
import { LoginPage } from '../pages/LoginPage';
import * as api from '../lib/api';
import { isTokenExpired, getValidAuthToken, clearAuthSession } from '../lib/api';
// @ts-expect-error JS module without declaration file
import { createPosApiHandler } from '../server/routes/posApi';

function createMockJwt(expiresInSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = btoa(JSON.stringify({ sub: 'admin', exp, role: 'admin', storeCode: 'CS01' }))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const signature = 'mock_signature';
  return `${header}.${payload}.${signature}`;
}

describe('Mobile Auth Session & Lifecycle Regression Suite (iOS Safari & Desktop)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();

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
  // 1. Token Validation & Expiry Unit Tests
  // =========================================================================
  it('1.1. isTokenExpired accurately recognizes unexpired and expired JWT tokens', () => {
    const validJwt = createMockJwt(3600); // Expires in 1 hour
    const expiredJwt = createMockJwt(-60); // Expired 1 minute ago

    expect(isTokenExpired(validJwt)).toBe(false);
    expect(isTokenExpired(expiredJwt)).toBe(true);
    expect(isTokenExpired('')).toBe(true);
    expect(isTokenExpired('false')).toBe(true);
    expect(isTokenExpired('null')).toBe(true);
    expect(isTokenExpired('undefined')).toBe(true);
  });

  it('1.2. getValidAuthToken clears expired token and returns null, protecting access', () => {
    const expiredJwt = createMockJwt(-100);
    localStorage.setItem('pos_auth_token', expiredJwt);
    sessionStorage.setItem('pos_session_state', JSON.stringify({ tabs: [{ id: '1' }] }));

    const token = getValidAuthToken();
    expect(token).toBeNull();
    // Verify proactive cleanup: expired token & cached session data removed
    expect(localStorage.getItem('pos_auth_token')).toBeNull();
    expect(sessionStorage.getItem('pos_session_state')).toBeNull();
  });

  // =========================================================================
  // 2. Expired Token on App Launch / Reload Blocks Protected Data
  // =========================================================================
  it('2. When loading App with expired token: blocks protected views and shows session expired on LoginPage', async () => {
    const expiredJwt = createMockJwt(-300);
    localStorage.setItem('pos_auth_token', expiredJwt);
    localStorage.setItem('pos_auth_user', JSON.stringify({ username: 'admin_cs01', role: 'admin' }));

    render(<App />);

    // Access to POS must be completely blocked
    expect(screen.queryByText('Hóa đơn 1')).toBeNull();
    expect(screen.getByTestId('login-page')).toBeInTheDocument();

    // Must inform the user why they are on LoginPage
    expect(screen.getByText('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.')).toBeInTheDocument();
  });

  // =========================================================================
  // 3. Re-login after session expiration displays NO false error message
  // =========================================================================
  it('3. Successful login after session expired does NOT show any false error notification inside the app', async () => {
    const expiredJwt = createMockJwt(-300);
    localStorage.setItem('pos_auth_token', expiredJwt);

    const validNewJwt = createMockJwt(3600);
    vi.spyOn(api, 'login').mockImplementation(async () => {
      localStorage.setItem('pos_store_code', 'CS01');
      localStorage.setItem('pos_auth_token', validNewJwt);
      localStorage.setItem('pos_auth_user', JSON.stringify({ username: 'admin_cs01', role: 'admin' }));
      window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'login_success' } }));
      return {
        token: validNewJwt,
        user: { id: 'admin', code: 'admin', username: 'admin_cs01', name: 'Quản trị viên', role: 'admin', storeCode: 'CS01' },
        store: { code: 'CS01', name: 'Chi nhánh Trung tâm' }
      };
    });

    render(<App />);

    // Initially on LoginPage with expired message
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.getByText('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.')).toBeInTheDocument();

    // User submits credentials
    const usernameInput = screen.getByPlaceholderText(/Nhập tên đăng nhập/i);
    const passwordInput = screen.getByPlaceholderText(/Nhập mật khẩu/i);
    const submitBtn = screen.getByRole('button', { name: /Đăng nhập/i });

    fireEvent.change(usernameInput, { target: { value: 'admin_cs01' } });
    fireEvent.change(passwordInput, { target: { value: 'demo_cs01_pass' } });
    fireEvent.click(submitBtn);

    // Transitions to POS
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('login-page')).toBeNull();

    // CRITICAL: Must NEVER display the false "Phiên làm việc không hợp lệ" or "hết hạn" banner inside the app!
    expect(screen.queryByText(/hết hạn/i)).toBeNull();
    expect(screen.queryByText(/Phiên làm việc không hợp lệ/i)).toBeNull();
    expect(screen.queryByText(/Phiên đăng nhập hết hạn/i)).toBeNull();
  });

  // =========================================================================
  // 4. Mid-session 401 Expiration wipes sensitive data and redirects
  // =========================================================================
  it('4. Mid-session 401 wipes sensitive session data and redirects to LoginPage with notification', async () => {
    const validJwt = createMockJwt(3600);
    localStorage.setItem('pos_auth_token', validJwt);
    localStorage.setItem('pos_auth_user', JSON.stringify({ username: 'admin_cs01', role: 'admin' }));
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [{ id: 'invoice-1', label: 'Hóa đơn 1', kind: 'sales' }]
    }));

    render(<App />);

    // Initially in POS
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });

    // Simulate mid-session 401 token expiration from an API call
    act(() => {
      clearAuthSession();
      window.dispatchEvent(new CustomEvent('auth_change', { detail: { reason: 'session_expired' } }));
    });

    // Immediately locks interface and shows LoginPage
    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });
    expect(screen.queryByText('Hóa đơn 1')).toBeNull();
    expect(screen.getByText('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.')).toBeInTheDocument();

    // Session storage must be sanitized
    expect(sessionStorage.getItem('pos_session_state')).toBeNull();
  });

  // =========================================================================
  // 5. Cashier bootstrap does not throw 403 or break on mobile POS
  // =========================================================================
  it('5. Cashier login on mobile boots POS safely without 403 errors', async () => {
    const cashierJwt = createMockJwt(3600);
    localStorage.setItem('pos_auth_token', cashierJwt);
    localStorage.setItem('pos_auth_user', JSON.stringify({ username: 'cashier_cs01', role: 'cashier' }));

    render(<App />);

    // Boots POS without errors
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 1')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Chỉ Quản trị viên/i)).toBeNull();
    expect(screen.queryByText(/hết hạn/i)).toBeNull();
  });

  // =========================================================================
  // 6. Backend API sets Cache-Control: no-store to prevent iOS Safari caching
  // =========================================================================
  it('6. Server API sets anti-cache headers for iOS Safari and mobile clients', async () => {
    const handler = createPosApiHandler();
    const req = {
      method: 'GET',
      url: '/api/health',
      headers: {}
    } as any;

    let headersSet: Record<string, string> = {};
    const res = {
      statusCode: 200,
      setHeader: (key: string, val: string) => {
        headersSet[key] = val;
      },
      end: vi.fn()
    } as any;

    await handler(req, res);

    expect(headersSet['Cache-Control']).toContain('no-store');
    expect(headersSet['Cache-Control']).toContain('no-cache');
    expect(headersSet['Pragma']).toBe('no-cache');
  });
});
