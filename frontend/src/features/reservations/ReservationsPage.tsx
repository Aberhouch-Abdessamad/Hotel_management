import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpenText, CalendarCheck2, CircleSlash, Plus, ReceiptText } from 'lucide-react';

import {
  reservationCancel, reservationConfirm, reservationDeposit, reservationList, reservationNoShow,
  reservationShow, RESERVATION_SOURCES, type Reservation,
} from '../../api/reservations';
import { orderCreate, orderList, serviceList, type HotelService, type ServiceOrder } from '../../api/operations';
import { PAYMENT_METHODS, type PaymentMethod } from '../../api/billing';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney, formatRelative, todayIso } from '../../lib/format';
import { RESERVATION_META, humanize } from '../../lib/statusMeta';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { errorText, newIdempotencyKey, useResource } from '../../lib/useResource';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Drawer, KeyValue, Section } from '../../components/ui/Drawer';
import { FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { ReservationForm } from './ReservationForm';

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'pending,confirmed', label: 'Upcoming (pending + confirmed)' },
  ...Object.entries(RESERVATION_META).map(([value, m]) => ({ value, label: m.label })),
];

export function ReservationsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [from, setFrom] = useState('');
  const [source, setSource] = useState('');
  const [creating, setCreating] = useState(false);
  const openId = params.get('open') ? Number(params.get('open')) : null;

  const { data, loading, refresh } = useResource(
    () => reservationList({ page, per_page: 15, search: search || undefined, status: status || undefined, from: from || undefined, source: source || undefined, sort: from ? 'check_in_date' : 'created_at', dir: from ? 'asc' : 'desc' }),
    [page, search, status, from, source],
  );
  useOperationsRefresh(['reservations', 'frontdesk'], refresh);

  const setOpen = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('open', String(id)); else next.delete('open');
    setParams(next, { replace: true });
  };

  const columns = useMemo<Column<Reservation>[]>(() => [
    {
      key: 'ref', header: 'Reservation', render: (r) => (
        <button type="button" className="text-left" onClick={() => setOpen(r.id)}>
          <p className="font-semibold text-ink hover:text-accent-600 dark:hover:text-accent-300">{r.guest?.full_name}</p>
          <p className="text-xs text-subtle">{r.reference} · {RESERVATION_SOURCES.find((s) => s.value === r.source)?.label}</p>
        </button>
      ),
    },
    { key: 'stay', header: 'Stay', sortValue: (r) => r.check_in_date, render: (r) => <span className="whitespace-nowrap">{formatDate(r.check_in_date)} → {formatDate(r.check_out_date)}<span className="block text-xs text-subtle">{r.nights} night{r.nights === 1 ? '' : 's'} · {r.adults + r.children} guest{r.adults + r.children === 1 ? '' : 's'}</span></span> },
    { key: 'rooms', header: 'Rooms', render: (r) => <span className="tabular-nums">{r.rooms?.map((x) => x.room_number).join(', ')}<span className="block text-xs text-subtle">{[...new Set(r.rooms?.map((x) => x.room_type))].join(', ')}</span></span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge meta={RESERVATION_META[r.status]} /> },
    {
      key: 'money', header: 'Total', className: 'text-right', headerClassName: 'text-right', sortValue: (r) => r.money?.total_amount ?? 0,
      render: (r) => r.money ? (
        <span className="tabular-nums">{formatMoney(r.money.total_amount)}
          {r.money.balance !== null && r.money.balance > 0.009 && !['cancelled', 'no_show'].includes(r.status) && <span className="block text-xs text-subtle">{formatMoney(r.money.paid)} paid</span>}
        </span>
      ) : '—',
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [params]);

  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader title="Reservations" description="Find, book and change stays." />
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        loading={loading && !data}
        rowKey={(r) => r.id}
        page={data}
        onPageChange={setPage}
        emptyIcon={<BookOpenText size={18} />}
        emptyTitle="No reservations match"
        emptyDescription="Adjust filters or create a new reservation."
        toolbar={
          <>
            <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Reference, guest or room…" className="w-64" />
            <select className="lx-input h-10 w-56" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Status">
              {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <select className="lx-input h-10 w-36" value={source} onChange={(e) => { setPage(1); setSource(e.target.value); }} aria-label="Source">
              <option value="">All sources</option>
              {RESERVATION_SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-muted">Staying from
              <input type="date" className="lx-input h-10 w-40" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} />
            </label>
            {can(user, 'reservations.manage') && <Button className="ml-auto" onClick={() => setCreating(true)}><Plus size={15} /> New reservation</Button>}
          </>
        }
      />

      {creating && <ReservationForm mode="create" onClose={() => setCreating(false)} onSaved={(r) => { setCreating(false); void refresh(); setOpen(r.id); }} />}
      {openId && <ReservationDrawer id={openId} onClose={() => setOpen(null)} onChanged={() => void refresh()} />}
    </div>
  );
}

/* ------------------------------------------------------------------------ */

export function ReservationDrawer({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data: r, setData, loading, refresh } = useResource(() => reservationShow(id), [id]);
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const orders = useResource(() => (can(user, 'services.view') ? orderList({ reservation_id: id, per_page: 50 }).then((x) => x.data) : Promise.resolve([] as ServiceOrder[])), [id]);

  const act = async (label: string, fn: () => Promise<Reservation>, done: string) => {
    setBusy(label);
    try {
      setData(await fn());
      toast.success(done);
      onChanged();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const manage = can(user, 'reservations.manage');
  const modifiable = r && ['pending', 'confirmed'].includes(r.status);

  return (
    <Drawer
      open
      onClose={onClose}
      title={r ? <span className="flex items-center gap-2">{r.guest?.full_name}<StatusBadge meta={RESERVATION_META[r.status]} /></span> : 'Reservation'}
      subtitle={r ? `${r.reference} · booked ${formatRelative(r.created_at)}${r.created_by ? ` by ${r.created_by}` : ''}` : undefined}
    >
      {loading || !r ? <p className="text-sm text-subtle">Loading…</p> : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            {manage && r.status === 'pending' && <Button size="sm" onClick={() => void act('confirm', () => reservationConfirm(r.id), 'Reservation confirmed.')} loading={busy === 'confirm'}><CalendarCheck2 size={13} /> Confirm</Button>}
            {manage && modifiable && <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Modify</Button>}
            {r.status === 'confirmed' && r.check_in_date <= todayIso() && can(user, 'frontdesk.checkin') && <Link to="/front-desk"><Button size="sm" variant="accent">Go to check-in</Button></Link>}
            {r.status === 'checked_in' && can(user, 'frontdesk.checkout') && <Link to="/front-desk"><Button size="sm" variant="accent">Go to check-out</Button></Link>}
            {manage && modifiable && <Button size="sm" variant="secondary" onClick={() => setDepositOpen(true)}>Record deposit</Button>}
            {can(user, 'services.order') && ['confirmed', 'checked_in'].includes(r.status) && <Button size="sm" variant="secondary" onClick={() => setServiceOpen(true)}>Add service</Button>}
            {manage && r.status === 'confirmed' && r.check_in_date <= todayIso() && <Button size="sm" variant="ghost" onClick={() => void act('noshow', () => reservationNoShow(r.id), 'Marked as no-show; rooms released.')} loading={busy === 'noshow'}><CircleSlash size={13} /> No-show</Button>}
            {can(user, 'reservations.cancel') && modifiable && <Button size="sm" variant="danger" onClick={() => setCancelling(true)}>Cancel</Button>}
          </div>

          <Section title="Stay">
            <KeyValue items={[
              { label: 'Arrival', value: formatDate(r.check_in_date) },
              { label: 'Departure', value: formatDate(r.check_out_date) },
              { label: 'Nights', value: r.nights },
              { label: 'Guests', value: `${r.adults} adult${r.adults === 1 ? '' : 's'}${r.children ? `, ${r.children} child${r.children === 1 ? '' : 'ren'}` : ''}` },
              { label: 'Source', value: humanize(r.source) },
              { label: 'Checked in', value: r.checked_in_at ? formatDate(r.checked_in_at, true) : '—' },
            ]} />
            {r.special_requests && <p className="mt-3 rounded-lg bg-accent-50 px-3 py-2 text-sm text-ink dark:bg-accent-900/30">“{r.special_requests}”</p>}
            {r.cancellation_reason && <p className="mt-3 rounded-lg bg-danger-100 px-3 py-2 text-sm text-danger-700 dark:bg-danger-500/15 dark:text-danger-300">Cancelled: {r.cancellation_reason}</p>}
          </Section>

          <Section title="Guest">
            <KeyValue items={[
              { label: 'Email', value: r.guest?.email ?? '—' },
              { label: 'Phone', value: r.guest?.phone ?? '—' },
              { label: 'Nationality', value: r.guest?.nationality ?? '—' },
              { label: 'ID', value: r.guest?.id_number ? `${humanize(r.guest.id_type ?? '')} · ${r.guest.id_number}` : r.guest?.id_type ? 'On file' : 'Not recorded' },
            ]} />
          </Section>

          <Section title="Rooms & nightly rates">
            <div className="space-y-2">
              {r.rooms?.map((line) => (
                <div key={line.id} className="rounded-lg border border-line p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-ink"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: line.color_hex }} />Room {line.room_number} · {line.room_type}</span>
                    {line.subtotal !== null && <span className="tabular-nums">{formatMoney(line.subtotal)}</span>}
                  </div>
                  {line.nightly_rates && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {line.nightly_rates.map((n) => (
                        <span key={n.date} title={n.rules.join(', ') || 'Base rate'} className="rounded-md bg-raised px-2 py-1 text-[11px] tabular-nums text-muted">
                          {formatDate(n.date).replace(/, \d{4}$/, '')} <span className="font-semibold text-ink">{formatMoney(n.rate)}</span>{n.rules.length > 0 && <span className="text-accent-600 dark:text-accent-300"> •</span>}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Section>

          {r.money && (
            <Section title="Charges & payments" action={r.invoice && can(user, 'billing.view') ? <Link to={`/billing?open=${r.invoice.id}`} className="text-xs font-semibold text-accent-600 hover:underline dark:text-accent-300"><ReceiptText size={12} className="mr-1 inline" />{r.invoice.number}</Link> : null}>
              <dl className="space-y-1 rounded-lg border border-line p-3 text-sm">
                <MoneyRow label="Accommodation" value={r.money.subtotal} />
                {r.money.discount_amount > 0 && <MoneyRow label={`Discount ${r.money.discount_code ?? (r.money.discount_type === 'percent' ? `${r.money.discount_value}%` : '')}`} value={-r.money.discount_amount} />}
                <MoneyRow label={`Tax ${r.money.tax_rate}%`} value={r.money.tax_amount} />
                <MoneyRow label="Booking total" value={r.money.total_amount} strong />
                <MoneyRow label="Deposit requested" value={r.money.deposit_required} muted />
                <MoneyRow label="Received (net)" value={r.money.paid ?? 0} />
              </dl>
              {r.payments && r.payments.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {r.payments.map((p) => (
                    <li key={p.id} className="flex justify-between text-muted">
                      <span>{formatDate(p.paid_at, true)} · {humanize(p.type)} · {humanize(p.method)}{p.reference ? ` · ${p.reference}` : ''}</span>
                      <span className={`tabular-nums ${p.type === 'refund' ? 'text-danger-500' : 'text-ink'}`}>{formatMoney(p.signed_amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {orders.data && orders.data.length > 0 && (
            <Section title="Services">
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {orders.data.map((o) => (
                  <li key={o.id} className="flex justify-between px-3 py-2">
                    <span>{o.service?.name} × {o.quantity} <Badge tone={o.status === 'cancelled' ? 'danger' : o.status === 'delivered' ? 'success' : 'info'}>{o.status}</Badge></span>
                    <span className="tabular-nums">{formatMoney(o.total)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Status history">
            <ol className="relative space-y-3 border-l border-line pl-4">
              {r.history?.map((h) => (
                <li key={h.id} className="text-sm">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent-400" />
                  <p className="text-ink">{h.from && h.from !== h.to ? <>{RESERVATION_META[h.from as Reservation['status']]?.label} → </> : null}<span className="font-semibold">{RESERVATION_META[h.to as Reservation['status']]?.label}</span></p>
                  <p className="text-xs text-subtle">{h.note} · {h.user ?? 'System'} · {formatDate(h.at, true)}</p>
                </li>
              ))}
            </ol>
          </Section>
        </>
      )}

      {editing && r && <ReservationForm mode="edit" reservation={r} onClose={() => setEditing(false)} onSaved={(x) => { setEditing(false); setData(x); onChanged(); }} />}
      {cancelling && r && <CancelModal reservation={r} onClose={() => setCancelling(false)} onDone={(x) => { setCancelling(false); setData(x); onChanged(); }} />}
      {depositOpen && r && <DepositModal reservation={r} onClose={() => setDepositOpen(false)} onDone={() => { setDepositOpen(false); void refresh(); onChanged(); }} />}
      {serviceOpen && r && <AddServiceModal reservation={r} onClose={() => setServiceOpen(false)} onDone={() => { setServiceOpen(false); void orders.refresh(); void refresh(); }} />}
    </Drawer>
  );
}

function MoneyRow({ label, value, strong, muted }: { label: string; value: number; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'font-bold text-ink' : muted ? 'text-subtle' : 'text-muted'}`}>
      <dt>{label}</dt><dd className="tabular-nums">{value < 0 ? `− ${formatMoney(-value)}` : formatMoney(value)}</dd>
    </div>
  );
}

function CancelModal({ reservation, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: (r: Reservation) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      onDone(await reservationCancel(reservation.id, reason));
      toast.success('Reservation cancelled; rooms released.');
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  const held = reservation.money?.paid ?? 0;
  return (
    <Modal open onClose={onClose} title={`Cancel ${reservation.reference}`} footer={<><Button variant="secondary" onClick={onClose}>Keep reservation</Button><Button variant="danger" onClick={() => void submit()} loading={saving} disabled={reason.trim().length < 3}>Cancel reservation</Button></>}>
      <p className="mb-3 text-sm text-muted">The rooms return to inventory immediately and the change is recorded in the reservation history.</p>
      {held > 0 && <p className="mb-3 rounded-lg bg-warn-100 px-3 py-2 text-sm text-warn-700 dark:bg-warn-500/15 dark:text-warn-300">{formatMoney(held)} has been received on this booking. Any refund is issued separately from Billing.</p>}
      <FormField label="Reason" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Guest changed travel plans" /></FormField>
    </Modal>
  );
}

function DepositModal({ reservation, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const key = useRef(newIdempotencyKey());
  const outstanding = Math.max(0, (reservation.money?.total_amount ?? 0) - (reservation.money?.paid ?? 0));
  const suggested = Math.max(0, Math.min(outstanding, (reservation.money?.deposit_required ?? 0) - (reservation.money?.paid ?? 0)));
  const [amount, setAmount] = useState(suggested > 0 ? suggested.toFixed(2) : '');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await reservationDeposit(reservation.id, { amount: Number(amount), method, reference: reference || undefined }, key.current);
      toast.success('Deposit recorded.');
      onDone();
    } catch (e) { toast.error(errorText(e)); key.current = newIdempotencyKey(); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Record deposit" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!(Number(amount) > 0)}>Record {amount ? formatMoney(Number(amount)) : ''}</Button></>}>
      <p className="mb-3 text-sm text-muted">Outstanding on booking: <span className="font-semibold text-ink">{formatMoney(outstanding)}</span></p>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Amount" required><Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
        <FormField label="Method"><Select value={method} options={PAYMENT_METHODS} onChange={(e) => setMethod(e.target.value as PaymentMethod)} /></FormField>
        <FormField label="Txn reference"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></FormField>
      </div>
    </Modal>
  );
}

export function AddServiceModal({ reservation, onClose, onDone }: { reservation: Pick<Reservation, 'id' | 'reference' | 'rooms'>; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [services, setServices] = useState<HotelService[]>([]);
  const [serviceId, setServiceId] = useState<number | ''>('');
  const [qty, setQty] = useState(1);
  const [roomId, setRoomId] = useState<number | undefined>(reservation.rooms?.[0]?.room_id);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { serviceList({ active_only: true }).then(setServices).catch(() => toast.error('Could not load services')); }, [toast]);
  const selected = services.find((s) => s.id === serviceId);
  const submit = useCallback(async () => {
    if (!serviceId) return;
    setSaving(true);
    try {
      await orderCreate({ reservation_id: reservation.id, service_id: serviceId, quantity: qty, room_id: roomId, notes: notes || undefined });
      toast.success('Service posted to the folio.');
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  }, [serviceId, qty, roomId, notes, reservation.id, toast, onDone]);

  return (
    <Modal open onClose={onClose} title={`Add service · ${reservation.reference}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!serviceId}>Post {selected ? formatMoney(selected.price * qty) : ''}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Service" required className="col-span-2">
          <select className="lx-input" value={serviceId} onChange={(e) => setServiceId(Number(e.target.value) || '')}>
            <option value="">Select…</option>
            {services.map((s) => <option key={s.id} value={s.id}>{humanize(s.category)} · {s.name} — {formatMoney(s.price)}/{s.unit}</option>)}
          </select>
        </FormField>
        <FormField label="Quantity"><Input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} /></FormField>
        <FormField label="Room">
          <select className="lx-input" value={roomId} onChange={(e) => setRoomId(Number(e.target.value))}>
            {reservation.rooms?.map((r) => <option key={r.room_id} value={r.room_id}>Room {r.room_number}</option>)}
          </select>
        </FormField>
        <FormField label="Notes" className="col-span-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></FormField>
      </div>
    </Modal>
  );
}
