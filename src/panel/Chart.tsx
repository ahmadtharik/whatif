import { useId } from 'react';
import type { ChartData, Snapshot } from '../core/types.ts';
import type { Figure } from './answer.ts';
import { BarsChart } from './BarsChart.tsx';
import { LinesChart } from './LinesChart.tsx';
import { RoomChart } from './RoomChart.tsx';
import { StackedChart } from './StackedChart.tsx';

/**
 * The chart chosen for the question, in a figure named for what it shows.
 * Charts are not animated: while a line slides into place it shows amounts that are not in the results.
 */
export function Chart({ chart, figure, snapshot }: { chart: ChartData; figure: Figure; snapshot: Snapshot }) {
  const captionId = useId();
  const { measure } = figure;
  return (
    <figure aria-labelledby={captionId} className="mt-3 min-w-0">
      <figcaption id={captionId} className="mb-2 text-sm font-medium">
        {figure.name}
      </figcaption>
      {chart.type === 'lines' && <LinesChart series={chart.series} snapshot={snapshot} measure={measure} />}
      {chart.type === 'room' && <RoomChart series={chart.series} snapshot={snapshot} measure={measure} />}
      {chart.type === 'stacked' && <StackedChart series={chart.series} snapshot={snapshot} measure={measure} />}
      {chart.type === 'bars' && <BarsChart series={chart.series} measure={measure} />}
    </figure>
  );
}
