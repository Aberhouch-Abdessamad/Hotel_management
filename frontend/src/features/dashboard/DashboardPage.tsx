import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, Info, RefreshCw, TriangleAlert } from 'lucide-react';

import { dashboardFetch, type DashboardData } from '../../api/insights';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { ROOM_STATUS_META } from '../../lib/roomStatus';
import type { RoomStatusValue } from '../../api/rooms';
import { useResource } from '../../lib/useResource';
import { formatCompactMoney, formatMoney, formatPercent, formatRelative, humanizeEvent } from '../../lib/format';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { ErrorState, StatTile } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { TimeSeriesChart } from '../../components/charts/Charts';

const LIVE_SCOPES = ['reservations', 'frontdesk', 'housekeeping', 'maintenance', 'billing', 'services', 'rooms'];
const ROOM_ORDER: RoomStatusValue[] = ['available', 'reserved', 'occupied', 'needs_cleaning', 'cleaning', 'maintenance'];

export function DashboardPage() {
  const { data, loading, error, refresh, reload } = useResource(dashboardFetch, []);
  useOperationsRefresh(LIVE_SCOPES, refresh);

  // Fallback when Reverb isn't running: refresh every minute.
  useEffect(() => {
    const t = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <div className="p-8"><ErrorState message={error} onRetry={() => void reload()} /></div>;
  if (!data) return null;

  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader
        title="Command Center"
        description={`${data.hotel.name}, updated ${formatRelative(data.generated_at)}.`}
        actions={<Button variant="ghost" size="sm" onClick={() => void refresh()}><RefreshCw size={14} /> Refresh</Button>}
      />

      <Headline data={data} />
      <RoomStatusLine data={data} />

      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        {(data.arrivals || data.departures) && <TodayPanel data={data} />}
        <AttentionPanel alerts={data.alerts} wide={!data.arrivals && !data.departures} />
      </div>

      {(data.revenue || data.forecast) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {data.revenue && (
            <Panel title="Revenue, last 14 days" link="/reports">
              <TimeSeriesChart data={data.revenue.trend} xKey="date" kind="area" series={[{ key: 'revenue', label: 'Revenue' }]} yFormat={(v) => formatCompactMoney(v)} height={200} />
            </Panel>
          )}
          {data.forecast && (
            <Panel title="Occupancy on the books, next 14 nights" link="/timeline">
              <TimeSeriesChart data={data.forecast} xKey="date" kind="bar" series={[{ key: 'occupancy', label: 'Occupancy', format: (v) => `${v}%` }]} yFormat={(v) => `${v}%`} yDomain={[0, 100]} height={200} />
            </Panel>
          )}
        </div>
      )}

      {data.activity && data.activity.length > 0 && <ActivityPanel activity={data.activity} />}
    </div>
  );
}

/* ------------------------------------------------------------------------ */

/** The four figures that matter most to this viewer, chosen from what their role can see. */
function Headline({ data }: { data: DashboardData }) {
  const r = data.rooms;
  const tiles: ReactNode[] = [
    <StatTile key="occ" label="Occupancy" value={formatPercent(r.occupancy_rate)} hint={`${r.by_status.occupied} of ${r.total} rooms`} to="/rooms" />,
  ];
  if (data.arrivals) tiles.push(<StatTile key="arr" label="Arrivals" value={`${data.arrivals.checked_in} of ${data.arrivals.expected}`} hint="checked in today" to="/front-desk" />);
  if (data.departures) tiles.push(<StatTile key="dep" label="Departures" value={`${data.departures.checked_out} of ${data.departures.expected}`} hint="checked out today" to="/front-desk" />);
  if (data.revenue) tiles.push(<StatTile key="rev" label="Revenue this month" value={formatCompactMoney(data.revenue.month_to_date)} hint={`ADR ${formatMoney(data.revenue.adr_mtd)}, RevPAR ${formatMoney(data.revenue.revpar_mtd)}`} to="/reports" />);
  if (data.payments) tiles.push(<StatTile key="pay" label="Unpaid balances" value={formatCompactMoney(data.payments.outstanding)} hint={`${data.payments.overdue} overdue`} tone={data.payments.overdue ? 'danger' : 'neutral'} to="/billing" />);
  if (data.housekeeping) tiles.push(<StatTile key="hk" label="Rooms to clean" value={data.housekeeping.pending + data.housekeeping.assigned + data.housekeeping.in_progress} hint={`${data.housekeeping.awaiting_inspection} waiting for inspection`} tone={data.housekeeping.urgent ? 'warning' : 'neutral'} to="/housekeeping" />);
  if (data.maintenance) tiles.push(<StatTile key="mt" label="Open repairs" value={data.maintenance.open} hint={`${data.maintenance.rooms_blocked} rooms out of order`} tone={data.maintenance.urgent ? 'warning' : 'neutral'} to="/maintenance" />);

  return <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{tiles.slice(0, 4)}</div>;
}

