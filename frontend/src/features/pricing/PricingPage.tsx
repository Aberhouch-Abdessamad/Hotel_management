import { useMemo, useState } from 'react';
import { CalendarClock, Lightbulb, Pencil, Plus, Trash2 } from 'lucide-react';

import {
  discountDelete, discountList, discountSave, pricingRuleDelete, pricingRuleSave, pricingRules, rateCalendar, settingsFetch, settingsSave,
  type Discount, type HotelSettings, type PricingRule,
} from '../../api/insights';
import { roomTypeList } from '../../api/rooms';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { can } from '../../lib/permissions';
import { invalidateSettings } from '../../lib/settings';
import { formatDate, formatMoney, formatPercent, todayIso } from '../../lib/format';
import { humanize } from '../../lib/statusMeta';
import { errorText, fieldErrors, useResource } from '../../lib/useResource';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Tabs } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckboxField, FormField, Input, Select } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { TimeSeriesChart } from '../../components/charts/Charts';

type Tab = 'calendar' | 'rules' | 'discounts' | 'settings';
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function PricingPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('calendar');
  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader title="Pricing Engine" description="Base price per room type, adjusted by your rules." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'calendar', label: 'Rate calendar' }, { value: 'rules', label: 'Rules' }, { value: 'discounts', label: 'Discounts' },
        ...(can(user, 'pricing.manage') ? [{ value: 'settings' as Tab, label: 'Tax & policies' }] : []),
      ]} />
      {tab === 'calendar' && <RateCalendar />}
      {tab === 'rules' && <Rules />}
      {tab === 'discounts' && <Discounts />}
      {tab === 'settings' && <Settings />}
    </div>
  );
}

