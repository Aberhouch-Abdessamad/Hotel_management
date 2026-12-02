import type { ReactNode } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import dayjs from 'dayjs';
import { useChartColors } from './useChartColors';

/**
 * Chart primitives for LUXORA. Rules applied everywhere:
 * one y-axis per chart, thin marks, recessive grid, categorical colors
 * in a fixed validated order (resolved per theme), hover tooltips on
 * every chart, and a legend only when there are two or more series.
 */
export interface SeriesDef<T> {
  key: keyof T & string;
  label: string;
  format?: (v: number) => string;
}

function ChartTooltip({ active, payload, label, labelFormat, formats }: {
  active?: boolean;
  payload?: { name: string; value: number; color: string; dataKey: string }[];
  label?: string;
  labelFormat?: (l: string) => string;
  formats: Record<string, ((v: number) => string) | undefined>;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-card">
      <p className="mb-1 font-semibold text-ink">{labelFormat ? labelFormat(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-muted">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="font-semibold text-ink tabular-nums">{formats[p.dataKey]?.(p.value) ?? p.value}</span>
        </p>
      ))}
    </div>
  );
}

const shortDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? dayjs(d).format('MMM D') : /^\d{4}-\d{2}$/.test(d) ? dayjs(`${d}-01`).format('MMM YYYY') : d);

export function TimeSeriesChart<T extends object>({
  data, xKey, series, height = 240, kind = 'line', yFormat, xFormat = shortDate, yDomain,
}: {
  data: T[];
  xKey: keyof T & string;
  series: SeriesDef<T>[];
  height?: number;
  kind?: 'line' | 'area' | 'bar';
  yFormat?: (v: number) => string;
  xFormat?: (v: string) => string;
  yDomain?: [number, number];
}) {
  const c = useChartColors();
  const formats = Object.fromEntries(series.map((s) => [s.key, s.format ?? yFormat]));
  const common = {
    data,
    margin: { top: 8, right: 8, bottom: 0, left: 0 },
  };
  const axes = (
    <>
      <CartesianGrid stroke={c.grid} vertical={false} />
      <XAxis dataKey={xKey as string} tickFormatter={xFormat} tick={{ fill: c.text, fontSize: 11 }} axisLine={{ stroke: c.line }} tickLine={false} minTickGap={18} />
      <YAxis tickFormatter={yFormat} tick={{ fill: c.text, fontSize: 11 }} axisLine={false} tickLine={false} width={56} domain={yDomain} />
      <Tooltip content={<ChartTooltip labelFormat={xFormat} formats={formats} />} cursor={kind === 'bar' ? { fill: c.grid, opacity: 0.5 } : { stroke: c.line }} />
      {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span style={{ color: c.text }}>{value}</span>} />}
    </>
  );

  let chart: ReactNode;
  if (kind === 'bar') {
    chart = (
      <BarChart {...common} barGap={2}>
        {axes}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key as string} name={s.label} fill={c.series[i]} radius={[4, 4, 0, 0]} maxBarSize={28} stroke={c.surface} strokeWidth={1} />
        ))}
      </BarChart>
    );
  } else if (kind === 'area') {
    chart = (
      <AreaChart {...common}>
        {axes}
        {series.map((s, i) => (
          <Area key={s.key} type="monotone" dataKey={s.key as string} name={s.label} stroke={c.series[i]} strokeWidth={2} fill={c.series[i]} fillOpacity={0.12} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} />
        ))}
      </AreaChart>
    );
  } else {
    chart = (
      <LineChart {...common}>
        {axes}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key as string} name={s.label} stroke={c.series[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} />
        ))}
      </LineChart>
    );
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{chart as React.ReactElement}</ResponsiveContainer>
    </div>
  );
}

/** Horizontal magnitude bars for ranked categories (single hue = one measure). */
export function RankBars({ rows, format }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const c = useChartColors();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-ink">{r.label}</span>
            <span className="tabular-nums text-muted">{format(r.value)}{r.sub ? <span className="text-subtle"> · {r.sub}</span> : null}</span>
          </div>
          <div className="h-2 rounded-full bg-raised">
            <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: c.series[0] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
