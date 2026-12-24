import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BarSeries } from '../core/types.ts';
import { barsGoBelowZero, ChartLegend, ChartTooltip, dollarAxis, GRID, PLAN_STYLE, TICK, ZERO_LINE } from './chartParts.tsx';
import { formatShortDollars } from './format.ts';

const ACCOUNTS = [
  ['TFSA', 'TFSA'],
  ['RRSP', 'RRSP'],
  ['Cash', 'cash'],
  ['Total', 'total'],
] as const;

/** Light fill for the current plan, so its bars differ from the changed plan's by more than hue. */
const FILL = { current: '#e2e8f0', changed: PLAN_STYLE.changed.color } as const;
/** Each bar's text label. */
const SHORT = { current: 'Current', changed: 'Changed' } as const;

/** Each account at the last month, one bar per plan, each labelled with its plan. */
export function BarsChart({ series, measure }: { series: BarSeries[]; measure: string }) {
  const rows = ACCOUNTS.map(([label, key]) => {
    const row: Record<string, string | number> = { label };
    for (const s of series) row[s.key] = s.values[key];
    return row;
  });
  const below = barsGoBelowZero(series);
  const axis = dollarAxis(series.flatMap((s) => Object.values(s.values)));
  return (
    <>
      <ResponsiveContainer width="100%" height={340}>
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 64, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" {...axis} tickFormatter={formatShortDollars} tick={TICK} />
          <YAxis type="category" dataKey="label" tick={TICK} width={48} />
          {below && <ReferenceLine x={0} {...ZERO_LINE} />}
          <Tooltip cursor={{ fill: '#f1f5f9' }} content={(props) => <ChartTooltip {...props} measure={measure} />} />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={FILL[s.key]}
              stroke={PLAN_STYLE[s.key].color}
              strokeDasharray={PLAN_STYLE[s.key].dash}
              strokeWidth={1.5}
              isAnimationActive={false}
            >
              <LabelList position="right" formatter={() => SHORT[s.key]} fill="#334155" fontSize={12} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend
        items={series.map((s) => ({
          label: s.label,
          color: PLAN_STYLE[s.key].color,
          dash: PLAN_STYLE[s.key].dash,
          fill: FILL[s.key],
          mark: 'box',
        }))}
      />
    </>
  );
}
