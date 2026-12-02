import type { ReactNode } from 'react';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

/** Soft status pill: tinted background, no outline. Always carries a text label. */
const TONES: Record<Tone, string> = {
  neutral: 'bg-raised text-muted',
  success: 'bg-ok-100 text-ok-700 dark:bg-ok-500/15 dark:text-ok-300',
  warning: 'bg-warn-100 text-warn-700 dark:bg-warn-500/15 dark:text-warn-300',
  danger: 'bg-danger-100 text-danger-700 dark:bg-danger-500/15 dark:text-danger-300',
  info: 'bg-info-100 text-info-700 dark:bg-info-500/15 dark:text-info-300',
  accent: 'bg-primary-50 text-primary-700 dark:bg-primary-500/20 dark:text-primary-200',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
