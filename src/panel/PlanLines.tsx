import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { LineSeries, Snapshot } from '../core/types.ts';
import {
  CHART_HEIGHT,
  ChartLegend,
  ChartTooltip,
  dollarAxis,
  EndHandle,
  EndLabels,
  ENDS_WIDTH,
  type Ends,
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

export interface PlanLinesProps {
  series: LineSeries[];
  snapshot: Snapshot;
  measure: string;
  height?: number | `${number}%`;
  /** Set when there is room for labels at the line ends. */
  ends?: Ends;
}

/** Both plans as lines over the months: the current plan dashed, the changed plan solid. */
export function PlanLines({ series, snapshot, measure, height = CHART_HEIGHT, ends }: PlanLinesProps) {
  const last = (key: LineSeries['key']) => series.find((s) => s.key === key)?.points.at(-1)?.value ?? 0;
  const months = monthRows(series, snapshot);
  const rows = months.map((row) => ({ ...row, gap: [row.current, row.changed] }));
  const axis = dollarAxis([...series.flatMap((s) => s.points.map((point) => point.value)), ...(ends?.values ?? [])]);
  const style = (key: LineSeries['key']) => PLAN_STYLE[key === 'current' ? 'current' : 'changed'];
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} margin={ends ? { ...MARGIN, right: ENDS_WIDTH } : MARGIN}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" ticks={januaryTicks(months)} tickFormatter={yearOf} tick={TICK} />
          <YAxis {...axis} tickFormatter={formatShortDollars} tick={TICK} width={Y_AXIS_WIDTH} />
          {goesBelowZero(series) && <ReferenceLine y={0} {...ZERO_LINE} />}
          <Tooltip content={(props) => <ChartTooltip {...props} measure={measure} />} />
          <Area
            dataKey="gap"
            type="linear"
            stroke="none"
            fill={PLAN_STYLE.changed.color}
            fillOpacity={0.2}
            activeDot={false}
            tooltipType="none"
            isAnimationActive={false}
          />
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
          {ends && (
            <EndLabels
              items={series.map((s) => ({ label: s.label, value: last(s.key), at: last(s.key), color: style(s.key).color }))}
            />
          )}
          {ends?.onDrag && <EndHandle value={last('changed')} color={PLAN_STYLE.changed.color} onDrag={ends.onDrag} />}
        </ComposedChart>
      </ResponsiveContainer>
      {!ends && (
        <ChartLegend
          items={series.map((s) => ({ label: s.label, color: style(s.key).color, dash: style(s.key).dash, mark: 'line' }))}
        />
      )}
    </>
  );
}
