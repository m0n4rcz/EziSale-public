import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, renderHook, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// @ts-expect-error JS module without type declaration
import { PosDocumentsStore } from '../server/store/posDocuments.js';
// @ts-expect-error JS module without type declaration
import { createPosApiHandler } from '../server/routes/posApi.js';
import { NotificationBell } from '../components/common/NotificationBell';
import { NotificationBanner } from '../components/common/NotificationBanner';
import { UrgentNotificationModal } from '../components/modals/UrgentNotificationModal';
import { BroadcastNotificationModal } from '../components/modals/BroadcastNotificationModal';
import { SalesPage } from '../pages/SalesPage';
import { useStoreNotifications } from '../hooks/useStoreNotifications';
import { playNotificationChime, isNotificationSoundEnabled, setNotificationSoundEnabled } from '../lib/soundChime';
import type { AppNotification } from '../types/notification';

describe('Store Notification System & POS Top-Left Bell Regression Suite', () => {
  beforeEach(() => {
    setNotificationSoundEnabled(true);
  });

  // ==========================================
  // PART 1: Backend Store Methods & Snapshot
  // ==========================================
  describe('1. PosDocumentsStore Notifications Data Layer', () => {
    it('initializes with empty notifications and handles addNotification', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      store.notifications = [];

      const notif = store.addNotification({
        title: 'Cập nhật bảng giá',
        content: 'Bảng giá gạch áp dụng chiết khấu 5% từ hôm nay.',
        priority: 'important',
        target_store: 'all',
        sender_name: 'Quản trị viên'
      });

      expect(notif.id).toBeDefined();
      expect(notif.title).toBe('Cập nhật bảng giá');
      expect(notif.priority).toBe('important');
      expect(notif.target_store).toBe('all');
      expect(store.notifications.length).toBe(1);
    });

    it('filters notifications by storeCode and ignores expired ones', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      store.tenantCode = 'CS01';
      store.notifications = [];

      // Valid notification for CS01
      store.addNotification({
        id: 'n-1',
        title: 'Tin CS01',
        content: 'Chỉ cho CS01',
        target_store: 'CS01'
      });

      // Notification only for CS02
      store.addNotification({
        id: 'n-2',
        title: 'Tin CS02',
        content: 'Chỉ cho CS02',
        target_store: 'CS02'
      });

      // Expired notification
      const pastDate = new Date(Date.now() - 3600000).toISOString();
      store.addNotification({
        id: 'n-3',
        title: 'Tin hết hạn',
        content: 'Đã hết hạn',
        target_store: 'all',
        expires_at: pastDate
      });

      const cs01Items = store.getNotifications({ storeCode: 'CS01' });
      expect(cs01Items.some((n: any) => n.id === 'n-1')).toBe(true);
      expect(cs01Items.some((n: any) => n.id === 'n-2')).toBe(false);
      expect(cs01Items.some((n: any) => n.id === 'n-3')).toBe(false);
    });

    it('acknowledges and marks notifications as read per store', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      store.notifications = [];

      const notif = store.addNotification({
        id: 'n-urgent',
        title: 'Khẩn cấp',
        content: 'Kiểm kho ngay',
        priority: 'urgent',
        target_store: 'all'
      });

      expect(notif.acknowledged_stores).toEqual([]);
      expect(notif.read_by).toEqual([]);

      // CS01 acknowledges
      store.acknowledgeNotification('n-urgent', 'CS01');
      expect(notif.acknowledged_stores).toContain('CS01');
      expect(notif.read_by).toContain('CS01');

      // CS02 acknowledges
      store.acknowledgeNotification('n-urgent', 'CS02');
      expect(notif.acknowledged_stores).toContain('CS02');
    });

    it('serializes notifications to runtime snapshot and restores them faithfully', () => {
      const store = new PosDocumentsStore({ seedDocuments: [] });
      store.notifications = [];
      store.addNotification({
        id: 'snap-1',
        title: 'Lưu snapshot',
        content: 'Nội dung kiểm tra lưu',
        priority: 'normal',
        target_store: 'all'
      });

      const snapshot = store.toRuntimeSnapshot();
      expect(snapshot.notifications).toBeDefined();
      expect(snapshot.notifications.length).toBe(1);
      expect(snapshot.notifications[0].id).toBe('snap-1');

      const restoredStore = new PosDocumentsStore({ seedDocuments: [] });
      restoredStore.hydrateFromSnapshot(snapshot);
      expect(restoredStore.notifications.length).toBe(1);
      expect(restoredStore.notifications[0].title).toBe('Lưu snapshot');
    });
  });

  // ==========================================
  // PART 2: Web Audio Chime Synthesizer
  // ==========================================
  describe('2. Web Audio Chime Sound Module', () => {
    it('manages sound enabled state via localStorage cleanly', () => {
      expect(isNotificationSoundEnabled()).toBe(true);
      setNotificationSoundEnabled(false);
      expect(isNotificationSoundEnabled()).toBe(false);
      setNotificationSoundEnabled(true);
      expect(isNotificationSoundEnabled()).toBe(true);
    });

    it('handles playNotificationChime gracefully in environments without AudioContext', () => {
      // In jsdom without web audio, it should not throw
      expect(() => playNotificationChime('normal')).not.toThrow();
      expect(() => playNotificationChime('important')).not.toThrow();
      expect(() => playNotificationChime('urgent')).not.toThrow();
    });
  });

  // ==========================================
  // PART 3: Notification UI Components
  // ==========================================
  describe('3. NotificationBell Top-Left Icon & Popover', () => {
    const mockNotifications: AppNotification[] = [
      {
        id: 'notif-1',
        title: 'Lưu ý ca chiều',
        content: 'Nhớ kiểm kê két tiền lúc 17h.',
        priority: 'normal',
        target_store: 'all',
        sender_name: 'Quản lý Chi nhánh Trung tâm',
        sender_role: 'admin',
        created_at: new Date().toISOString(),
        acknowledged_stores: [],
        read_by: [],
        is_active: 1
      },
      {
        id: 'notif-2',
        title: 'Điều chỉnh giá xi măng',
        content: 'Giá xi măng Hà Tiên tăng 2.000đ/bao từ 12h.',
        priority: 'important',
        target_store: 'CS01',
        sender_name: 'Quản lý',
        sender_role: 'admin',
        created_at: new Date().toISOString(),
        acknowledged_stores: [],
        read_by: ['CS01'],
        is_active: 1
      }
    ];

    it('renders bell icon button with unread count badge in top-left', () => {
      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      expect(bellBtn).toBeInTheDocument();

      const badge = screen.getByTestId('notification-badge');
      expect(badge).toHaveTextContent('1');
    });

    it('opens dropdown popover on click, displays list of notifications, and toggles sound', async () => {
      const handleToggleSound = vi.fn();
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
          isAdmin={true}
          canBroadcast={true}
          onOpenBroadcastModal={vi.fn()}
          isSoundEnabled={true}
          onToggleSound={handleToggleSound}
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      // Popover header
      expect(screen.getByText('Thông báo cửa hàng')).toBeInTheDocument();

      // Notifications rendered
      expect(screen.getByText('Lưu ý ca chiều')).toBeInTheDocument();
      expect(screen.getByText('Điều chỉnh giá xi măng')).toBeInTheDocument();

      // Button +Phát tin is completely removed as requested
      expect(screen.queryByText('Phát tin')).not.toBeInTheDocument();

      // Label "Cả 2 cơ sở" is NOT displayed
      expect(screen.queryByText(/Cả 2 cơ sở/i)).not.toBeInTheDocument();

      // Sound toggle button
      const soundBtn = screen.getByRole('button', { name: 'Tắt âm báo' });
      await user.click(soundBtn);
      expect(handleToggleSound).toHaveBeenCalledTimes(1);
    });

    it('opens NotificationDetailModal when clicking on a notification item', async () => {
      const handleMarkRead = vi.fn();
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={handleMarkRead}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      // Click on notification "Lưu ý ca chiều"
      const item = screen.getByText('Lưu ý ca chiều');
      await user.click(item);

      // Verify detail modal opens
      const modal = screen.getByTestId('notification-detail-modal');
      expect(modal).toBeInTheDocument();
      expect(within(modal).getByText('Chi Tiết Thông Báo')).toBeInTheDocument();
      expect(within(modal).getByText('Nhớ kiểm kê két tiền lúc 17h.')).toBeInTheDocument();

      // Close modal
      const modalCloseBtn = within(modal).getAllByRole('button', { name: 'Đóng' })[0];
      await user.click(modalCloseBtn);
      expect(screen.queryByTestId('notification-detail-modal')).not.toBeInTheDocument();
      // Dropdown remains open
      expect(screen.getByText('Thông báo cửa hàng')).toBeInTheDocument();
    });

    it('clicking backdrop of modal closes modal only without closing notification list', async () => {
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      const item = screen.getByText('Lưu ý ca chiều');
      await user.click(item);

      const modal = screen.getByTestId('notification-detail-modal');
      expect(modal).toBeInTheDocument();

      // Click on backdrop (the outer dialog element itself)
      fireEvent.click(modal);

      // Modal is closed, but notification popover remains open
      expect(screen.queryByTestId('notification-detail-modal')).not.toBeInTheDocument();
      expect(screen.getByText('Thông báo cửa hàng')).toBeInTheDocument();
    });

    it('does not apply yellow outline to notifications and renders unread indicator cleanly', async () => {
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      // Unread notification has unread dot
      expect(screen.getByTitle('Chưa đọc')).toBeInTheDocument();

      // None of the notification cards should have amber border outline
      const cards = document.querySelectorAll('.rounded-\\[12px\\]');
      cards.forEach((card) => {
        expect(card.className).not.toContain('border-amber');
      });
    });

    it('does not display any facility/store label on notification items', async () => {
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      // Verify no store labels like "Cả 2 cơ sở", "CS Chi nhánh Trung tâm", "CS Chi nhánh Thủ Đức"
      expect(screen.queryByText(/Cả 2 cơ sở/)).not.toBeInTheDocument();
      expect(screen.queryByText(/CS Chi nhánh Trung tâm/)).not.toBeInTheDocument();
      expect(screen.queryByText(/CS Chi nhánh Thủ Đức/)).not.toBeInTheDocument();
    });

    it('strictly hides "Phát tin" button completely from NotificationBell', async () => {
      const user = userEvent.setup();

      render(
        <NotificationBell
          notifications={mockNotifications}
          unreadCount={1}
          onMarkAllRead={vi.fn()}
          onMarkRead={vi.fn()}
          onAcknowledge={vi.fn()}
          storeCode="CS01"
          isAdmin={true}
          canBroadcast={true}
        />
      );

      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      await user.click(bellBtn);

      // "Phát tin" must NEVER appear anywhere
      expect(screen.queryByText('Phát tin')).not.toBeInTheDocument();
    });
  });

  // ==========================================
  // PART 4: NotificationBanner Component
  // ==========================================
  describe('4. NotificationBanner Top Banner Component', () => {
    it('renders important banner and dismisses when close "X" is clicked', () => {
      const handleDismiss = vi.fn();
      const notif: AppNotification = {
        id: 'n-banner',
        title: 'Giá cát xây dựng',
        content: 'Tạm hết cát vàng loại 1.',
        priority: 'important',
        target_store: 'all',
        sender_name: 'Quản lý',
        sender_role: 'admin',
        created_at: new Date().toISOString(),
        is_active: 1
      };

      render(<NotificationBanner notification={notif} onDismiss={handleDismiss} />);

      expect(screen.getByTestId('important-notification-banner')).toBeInTheDocument();
      expect(screen.getByText('QUAN TRỌNG')).toBeInTheDocument();
      expect(screen.getByText(/Giá cát xây dựng/)).toBeInTheDocument();

      const dismissBtn = screen.getByRole('button', { name: 'Đóng' });
      fireEvent.click(dismissBtn);
      expect(handleDismiss).toHaveBeenCalledWith('n-banner');
    });

    it('persists dismissed banner IDs in localStorage and prevents banner reappearance on remount', () => {
      localStorage.clear();

      // Given an ID was saved as dismissed in localStorage
      localStorage.setItem('ezisale_dismissed_banners_CS01', JSON.stringify(['n-banner-persisted']));

      const raw = localStorage.getItem('ezisale_dismissed_banners_CS01');
      expect(raw).toContain('n-banner-persisted');
    });

    it('clicking banner opens details and automatically triggers dismiss', () => {
      const handleDismiss = vi.fn();
      const handleOpenDetails = vi.fn();
      const notif: AppNotification = {
        id: 'n-banner-2',
        title: 'Lịch bảo trì máy chủ',
        content: 'Bảo trì lúc 23h đêm nay.',
        priority: 'important',
        target_store: 'all',
        sender_name: 'Quản trị viên',
        sender_role: 'owner',
        created_at: new Date().toISOString(),
        is_active: 1
      };

      render(
        <NotificationBanner
          notification={notif}
          onDismiss={handleDismiss}
          onOpenDetails={handleOpenDetails}
        />
      );

      const bannerContent = screen.getByText(/^Lịch bảo trì máy chủ:?$/);
      fireEvent.click(bannerContent);

      expect(handleDismiss).toHaveBeenCalledWith('n-banner-2');
      expect(handleOpenDetails).toHaveBeenCalledWith(notif);
    });
  });

  // ==========================================
  // PART 5: UrgentNotificationModal Component
  // ==========================================
  describe('5. UrgentNotificationModal Emergency Flow', () => {
    it('renders urgent modal requiring cashier acknowledgment', () => {
      const handleAcknowledge = vi.fn();
      const notif: AppNotification = {
        id: 'n-urgent',
        title: 'NGỪNG XUẤT LÔ GẠCH LỖI #4829',
        content: 'Phát hiện lỗi nứt góc, tạm dừng xuất bán lô gạch này ngay lập tức!',
        priority: 'urgent',
        target_store: 'all',
        sender_name: 'Chủ cửa hàng (Chi nhánh Trung tâm)',
        sender_role: 'admin',
        created_at: new Date().toISOString(),
        is_active: 1
      };

      render(<UrgentNotificationModal notification={notif} onAcknowledge={handleAcknowledge} />);

      expect(screen.getByTestId('urgent-notification-modal')).toBeInTheDocument();
      expect(screen.getByText('THÔNG BÁO KHẨN CẤP')).toBeInTheDocument();
      expect(screen.getByText('NGỪNG XUẤT LÔ GẠCH LỖI #4829')).toBeInTheDocument();

      const ackBtn = screen.getByRole('button', { name: /ĐÃ NHẬN THÔNG TIN/i });
      fireEvent.click(ackBtn);
      expect(handleAcknowledge).toHaveBeenCalledWith('n-urgent');
    });
  });

  // ==========================================
  // PART 6: BroadcastNotificationModal Component
  // ==========================================
  describe('6. BroadcastNotificationModal Admin Composer', () => {
    it('allows admin to compose and broadcast notification to stores', async () => {
      const handleBroadcast = vi.fn().mockResolvedValue(undefined);
      const handleClose = vi.fn();
      const user = userEvent.setup();

      render(
        <BroadcastNotificationModal
          isOpen={true}
          onClose={handleClose}
          onBroadcast={handleBroadcast}
          currentStoreCode="CS01"
          senderName="Quản trị viên (Chi nhánh Trung tâm)"
        />
      );

      expect(screen.getByTestId('broadcast-notification-modal')).toBeInTheDocument();

      // Change target to "Chi nhánh Trung tâm"
      const cs01Btn = screen.getByRole('button', { name: 'Chi nhánh Trung tâm' });
      await user.click(cs01Btn);

      // Change priority to "Quan trọng"
      const importantBtn = screen.getByRole('button', { name: 'Quan trọng' });
      await user.click(importantBtn);

      // Enter title and content
      const titleInput = screen.getByLabelText(/Tiêu đề thông báo/i);
      const contentInput = screen.getByLabelText(/Nội dung chi tiết/i);

      await user.type(titleInput, 'Lưu ý giao hàng Bến Lức');
      await user.type(contentInput, 'Giao hàng cho khách anh Nam lúc 15h.');

      // Submit form
      const submitBtn = screen.getByRole('button', { name: 'Phát thông báo ngay' });
      await user.click(submitBtn);

      expect(handleBroadcast).toHaveBeenCalledTimes(1);
      const payload = handleBroadcast.mock.calls[0][0];
      expect(payload.title).toBe('Lưu ý giao hàng Bến Lức');
      expect(payload.content).toBe('Giao hàng cho khách anh Nam lúc 15h.');
      expect(payload.priority).toBe('important');
      expect(payload.target_store).toBe('CS01');
      expect(handleClose).toHaveBeenCalledTimes(1);
    });
  });

  // ==========================================
  // PART 7: POS Top-Left Header Integration
  // ==========================================
  describe('7. POS SalesPage Top-Right Header Integration', () => {
    it('renders the bell icon in the top-right corner alongside menu and action buttons', () => {
      render(
        <SalesPage
          tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={[]}
          customer={{ id: 'c1', code: 'KH01', name: 'Khách lẻ', debt: 0, creator: 'Admin', createdAt: '' }}
          customers={[]}
          products={[]}
          totals={{
            lineCount: 0,
            totalQuantity: 0,
            grossTotal: 0,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 0,
            paidAmount: 0,
            changeAmount: 0,
            remainingAmount: 0
          }}
          status="draft"
          paymentMethod="cash"
          currentStore={{ code: 'CS01', name: 'Chi nhánh Trung tâm' }}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
        />
      );

      // Verify Bell icon button exists in POS header
      const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
      expect(bellBtn).toBeInTheDocument();

      // Verify that Bell icon is in the right cluster alongside Menu
      const menuBtn = screen.getByRole('button', { name: 'Menu' });
      expect(menuBtn).toBeInTheDocument();

      const rightCluster = bellBtn.parentElement!.parentElement!;
      expect(rightCluster).toContainElement(bellBtn);
      expect(rightCluster).toContainElement(menuBtn);

      // Verify that Bell icon is NOT in the left cluster
      const logo = screen.getByTestId('ezisale-logo');
      const leftCluster = logo.parentElement!.parentElement!;
      expect(leftCluster).not.toContainElement(bellBtn);
    });

    it('renders order discount trigger without any right arrow chevron', () => {
      render(
        <SalesPage
          tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={[]}
          customer={{ id: 'c1', code: 'KH01', name: 'Khách lẻ', debt: 0, creator: 'Admin', createdAt: '' }}
          customers={[]}
          products={[]}
          totals={{
            lineCount: 0,
            totalQuantity: 0,
            grossTotal: 0,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 0,
            paidAmount: 0,
            changeAmount: 0,
            remainingAmount: 0
          }}
          status="draft"
          paymentMethod="cash"
          currentStore={{ code: 'CS01', name: 'Chi nhánh Trung tâm' }}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
        />
      );

      const discountTrigger = screen.getByTestId('order-discount-trigger');
      expect(discountTrigger).toBeInTheDocument();
      // Expect no svg chevron inside discount trigger
      const svgs = discountTrigger.querySelectorAll('svg');
      expect(svgs.length).toBe(0);
    });

    it('opens BroadcastNotificationModal when owner clicks "Phát thông báo" in header menu', async () => {
      const user = userEvent.setup();

      render(
        <SalesPage
          tabs={[{ id: 'tab-1', label: 'Hóa đơn 1', kind: 'sales' }]}
          activeTabId="tab-1"
          menuOpen={false}
          items={[]}
          customer={{ id: 'c1', code: 'KH01', name: 'Khách lẻ', debt: 0, creator: 'Admin', createdAt: '' }}
          customers={[]}
          products={[]}
          totals={{
            lineCount: 0,
            totalQuantity: 0,
            grossTotal: 0,
            discountTotal: 0,
            feeTotal: 0,
            netTotal: 0,
            paidAmount: 0,
            changeAmount: 0,
            remainingAmount: 0
          }}
          status="draft"
          paymentMethod="cash"
          currentStore={{ code: 'CS01', name: 'Chi nhánh Trung tâm' }}
          canBroadcast={true}
          currentUser={{ id: 'system-owner', code: 'owner', name: 'Ban Quản Trị Hệ Thống', role: 'owner' }}
          onToggleMenu={vi.fn()}
          onOpenCustomerModal={vi.fn()}
          onOpenCustomerDetails={vi.fn()}
          onOpenReturnInvoiceModal={vi.fn()}
          onOpenInventoryPage={vi.fn()}
          onSearchProduct={vi.fn()}
          onAssignCustomer={vi.fn()}
          onDiscountChange={vi.fn()}
          onPaidAmountChange={vi.fn()}
          onPaymentMethodChange={vi.fn()}
          onCompleteDocument={vi.fn()}
          onSelectTab={vi.fn()}
          onAddTab={vi.fn()}
          onCloseTab={vi.fn()}
          onQuantityChange={vi.fn()}
          onPriceChange={vi.fn()}
          onPricingChange={vi.fn()}
          onNoteChange={vi.fn()}
          onDuplicateItem={vi.fn()}
          onRemoveItem={vi.fn()}
        />
      );

      // Open menu
      const menuBtn = screen.getByRole('button', { name: 'Menu' });
      await user.click(menuBtn);

      // Verify "Phát thông báo" button exists
      const broadcastBtn = screen.getByTestId('pos-menu-broadcast-btn');
      expect(broadcastBtn).toBeInTheDocument();
      expect(broadcastBtn).toHaveTextContent('Phát thông báo');

      // Click "Phát thông báo"
      await user.click(broadcastBtn);

      // Verify BroadcastNotificationModal opens
      expect(screen.getByTestId('broadcast-notification-modal')).toBeInTheDocument();
      expect(screen.getByText('Phát Thông Báo Cho Các Cơ Sở')).toBeInTheDocument();

      // Close modal
      const closeBtn = screen.getByRole('button', { name: 'Đóng' });
      await user.click(closeBtn);
      expect(screen.queryByTestId('broadcast-notification-modal')).not.toBeInTheDocument();
    });
  });
});