function RoomStatusLine({ data }: { data: DashboardData }) {
  const total = Math.max(1, data.rooms.total);
  return (
    <div className="mt-6">
      <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-raised" role="img" aria-label="Rooms by status">
        {ROOM_ORDER.map((s) => data.rooms.by_status[s] > 0 && (
          <div key={s} className={ROOM_STATUS_META[s].dot} style={{ width: `${(data.rooms.by_status[s] / total) * 100}%` }} title={`${ROOM_STATUS_META[s].label}: ${data.rooms.by_status[s]}`} />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {ROOM_ORDER.map((s) => (
          <Link key={s} to="/rooms" className="flex items-center gap-1.5 text-muted hover:text-ink">
            <span className={`h-2 w-2 rounded-full ${ROOM_STATUS_META[s].dot}`} />
            {ROOM_STATUS_META[s].label}
            <span className="font-semibold text-ink tabular-nums">{data.rooms.by_status[s]}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function TodayPanel({ data }: { data: DashboardData }) {
  const [tab, setTab] = useState<'arrivals' | 'departures'>(data.arrivals ? 'arrivals' : 'departures');
  const block = tab === 'arrivals' ? data.arrivals : data.departures;
  const items = block?.items ?? [];

  return (
    <section className="lx-panel lg:col-span-3">
      <header className="flex items-center justify-between border-b border-line px-5 pt-4">
        <div className="flex gap-4" role="tablist">
          {data.arrivals && <button type="button" role="tab" aria-selected={tab === 'arrivals'} className="lx-tab px-0" onClick={() => setTab('arrivals')}>Arriving <span className="text-subtle">{data.arrivals.items.length}</span></button>}
          {data.departures && <button type="button" role="tab" aria-selected={tab === 'departures'} className="lx-tab px-0" onClick={() => setTab('departures')}>Leaving <span className="text-subtle">{data.departures.items.length}</span></button>}
        </div>
        <Link to="/front-desk" className="pb-2.5 text-sm font-medium text-primary-700 hover:underline dark:text-primary-300">Front desk</Link>
      </header>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-8 text-sm text-muted"><CircleCheck size={16} className="text-ok-500" />{tab === 'arrivals' ? 'Every guest due today has checked in.' : 'Every departure is processed.'}</p>
      ) : (
        <ul className="divide-y divide-line/70">
          {items.map((r) => (
            <li key={r.id} className="flex items-center gap-4 px-5 py-3">
              <div className="flex shrink-0 gap-1.5">
                {r.rooms.map((room) => {
                  const ready = tab === 'departures' || ['available', 'reserved'].includes(room.status);
                  return <span key={room.number} className={`text-lg font-semibold tabular-nums ${ready ? 'text-ink' : 'text-danger-700 dark:text-danger-300'}`}>{room.number}</span>;
                })}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{r.guest}</p>
                <p className="text-xs text-subtle">{r.reference}{r.status === 'pending' && ', not confirmed'}</p>
              </div>
              {tab === 'arrivals' && r.rooms.some((room) => !['available', 'reserved'].includes(room.status)) && (
                <span className="text-xs text-danger-700 dark:text-danger-300">Room not ready ({ROOM_STATUS_META[r.rooms.find((x) => !['available', 'reserved'].includes(x.status))!.status as RoomStatusValue]?.label.toLowerCase()})</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AttentionPanel({ alerts, wide }: { alerts: DashboardData['alerts']; wide: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? alerts : alerts.slice(0, 5);
  const icon = {
    danger: <CircleAlert size={16} className="text-danger-500" />,
    warning: <TriangleAlert size={16} className="text-warn-500" />,
    info: <Info size={16} className="text-info-500" />,
  };
  return (
    <section className={`lx-panel ${wide ? 'lg:col-span-5' : 'lg:col-span-2'}`}>
      <h2 className="border-b border-line px-5 py-3.5 text-sm font-semibold text-ink">Needs attention{alerts.length > 0 && <span className="ml-1.5 font-normal text-subtle">{alerts.length}</span>}</h2>
      {alerts.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-8 text-sm text-muted"><CircleCheck size={16} className="text-ok-500" />Nothing needs attention right now.</p>
      ) : (
        <ul className="divide-y divide-line/70">
          {visible.map((a, i) => (
            <li key={`${a.type}-${i}`}>
              <Link to={a.action_url} className="flex gap-3 px-5 py-3 hover:bg-raised/60">
                <span className="mt-0.5 shrink-0">{icon[a.level]}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{a.title}</span>
                  <span className="block text-xs text-muted">{a.message}</span>
                </span>
              </Link>
            </li>
          ))}
          {alerts.length > 5 && (
            <li className="px-5 py-2.5">
              <button type="button" className="text-sm font-medium text-primary-700 hover:underline dark:text-primary-300" onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show fewer' : `Show ${alerts.length - 5} more`}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function ActivityPanel({ activity }: { activity: NonNullable<DashboardData['activity']> }) {
  return (
    <Panel title="Recent activity" link="/activity" className="mt-6">
      <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
        {activity.slice(0, 8).map((a) => {
          const p = a.properties ?? {};
          const detail = [p.reference, p.guest, p.room_number ? `room ${String(p.room_number)}` : null, p.room ? `room ${String(p.room)}` : null].filter(Boolean).join(', ');
          return (
            <li key={a.id} className="text-sm">
              <p className="text-ink"><span className="font-medium">{a.user?.name ?? 'System'}</span> <span className="text-muted">{humanizeEvent(a.event).toLowerCase()}</span></p>
              <p className="text-xs text-subtle">{detail && `${detail}, `}{formatRelative(a.created_at)}</p>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Panel({ title, link, className = '', children }: { title: string; link?: string; className?: string; children: ReactNode }) {
  return (
    <section className={`lx-panel p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {link && <Link to={link} className="text-sm font-medium text-primary-700 hover:underline dark:text-primary-300">View</Link>}
      </div>
      {children}
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-8 py-8">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <Skeleton className="h-6" />
      <div className="grid gap-6 lg:grid-cols-5"><Skeleton className="h-72 lg:col-span-3" /><Skeleton className="h-72 lg:col-span-2" /></div>
    </div>
  );
}
