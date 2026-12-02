import api from './client';
import type { Paginated } from '../types/common';

export interface LxNotification {
  id: string;
  type: string;
  title: string;
  message: string | null;
  level: 'info' | 'success' | 'warning' | 'danger';
  subject: Record<string, unknown> | null;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export async function notificationList(params: { page?: number; per_page?: number }) {
  const res = await api.get<never, Paginated<LxNotification> & { unread_count?: number }>(
    '/v1/notifications',
    { params },
  );
  return res;
}

export async function notificationUnreadCount(): Promise<number> {
  const res = await api.get<never, { data: { unread_count: number } }>('/v1/notifications/unread-count');
  return res.data.unread_count;
}

export async function notificationRead(id: string): Promise<void> {
  await api.post(`/v1/notifications/${id}/read`);
}

export async function notificationReadAll(): Promise<void> {
  await api.post('/v1/notifications/read-all');
}
