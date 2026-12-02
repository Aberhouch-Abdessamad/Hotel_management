import type { AuthUser } from '../types/auth';

/** Super Admins bypass granular checks server-side (Gate::before). */
export function can(user: AuthUser | null, permission: string): boolean {
  if (!user) return false;
  if (user.roles?.includes('Super Admin')) return true;
  return user.permissions?.includes(permission) ?? false;
}

export function canAny(user: AuthUser | null, permissions: string[]): boolean {
  return permissions.some((p) => can(user, p));
}
