import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { LineSeries, Snapshot } from '../core/types.ts';
import {
  CHART_HEIGHT,
  ChartLegend,
  ChartTooltip,
  dollarAxis,
  GRID,
  goesBelowZero,
  januaryTicks,
  MARGIN,
  monthRows,
  PLAN_STYLE,
  TICK,
  Y_AXIS_WIDTH,
  yearOf,
  ZERO_LINE,
} from './chartParts.tsx';
import { formatShortDollars } from './format.ts';

interface Props {
  series: LineSeries[];
  snapshot: Snapshot;
  measure: string;
}

/** Both plans as lines over the months: the current plan dashed, the changed plan solid. */
export function PlanLines({ series, snapshot, measure }: Props) {
  const rows = monthRows(series, snapshot);
  const axis = dollarAxis(series.flatMap((s) => s.points.map((point) => point.value)));
  const style = (key: LineSeries['key']) => PLAN_STYLE[key === 'current' ? 'current' : 'changed'];
  return (
    <>
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <LineChart data={rows} margin={MARGIN}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" ticks={januaryTicks(rows)} tickFormatter={yearOf} tick={TICK} />
          <YAxis {...axis} tickFormatter={formatShortDollars} tick={TICK} width={Y_AXIS_WIDTH} />
          {goesBelowZero(series) && <ReferenceLine y={0} {...ZERO_LINE} />}
          <Tooltip content={(props) => <ChartTooltip {...props} measure={measure} />} />
          {series.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              name={s.label}
              type="linear"
              stroke={style(s.key).color}
              strokeDasharray={style(s.key).dash}
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <ChartLegend
        items={series.map((s) => ({ label: s.label, color: style(s.key).color, dash: style(s.key).dash, mark: 'line' }))}
      />
    </>
  );
}
