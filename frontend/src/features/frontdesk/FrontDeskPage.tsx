import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BedDouble, ConciergeBell, LogIn, LogOut, Plus, UserPlus } from 'lucide-react';

import { checkIn, checkOut, checkoutPreview, frontDeskBoard, type CheckoutPreview } from '../../api/frontdesk';
import type { Reservation } from '../../api/reservations';
import { ID_TYPES } from '../../api/guests';
import { PAYMENT_METHODS, type PaymentMethod } from '../../api/billing';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney, todayIso } from '../../lib/format';
import { ROOM_STATUS_META } from '../../lib/roomStatus';
import type { RoomStatusValue } from '../../api/rooms';
import { RESERVATION_META, humanize } from '../../lib/statusMeta';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { errorText, fieldErrors, newIdempotencyKey, useResource } from '../../lib/useResource';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { ErrorState, StatTile, Tabs } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { CheckboxField, FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { ReservationForm } from '../reservations/ReservationForm';
import { AddServiceModal, ReservationDrawer } from '../reservations/ReservationsPage';

type Tab = 'arrivals' | 'departures' | 'in_house' | 'departed_today';

export function FrontDeskPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('arrivals');
  const { data, loading, error, refresh, reload } = useResource(frontDeskBoard, []);
  useOperationsRefresh(['frontdesk', 'reservations', 'housekeeping', 'rooms', 'services'], refresh);

  const [checkingIn, setCheckingIn] = useState<Reservation | null>(null);
  const [checkingOut, setCheckingOut] = useState<Reservation | null>(null);
  const [service, setService] = useState<Reservation | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const rows = data?.[tab] ?? [];

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader
        title="Front Desk"
        description="Check guests in and out."
        actions={can(user, 'frontdesk.checkin') && can(user, 'reservations.manage') ? <Button onClick={() => setWalkIn(true)}><UserPlus size={15} /> Walk-in</Button> : undefined}
      />

      {data && (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Arrivals pending" value={data.arrivals.length} hint={`${data.arrivals.filter((r) => !roomsReady(r)).length} room(s) not ready`} icon={<LogIn size={15} />} tone={data.arrivals.some((r) => !roomsReady(r)) ? 'warning' : 'neutral'} />
          <StatTile label="Departures pending" value={data.departures.length} hint={data.departures.some((r) => r.check_out_date < todayIso()) ? 'Includes overstays' : 'Due today'} icon={<LogOut size={15} />} />
          <StatTile label="In-house" value={data.in_house.length} hint={`${data.in_house.reduce((s, r) => s + r.adults + r.children, 0)} guests`} icon={<BedDouble size={15} />} />
          <StatTile label="Departed today" value={data.departed_today.length} icon={<ConciergeBell size={15} />} />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'arrivals', label: `Arrivals${data ? ` (${data.arrivals.length})` : ''}` },
        { value: 'departures', label: `Departures${data ? ` (${data.departures.length})` : ''}` },
        { value: 'in_house', label: `In-house${data ? ` (${data.in_house.length})` : ''}` },
        { value: 'departed_today', label: 'Departed today' },
      ]} />

      {error && !data ? <ErrorState message={error} onRetry={() => void reload()} /> : loading && !data ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : rows.length === 0 ? (
        <div className="lx-panel p-8"><EmptyState icon={<ConciergeBell size={18} />} title={tab === 'arrivals' ? 'No arrivals waiting' : tab === 'departures' ? 'No departures pending' : 'Nobody here yet'} /></div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="lx-panel flex flex-wrap items-center gap-5 px-5 py-4">
              <span className="w-14 shrink-0 text-2xl font-semibold tabular-nums text-ink">{r.rooms?.map((x) => x.room_number).join(' ')}</span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenId(r.id)}>
                <p className="flex items-center gap-2 font-medium text-ink">{r.guest?.full_name} {r.status === 'pending' && <StatusBadge meta={RESERVATION_META[r.status]} />}</p>
                <p className="text-xs text-subtle">{r.reference} · {formatDate(r.check_in_date)} → {formatDate(r.check_out_date)} · {r.nights}n · {r.adults + r.children} guest(s){r.special_requests ? ' · has requests' : ''}</p>
              </button>
              <div className="flex flex-wrap gap-1.5">
                {r.rooms?.map((room) => {
                  const meta = ROOM_STATUS_META[room.room_status as RoomStatusValue];
                  return (
                    <span key={room.id} className="inline-flex items-center gap-1.5 text-sm">
                      <span className={`h-1.5 w-1.5 rounded-full ${meta?.dot}`} /><span className="text-muted">{meta?.label}</span>
                    </span>
                  );
                })}
              </div>
              {r.money && tab !== 'arrivals' && (
                <div className="text-right text-xs">
                  <p className="text-subtle">Folio</p>
                  <p className="font-semibold tabular-nums text-ink">{r.invoice ? formatMoney(r.invoice.balance_due) : '—'}</p>
                </div>
              )}
              <div className="flex gap-1.5">
                {tab === 'arrivals' && can(user, 'frontdesk.checkin') && (
                  r.status === 'pending'
                    ? <Button size="sm" variant="secondary" onClick={() => setOpenId(r.id)}>Confirm first</Button>
                    : <Button size="sm" onClick={() => setCheckingIn(r)} disabled={!roomsReady(r)} title={roomsReady(r) ? undefined : 'Room not clean / vacant yet'}><LogIn size={13} /> Check in</Button>
                )}
                {(tab === 'departures' || tab === 'in_house') && (
                  <>
                    {can(user, 'services.order') && <Button size="sm" variant="secondary" onClick={() => setService(r)}><Plus size={13} /> Service</Button>}
                    {can(user, 'frontdesk.checkout') && <Button size="sm" variant={tab === 'departures' ? 'primary' : 'secondary'} onClick={() => setCheckingOut(r)}><LogOut size={13} /> Check out</Button>}
                  </>
                )}
                {tab === 'departed_today' && r.invoice && can(user, 'billing.view') && <Link to={`/billing?open=${r.invoice.id}`}><Button size="sm" variant="secondary">{r.invoice.number}</Button></Link>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {checkingIn && <CheckInModal reservation={checkingIn} onClose={() => setCheckingIn(null)} onDone={() => { setCheckingIn(null); void refresh(); }} />}
      {checkingOut && <CheckOutModal reservation={checkingOut} onClose={() => setCheckingOut(null)} onDone={() => { setCheckingOut(null); void refresh(); }} />}
      {service && <AddServiceModal reservation={service} onClose={() => setService(null)} onDone={() => { setService(null); void refresh(); }} />}
      {walkIn && <ReservationForm mode="walk_in" onClose={() => setWalkIn(false)} onSaved={() => { setWalkIn(false); setTab('in_house'); void refresh(); }} />}
      {openId && <ReservationDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void refresh()} />}
    </div>
  );
}

