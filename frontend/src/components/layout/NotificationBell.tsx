import { useEffect, useReducer } from 'react';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

import { notificationList, notificationRead, notificationReadAll, type LxNotification } from '../../api/notifications';
import { Badge } from '../ui/Badge';
import { onNotification } from '../../app/notification-bus';

dayjs.extend(relativeTime);

type State = {
  unread: number;
  items: LxNotification[];
  loading: boolean;
  open: boolean;
};

type Action =
  | { type: 'loaded'; items: LxNotification[]; unread: number }
  | { type: 'open'; open: boolean }
  | { type: 'received'; n: LxNotification }
  | { type: 'marked'; id: string }
  | { type: 'allRead' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded':
      return { ...state, items: action.items, unread: action.unread, loading: false };
    case 'open':
      return { ...state, open: action.open };
    case 'received':
      return {
        ...state,
        items: [action.n, ...state.items].slice(0, 12),
        unread: state.unread + 1,
      };
    case 'marked':
      return {
        ...state,
        items: state.items.map((i) => (i.id === action.id ? { ...i, read_at: new Date().toISOString() } : i)),
        unread: Math.max(0, state.unread - 1),
      };
    case 'allRead':
      return {
        ...state,
        items: state.items.map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() })),
        unread: 0,
      };
  }
}

export function NotificationBell() {
  const [state, dispatch] = useReducer(reducer, { unread: 0, items: [], loading: false, open: false });

  // Live push updates from the realtime bus (fed by Reverb).
  useEffect(() => {
    return onNotification((n) => dispatch({ type: 'received', n }));
  }, []);

  // Load initial list once when the dropdown opens the first time.
  useEffect(() => {
    if (!state.open || state.loading || state.items.length > 0) return;
    dispatchLoaded();
    async function dispatchLoaded() {
      try {
        const page = await notificationList({ per_page: 10 });
        const unread = (page as { unread_count?: number }).unread_count
          ?? page.data.filter((n) => !n.read_at).length;
        dispatch({ type: 'loaded', items: page.data, unread });
      } catch {
        /* bell renders with whatever it has; silent retry next open */
      }
    }
  }, [state.open, state.loading, state.items.length]);

  const markRead = async (n: LxNotification) => {
    if (n.read_at || !n.id) return;
    try {
      await notificationRead(n.id);
      dispatch({ type: 'marked', id: n.id });
    } catch {
      /* optimistic badge already correct; server read state syncs next load */
    }
  };

  const markAll = async () => {
    try {
      await notificationReadAll();
      dispatch({ type: 'allRead' });
    } catch {
      /* next open resyncs */
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => dispatch({ type: 'open', open: !state.open })}
        className="relative rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"
      >
        <Bell size={17} />
        {state.unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger-500 px-1 text-[9px] font-bold text-white">
            {state.unread > 9 ? '9+' : state.unread}
          </span>
        )}
      </button>

      {state.open && (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => dispatch({ type: 'open', open: false })}
          />
          <div className="animate-fade-up absolute right-0 top-11 z-50 w-96 rounded-2xl border border-line bg-surface shadow-pop">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-xs font-bold text-muted">Notifications</p>
              <button
                type="button"
                onClick={markAll}
                className="flex items-center gap-1 text-[11px] font-semibold text-accent-600 transition-colors hover:text-accent-400 dark:text-accent-300"
              >
                <CheckCheck size={12} /> Mark all read
              </button>
            </div>
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {state.items.length === 0 && (
                <li className="flex flex-col items-center gap-1.5 py-10 text-subtle">
                  <Inbox size={20} />
                  <p className="text-xs">No notifications yet</p>
                </li>
              )}
              {state.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => markRead(n)}
                    className={`flex w-full flex-col items-start gap-1 px-4 py-3 text-left transition-colors hover:bg-raised ${
                      !n.read_at ? 'bg-accent-50/60 dark:bg-accent-900/10' : ''
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">{n.title}</span>
                      <span className="text-[10px] text-subtle">{dayjs(n.created_at).fromNow()}</span>
                    </span>
                    {n.message && <span className="text-xs leading-snug text-muted">{n.message}</span>}
                    <span className="mt-0.5">
                      <Badge tone={n.level === 'danger' ? 'danger' : n.level === 'warning' ? 'warning' : n.level === 'success' ? 'success' : 'info'}>
                        {n.type.replaceAll('_', ' ')}
                      </Badge>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
