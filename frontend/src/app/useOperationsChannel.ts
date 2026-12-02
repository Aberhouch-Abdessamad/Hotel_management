import { useEffect, useRef } from 'react';
import type Echo from 'laravel-echo';
import { createEcho } from './echo';

/**
 * Subscribes the page to the auth-gated `operations` channel (Reverb) and
 * forwards the requested server event to `handler`. Handlers are stored in a
 * ref so re-connections don't churn on every render. The socket silently
 * degrades in environments without Reverb.
 */
export function useOperationsEvent(event: string, handler: (payload: unknown) => void): void {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    let echo: Echo<'reverb'> | null = null;

    try {
      echo = createEcho();
      // broadcastAs() prefixes server-side names with `.` on the wire.
      echo.private('operations').listen(`.${event}`, (payload: unknown) => {
        handlerRef.current(payload);
      });
    } catch {
      return; // no socket available; pages keep working off polling/manual refresh
    }

    return () => {
      try {
        echo?.leave('operations');
        echo?.disconnect();
      } catch {
        /* socket already closed */
      }
    };
  }, [event]);
}

/**
 * Refetch hook for boards: runs `refresh` when the backend signals a change
 * in one of `scopes` (OperationsUpdated event), or a room status changes.
 */
export function useOperationsRefresh(scopes: string[], refresh: () => void): void {
  const key = scopes.join(',');
  useOperationsEvent('operations.updated', (payload) => {
    const scope = (payload as { scope?: string })?.scope ?? '';
    if (key.split(',').includes(scope)) refresh();
  });
  useOperationsEvent('room.status.changed', () => {
    if (key.split(',').includes('rooms')) refresh();
  });
}
