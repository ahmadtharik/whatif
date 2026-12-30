import { useEffect, useId, useRef, useState } from 'react';
import type { ChartData, Snapshot } from '../core/types.ts';
import type { Figure } from './answer.ts';
import { BarsChart } from './BarsChart.tsx';
import { ENDS_FROM, type Ends } from './chartParts.tsx';
import { LinesChart } from './LinesChart.tsx';
import { RoomChart } from './RoomChart.tsx';
import { StackedChart } from './StackedChart.tsx';

/**
 * The chart chosen for the question, in a figure named for what it shows.
 * Charts are not animated: while a line slides into place it shows amounts that are not in the results.
 */
export function Chart({
  chart,
  figure,
  snapshot,
  ends,
  tall = false,
}: {
  chart: ChartData;
  figure: Figure;
  snapshot: Snapshot;
  /** Labels at the line ends in place of a legend, where the chart is wide enough. */
  ends?: Ends;
  /** Fits the chart to the height of the window. */
  tall?: boolean;
}) {
  const captionId = useId();
  const box = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= ENDS_FROM));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const { measure } = figure;
  const shared = { snapshot, measure, ends: wide ? ends : undefined, height: tall ? ('100%' as const) : undefined };
  return (
    <figure ref={box} aria-labelledby={captionId} className="mt-3 min-w-0">
      <figcaption id={captionId} className="mb-2 text-sm text-mute">
        {figure.name}
      </figcaption>
      {chart.type !== 'bars' && (
        <div className={tall ? '[&>.recharts-responsive-container]:!h-[clamp(250px,calc(100vh-31rem),430px)]' : ''}>
          {chart.type === 'lines' && <LinesChart series={chart.series} {...shared} />}
          {chart.type === 'room' && <RoomChart series={chart.series} {...shared} />}
          {chart.type === 'stacked' && <StackedChart series={chart.series} {...shared} />}
        </div>
      )}
      {chart.type === 'bars' && <BarsChart series={chart.series} />}
    </figure>
  );
}
