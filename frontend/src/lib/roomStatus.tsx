import type { ReactNode } from 'react';
import { AlertTriangle, BedDouble, Paintbrush, Sparkles, Wrench, CalendarClock } from 'lucide-react';
import type { RoomStatusValue } from '../api/rooms';
import { Badge } from '../components/ui/Badge';

type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

interface StatusMeta {
  label: string;
  tone: StatusTone;
  /** Tailwind bg class for the small status dot. */
  dot: string;
  icon: typeof BedDouble;
}

/**
 * Visual language for the room lifecycle. The *rules* live on the backend
 * (App\Support\RoomStatus); this mirror only decides how states render.
 */
export const ROOM_STATUS_META: Record<RoomStatusValue, StatusMeta> = {
  available: { label: 'Available', tone: 'success', dot: 'bg-ok-500', icon: Sparkles },
  reserved: { label: 'Reserved', tone: 'info', dot: 'bg-info-500', icon: CalendarClock },
  occupied: { label: 'Occupied', tone: 'accent', dot: 'bg-accent-500', icon: BedDouble },
  needs_cleaning: { label: 'Needs cleaning', tone: 'warning', dot: 'bg-warn-500', icon: AlertTriangle },
  cleaning: { label: 'Cleaning', tone: 'neutral', dot: 'bg-subtle', icon: Paintbrush },
  maintenance: { label: 'Maintenance', tone: 'danger', dot: 'bg-danger-500', icon: Wrench },
};

/** Mirrors App\Support\RoomStatus::transitions() for UI affordances. */
export const ROOM_STATUS_TRANSITIONS: Record<RoomStatusValue, RoomStatusValue[]> = {
  available: ['reserved', 'occupied', 'cleaning', 'maintenance'],
  reserved: ['available', 'occupied', 'maintenance', 'cleaning'],
  occupied: ['needs_cleaning', 'maintenance'],
  needs_cleaning: ['cleaning', 'maintenance'],
  cleaning: ['available', 'needs_cleaning', 'maintenance'],
  maintenance: ['available', 'needs_cleaning'],
};

export function RoomStatusPill({ status, className = '' }: { status: RoomStatusValue; className?: string }): ReactNode {
  const meta = ROOM_STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      <Badge tone={meta.tone}>{meta.label}</Badge>
    </span>
  );
}
