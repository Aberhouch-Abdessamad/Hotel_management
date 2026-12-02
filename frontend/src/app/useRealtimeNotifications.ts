import { useEffect } from 'react';
import type Echo from 'laravel-echo';import { useAuth } from './providers/AuthProvider';
import { createEcho } from './echo';
import { emitNotification } from './notification-bus';
import type { LxNotification } from '../api/notifications';

/**
 * Connects Laravel Echo to Reverb while the session is authenticated and
 * tears the socket down on logout. Server-pushed database notifications
 * arrive on the private user channel and are re-broadcast on the internal
 * bus for the bell + toasts + dashboards.
 */
export function useRealtimeNotifications(): void {
  const { status, user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (status !== 'authenticated' || !userId) return;

    let echo: Echo<'reverb'> | null = null;

    try {
      // Authorization header must reflect the *current* token at
      // connect time.
      echo = createEcho();

      echo.private(`user.${userId}`).notification((payload: Record<string, unknown>) => {
        emitNotification({
          id: String(payload['id'] ?? ''),
          type: (payload['type'] as string) ?? 'general',
          title: (payload['title'] as string) ?? 'Notification',
          message: (payload['message'] as string) ?? null,
          level: (payload['level'] as LxNotification['level']) ?? 'info',
          subject: (payload['subject'] as Record<string, unknown>) ?? null,
          action_url: (payload['action_url'] as string) ?? null,
          read_at: null,
          created_at: new Date().toISOString(),
        });
      });
    } catch {
      return; // no socket in this environment; the bell still polls on open
    }

    return () => {
      try {
        echo?.leave(`user.${userId}`);
        echo?.disconnect();
      } catch {
        /* socket already closed */
      }
    };
  }, [status, userId]);
}
