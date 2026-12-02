import type { ReservationStatus } from '../api/reservations';
import type { InvoiceStatus } from '../api/billing';
import type { HkStatus, MtStatus, Priority } from '../api/operations';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

export const RESERVATION_META: Record<ReservationStatus, { label: string; tone: Tone; bar: string }> = {
  pending: { label: 'Pending', tone: 'warning', bar: 'bg-surface border border-dashed border-warn-500 text-warn-700 dark:text-warn-300' },
  confirmed: { label: 'Confirmed', tone: 'info', bar: 'bg-info-100 border-info-500 text-info-700 dark:bg-info-500/20 dark:text-info-300' },
  checked_in: { label: 'Checked in', tone: 'accent', bar: 'bg-accent-100 border-accent-500 text-accent-800 dark:bg-accent-400/25 dark:text-accent-200' },
  checked_out: { label: 'Checked out', tone: 'neutral', bar: 'bg-raised border-subtle text-muted' },
  cancelled: { label: 'Cancelled', tone: 'danger', bar: 'bg-danger-100 border-danger-500 text-danger-700' },
  no_show: { label: 'No show', tone: 'danger', bar: 'bg-danger-100 border-danger-500 text-danger-700' },
};

export const INVOICE_META: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Open', tone: 'neutral' },
  issued: { label: 'Issued', tone: 'info' },
  partially_paid: { label: 'Partially paid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  overdue: { label: 'Overdue', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const HK_META: Record<HkStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warning' },
  assigned: { label: 'Assigned', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'accent' },
  completed: { label: 'Awaiting inspection', tone: 'neutral' },
  inspected: { label: 'Inspected', tone: 'success' },
};

export const MT_META: Record<MtStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'warning' },
  assigned: { label: 'Assigned', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'accent' },
  completed: { label: 'Awaiting verification', tone: 'neutral' },
  verified: { label: 'Verified', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const PRIORITY_META: Record<Priority, { label: string; tone: Tone }> = {
  low: { label: 'Low', tone: 'neutral' },
  normal: { label: 'Normal', tone: 'info' },
  high: { label: 'High', tone: 'warning' },
  urgent: { label: 'Urgent', tone: 'danger' },
};

export const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
