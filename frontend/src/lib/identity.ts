import type { AuthUser } from '../types/auth';

/** Two-letter display initials, robust to single-word names. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const letters = parts.slice(0, 2).map((p) => p[0]);
  return letters.map((c) => c.toUpperCase()).join('') || '?';
}

/** Deterministic avatar tint per user id (consistent across the app). */
export function avatarColor(user: Pick<AuthUser, 'id'>): string {
  const palette = ['bg-primary-700', 'bg-accent-500', 'bg-info-500', 'bg-ok-500', 'bg-warn-500', 'bg-danger-500'];
  return palette[(user.id ?? 0) % palette.length];
}
