import type { LxNotification } from '../api/notifications';

/**
 * Notification stream state shared between the Echo connection (live push)
 * and the UI (bell + toasts). The provider is intentionally plain —
 * modules import these hooks directly.
 */
export type NotificationListener = (n: LxNotification) => void;

const listeners = new Set<NotificationListener>();

export function onNotification(listener: NotificationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitNotification(n: LxNotification): void {
  listeners.forEach((l) => l(n));
}
