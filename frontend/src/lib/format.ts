import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { currentCurrency } from './settings';

dayjs.extend(relativeTime);

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—';
  return withTime ? dayjs(value).format('MMM D, YYYY HH:mm') : dayjs(value).format('MMM D, YYYY');
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs(value).fromNow();
}

export function formatMoney(value: number | null | undefined, currency = currentCurrency()): string {
  const amount = value ?? 0;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

/** "staff.user_created" → "User created" style wording for activity feeds. */
export function humanizeEvent(event: string): string {
  return event
    .split('.')
    .slice(1)
    .join(' ')
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || event;
}

export function humanizeKey(key: string): string {
  return key
    .split(/[_.]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(digits)}%`;
}

export function formatCompactMoney(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currentCurrency(), notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export const todayIso = (): string => dayjs().format('YYYY-MM-DD');
export const addDaysIso = (iso: string, n: number): string => dayjs(iso).add(n, 'day').format('YYYY-MM-DD');
