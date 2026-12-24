import type { TooltipContentProps } from 'recharts';
import { formatMonth } from '../core/format.ts';
import type { BarSeries, LineSeries, Snapshot } from '../core/types.ts';
import { formatCents } from './format.ts';

/**
 * The two plans differ by line style as well as colour: the current plan is dashed, the changed plan solid.
 * Each colour has at least 3:1 contrast with the white background.
 */
export const PLAN_STYLE = {
  current: { color: '#475569', dash: '6 4' },
  changed: { color: '#1d4ed8', dash: undefined },
} as const;

export const ACCOUNT_COLOR = { TFSA: '#1d4ed8', RRSP: '#b45309', cash: '#047857' } as const;

export const CHART_HEIGHT = 260;
export const TICK = { fill: '#334155', fontSize: 12 };
export const GRID = '#e2e8f0';
export const ZERO_LINE = { stroke: '#0f172a', strokeWidth: 1.5 };
export const Y_AXIS_WIDTH = 56;
export const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 };

/** One row per month: the month as text, then each series' value under its key. */
export interface MonthRow {
  date: string;
  label: string;
  [key: string]: number | string;
}

export function monthRows(series: LineSeries[], snapshot: Snapshot): MonthRow[] {
  const [first] = series;
  return first.points.map((point, index) => {
    const row: MonthRow = { date: point.date, label: formatMonth(snapshot, point.month) };
    for (const s of series) row[s.key] = s.points[index].value;
    return row;
  });
}

/** One tick each January, labelled with its year. */
export function januaryTicks(rows: MonthRow[]): string[] {
  return rows.map((row) => row.date).filter((date) => date.endsWith('-01'));
}

/**
 * Axis settings for dollar amounts: zero and every value fit, and the steps are round (1, 2, 2.5 or 5 times a
 * power of ten), such as $10K. Recharts' own steps are either uneven, such as $10.5K, or leave much of the chart empty.
 */
export function dollarAxis(values: number[]): { ticks: number[]; domain: [number, number] } {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const rough = (high - low || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5].find((size) => size * power >= rough) ?? 10) * power;
  const first = Math.floor(low / step);
  const last = Math.max(Math.ceil(high / step), first + 1);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
  return { ticks, domain: [ticks[0], ticks[ticks.length - 1]] };
}

/** Every edge of the stacked areas: each month's running total, account by account. */
export function stackEdges(series: LineSeries[]): number[] {
  const totals = series[0].points.map(() => 0);
  return series.flatMap((s) => s.points.map((point, index) => (totals[index] += point.value)));
}

export const yearOf = (date: string) => date.slice(0, 4);

/** True when any value is below zero. Exactly zero does not count, so no zero line is drawn for it. */
export function goesBelowZero(series: LineSeries[]): boolean {
  return series.some((s) => s.points.some((point) => point.value < 0));
}

/** The same rule for bar charts. */
export function barsGoBelowZero(series: BarSeries[]): boolean {
  return series.some((s) => Object.values(s.values).some((value) => value < 0));
}

/** The month (or account) and every series value to the cent, as in the table. */
export function ChartTooltip({ active, payload, measure }: Pick<TooltipContentProps, 'active' | 'payload'> & { measure: string }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as { label: string };
  return (
    <div className="rounded border border-slate-400 bg-white px-3 py-2 text-sm shadow">
      <p className="font-semibold">{row.label}</p>
      <p className="text-slate-700">{measure}</p>
      <ul>
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="tabular-nums">
            {entry.name}: {formatCents(Number(entry.value))}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface LegendItem {
  label: string;
  color: string;
  dash?: string;
  /** A short line for line charts, a filled box for areas and bars. */
  mark: 'line' | 'box';
  fill?: string;
}

export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul aria-label="Legend" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <svg width="28" height="12" aria-hidden="true">
            {item.mark === 'line' ? (
              <line x1="0" y1="6" x2="28" y2="6" stroke={item.color} strokeWidth="2.5" strokeDasharray={item.dash} />
            ) : (
              <rect
                x="1"
                y="1"
                width="26"
                height="10"
                fill={item.fill ?? item.color}
                stroke={item.color}
                strokeWidth="1.5"
                strokeDasharray={item.dash}
              />
            )}
          </svg>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
