import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import App from '../App';
import * as api from '../lib/api';

describe('POS Product Entry Audit & Reproduction', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
    await api.createProduct({
      code: 'SP001',
      name: 'Keo chà ron Weber 1kg',
      unit: 'kg',
      basePrice: 115000,
      stockOnHand: 50,
      category: 'Vật liệu'
    });
  });

  it('TEST 1: Types product code in TopBar search and presses Enter in initial POS tab', async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Tìm hàng hóa/i);
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).not.toBeDisabled();

    // Type product code SP001 and press Enter
    await user.type(searchInput, 'SP001{enter}');

    // Check if line item with SP001 is present
    await waitFor(() => {
      const sp = screen.queryByText('SP001');
      expect(sp).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('TEST 2: Types product name, opens dropdown suggestion, clicks suggestion', async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Tìm hàng hóa/i);
    await user.type(searchInput, 'Weber');

    // Dropdown should show suggestions
    const suggestionBtn = await screen.findByRole('button', { name: /Weber/i });
    expect(suggestionBtn).toBeInTheDocument();

    // Click suggestion
    fireEvent.mouseDown(suggestionBtn);

    await waitFor(() => {
      const sp = screen.queryByText('SP001');
      expect(sp).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('TEST 3: Add new tab via + button and add product on new tab', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByPlaceholderText(/Tìm hàng hóa/i);

    // Click add tab button
    const addTabBtn = screen.getByRole('button', { name: /Thêm tab sales/i });
    await user.click(addTabBtn);

    // Verify Hóa đơn 2 appears
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/Tìm hàng hóa/i);
    await user.type(searchInput, 'SP001{enter}');

    await waitFor(() => {
      expect(screen.getByText('SP001')).toBeInTheDocument();
    });
  });

  it('TEST 4: Completed invoice tab prevents adding or editing goods', async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Tìm hàng hóa/i);
    // Add product SP001
    await user.type(searchInput, 'SP001{enter}');
    await waitFor(() => {
      expect(screen.getByText('SP001')).toBeInTheDocument();
    });

    // Click Thanh toán
    const payBtn = screen.getByRole('button', { name: /THANH TOÁN/i });
    await user.click(payBtn);

    // After completion, button says ĐÃ THANH TOÁN
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ĐÃ THANH TOÁN/i })).toBeInTheDocument();
    });

    // Now enter another product on this same tab -> routes to new draft Hóa đơn 2
    await user.type(searchInput, 'SP001{enter}');

    // Expect Hóa đơn 2 to be created and active with SP001, without error toast
    await waitFor(() => {
      expect(screen.getByText('Hóa đơn 2')).toBeInTheDocument();
      expect(screen.queryByText(/Hóa đơn đã hoàn thành, không thể chỉnh sửa/i)).not.toBeInTheDocument();
    });
  });

  it('TEST 5: View-only invoice tab shows read-only placeholder and disables search submit', async () => {
    // Simulate sessionStorage with a view tab
    sessionStorage.setItem('pos_session_state', JSON.stringify({
      tabs: [
        { id: 'view-inv-1', label: 'Xem HD001', kind: 'sales', documentId: 'inv-1', isReadOnly: true }
      ],
      activeTabId: 'view-inv-1',
      screenMode: 'sales',
      currentPage: 'pos'
    }));

    render(<App />);

    // Search input should have placeholder "Hóa đơn chỉ xem"
    const viewInput = await screen.findByPlaceholderText(/Hóa đơn chỉ xem/i);
    expect(viewInput).toBeInTheDocument();

    // Type in view input and press Enter
    fireEvent.change(viewInput, { target: { value: 'SP001' } });
    fireEvent.keyDown(viewInput, { key: 'Enter', code: 'Enter' });

    // No error or modification should occur, lines remain empty
    expect(screen.queryByText(/Hóa đơn đã hoàn thành/i)).not.toBeInTheDocument();
  });

  it('TEST 6: Customer with credit does NOT block product entry or search', async () => {
    const user = userEvent.setup();
    // Pre-create customer with credit
    const cust = await api.createCustomer({
      code: 'KH_VIP_CREDIT',
      name: 'Khách VIP Có Credit',
      phone: '0901234567'
    });
    cust.credit = 5000000;
    cust.netBalance = -5000000;

    render(<App />);

    const searchInput = await screen.findByPlaceholderText(/Tìm hàng hóa/i);

    // Search and assign customer
    const customerInput = await screen.findByPlaceholderText(/Tìm khách hàng/i);
    fireEvent.focus(customerInput);
    fireEvent.change(customerInput, { target: { value: 'KH_VIP_CREDIT' } });

    const custSuggestion = await screen.findByRole('button', { name: /Khách VIP Có Credit/i });
    fireEvent.mouseDown(custSuggestion);

    await waitFor(() => {
      expect(screen.getByText(/Khách VIP Có Credit/i)).toBeInTheDocument();
    });

    // Check that credit badge is visible
    expect(screen.getByTestId('customer-credit-badge')).toBeInTheDocument();

    // Now enter product SP001
    await user.type(searchInput, 'SP001{enter}');

    // Verify product is successfully added to lines
    await waitFor(() => {
      expect(screen.getByText('SP001')).toBeInTheDocument();
    });
  });

  it('TEST 7: Return mode product search and item addition', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByPlaceholderText(/Tìm hàng hóa/i);

    // Switch to Return mode by opening quick return via menu
    const menuBtn = screen.getByLabelText(/Mở menu/i);
    await user.click(menuBtn);

    const returnMenuBtn = screen.getByText(/Chọn hóa đơn trả hàng/i);
    await user.click(returnMenuBtn);

    // Modal opens, click "Trả nhanh"
    const quickReturnBtn = await screen.findByRole('button', { name: /Trả nhanh/i });
    await user.click(quickReturnBtn);

    // Now on Return tab
    await waitFor(() => {
      expect(screen.getByText('Trả hàng 1')).toBeInTheDocument();
    });

    // In return mode, TopBar has return search placeholder "Tìm hàng trả (F3)"
    const searchInput = screen.getByPlaceholderText(/Tìm hàng trả/i);
    await user.type(searchInput, 'SP001{enter}');

    // Line item should be added with return kind
    await waitFor(() => {
      expect(screen.getByText('SP001')).toBeInTheDocument();
    });
  });
});

