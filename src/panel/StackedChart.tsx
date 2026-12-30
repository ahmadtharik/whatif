import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { LineSeries, Snapshot } from '../core/types.ts';
import {
  ACCOUNT_COLOR,
  CHART_HEIGHT,
  ChartLegend,
  ChartTooltip,
  dollarAxis,
  EndLabels,
  ENDS_WIDTH,
  type Ends,
  GRID,
  GROUND,
  goesBelowZero,
  januaryTicks,
  MARGIN,
  monthRows,
  stackEdges,
  TICK,
  Y_AXIS_WIDTH,
  yearOf,
  ZERO_LINE,
} from './chartParts.tsx';
import { formatShortDollars } from './format.ts';

const color = (key: LineSeries['key']) => ACCOUNT_COLOR[key === 'TFSA' || key === 'RRSP' ? key : 'cash'];

/** One plan's accounts stacked on each other, month by month. */
export function StackedChart({
  series,
  snapshot,
  measure,
  height = CHART_HEIGHT,
  ends,
}: {
  series: LineSeries[];
  snapshot: Snapshot;
  measure: string;
  height?: number | `${number}%`;
  ends?: Ends;
}) {
  const rows = monthRows(series, snapshot);
  const axis = dollarAxis([...stackEdges(series), ...(ends?.values ?? [])]);
  // Each area's label sits at the middle of its last month.
  let below = 0;
  const labels = series.map((s) => {
    const value = s.points.at(-1)?.value ?? 0;
    below += value;
    return { label: s.label, value, at: below - value / 2, color: color(s.key) };
  });
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={ends ? { ...MARGIN, right: ENDS_WIDTH } : MARGIN}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" ticks={januaryTicks(rows)} tickFormatter={yearOf} tick={TICK} />
          <YAxis {...axis} tickFormatter={formatShortDollars} tick={TICK} width={Y_AXIS_WIDTH} />
          {goesBelowZero(series) && <ReferenceLine y={0} {...ZERO_LINE} />}
          <Tooltip content={(props) => <ChartTooltip {...props} measure={measure} />} />
          {series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              name={s.label}
              type="linear"
              stackId="accounts"
              stroke={GROUND}
              fill={color(s.key)}
              fillOpacity={1}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ))}
          {ends && <EndLabels items={labels} />}
        </AreaChart>
      </ResponsiveContainer>
      {!ends && <ChartLegend items={series.map((s) => ({ label: s.label, color: color(s.key), mark: 'box' }))} />}
    </>
  );
}
