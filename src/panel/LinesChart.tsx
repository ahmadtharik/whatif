import type { LineSeries, Snapshot } from '../core/types.ts';
import { PlanLines } from './PlanLines.tsx';

/** A balance (total, cash or one account) for both plans, month by month. */
export function LinesChart(props: { series: LineSeries[]; snapshot: Snapshot; measure: string }) {
  return <PlanLines {...props} />;
}
