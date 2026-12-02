import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, Info, TriangleAlert, XCircle, X } from 'lucide-react';

export type ToastLevel = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: number;
  level: ToastLevel;
  message: string;
}

interface ToastContextShape {
  push: (level: ToastLevel, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextShape | null>(null);

const LEVEL_STYLES: Record<ToastLevel, { icon: typeof Info; classes: string }> = {
  success: { icon: CheckCircle2, classes: 'border-ok-300 text-ok-700 dark:text-ok-300' },
  error: { icon: XCircle, classes: 'border-danger-300 text-danger-700 dark:text-danger-300' },
  warning: { icon: TriangleAlert, classes: 'border-warn-300 text-warn-700 dark:text-warn-300' },
  info: { icon: Info, classes: 'border-info-300 text-info-700 dark:text-info-300' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const push = useCallback((level: ToastLevel, message: string) => {
    const id = nextId.current++;
    setToasts((prev) => [...prev.slice(-3), { id, level, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const value = useMemo<ToastContextShape>(
    () => ({
      push,
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      warning: (m) => push('warning', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 top-4 z-[100] flex w-80 flex-col gap-2">
        {toasts.map((t) => {
          const { icon: Icon, classes } = LEVEL_STYLES[t.level];
          return (
            <div
              key={t.id}
              className={`animate-fade-up pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-surface px-3.5 py-3 shadow-card ${classes}`}
            >
              <Icon size={17} className="mt-0.5 shrink-0" />
              <p className="flex-1 text-sm leading-snug text-ink">{t.message}</p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="mt-0.5 text-subtle transition-colors hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextShape {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
