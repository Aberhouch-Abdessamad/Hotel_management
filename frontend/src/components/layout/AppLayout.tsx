import { Outlet, Navigate } from 'react-router-dom';
import { LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTheme } from '../../app/providers/ThemeProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { Sidebar } from './Sidebar';
import { NotificationBell } from './NotificationBell';
import { initials, avatarColor } from '../../lib/identity';
import { ApiError } from '../../types/common';
import { useRealtimeNotifications } from '../../app/useRealtimeNotifications';
import { useHotelSettings } from '../../lib/settings';

export function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  useRealtimeNotifications();
  useHotelSettings(); // currency & policies for every module

  const handleLogout = async () => {
    try {
      await logout();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Logout failed');
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-page">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-6">
          <p className="hidden text-sm text-muted sm:block">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>

          <div className="flex items-center gap-1">
            <NotificationBell />
            <button
              type="button"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              onClick={toggleTheme}
              className="rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div className="group relative">
              <button
                type="button"
                className="ml-1 flex items-center gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2.5 transition-colors hover:bg-raised"
              >
                <span className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold text-white ${avatarColor(user ?? { id: 0 })}`}>
                  {user ? initials(user.name) : '?'}
                </span>
                <span className="hidden text-left md:block">
                  <span className="block text-xs font-bold text-ink">{user?.name}</span>
                  <span className="block text-[10px] text-subtle">{user?.roles[0]}</span>
                </span>
              </button>

              <div className="invisible absolute right-0 top-full z-50 w-52 translate-y-1 rounded-xl border border-line bg-surface p-1.5 opacity-0 shadow-pop transition-all group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                <div className="border-b border-line px-3 py-2">
                  <p className="text-xs font-bold text-ink">{user?.name}</p>
                  <p className="truncate text-[10px] text-subtle">{user?.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-danger-700 transition-colors hover:bg-danger-100 dark:text-danger-300 dark:hover:bg-danger-500/10"
                >
                  <LogOut size={13} /> Sign out
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/** Route-level guard: only authenticated users pass. */
export function RequireAuth() {
  const { status } = useAuth();
  if (status === 'loading') {
    return <div className="grid h-screen place-items-center bg-page text-subtle">Loading LUXORA…</div>;
  }
  if (status === 'guest') {
    return <Navigate to="/login" replace />;
  }
  return <AppLayout />;
}
