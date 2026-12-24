import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { LineSeries, Snapshot } from '../core/types.ts';
import {
  ACCOUNT_COLOR,
  CHART_HEIGHT,
  ChartLegend,
  ChartTooltip,
  dollarAxis,
  GRID,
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
export function StackedChart({ series, snapshot, measure }: { series: LineSeries[]; snapshot: Snapshot; measure: string }) {
  const rows = monthRows(series, snapshot);
  const axis = dollarAxis(stackEdges(series));
  return (
    <>
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <AreaChart data={rows} margin={MARGIN}>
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
              stroke={color(s.key)}
              fill={color(s.key)}
              fillOpacity={0.35}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      <ChartLegend
        items={series.map((s) => ({ label: s.label, color: color(s.key), fill: `${color(s.key)}59`, mark: 'box' }))}
      />
    </>
  );
}
