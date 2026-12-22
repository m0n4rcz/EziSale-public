import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  getNotifications,
  acknowledgeNotification,
  markNotificationRead,
  markAllNotificationsRead,
  broadcastNotification,
  deleteNotification
} from '../lib/api';
import {
  playNotificationChime,
  isNotificationSoundEnabled,
  toggleNotificationSound
} from '../lib/soundChime';
import type {
  AppNotification,
  BroadcastNotificationPayload
} from '../types/notification';

const DISMISSED_BANNERS_STORAGE_PREFIX = 'ezisale_dismissed_banners_';

function getStoredDismissedBannerIds(storeCode: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${DISMISSED_BANNERS_STORAGE_PREFIX}${storeCode}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveDismissedBannerIds(storeCode: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = ids.slice(-100);
    localStorage.setItem(`${DISMISSED_BANNERS_STORAGE_PREFIX}${storeCode}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage error
  }
}

interface UseStoreNotificationsOptions {
  storeCode?: string;
  enabled?: boolean;
  intervalMs?: number;
}

export function useStoreNotifications({
  storeCode = 'CS01',
  enabled = true,
  intervalMs = 15000
}: UseStoreNotificationsOptions = {}) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [urgentNotification, setUrgentNotification] = useState<AppNotification | null>(null);
  const [dismissedBannerIds, setDismissedBannerIds] = useState<string[]>(() =>
    getStoredDismissedBannerIds(storeCode)
  );
  const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(() => isNotificationSoundEnabled());
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    setDismissedBannerIds(getStoredDismissedBannerIds(storeCode));
  }, [storeCode]);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const isInitialFetchRef = useRef<boolean>(true);

  const fetchLatest = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await getNotifications();
      if (!res || !res.ok) return;

      const items = res.notifications || [];
      setNotifications(items);
      setUnreadCount(res.unreadCount || 0);

      // Check for urgent unacknowledged
      const urgent = (res.unacknowledgedUrgent && res.unacknowledgedUrgent[0]) || null;
      setUrgentNotification(urgent);

      // Sound alerts for incoming new messages
      if (isInitialFetchRef.current) {
        items.forEach((item) => knownIdsRef.current.add(item.id));
        isInitialFetchRef.current = false;
      } else {
        const newItems = items.filter((item) => !knownIdsRef.current.has(item.id));
        if (newItems.length > 0) {
          // Add to known
          newItems.forEach((item) => knownIdsRef.current.add(item.id));

          // Determine priority
          const hasUrgent = newItems.some((n) => n.priority === 'urgent');
          const hasImportant = newItems.some((n) => n.priority === 'important');
          const highestPriority = hasUrgent ? 'urgent' : hasImportant ? 'important' : 'normal';

          playNotificationChime(highestPriority);
        }
      }
    } catch (err) {
      // Background poller silently logs and does not throw
      console.debug('[useStoreNotifications] poll error:', err);
    }
  }, [enabled]);

  // Polling effect
  useEffect(() => {
    if (!enabled) return;

    void fetchLatest();

    let timerId: NodeJS.Timeout | null = null;
    let isTabVisible = true;

    const startTimer = () => {
      if (timerId) clearInterval(timerId);
      const delay = isTabVisible ? intervalMs : Math.max(intervalMs * 3, 45000);
      timerId = setInterval(() => {
        void fetchLatest();
      }, delay);
    };

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) {
        void fetchLatest();
      }
      startTimer();
    };

    startTimer();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timerId) clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, fetchLatest, intervalMs]);

  // Đánh dấu 1 thông báo đã đọc
  const handleMarkAsRead = useCallback(
    async (id: string) => {
      try {
        await markNotificationRead(id);
        setNotifications((prev) =>
          prev.map((n) => {
            if (n.id !== id) return n;
            const read = n.read_by || [];
            return {
              ...n,
              read_by: read.includes(storeCode) ? read : [...read, storeCode]
            };
          })
        );
        // Lưu vào danh sách đã tắt banner để không bao giờ hiện lại
        setDismissedBannerIds((prev) => {
          if (prev.includes(id)) return prev;
          const next = [...prev, id];
          saveDismissedBannerIds(storeCode, next);
          return next;
        });
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch (err) {
        console.error('[useStoreNotifications] mark read failed:', err);
      }
    },
    [storeCode]
  );

  // Đánh dấu tất cả thông báo đã đọc
  const handleMarkAllAsRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) =>
        prev.map((n) => {
          const read = n.read_by || [];
          return {
            ...n,
            read_by: read.includes(storeCode) ? read : [...read, storeCode]
          };
        })
      );
      setDismissedBannerIds((prev) => {
        const allIds = notifications.map((n) => n.id);
        const combined = Array.from(new Set([...prev, ...allIds]));
        saveDismissedBannerIds(storeCode, combined);
        return combined;
      });
      setUnreadCount(0);
    } catch (err) {
      console.error('[useStoreNotifications] mark all read failed:', err);
    }
  }, [storeCode, notifications]);

  // Đóng banner thông báo: Lưu localStorage và đánh dấu đã đọc
  const dismissBanner = useCallback(
    (id: string) => {
      setDismissedBannerIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        saveDismissedBannerIds(storeCode, next);
        return next;
      });
      void handleMarkAsRead(id);
    },
    [storeCode, handleMarkAsRead]
  );

  // Tìm thông báo chưa đọc và chưa bị tắt banner để hiển thị dải banner trên cùng POS
  const importantBanner = useMemo(() => {
    return (
      notifications.find(
        (n) =>
          (n.priority === 'important' || n.priority === 'normal') &&
          n.is_active !== 0 &&
          !dismissedBannerIds.includes(n.id) &&
          (!n.read_by || !n.read_by.includes(storeCode))
      ) || null
    );
  }, [notifications, dismissedBannerIds, storeCode]);

  const handleAcknowledge = useCallback(
    async (id: string) => {
      try {
        await acknowledgeNotification(id);
        setNotifications((prev) =>
          prev.map((n) => {
            if (n.id !== id) return n;
            const ack = n.acknowledged_stores || [];
            const read = n.read_by || [];
            return {
              ...n,
              acknowledged_stores: ack.includes(storeCode) ? ack : [...ack, storeCode],
              read_by: read.includes(storeCode) ? read : [...read, storeCode]
            };
          })
        );
        if (urgentNotification?.id === id) {
          setUrgentNotification(null);
        }
        setDismissedBannerIds((prev) => {
          if (prev.includes(id)) return prev;
          const next = [...prev, id];
          saveDismissedBannerIds(storeCode, next);
          return next;
        });
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch (err) {
        console.error('[useStoreNotifications] acknowledge failed:', err);
        throw err;
      }
    },
    [storeCode, urgentNotification]
  );

  const handleBroadcast = useCallback(
    async (payload: BroadcastNotificationPayload) => {
      setIsLoading(true);
      try {
        const res = await broadcastNotification(payload);
        if (res?.notification) {
          knownIdsRef.current.add(res.notification.id);
          setNotifications((prev) => [res.notification, ...prev]);
        }
        void fetchLatest();
      } finally {
        setIsLoading(false);
      }
    },
    [fetchLatest]
  );

  const handleDelete = useCallback(async (id: string) => {
    try {
      await deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('[useStoreNotifications] delete failed:', err);
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    const next = toggleNotificationSound();
    setIsSoundEnabled(next);
  }, []);

  return {
    notifications,
    unreadCount,
    urgentNotification,
    importantBanner,
    dismissBanner,
    acknowledgeNotification: handleAcknowledge,
    markNotificationRead: handleMarkAsRead,
    markAllNotificationsRead: handleMarkAllAsRead,
    broadcastNotification: handleBroadcast,
    deleteNotification: handleDelete,
    refresh: fetchLatest,
    isSoundEnabled,
    toggleSound: handleToggleSound,
    isLoading
  };
}
