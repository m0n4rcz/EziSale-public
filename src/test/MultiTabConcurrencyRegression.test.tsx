import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';
import { LoginPage } from '../pages/LoginPage';
import * as api from '../lib/api';

describe('Multi-Tab Concurrency & Tab Guard Removal Regression Suite', () => {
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
    vi.spyOn(api, 'listProducts').mockResolvedValue([
      {
        id: 'p1',
        code: 'SP01',
        name: 'Sản phẩm Test 1',
        unit: 'Cái',
        basePrice: 100000,
        averageCost: 80000,
        category: 'Vật liệu',
        stockOnHand: 50
      }
    ]);
    vi.spyOn(api, 'listCustomers').mockResolvedValue([]);
    vi.spyOn(api, 'listReturnInvoices').mockResolvedValue([]);
    vi.spyOn(api, 'listSuppliers').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseDocuments').mockResolvedValue([]);
    vi.spyOn(api, 'listPurchaseReturns').mockResolvedValue([]);
    vi.spyOn(api, 'listBusinessOrders').mockResolvedValue([]);
    vi.spyOn(api, 'listPosDocumentDetails').mockResolvedValue([]);
  });

  // =========================================================================
  // TEST 1: Multiple Tabs can open and run App simultaneously without blocking
  // =========================================================================
  it('1. Multiple tabs concurrently render App without any "tab khác" blocking screen', async () => {
    // Setup authenticated session
    localStorage.setItem('pos_auth_token', 'valid_test_token_123');
    localStorage.setItem('pos_store_code', 'CS01');
    localStorage.setItem('pos_auth_user', JSON.stringify({
      id: 'cs01-admin',
      username: 'admin_cs01',
      name: 'Quản trị viên',
      role: 'admin',
      storeCode: 'CS01'
    }));

    // Tab A mounts
    const containerA = document.createElement('div');
    document.body.appendChild(containerA);
    const { unmount: unmountA } = render(<App />, { container: containerA });

    // Tab B mounts simultaneously (simulating opening a second browser tab)
    const containerB = document.createElement('div');
    document.body.appendChild(containerB);
    const { unmount: unmountB } = render(<App />, { container: containerB });

    // Assert that BOTH tabs are active and running
    expect(screen.queryAllByTestId('duplicate-instance-screen')).toHaveLength(0);
    expect(screen.queryByText(/EziSale đang được mở ở tab khác/i)).toBeNull();
    expect(screen.queryByText(/Chuyển về tab đang mở/i)).toBeNull();
    expect(screen.queryByText(/Đang kiểm tra phiên làm việc.../i)).toBeNull();

    // Both tabs render the sales shell
    const salesShells = document.querySelectorAll('.sales-shell');
    expect(salesShells.length).toBeGreaterThanOrEqual(2);

    unmountA();
    unmountB();
    containerA.remove();
    containerB.remove();
  });

  // =========================================================================
  // TEST 2: Multiple Tabs can both view and interact with login screen
  // =========================================================================
  it('2. Multiple tabs can independently render LoginPage and log in without conflict', async () => {
    localStorage.clear();

    // Tab A LoginPage
    const containerA = document.createElement('div');
    document.body.appendChild(containerA);
    const { unmount: unmountA } = render(<LoginPage />, { container: containerA });

    // Tab B LoginPage
    const containerB = document.createElement('div');
    document.body.appendChild(containerB);
    const { unmount: unmountB } = render(<LoginPage />, { container: containerB });

    // Both render login-page
    const loginPages = document.querySelectorAll('[data-testid="login-page"]');
    expect(loginPages.length).toBe(2);

    // Neither has duplicate-instance screen
    expect(screen.queryByText(/EziSale đang được mở ở tab khác/i)).toBeNull();
    expect(screen.queryByText(/Chuyển về tab đang mở/i)).toBeNull();

    unmountA();
    unmountB();
    containerA.remove();
    containerB.remove();
  });

  // =========================================================================
  // TEST 3: Cross-tab events/BroadcastChannel do NOT lock down any tab
  // =========================================================================
  it('3. BroadcastChannel or storage events do not trigger any lockout or redirection', async () => {
    localStorage.setItem('pos_auth_token', 'valid_test_token_123');
    localStorage.setItem('pos_store_code', 'CS01');

    render(<App />);

    // Simulate arbitrary storage or channel messages from another tab
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'ezisale_primary_instance_info',
      newValue: JSON.stringify({ instanceId: 'other_tab', startedAt: Date.now() })
    }));

    // The app must remain 100% active and unblocked
    expect(screen.queryByText(/EziSale đang được mở ở tab khác/i)).toBeNull();
    expect(screen.queryByText(/Chuyển về tab đang mở/i)).toBeNull();
    expect(screen.queryByTestId('duplicate-instance-screen')).toBeNull();
  });
});
