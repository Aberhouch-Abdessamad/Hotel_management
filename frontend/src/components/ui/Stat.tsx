import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const TONE_DOT = {
  neutral: null,
  danger: 'bg-danger-500',
  warning: 'bg-warn-500',
  success: 'bg-ok-500',
} as const;

/** One business figure. Tone is a small dot beside the label, backed by the hint text. */
export function StatTile({
  label,
  value,
  hint,
  to,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  to?: string;
  tone?: 'neutral' | 'danger' | 'warning' | 'success';
}) {
  const dot = TONE_DOT[tone];
  const body = (
    <div className={`lx-panel h-full px-4 py-3.5 ${to ? 'transition-colors hover:border-primary-300 dark:hover:border-primary-500/50' : ''}`}>
      <p className="flex items-center gap-1.5 text-sm text-muted">
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
  return to ? <Link to={to} className="block rounded-xl">{body}</Link> : body;
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div className="mb-5 flex gap-2 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} type="button" role="tab" aria-selected={value === t.value} className="lx-tab" onClick={() => onChange(t.value)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="lx-panel flex flex-col items-center gap-2 p-8 text-center">
      <p className="text-sm font-semibold text-ink">This view didn't load</p>
      <p className="max-w-md text-sm text-muted">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-1 text-sm font-medium text-primary-700 hover:underline dark:text-primary-300">
          Try again
        </button>
      )}
    </div>
  );
}