function RateCalendar() {
  const types = useResource(roomTypeList, []);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [from, setFrom] = useState(todayIso());
  const [days, setDays] = useState(30);
  const activeType = typeId ?? types.data?.[0]?.id ?? null;
  const cal = useResource(() => (activeType ? rateCalendar({ room_type_id: activeType, from, days }) : Promise.resolve(null)), [activeType, from, days]);
  const [showTable, setShowTable] = useState(true);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className="lx-input h-10 w-52" value={activeType ?? ''} onChange={(e) => setTypeId(Number(e.target.value))} aria-label="Room type">
          {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name} · base {formatMoney(t.base_price)}</option>)}
        </select>
        <input type="date" className="lx-input h-10 w-40" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From" />
        <select className="lx-input h-10 w-32" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Days"><option value={14}>14 days</option><option value={30}>30 days</option><option value={60}>60 days</option></select>
      </div>

      <div className="mb-4 rounded-xl border border-info-300 bg-info-100 px-4 py-3 text-xs text-info-700 dark:bg-info-500/10 dark:text-info-300">
        <strong>How to read this:</strong> the suggested rate is exactly what the engine will charge — base price plus the listed rules. Historical figures are realised results
        for the same weekday over the last {cal.data?.lookback_days ?? 120} days, shown as evidence. Hints appear only when that evidence clearly disagrees with the configured rate. Nothing here is a forecast or AI prediction.
      </div>

      {cal.loading && !cal.data ? <Skeleton className="h-80" /> : cal.data && (
        <>
          <div className="lx-panel mb-4 p-5">
            <p className="mb-2 text-sm font-bold text-ink">{cal.data.room_type.name}: suggested rate vs realised ADR (same weekday)</p>
            <TimeSeriesChart data={cal.data.days.map((d) => ({ date: d.date, suggested: d.suggested_rate, historical: d.historical_adr ?? undefined }))} xKey="date"
              series={[{ key: 'suggested', label: 'Suggested rate' }, { key: 'historical', label: 'Historical ADR' }]} yFormat={(v) => formatMoney(v).replace(/\.00$/, '')} height={230} />
          </div>
          <div className="mb-2 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setShowTable(!showTable)}>{showTable ? 'Hide' : 'Show'} day-by-day table</Button></div>
          {showTable && (
            <div className="lx-panel overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-raised text-xs text-muted">
                  <tr>{['Date', 'Base', 'Suggested', 'Rules applied', 'Hotel OTB', `${cal.data.room_type.name} booked`, 'Hist. occ.', 'Hist. ADR'].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {cal.data.days.map((d) => (
                    <tr key={d.date} className={`border-t border-line/70 ${['Fri', 'Sat'].includes(d.weekday) ? 'bg-raised/40' : ''}`}>
                      <td className="whitespace-nowrap px-3 py-2"><span className="font-semibold text-ink">{d.weekday}</span> <span className="text-muted">{formatDate(d.date)}</span>
                        {d.hint && <p className="mt-1 flex max-w-xs items-start gap-1 text-[11px] text-warn-700 dark:text-warn-300"><Lightbulb size={11} className="mt-0.5 shrink-0" />{d.hint}</p>}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted">{formatMoney(d.base_rate)}</td>
                      <td className="px-3 py-2 font-bold tabular-nums text-ink">{formatMoney(d.suggested_rate)}</td>
                      <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{d.rules.length ? d.rules.map((r) => <Badge key={r.id} tone="accent">{r.name} {r.adjustment}</Badge>) : <span className="text-xs text-subtle">Base</span>}</div></td>
                      <td className="px-3 py-2 tabular-nums">{formatPercent(d.hotel_occupancy_otb)}</td>
                      <td className="px-3 py-2 tabular-nums">{d.type_rooms_booked}/{cal.data!.room_type.rooms}</td>
                      <td className="px-3 py-2 tabular-nums">{formatPercent(d.historical_occupancy)}</td>
                      <td className="px-3 py-2 tabular-nums">{d.historical_adr !== null ? formatMoney(d.historical_adr) : '—'}<span className="block text-[10px] text-subtle">{d.historical_sample_nights} nights</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function describeRule(r: PricingRule): string {
  switch (r.type) {
    case 'weekend': return (r.days_of_week ?? []).map((d) => DOW[d - 1]).join(', ');
    case 'occupancy': return `when on-the-books occupancy ≥ ${r.min_occupancy}%`;
    default: return r.start_date ? `${formatDate(r.start_date)} → ${formatDate(r.end_date)}` : 'Always';
  }
}

function Rules() {
  const { user } = useAuth();
  const toast = useToast();
  const manage = can(user, 'pricing.manage');
  const { data, loading, refresh } = useResource(pricingRules, []);
  const [editing, setEditing] = useState<PricingRule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PricingRule | null>(null);

  const columns = useMemo<Column<PricingRule>[]>(() => [
    { key: 'p', header: 'Order', className: 'tabular-nums w-px', sortValue: (r) => r.priority, render: (r) => r.priority },
    { key: 'name', header: 'Rule', sortValue: (r) => r.name, render: (r) => <span><span className="font-semibold text-ink">{r.name}</span><span className="block text-xs text-subtle">{humanize(r.type)} · {describeRule(r)}</span></span> },
    { key: 'scope', header: 'Applies to', render: (r) => r.room_type?.name ?? 'All room types' },
    { key: 'adj', header: 'Adjustment', render: (r) => <Badge tone={r.adjustment_value < 0 ? 'success' : 'accent'}>{r.adjustment_value > 0 ? '+' : ''}{r.adjustment_type === 'percent' ? `${r.adjustment_value}%` : formatMoney(r.adjustment_value)}</Badge> },
    { key: 'active', header: 'Status', render: (r) => <Badge tone={r.is_active ? 'success' : 'neutral'}>{r.is_active ? 'Active' : 'Paused'}</Badge> },
    { key: 'act', header: '', render: (r) => manage ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={12} /></Button><Button size="sm" variant="ghost" aria-label="Delete" onClick={() => setDeleting(r)}><Trash2 size={12} /></Button></div> : null },
  ], [manage]);

  return (
    <>
      <p className="mb-3 text-xs text-muted">Rules apply in ascending order: a percentage multiplies the running rate, a fixed amount adds to it. Existing bookings keep the rates frozen when they were made.</p>
      <DataTable columns={columns} rows={data ?? []} loading={loading && !data} rowKey={(r) => r.id} emptyIcon={<CalendarClock size={18} />} emptyTitle="No pricing rules — every night sells at base price"
        toolbar={manage ? <Button className="ml-auto" onClick={() => setEditing('new')}><Plus size={15} /> New rule</Button> : undefined} />
      {editing && <RuleModal target={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void refresh(); }} />}
      <ConfirmDialog open={deleting !== null} danger title="Delete rule" confirmLabel="Delete" message={`Remove “${deleting?.name}”? Future quotes stop applying it; existing bookings are unaffected.`}
        onCancel={() => setDeleting(null)} onConfirm={async () => { if (!deleting) return; try { await pricingRuleDelete(deleting.id); toast.success('Rule deleted.'); setDeleting(null); void refresh(); } catch (e) { toast.error(errorText(e)); } }} />
    </>
  );
}

function RuleModal({ target, onClose, onDone }: { target: PricingRule | 'new'; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const types = useResource(roomTypeList, []);
  const r = target === 'new' ? null : target;
  const [form, setForm] = useState({
    name: r?.name ?? '', type: r?.type ?? 'seasonal' as PricingRule['type'], room_type_id: r?.room_type_id ? String(r.room_type_id) : '',
    start_date: r?.start_date ?? '', end_date: r?.end_date ?? '', days_of_week: r?.days_of_week ?? [5, 6], min_occupancy: r?.min_occupancy ? String(r.min_occupancy) : '80',
    adjustment_type: r?.adjustment_type ?? 'percent' as 'percent' | 'fixed', adjustment_value: r ? String(r.adjustment_value) : '', priority: r ? String(r.priority) : '100', is_active: r?.is_active ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true); setErrors({});
    try {
      await pricingRuleSave(r?.id ?? null, {
        name: form.name, type: form.type, room_type_id: form.room_type_id ? Number(form.room_type_id) : null,
        start_date: form.start_date || null, end_date: form.end_date || null,
        days_of_week: form.type === 'weekend' ? form.days_of_week : null,
        min_occupancy: form.type === 'occupancy' ? Number(form.min_occupancy) : null,
        adjustment_type: form.adjustment_type, adjustment_value: Number(form.adjustment_value), priority: Number(form.priority), is_active: form.is_active,
      });
      toast.success('Rule saved.');
      onDone();
    } catch (e) {
      setErrors(fieldErrors(e));
      toast.error(errorText(e));
    } finally { setSaving(false); }
  };
  const needsDates = form.type === 'seasonal' || form.type === 'special_date';
  return (
    <Modal open onClose={onClose} title={r ? `Edit ${r.name}` : 'New pricing rule'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!form.name || !Number(form.adjustment_value)}>Save rule</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Name" required error={errors.name} className="col-span-2"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></FormField>
        <FormField label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as PricingRule['type'] })} options={[{ value: 'seasonal', label: 'Seasonal (date range)' }, { value: 'weekend', label: 'Weekend / weekday' }, { value: 'special_date', label: 'Special date' }, { value: 'occupancy', label: 'Occupancy-based' }]} /></FormField>
        <FormField label="Room type"><Select value={form.room_type_id} onChange={(e) => setForm({ ...form, room_type_id: e.target.value })} options={[{ value: '', label: 'All room types' }, ...(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))]} /></FormField>
        {(needsDates || form.type !== 'weekend') && (
          <>
            <FormField label={needsDates ? 'Start date' : 'Valid from (optional)'} required={needsDates} error={errors.start_date}><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></FormField>
            <FormField label={needsDates ? 'End date' : 'Valid to (optional)'} required={needsDates} error={errors.end_date}><Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></FormField>
          </>
        )}
        {form.type === 'weekend' && (
          <FormField label="Days" error={errors.days_of_week} className="col-span-2">
            <div className="flex flex-wrap gap-1.5">{DOW.map((d, i) => {
              const on = form.days_of_week.includes(i + 1);
              return <button key={d} type="button" aria-pressed={on} onClick={() => setForm({ ...form, days_of_week: on ? form.days_of_week.filter((x) => x !== i + 1) : [...form.days_of_week, i + 1] })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${on ? 'border-accent-400 bg-accent-100 text-accent-800 dark:bg-accent-400/20 dark:text-accent-200' : 'border-line text-muted'}`}>{d}</button>;
            })}</div>
          </FormField>
        )}
        {form.type === 'occupancy' && <FormField label="Minimum occupancy %" error={errors.min_occupancy}><Input type="number" min={1} max={100} value={form.min_occupancy} onChange={(e) => setForm({ ...form, min_occupancy: e.target.value })} /></FormField>}
        <FormField label="Adjustment" required error={errors.adjustment_value} hint="Negative values discount the rate.">
          <div className="flex gap-1.5">
            <Input type="number" step="0.01" value={form.adjustment_value} onChange={(e) => setForm({ ...form, adjustment_value: e.target.value })} />
            <select className="lx-input w-20" value={form.adjustment_type} onChange={(e) => setForm({ ...form, adjustment_type: e.target.value as 'percent' | 'fixed' })}><option value="percent">%</option><option value="fixed">$</option></select>
          </div>
        </FormField>
        <FormField label="Priority" hint="Lower runs first"><Input type="number" min={1} max={1000} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></FormField>
        <div className="col-span-2"><CheckboxField label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} /></div>
      </div>
    </Modal>
  );
}

function Discounts() {
  const { user } = useAuth();
  const toast = useToast();
  const manage = can(user, 'pricing.manage');
  const { data, loading, refresh } = useResource(discountList, []);
  const [editing, setEditing] = useState<Discount | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Discount | null>(null);
  const columns = useMemo<Column<Discount>[]>(() => [
    { key: 'code', header: 'Code', sortValue: (d) => d.code, render: (d) => <span><span className="font-mono font-semibold text-ink">{d.code}</span><span className="block text-xs text-subtle">{d.name}</span></span> },
    { key: 'value', header: 'Value', render: (d) => (d.type === 'percent' ? `${d.value}%` : formatMoney(d.value)) },
    { key: 'cond', header: 'Conditions', render: (d) => <span className="text-xs text-muted">min {d.min_nights} night{d.min_nights > 1 ? 's' : ''}{d.valid_from || d.valid_to ? ` · arrivals ${d.valid_from ? formatDate(d.valid_from) : '…'} → ${d.valid_to ? formatDate(d.valid_to) : '…'}` : ''}</span> },
    { key: 'use', header: 'Used', className: 'tabular-nums', sortValue: (d) => d.times_used, render: (d) => `${d.times_used}${d.max_uses ? ` / ${d.max_uses}` : ''}` },
    { key: 'active', header: 'Status', render: (d) => <Badge tone={d.is_active ? 'success' : 'neutral'}>{d.is_active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'act', header: '', render: (d) => manage ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" aria-label="Edit" onClick={() => setEditing(d)}><Pencil size={12} /></Button><Button size="sm" variant="ghost" aria-label="Delete" onClick={() => setDeleting(d)}><Trash2 size={12} /></Button></div> : null },
  ], [manage]);
  return (
    <>
      <DataTable columns={columns} rows={data ?? []} loading={loading && !data} rowKey={(d) => d.id} emptyTitle="No discount codes" toolbar={manage ? <Button className="ml-auto" onClick={() => setEditing('new')}><Plus size={15} /> New code</Button> : undefined} />
      {editing && <DiscountModal target={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void refresh(); }} />}
      <ConfirmDialog open={deleting !== null} danger title="Delete discount" confirmLabel="Delete" message={`Delete ${deleting?.code}? Bookings that used it keep their discount.`}
        onCancel={() => setDeleting(null)} onConfirm={async () => { if (!deleting) return; try { await discountDelete(deleting.id); toast.success('Discount deleted.'); setDeleting(null); void refresh(); } catch (e) { toast.error(errorText(e)); } }} />
    </>
  );
}

function DiscountModal({ target, onClose, onDone }: { target: Discount | 'new'; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const d = target === 'new' ? null : target;
  const [form, setForm] = useState({ code: d?.code ?? '', name: d?.name ?? '', type: d?.type ?? 'percent' as 'percent' | 'fixed', value: d ? String(d.value) : '', min_nights: d ? String(d.min_nights) : '1', valid_from: d?.valid_from ?? '', valid_to: d?.valid_to ?? '', max_uses: d?.max_uses ? String(d.max_uses) : '', is_active: d?.is_active ?? true });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await discountSave(d?.id ?? null, { ...form, value: Number(form.value), min_nights: Number(form.min_nights) || 1, valid_from: form.valid_from || null, valid_to: form.valid_to || null, max_uses: form.max_uses ? Number(form.max_uses) : null });
      toast.success('Discount saved.');
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={d ? `Edit ${d.code}` : 'New discount code'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!form.code || !form.name || !Number(form.value)}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Code" required><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></FormField>
        <FormField label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></FormField>
        <FormField label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'percent' | 'fixed' })} options={[{ value: 'percent', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }]} /></FormField>
        <FormField label="Value" required><Input type="number" min={0} step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></FormField>
        <FormField label="Minimum nights"><Input type="number" min={1} value={form.min_nights} onChange={(e) => setForm({ ...form, min_nights: e.target.value })} /></FormField>
        <FormField label="Max uses"><Input type="number" min={1} value={form.max_uses} placeholder="Unlimited" onChange={(e) => setForm({ ...form, max_uses: e.target.value })} /></FormField>
        <FormField label="Arrivals from"><Input type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} /></FormField>
        <FormField label="Arrivals to"><Input type="date" value={form.valid_to} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} /></FormField>
        <div className="col-span-2"><CheckboxField label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} /></div>
      </div>
    </Modal>
  );
}

function Settings() {
  const toast = useToast();
  const { data, loading, setData } = useResource(settingsFetch, []);
  const [saving, setSaving] = useState(false);
  if (loading || !data) return <Skeleton className="h-64" />;
  const set = <K extends keyof HotelSettings>(k: K, v: HotelSettings[K]) => setData({ ...data, [k]: v });
  const save = async () => {
    setSaving(true);
    try { const next = await settingsSave(data); invalidateSettings(next); setData(next); toast.success('Settings saved. New quotes use them immediately.'); }
    catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <div className="lx-panel max-w-3xl p-5">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <FormField label="Property name" className="md:col-span-2"><Input value={data.hotel_name} onChange={(e) => set('hotel_name', e.target.value)} /></FormField>
        <FormField label="Currency (ISO)"><Input maxLength={3} value={data.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></FormField>
        <FormField label="Tax rate %" hint="Applied to all charges on new quotes & folios"><Input type="number" step="0.01" min={0} max={50} value={data.tax_rate} onChange={(e) => set('tax_rate', Number(e.target.value))} /></FormField>
        <FormField label="Deposit requested %"><Input type="number" min={0} max={100} value={data.deposit_percent} onChange={(e) => set('deposit_percent', Number(e.target.value))} /></FormField>
        <FormField label="Invoice terms (days)"><Input type="number" min={0} max={120} value={data.invoice_due_days} onChange={(e) => set('invoice_due_days', Number(e.target.value))} /></FormField>
        <FormField label="Check-in time"><Input type="time" value={data.check_in_time} onChange={(e) => set('check_in_time', e.target.value)} /></FormField>
        <FormField label="Check-out time"><Input type="time" value={data.check_out_time} onChange={(e) => set('check_out_time', e.target.value)} /></FormField>
        <FormField label="No-show grace (nights)"><Input type="number" min={0} max={7} value={data.no_show_grace_days} onChange={(e) => set('no_show_grace_days', Number(e.target.value))} /></FormField>
        <div className="col-span-2 md:col-span-3"><CheckboxField label="Require supervisor inspection before a cleaned room becomes Available" checked={data.require_inspection} onChange={(v) => set('require_inspection', v)} /></div>
      </div>
      <div className="mt-5 flex justify-end"><Button onClick={() => void save()} loading={saving}>Save settings</Button></div>
    </div>
  );
}
