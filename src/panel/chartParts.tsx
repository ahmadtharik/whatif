import { usePlotArea, useYAxisInverseScale, useYAxisScale, ZIndexLayer, type TooltipContentProps } from 'recharts';
import { formatDollars, formatMonth } from '../core/format.ts';
import type { BarSeries, LineSeries, Snapshot } from '../core/types.ts';
import { formatCents } from './format.ts';

/**
 * The two plans differ by line style as well as colour: the current plan is dashed, the changed plan solid.
 * Each colour has at least 3:1 contrast with the dark ground.
 */
export const PLAN_STYLE = {
  current: { color: '#b9b3a3', dash: '6 4' },
  changed: { color: '#ff6a1a', dash: undefined },
} as const;

export const ACCOUNT_COLOR = { TFSA: '#ff6a1a', RRSP: '#b9b3a3', cash: '#7a776d' } as const;

/** The ground behind a chart, for edges between filled areas. */
export const GROUND = '#101314';

export const CHART_HEIGHT = 260;
export const TICK = { fill: '#b9b3a3', fontSize: 13 };
export const GRID = '#2d3030';
export const ZERO_LINE = { stroke: '#b9b3a3', strokeWidth: 1.5 };
export const Y_AXIS_WIDTH = 56;
export const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 };

/** What the demo adds to a chart: names and amounts at the end of each line, and a handle to drag the changed plan. */
export interface Ends {
  /** Every value the chart can show as the slider moves, so its scale stays still. */
  values: number[];
  /** Called with the amount the handle was dragged to. Without it there is no handle. */
  onDrag?: (value: number) => void;
}

/** The space right of the chart that the end labels need, and the chart width from which they fit. */
export const ENDS_WIDTH = 116;
export const ENDS_FROM = 560;

/** Moves label heights apart so that none overlap, keeping their order and staying above `bottom`. */
export function spread(heights: number[], gap: number, bottom: number): number[] {
  const order = heights.map((_, index) => index).sort((a, b) => heights[a] - heights[b]);
  const out = [...heights];
  order.forEach((index, i) => {
    if (i > 0) out[index] = Math.max(out[index], out[order[i - 1]] + gap);
  });
  let limit = bottom;
  for (const index of [...order].reverse()) {
    out[index] = Math.min(out[index], limit);
    limit = out[index] - gap;
  }
  return out;
}

/** A name and amount beside the end of each line or area. Placed inside a chart, where it reads the scales. */
export function EndLabels({ items }: { items: { label: string; value: number; at: number; color: string }[] }) {
  const y = useYAxisScale();
  const plot = usePlotArea();
  if (!y || !plot) return null;
  const heights = spread(items.map((item) => y(item.at) ?? 0), 38, plot.y + plot.height - 14);
  return (
    <g aria-hidden="true">
      {items.map((item, index) => (
        <text key={item.label} x={plot.x + plot.width + 18} y={heights[index]} fontSize={13} className="tabular-nums">
          <tspan fill={item.color} fontWeight={700}>
            {item.label}
          </tspan>
          <tspan x={plot.x + plot.width + 18} dy={16} fill={TICK.fill}>
            {formatDollars(Math.round(item.value))}
          </tspan>
        </text>
      ))}
    </g>
  );
}

/** Above everything Recharts draws, so the line and its hover dot do not take the handle's clicks. */
const HANDLE_LAYER = 5000;

/** A ring on the end of the changed plan's line. Dragging it is a second way to move the slider. */
export function EndHandle({ value, color, onDrag }: { value: number; color: string; onDrag: (value: number) => void }) {
  const y = useYAxisScale();
  const amountAt = useYAxisInverseScale();
  const plot = usePlotArea();
  if (!y || !amountAt || !plot) return null;
  const center = { cx: plot.x + plot.width, cy: y(value) ?? 0 };
  return (
    <ZIndexLayer zIndex={HANDLE_LAYER}>
      <g
        aria-hidden="true"
        data-handle
        style={{ cursor: 'ns-resize', touchAction: 'none' }}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => {
          const svg = event.currentTarget.ownerSVGElement;
          if (!svg || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          onDrag(Number(amountAt(event.clientY - svg.getBoundingClientRect().top)));
        }}
      >
        <circle {...center} r={24} fill="transparent" />
        <circle {...center} r={10} fill={GROUND} stroke={color} strokeWidth={4} />
      </g>
    </ZIndexLayer>
  );
}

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
  // Recharts hides these only in its own tooltip. The shaded gap between the lines is one.
  const entries = payload.filter((entry) => entry.type !== 'none');
  return (
    <div className="rounded border border-mute bg-raised px-3 py-2 text-sm">
      <p className="font-semibold">{row.label}</p>
      <p className="text-mute">{measure}</p>
      <ul>
        {entries.map((entry) => (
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
  /** A short line for line charts, a filled box for areas and bars, a tick for a mark on a bar. */
  mark: 'line' | 'box' | 'tick';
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
            ) : item.mark === 'tick' ? (
              <line x1="14" y1="0" x2="14" y2="12" stroke={item.color} strokeWidth="3" />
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
