export type NotificationPriority = 'normal' | 'important' | 'urgent';
export type NotificationTarget = 'all' | (string & {});

export interface AppNotification {
  id: string;
  title: string;
  content: string;
  priority: NotificationPriority;
  target_store: NotificationTarget;
  sender_name: string;
  sender_role: string;
  created_at: string;
  expires_at?: string | null;
  acknowledged_stores?: string[];
  read_by?: string[];
  is_active: number;
}

export interface BroadcastNotificationPayload {
  title: string;
  content: string;
  priority?: NotificationPriority;
  target_store?: NotificationTarget;
  sender_name?: string;
  expires_at?: string | null;
}

export interface NotificationResponse {
  ok: boolean;
  notifications: AppNotification[];
  unreadCount: number;
  unacknowledgedUrgent: AppNotification[];
}
