import { useEffect, useMemo, useRef, useState } from 'react';
import { BedDouble, Check, Search, UserPlus, Users } from 'lucide-react';

import {
  availabilitySearch, reservationCreate, reservationQuote, reservationUpdate, RESERVATION_SOURCES,
  type AvailabilityRow, type Quote, type Reservation, type ReservationPayload, type ReservationSource,
} from '../../api/reservations';
import { walkIn } from '../../api/frontdesk';
import { guestList, ID_TYPES, type Guest } from '../../api/guests';
import { PAYMENT_METHODS, type PaymentMethod } from '../../api/billing';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { can } from '../../lib/permissions';
import { addDaysIso, formatDate, formatMoney, todayIso } from '../../lib/format';
import { errorText, fieldErrors, newIdempotencyKey } from '../../lib/useResource';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckboxField, FormField, Input, Select, Textarea } from '../../components/ui/Form';

export interface ReservationFormProps {
  mode: 'create' | 'edit' | 'walk_in';
  reservation?: Reservation;
  prefill?: { check_in?: string; check_out?: string; room_ids?: number[]; guest?: Guest };
  onClose: () => void;
  onSaved: (r: Reservation) => void;
}

type GuestMode = 'existing' | 'new';

/**
 * One booking surface for new reservations, modifications and walk-ins.
 * Availability and the price quote always come from the server, so what
 * the clerk sees is exactly what the engine will validate and charge.
 */