const roomsReady = (r: Reservation) => (r.rooms ?? []).every((x) => ['available', 'reserved'].includes(x.room_status));

/* ------------------------------------------------------------------------ */

function CheckInModal({ reservation, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const g = reservation.guest;
  const [form, setForm] = useState({
    full_name: g?.full_name ?? '', email: g?.email ?? '', phone: g?.phone ?? '', nationality: g?.nationality ?? '',
    id_type: g?.id_type ?? 'passport', id_number: g?.id_number ?? '', notes: '',
  });
  const [verified, setVerified] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setSaving(true);
    setErrors({});
    try {
      const r = await checkIn(reservation.id, Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v || undefined])));
      toast.success(`${r.guest?.full_name} checked in — room ${r.rooms?.map((x) => x.room_number).join(', ')}.`);
      onDone();
    } catch (e) {
      setErrors(fieldErrors(e));
      toast.error(errorText(e, 'Check-in failed'));
    } finally {
      setSaving(false);
    }
  };

  const deposit = reservation.money;
  return (
    <Modal open onClose={onClose} title={`Check in · ${reservation.reference}`} wide footer={
      <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!verified || !form.id_number.trim()}>Complete check-in</Button></>
    }>
      {errors.rooms && <p className="mb-3 rounded-lg bg-danger-100 px-3 py-2 text-sm text-danger-700 dark:bg-danger-500/15 dark:text-danger-300">{errors.rooms}</p>}
      <div className="grid gap-5 md:grid-cols-5">
        <div className="space-y-3 md:col-span-3">
          <p className="text-xs font-medium text-muted">Verify guest</p>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Full name" className="col-span-2"><Input value={form.full_name} onChange={set('full_name')} /></FormField>
            <FormField label="Email" error={errors.email}><Input value={form.email} onChange={set('email')} /></FormField>
            <FormField label="Phone"><Input value={form.phone} onChange={set('phone')} /></FormField>
            <FormField label="Nationality"><Input value={form.nationality} onChange={set('nationality')} /></FormField>
            <FormField label="ID type"><Select value={form.id_type} options={ID_TYPES} onChange={set('id_type')} /></FormField>
            <FormField label="ID number" required error={errors.id_number} className="col-span-2"><Input value={form.id_number} onChange={set('id_number')} placeholder="As shown on the document" /></FormField>
            <FormField label="Desk notes" className="col-span-2"><Textarea className="min-h-14" value={form.notes} onChange={set('notes')} /></FormField>
          </div>
          <CheckboxField label="I have seen the identity document and it matches the guest" checked={verified} onChange={setVerified} />
        </div>
        <div className="space-y-3 md:col-span-2">
          <p className="text-xs font-medium text-muted">Rooms</p>
          {reservation.rooms?.map((r) => {
            const meta = ROOM_STATUS_META[r.room_status as RoomStatusValue];
            const ready = ['available', 'reserved'].includes(r.room_status);
            return (
              <div key={r.id} className={`rounded-lg border p-3 ${ready ? 'border-ok-300' : 'border-danger-300'}`}>
                <p className="font-semibold text-ink">Room {r.room_number} · {r.room_type}</p>
                <p className={`text-xs ${ready ? 'text-ok-700 dark:text-ok-300' : 'text-danger-700 dark:text-danger-300'}`}>{meta?.label}{ready ? ' — ready' : ' — not ready'}</p>
              </div>
            );
          })}
          <p className="text-xs font-medium text-muted">Stay</p>
          <p className="text-sm text-ink">{formatDate(reservation.check_in_date)} → {formatDate(reservation.check_out_date)} · {reservation.nights} nights</p>
          {reservation.special_requests && <p className="rounded-lg bg-accent-50 px-3 py-2 text-sm dark:bg-accent-900/30">“{reservation.special_requests}”</p>}
          {deposit && (
            <p className="text-sm text-muted">Booking total {formatMoney(deposit.total_amount)} · received {formatMoney(deposit.paid)}
              {deposit.paid !== null && deposit.paid < deposit.deposit_required - 0.01 && <span className="mt-1 flex items-center gap-1 text-warn-700 dark:text-warn-300"><AlertTriangle size={12} /> Deposit below the requested {formatMoney(deposit.deposit_required)}</span>}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function CheckOutModal({ reservation, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const key = useRef(newIdempotencyKey());
  const preview = useResource<CheckoutPreview>(() => checkoutPreview(reservation.id), [reservation.id]);
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [reference, setReference] = useState('');
  const [settleLater, setSettleLater] = useState(false);
  const [saving, setSaving] = useState(false);

  const inv = preview.data?.invoice;
  const balance = inv?.balance_due ?? 0;
  const pay = amount ?? (balance > 0 ? balance.toFixed(2) : '0');
  const remaining = Math.max(0, balance - Number(pay || 0));

  const submit = async () => {
    setSaving(true);
    try {
      const res = await checkOut(reservation.id, {
        payment: Number(pay) > 0 ? { amount: Number(pay), method, reference: reference || undefined } : undefined,
        settle_later: settleLater,
      }, key.current);
      toast.success(`Checked out. Invoice ${res.invoice.number} ${res.invoice.balance_due > 0 ? `issued with ${formatMoney(res.invoice.balance_due)} due` : 'paid in full'}; housekeeping notified.`);
      onDone();
    } catch (e) {
      toast.error(errorText(e, 'Check-out failed'));
      key.current = newIdempotencyKey();
    } finally {
      setSaving(false);
    }
  };

  const grouped = (inv?.items ?? []).reduce<Record<string, { label: string; amount: number; count: number }>>((acc, i) => {
    const k = i.type === 'accommodation' ? i.description : `${i.type}:${i.id}`;
    acc[k] ??= { label: i.type === 'accommodation' ? `${i.description}` : i.description, amount: 0, count: 0 };
    acc[k].amount += i.amount;
    acc[k].count += 1;
    return acc;
  }, {});

  return (
    <Modal open onClose={onClose} title={`Check out · ${reservation.guest?.full_name}`} wide footer={
      <>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => void submit()} loading={saving} disabled={!inv || (remaining > 0.009 && !settleLater)}>
          {Number(pay) > 0 ? `Take ${formatMoney(Number(pay))} & check out` : 'Check out'}
        </Button>
      </>
    }>
      {preview.loading ? <Skeleton className="h-48" /> : preview.error ? <ErrorState message={preview.error} /> : inv && (
        <div className="grid gap-5 md:grid-cols-5">
          <div className="md:col-span-3">
            {preview.data?.early_departure && (
              <p className="mb-3 rounded-lg bg-warn-100 px-3 py-2 text-sm text-warn-700 dark:bg-warn-500/15 dark:text-warn-300">
                Early departure: booked until {formatDate(preview.data.booked_check_out)}. Only nights up to {formatDate(preview.data.charged_check_out)} are charged; the remaining nights are released.
              </p>
            )}
            <p className="mb-2 text-xs font-medium text-muted">Final folio · {inv.number}</p>
            <ul className="divide-y divide-line rounded-lg border border-line text-sm">
              {Object.entries(grouped).map(([k, g]) => (
                <li key={k} className="flex justify-between px-3 py-2">
                  <span className="text-ink">{g.label}{g.count > 1 && <span className="text-subtle"> · {g.count} nights</span>}</span>
                  <span className={`tabular-nums ${g.amount < 0 ? 'text-ok-700 dark:text-ok-300' : 'text-ink'}`}>{formatMoney(g.amount)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-muted"><dt>Charges</dt><dd className="tabular-nums">{formatMoney(inv.subtotal)}</dd></div>
              {inv.discount_amount > 0 && <div className="flex justify-between text-muted"><dt>Credits</dt><dd className="tabular-nums">− {formatMoney(inv.discount_amount)}</dd></div>}
              <div className="flex justify-between text-muted"><dt>Tax {inv.tax_rate}%</dt><dd className="tabular-nums">{formatMoney(inv.tax_amount)}</dd></div>
              <div className="flex justify-between font-bold text-ink"><dt>Total</dt><dd className="tabular-nums">{formatMoney(inv.total_amount)}</dd></div>
              <div className="flex justify-between text-muted"><dt>Already received</dt><dd className="tabular-nums">− {formatMoney(inv.paid_amount)}</dd></div>
              <div className="flex justify-between text-base font-bold text-ink"><dt>Balance due</dt><dd className="tabular-nums">{formatMoney(balance)}</dd></div>
            </dl>
          </div>
          <div className="space-y-3 md:col-span-2">
            <p className="text-xs font-medium text-muted">Settlement</p>
            <FormField label="Amount received"><Input type="number" min={0} step="0.01" value={pay} onChange={(e) => setAmount(e.target.value)} /></FormField>
            <FormField label="Method"><Select value={method} options={PAYMENT_METHODS} onChange={(e) => setMethod(e.target.value as PaymentMethod)} /></FormField>
            <FormField label="Transaction reference"><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Card / transfer ref" /></FormField>
            {remaining > 0.009 && (
              can(user, 'billing.manage')
                ? <CheckboxField label={`Transfer ${formatMoney(remaining)} to receivables (settle later)`} checked={settleLater} onChange={setSettleLater} />
                : <p className="rounded-lg bg-warn-100 px-3 py-2 text-xs text-warn-700 dark:bg-warn-500/15 dark:text-warn-300">{formatMoney(remaining)} remains. Settle in full, or ask a billing manager to release the guest on account.</p>
            )}
            <p className="text-xs text-subtle">On completion the invoice is issued, rooms move to Needs Cleaning and a turnover task is created. Payment method: {humanize(method)}.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
