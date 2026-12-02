import { useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { BarChart3 } from 'lucide-react';

import { reportOverview } from '../../api/insights';
import { formatCompactMoney, formatDate, formatMoney, formatPercent, todayIso } from '../../lib/format';
import { humanize } from '../../lib/statusMeta';
import { useResource } from '../../lib/useResource';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { ErrorState, StatTile } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { RankBars, TimeSeriesChart } from '../../components/charts/Charts';

type Granularity = 'day' | 'week' | 'month';
const PRESETS: { label: string; from: () => string; to: () => string; g: Granularity }[] = [
  { label: 'Last 30 days', from: () => dayjs().subtract(30, 'day').format('YYYY-MM-DD'), to: () => dayjs().subtract(1, 'day').format('YYYY-MM-DD'), g: 'day' },
  { label: 'Month to date', from: () => dayjs().startOf('month').format('YYYY-MM-DD'), to: todayIso, g: 'day' },
  { label: 'Last 90 days', from: () => dayjs().subtract(90, 'day').format('YYYY-MM-DD'), to: () => dayjs().subtract(1, 'day').format('YYYY-MM-DD'), g: 'week' },
  { label: 'Next 30 days (on the books)', from: todayIso, to: () => dayjs().add(30, 'day').format('YYYY-MM-DD'), g: 'day' },
];

export function ReportsPage() {
  const [from, setFrom] = useState(PRESETS[0].from());
  const [to, setTo] = useState(PRESETS[0].to());
  const [g, setG] = useState<Granularity>('day');
  const [showTable, setShowTable] = useState(false);
  const { data, loading, error, reload } = useResource(() => reportOverview({ from, to, granularity: g }), [from, to, g]);

  const s = data?.performance.summary;
  const series = data?.performance.series ?? [];

  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader title="Revenue Intelligence" description="Calculated from stays, bills and payments." />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <Button key={p.label} size="sm" variant={from === p.from() && to === p.to() ? 'primary' : 'secondary'} onClick={() => { setFrom(p.from()); setTo(p.to()); setG(p.g); }}>{p.label}</Button>
        ))}
        <span className="mx-1 h-6 w-px bg-line" />
        <input type="date" className="lx-input h-8 w-38 text-xs" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From" />
        <span className="text-xs text-subtle">→</span>
        <input type="date" className="lx-input h-8 w-38 text-xs" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label="To" />
        <select className="lx-input h-8 w-28 text-xs" value={g} onChange={(e) => setG(e.target.value as Granularity)} aria-label="Granularity"><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select>
      </div>

      {error && !data ? <ErrorState message={error} onRetry={() => void reload()} /> : loading && !data ? (
        <div className="space-y-4"><div className="grid grid-cols-3 gap-3 lg:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-72" /></div>
      ) : data && s && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Occupancy" value={formatPercent(s.occupancy)} hint={`${s.room_nights_sold.toLocaleString()} of ${s.room_nights_available.toLocaleString()} room nights`} />
            <StatTile label="ADR" value={formatMoney(s.adr)} hint="Room revenue ÷ nights sold" />
            <StatTile label="RevPAR" value={formatMoney(s.revpar)} hint="Room revenue ÷ nights available" />
            <StatTile label="Room revenue" value={formatCompactMoney(s.room_revenue)} hint="Net of booking discounts" />
            <StatTile label="Total revenue" value={formatCompactMoney(s.total_revenue)} hint={`incl. ${formatCompactMoney(s.service_revenue)} services`} />
            <StatTile label="Cancellation rate" value={formatPercent(data.reservations.cancellation_rate)} hint={`${data.reservations.cancelled} of ${data.reservations.total} bookings made · no-show ${formatPercent(data.reservations.no_show_rate)}`} tone={data.reservations.cancellation_rate > 15 ? 'warning' : 'neutral'} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Panel title="Occupancy" hint="Room nights sold ÷ available">
              <TimeSeriesChart data={series} xKey="period" kind="area" series={[{ key: 'occupancy', label: 'Occupancy', format: (v) => `${v}%` }]} yFormat={(v) => `${v}%`} yDomain={[0, 100]} />
            </Panel>
            <Panel title="ADR and RevPAR" hint="Both in currency — one axis">
              <TimeSeriesChart data={series} xKey="period" series={[{ key: 'adr', label: 'ADR' }, { key: 'revpar', label: 'RevPAR' }]} yFormat={(v) => formatMoney(v).replace(/\.00$/, '')} />
            </Panel>
            <Panel title="Revenue" hint="Accrued by service date, excl. tax">
              <TimeSeriesChart data={series} xKey="period" kind="bar" series={[{ key: 'room_revenue', label: 'Rooms' }, { key: 'service_revenue', label: 'Services' }]} yFormat={(v) => formatCompactMoney(v)} />
            </Panel>
            <Panel title="Reservation trend" hint={`By booking date · avg lead time ${data.reservations.average_lead_time_days} days · avg stay ${data.reservations.average_length_of_stay} nights`}>
              <TimeSeriesChart data={data.reservations.daily} xKey="date" kind="bar" series={[{ key: 'created', label: 'Booked' }, { key: 'cancelled', label: 'Cancelled' }]} />
            </Panel>
          </div>

          <div className="mt-3 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setShowTable(!showTable)}>{showTable ? 'Hide' : 'Show'} data table</Button></div>
          {showTable && (
            <div className="lx-panel mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-raised text-xs text-muted"><tr>{['Period', 'Sold', 'Available', 'Occupancy', 'Room revenue', 'ADR', 'RevPAR', 'Total revenue'].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
                <tbody>{series.map((p) => (
                  <tr key={p.period} className="border-t border-line/70 tabular-nums">
                    <td className="px-3 py-1.5">{p.period}</td><td className="px-3 py-1.5">{p.room_nights_sold}</td><td className="px-3 py-1.5">{p.room_nights_available}</td>
                    <td className="px-3 py-1.5">{formatPercent(p.occupancy)}</td><td className="px-3 py-1.5">{formatMoney(p.room_revenue)}</td><td className="px-3 py-1.5">{formatMoney(p.adr)}</td>
                    <td className="px-3 py-1.5">{formatMoney(p.revpar)}</td><td className="px-3 py-1.5">{formatMoney(p.total_revenue)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}

          <div className="mt-5 lx-panel overflow-x-auto p-5">
            <h2 className="mb-3 text-sm font-bold text-ink">Room type performance</h2>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted"><tr>{['Room type', 'Rooms', 'Nights sold', 'Occupancy', 'Revenue', 'ADR', 'RevPAR'].map((h) => <th key={h} className="py-2 pr-4 text-left">{h}</th>)}</tr></thead>
              <tbody>
                {data.performance.room_types.map((t) => (
                  <tr key={t.id} className="border-t border-line/70 tabular-nums">
                    <td className="py-2 pr-4 font-semibold text-ink"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: t.color_hex }} />{t.name}</td>
                    <td className="py-2 pr-4">{t.rooms}</td><td className="py-2 pr-4">{t.room_nights_sold}</td>
                    <td className="py-2 pr-4"><span className="inline-flex items-center gap-2"><span className="h-1.5 w-16 rounded-full bg-raised"><span className="block h-1.5 rounded-full bg-[var(--lx-series-1)]" style={{ width: `${Math.min(100, t.occupancy)}%` }} /></span>{formatPercent(t.occupancy)}</span></td>
                    <td className="py-2 pr-4">{formatMoney(t.revenue)}</td><td className="py-2 pr-4">{formatMoney(t.adr)}</td><td className="py-2 pr-4">{formatMoney(t.revpar)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Panel title="Bookings by source" hint="Value of non-cancelled bookings made in period">
              {data.reservations.by_source.length ? <RankBars rows={[...data.reservations.by_source].sort((a, b) => b.value - a.value).map((x) => ({ label: humanize(x.source), value: x.value, sub: `${x.count} bookings` }))} format={formatCompactMoney} /> : <EmptyState title="No bookings in range" />}
            </Panel>
            <Panel title="Collections by method" hint={`Net ${formatMoney(data.payments.net)} · refunds ${formatMoney(data.payments.refunded)}`}>
              {data.payments.by_method.length ? <RankBars rows={[...data.payments.by_method].sort((a, b) => b.collected - a.collected).map((x) => ({ label: humanize(x.method), value: x.collected, sub: x.refunded ? `−${formatCompactMoney(x.refunded)} refunded` : `${x.count} txns` }))} format={formatCompactMoney} /> : <EmptyState title="No payments in range" />}
            </Panel>
            <Panel title="Maintenance cost" hint={`${formatMoney(data.maintenance.total)} across ${data.maintenance.count} completed jobs`}>
              {data.maintenance.by_category.length ? <RankBars rows={[...data.maintenance.by_category].sort((a, b) => b.cost - a.cost).map((x) => ({ label: humanize(x.category), value: x.cost, sub: `${x.count} jobs` }))} format={formatMoney} /> : <EmptyState title="No completed repairs in range" />}
            </Panel>
          </div>

          <div className="mt-5 lx-panel p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="text-sm font-bold text-ink">Outstanding balances</h2><p className="text-[11px] text-subtle">Live receivables (not limited to the date range)</p></div>
              <div className="flex gap-4 text-xs">
                {([['current', 'Not yet due'], ['1_30', '1–30 days late'], ['31_60', '31–60 days'], ['60_plus', '60+ days']] as const).map(([k, label]) => (
                  <div key={k}><p className="text-subtle">{label}</p><p className={`font-bold tabular-nums ${k !== 'current' && data.outstanding.aging[k] > 0 ? 'text-danger-700 dark:text-danger-300' : 'text-ink'}`}>{formatMoney(data.outstanding.aging[k])}</p></div>
                ))}
              </div>
            </div>
            {data.outstanding.invoices.length === 0 ? <EmptyState icon={<BarChart3 size={18} />} title="No outstanding balances" /> : (
              <table className="w-full text-sm">
                <thead className="text-xs text-muted"><tr>{['Invoice', 'Guest', 'Due', 'Days late', 'Balance'].map((h) => <th key={h} className="py-2 pr-4 text-left">{h}</th>)}</tr></thead>
                <tbody>{data.outstanding.invoices.map((i) => (
                  <tr key={i.id} className="border-t border-line/70">
                    <td className="py-1.5 pr-4"><Link className="font-semibold text-accent-600 hover:underline dark:text-accent-300" to={`/billing?open=${i.id}`}>{i.number}</Link></td>
                    <td className="py-1.5 pr-4">{i.guest}</td><td className="py-1.5 pr-4">{formatDate(i.due_date)}</td>
                    <td className="py-1.5 pr-4 tabular-nums">{i.days_overdue || '—'}</td><td className="py-1.5 pr-4 font-semibold tabular-nums">{formatMoney(i.balance_due)}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="lx-panel p-5">
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      {hint && <p className="mb-3 text-[11px] text-subtle">{hint}</p>}
      {children}
    </div>
  );
}