export function ReservationForm({ mode, reservation, prefill, onClose, onSaved }: ReservationFormProps) {
  const { user } = useAuth();
  const toast = useToast();
  const idemKey = useRef(newIdempotencyKey());
  const canDiscount = can(user, 'reservations.manage');

  const [checkIn, setCheckIn] = useState(mode === 'walk_in' ? todayIso() : reservation?.check_in_date ?? prefill?.check_in ?? todayIso());
  const [checkOut, setCheckOut] = useState(reservation?.check_out_date ?? prefill?.check_out ?? addDaysIso(prefill?.check_in ?? todayIso(), 1));
  const [adults, setAdults] = useState(reservation?.adults ?? 2);
  const [children, setChildren] = useState(reservation?.children ?? 0);
  const [roomIds, setRoomIds] = useState<number[]>(reservation?.rooms?.map((r) => r.room_id) ?? prefill?.room_ids ?? []);

  const [availability, setAvailability] = useState<AvailabilityRow[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [guestMode, setGuestMode] = useState<GuestMode>(prefill?.guest || reservation ? 'existing' : 'existing');
  const [guestQuery, setGuestQuery] = useState('');
  const [rawGuestResults, setGuestResults] = useState<Guest[]>([]);
  const [guest, setGuest] = useState<{ id: number; full_name: string } | null>(
    reservation?.guest ? { id: reservation.guest.id, full_name: reservation.guest.full_name } : prefill?.guest ? { id: prefill.guest.id, full_name: prefill.guest.full_name } : null,
  );
  const [newGuest, setNewGuest] = useState({ full_name: '', email: '', phone: '', nationality: '', id_type: 'passport', id_number: '' });

  const [source, setSource] = useState<ReservationSource>(reservation?.source ?? (mode === 'walk_in' ? 'walk_in' : 'direct'));
  const [specialRequests, setSpecialRequests] = useState(reservation?.special_requests ?? '');
  const [discountCode, setDiscountCode] = useState(reservation?.money?.discount_code ?? '');
  const [manual, setManual] = useState<{ type: 'percent' | 'fixed'; value: string }>({ type: 'percent', value: '' });
  const [confirm, setConfirm] = useState(true);
  const [deposit, setDeposit] = useState({ amount: '', method: 'card' as PaymentMethod, reference: '' });

  const [rawQuote, setQuote] = useState<Quote | null>(null);
  const [rawQuoteError, setQuoteError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const nights = Math.max(0, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86_400_000));
  const datesValid = nights > 0 && (mode !== 'create' || checkIn >= todayIso());

  /* Availability ------------------------------------------------------ */
  const search = async () => {
    if (!datesValid) return;
    setSearching(true);
    try {
      const rows = await availabilitySearch({ check_in: checkIn, check_out: checkOut, guests: adults + children, exclude_reservation_id: reservation?.id });
      setAvailability(rows);
      // Drop selections that are no longer free for the new dates.
      const free = new Set(rows.flatMap((r) => r.rooms.map((x) => x.id)));
      setRoomIds((ids) => ids.filter((id) => free.has(id)));
    } catch (e) {
      toast.error(errorText(e, 'Availability search failed'));
    } finally {
      setSearching(false);
    }
  };

  // Debounced so typing a date doesn't fire a search per keystroke.
  useEffect(() => {
    if (!datesValid) return;
    const t = window.setTimeout(() => void search(), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkIn, checkOut]);

  /* Live quote --------------------------------------------------------- */
  useEffect(() => {
    if (!datesValid || roomIds.length === 0) return;
    const t = window.setTimeout(async () => {
      try {
        const q = await reservationQuote({
          check_in: checkIn, check_out: checkOut, room_ids: roomIds,
          discount_code: discountCode.trim() || undefined,
          manual_discount: !discountCode.trim() && Number(manual.value) > 0 ? { type: manual.type, value: Number(manual.value) } : undefined,
        });
        setQuote(q);
        setQuoteError(null);
      } catch (e) {
        setQuote(null);
        setQuoteError(errorText(e));
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [checkIn, checkOut, roomIds, discountCode, manual, datesValid]);

  /* Guest lookup ------------------------------------------------------- */
  useEffect(() => {
    if (guestMode !== 'existing' || guestQuery.trim().length < 2) return;
    const t = window.setTimeout(async () => {
      try {
        const res = await guestList({ search: guestQuery.trim(), per_page: 6 });
        setGuestResults(res.data);
      } catch { /* non-blocking */ }
    }, 250);
    return () => window.clearTimeout(t);
  }, [guestQuery, guestMode]);

  // Stale results are hidden rather than cleared inside effects.
  const quote = datesValid && roomIds.length > 0 ? rawQuote : null;
  const quoteError = datesValid && roomIds.length > 0 ? rawQuoteError : null;
  const guestResults = guestMode === 'existing' && guestQuery.trim().length >= 2 ? rawGuestResults : [];

  const selectedCapacity = useMemo(() => {
    if (!availability) return 0;
    return roomIds.reduce((sum, id) => sum + (availability.find((t) => t.rooms.some((r) => r.id === id))?.room_type.max_occupancy ?? 0), 0);
  }, [availability, roomIds]);

  const toggleRoom = (id: number) => setRoomIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  /* Submit ------------------------------------------------------------- */
  const submit = async () => {
    setErrors({});
    setSaving(true);
    try {
      const guestPayload = guestMode === 'new' || mode === 'walk_in' && !guest
        ? {
            full_name: newGuest.full_name, email: newGuest.email || undefined, phone: newGuest.phone || undefined,
            nationality: newGuest.nationality || undefined, id_type: newGuest.id_number ? newGuest.id_type : (mode === 'walk_in' ? newGuest.id_type : undefined),
            id_number: newGuest.id_number || undefined,
          }
        : undefined;
      const discount = {
        discount_code: discountCode.trim() || undefined,
        manual_discount: !discountCode.trim() && Number(manual.value) > 0 ? { type: manual.type, value: Number(manual.value) } : undefined,
      };
      const depositPayload = Number(deposit.amount) > 0 ? { amount: Number(deposit.amount), method: deposit.method, reference: deposit.reference || undefined } : undefined;

      let saved: Reservation;
      if (mode === 'edit' && reservation) {
        saved = await reservationUpdate(reservation.id, {
          check_in: checkIn, check_out: checkOut, room_ids: roomIds, adults, children,
          special_requests: specialRequests || undefined, source,
          ...(discountCode.trim() !== (reservation.money?.discount_code ?? '') || Number(manual.value) > 0 ? discount : {}),
        });
        toast.success(`Reservation ${saved.reference} updated.`);
      } else if (mode === 'walk_in') {
        saved = await walkIn({
          guest_id: guest?.id,
          guest: guest ? { full_name: guest.full_name, id_type: newGuest.id_type, id_number: newGuest.id_number } : guestPayload!,
          check_out: checkOut, room_ids: roomIds, adults, children,
          special_requests: specialRequests || undefined, deposit: depositPayload,
        }, idemKey.current);
        toast.success(`${saved.guest?.full_name} checked in to room ${saved.rooms?.map((r) => r.room_number).join(', ')}.`);
      } else {
        const payload: ReservationPayload = {
          guest_id: guestMode === 'existing' ? guest?.id : undefined,
          guest: guestPayload,
          check_in: checkIn, check_out: checkOut, room_ids: roomIds, adults, children, source,
          special_requests: specialRequests || undefined, confirm, deposit: depositPayload, ...discount,
        };
        saved = await reservationCreate(payload, idemKey.current);
        toast.success(`Reservation ${saved.reference} created.`);
      }
      onSaved(saved);
    } catch (e) {
      setErrors(fieldErrors(e));
      toast.error(errorText(e, 'Could not save the reservation'));
      // A failed attempt may be retried with corrected data under a new intent.
      idemKey.current = newIdempotencyKey();
    } finally {
      setSaving(false);
    }
  };

  const guestReady = mode === 'edit' || (guestMode === 'existing' ? Boolean(guest) : newGuest.full_name.trim().length > 1);
  const walkInIdReady = mode !== 'walk_in' || newGuest.id_number.trim().length > 0;
  const canSubmit = datesValid && roomIds.length > 0 && guestReady && walkInIdReady && !quoteError && selectedCapacity >= adults + children;

  const title = mode === 'edit' ? `Modify ${reservation?.reference}` : mode === 'walk_in' ? 'Walk-in check-in' : 'New reservation';

  return (
    <Modal open onClose={onClose} title={title} wide footer={
      <>
        {quote && <p className="mr-auto text-sm text-muted">Total <span className="font-bold text-ink">{formatMoney(quote.total)}</span> · {quote.nights} night{quote.nights === 1 ? '' : 's'}</p>}
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => void submit()} loading={saving} disabled={!canSubmit}>
          {mode === 'edit' ? 'Save changes' : mode === 'walk_in' ? 'Book & check in' : confirm ? 'Create & confirm' : 'Create as pending'}
        </Button>
      </>
    }>
      <div className="space-y-6">
        {/* Stay */}
        <section>
          <h3 className="mb-2 text-xs font-medium text-muted">1 · Stay</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <FormField label="Check-in" error={errors.check_in} required>
              <Input type="date" value={checkIn} min={mode === 'create' ? todayIso() : undefined} disabled={mode === 'walk_in'} onChange={(e) => { setCheckIn(e.target.value); if (e.target.value >= checkOut) setCheckOut(addDaysIso(e.target.value, 1)); }} />
            </FormField>
            <FormField label="Check-out" error={errors.check_out} required>
              <Input type="date" value={checkOut} min={addDaysIso(checkIn, 1)} onChange={(e) => setCheckOut(e.target.value)} />
            </FormField>
            <FormField label="Adults" error={errors.adults}><Input type="number" min={1} max={20} value={adults} onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))} /></FormField>
            <FormField label="Children"><Input type="number" min={0} max={20} value={children} onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))} /></FormField>
            <div className="flex items-end"><Button variant="secondary" className="w-full" onClick={() => void search()} loading={searching} disabled={!datesValid}><Search size={14} /> Search</Button></div>
          </div>
          {!datesValid && <p className="mt-1 text-xs text-danger-500">{nights <= 0 ? 'Departure must be after arrival.' : 'Arrival cannot be in the past.'}</p>}
        </section>

        {/* Rooms */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-medium text-muted">2 · Rooms</h3>
            <span className={`text-xs ${selectedCapacity >= adults + children ? 'text-muted' : 'text-danger-500'}`}>
              <Users size={12} className="mr-1 inline" />Sleeps {selectedCapacity} / party {adults + children}
            </span>
          </div>
          {errors.rooms && <p className="mb-2 rounded-lg bg-danger-100 px-3 py-2 text-xs text-danger-700 dark:bg-danger-500/15 dark:text-danger-300">{errors.rooms}</p>}
          {errors.room_ids && <p className="mb-2 text-xs text-danger-500">{errors.room_ids}</p>}
          {!availability ? (
            <p className="text-sm text-subtle">{searching ? 'Checking live availability…' : 'Choose dates to see available rooms.'}</p>
          ) : availability.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-center text-sm text-muted">No rooms are free for every night of this stay.</p>
          ) : (
            <div className="space-y-2">
              {availability.map((row) => (
                <div key={row.room_type.id} className={`rounded-xl border border-line p-3 ${row.fits_party ? '' : 'opacity-80'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: row.room_type.color_hex }} />
                      <span className="text-sm font-semibold text-ink">{row.room_type.name}</span>
                      <span className="text-xs text-subtle">sleeps {row.room_type.max_occupancy} · {row.available_count} free</span>
                    </div>
                    <span className="text-xs text-muted">avg <span className="font-semibold text-ink">{formatMoney(row.average_rate)}</span>/night · {formatMoney(row.stay_subtotal)} stay</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {row.rooms.map((r) => {
                      const on = roomIds.includes(r.id);
                      return (
                        <button key={r.id} type="button" onClick={() => toggleRoom(r.id)} aria-pressed={on}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${on ? 'border-accent-400 bg-accent-100 text-accent-800 dark:bg-accent-400/20 dark:text-accent-200' : 'border-line text-ink hover:bg-raised'}`}>
                          {on ? <Check size={12} /> : <BedDouble size={12} className="text-subtle" />}{r.number}
                          <span className="font-normal text-subtle">F{r.floor}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Guest */}
        {mode !== 'edit' && (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-medium text-muted">3 · Guest</h3>
              <div className="flex gap-1">
                <Button size="sm" variant={guestMode === 'existing' ? 'primary' : 'ghost'} onClick={() => setGuestMode('existing')}><Search size={12} /> Existing</Button>
                <Button size="sm" variant={guestMode === 'new' ? 'primary' : 'ghost'} onClick={() => { setGuestMode('new'); setGuest(null); }}><UserPlus size={12} /> New guest</Button>
              </div>
            </div>
            {guestMode === 'existing' ? (
              guest ? (
                <div className="flex items-center justify-between rounded-lg border border-accent-300 bg-accent-50 px-3 py-2 dark:bg-accent-900/30">
                  <span className="text-sm font-semibold text-ink">{guest.full_name}</span>
                  <Button size="sm" variant="ghost" onClick={() => setGuest(null)}>Change</Button>
                </div>
              ) : (
                <div>
                  <Input placeholder="Search by name, email, phone or ID…" value={guestQuery} onChange={(e) => setGuestQuery(e.target.value)} />
                  {guestResults.length > 0 && (
                    <ul className="mt-1 divide-y divide-line rounded-lg border border-line">
                      {guestResults.map((g) => (
                        <li key={g.id}>
                          <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { setGuest(g); setGuestQuery(''); if (g.id_type) setNewGuest((n) => ({ ...n, id_type: g.id_type ?? 'passport', id_number: g.id_number ?? '' })); }}>
                            <span className="font-medium text-ink">{g.full_name}</span>
                            <span className="text-xs text-subtle">{g.email ?? g.phone ?? '—'}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {errors.guest_id && <p className="mt-1 text-xs text-danger-500">{errors.guest_id}</p>}
                </div>
              )
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <FormField label="Full name" required error={errors['guest.full_name']} className="sm:col-span-2"><Input value={newGuest.full_name} onChange={(e) => setNewGuest({ ...newGuest, full_name: e.target.value })} /></FormField>
                <FormField label="Nationality"><Input value={newGuest.nationality} onChange={(e) => setNewGuest({ ...newGuest, nationality: e.target.value })} /></FormField>
                <FormField label="Email" error={errors['guest.email']}><Input type="email" value={newGuest.email} onChange={(e) => setNewGuest({ ...newGuest, email: e.target.value })} /></FormField>
                <FormField label="Phone"><Input value={newGuest.phone} onChange={(e) => setNewGuest({ ...newGuest, phone: e.target.value })} /></FormField>
              </div>
            )}
            {(mode === 'walk_in' || guestMode === 'new') && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <FormField label="ID type" required={mode === 'walk_in'}><Select value={newGuest.id_type} options={ID_TYPES} onChange={(e) => setNewGuest({ ...newGuest, id_type: e.target.value })} /></FormField>
                <FormField label="ID number" required={mode === 'walk_in'} error={errors['guest.id_number'] ?? errors.id_number} hint={mode === 'walk_in' ? 'Verified at the desk — required for check-in.' : 'Also used to avoid duplicate guest profiles.'}>
                  <Input value={newGuest.id_number} onChange={(e) => setNewGuest({ ...newGuest, id_number: e.target.value })} />
                </FormField>
              </div>
            )}
          </section>
        )}

        {/* Pricing & terms */}
        <section>
          <h3 className="mb-2 text-xs font-medium text-muted">{mode === 'edit' ? '3' : '4'} · Pricing & terms</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              {mode !== 'walk_in' && (
                <FormField label="Source"><Select value={source} options={RESERVATION_SOURCES} onChange={(e) => setSource(e.target.value as ReservationSource)} /></FormField>
              )}
              {canDiscount && mode !== 'walk_in' && (
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Discount code" error={errors.discount_code}><Input value={discountCode} onChange={(e) => setDiscountCode(e.target.value.toUpperCase())} placeholder="e.g. WELCOME10" /></FormField>
                  <FormField label="Or manual discount" error={errors['manual_discount.value']}>
                    <div className="flex gap-1.5">
                      <Input type="number" min={0} value={manual.value} disabled={Boolean(discountCode)} onChange={(e) => setManual({ ...manual, value: e.target.value })} />
                      <select className="lx-input w-20" value={manual.type} disabled={Boolean(discountCode)} onChange={(e) => setManual({ ...manual, type: e.target.value as 'percent' | 'fixed' })}>
                        <option value="percent">%</option><option value="fixed">$</option>
                      </select>
                    </div>
                  </FormField>
                </div>
              )}
              <FormField label="Special requests"><Textarea className="min-h-16" value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} /></FormField>
              {mode !== 'edit' && (
                <div className="grid grid-cols-3 gap-2">
                  <FormField label="Deposit" error={errors['deposit.amount'] ?? errors.amount} className="col-span-1">
                    <Input type="number" min={0} step="0.01" placeholder={quote ? String(quote.deposit_required) : '0'} value={deposit.amount} onChange={(e) => setDeposit({ ...deposit, amount: e.target.value })} />
                  </FormField>
                  <FormField label="Method"><Select value={deposit.method} options={PAYMENT_METHODS} onChange={(e) => setDeposit({ ...deposit, method: e.target.value as PaymentMethod })} /></FormField>
                  <FormField label="Txn ref"><Input value={deposit.reference} onChange={(e) => setDeposit({ ...deposit, reference: e.target.value })} /></FormField>
                </div>
              )}
              {mode === 'create' && <CheckboxField label="Confirm immediately (otherwise held as Pending)" checked={confirm} onChange={setConfirm} />}
            </div>

            <QuotePanel quote={quote} error={quoteError} />
          </div>
        </section>
      </div>
    </Modal>
  );
}

function QuotePanel({ quote, error }: { quote: Quote | null; error: string | null }) {
  if (error) return <div className="rounded-xl border border-danger-300 bg-danger-100 p-4 text-sm text-danger-700 dark:bg-danger-500/15 dark:text-danger-300">{error}</div>;
  if (!quote) return <div className="rounded-xl border border-dashed border-line p-4 text-sm text-subtle">Select rooms to see a live, itemised quote from the pricing engine.</div>;

  return (
    <div className="rounded-xl border border-line bg-raised/60 p-4 text-sm">
      {quote.rooms.map((r) => (
        <details key={r.room_id} className="mb-2">
          <summary className="flex cursor-pointer items-center justify-between">
            <span className="font-semibold text-ink">Room {r.room_number} · {r.room_type}</span>
            <span className="tabular-nums text-ink">{formatMoney(r.subtotal)}</span>
          </summary>
          <ul className="mt-1.5 space-y-1 pl-2 text-xs">
            {r.nightly_rates.map((n) => (
              <li key={n.date} className="flex items-start justify-between gap-2">
                <span className="text-muted">
                  {formatDate(n.date)}
                  {n.rules.map((rule) => <Badge key={rule.id} tone="accent">{rule.name} {rule.adjustment}</Badge>)}
                </span>
                <span className="tabular-nums text-ink">{formatMoney(n.rate)}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <dl className="mt-3 space-y-1 border-t border-line pt-3">
        <Row label="Subtotal" value={formatMoney(quote.subtotal)} />
        {quote.discount_amount > 0 && <Row label={`Discount${quote.discount ? ` (${quote.discount.code})` : ''}`} value={`− ${formatMoney(quote.discount_amount)}`} />}
        <Row label={`Tax (${quote.tax_rate}%)`} value={formatMoney(quote.tax_amount)} />
        <Row label="Total" value={formatMoney(quote.total)} strong />
        <Row label="Suggested deposit" value={formatMoney(quote.deposit_required)} />
      </dl>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-bold text-ink' : 'text-muted'}`}>
      <dt>{label}</dt><dd className="tabular-nums">{value}</dd>
    </div>
  );
}
