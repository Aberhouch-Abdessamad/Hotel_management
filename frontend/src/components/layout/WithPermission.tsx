import { useAuth } from '../../app/providers/AuthProvider';
import { can } from '../../lib/permissions';
import type { ReactNode } from 'react';

/** Renders children only when the current user holds at least one permission. */
export function WithPermission({
  permissions,
  children,
  fallback = null,
}: {
  permissions: string[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { user } = useAuth();
  const allowed = permissions.some((p) => can(user, p));
  return <>{allowed ? children : fallback}</>;
}
