import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';

describe('Desktop vs Mobile Routing & View Conflict Regression', () => {
  beforeEach(() => {
    localStorage.clear();
    // In test mode, a non-JWT mock token (parts !== 3) is treated as non-expired
    localStorage.setItem('pos_auth_token', 'valid-test-token');
    localStorage.setItem(
      'pos_auth_user',
      JSON.stringify({
        id: 'u-1',
        username: 'admin',
        name: 'Quản lý cửa hàng',
        role: 'owner',
        storeCode: 'CS01'
      })
    );
    window.location.hash = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. On Desktop (innerWidth 1200), clicking Quản lý navigates to DashboardPage and NEVER to MobileSummaryPage', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });
    // Pre-populate last management page with 'summary' as if left by a mobile session
    localStorage.setItem('ezisale_last_management_page', 'summary');
    localStorage.setItem('ezisale_last_page', 'pos');

    render(<App />);

    // Chờ màn hình POS hiển thị
    const managementBtn = await screen.findByTestId('pos-quick-switcher-to-management');
    expect(managementBtn).toBeInTheDocument();

    // Click vào nút "Quản lý"
    fireEvent.click(managementBtn);

    // Phải hiển thị màn hình Dashboard / Tổng quan của Desktop, KHÔNG PHẢI MobileSummaryPage
    await waitFor(() => {
      // Sidebar desktop PosIosSidebar phải hiện diện
      expect(screen.getByTestId('pos-sidebar')).toBeInTheDocument();
      // Không được hiển thị tab của MobileSummaryPage
      expect(screen.queryByTestId('mobile-summary-tab-receipts')).not.toBeInTheDocument();
    });
  });

  it('2. On Desktop, URL hash #summary is strictly guarded and renders Desktop Dashboard, not MobileSummaryPage', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    window.location.hash = '#summary';

    render(<App />);

    await waitFor(() => {
      // Sidebar desktop hiện diện
      expect(screen.getByTestId('pos-sidebar')).toBeInTheDocument();
      // Không được hiển thị component của Mobile
      expect(screen.queryByTestId('mobile-summary-tab-receipts')).not.toBeInTheDocument();
    });
  });

  it('3. On Mobile (innerWidth 390), URL hash #summary renders MobileSummaryPage correctly', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    window.location.hash = '#summary';

    render(<App />);

    await waitFor(() => {
      // Trên mobile hiển thị MobileSummaryPage
      expect(screen.getByTestId('mobile-summary-tab-receipts')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-summary-tab-debt')).toBeInTheDocument();
      // Desktop sidebar KHÔNG được hiển thị
      expect(screen.queryByTestId('pos-sidebar')).not.toBeInTheDocument();
    });
  });
});
