import type { LineSeries, Snapshot } from '../core/types.ts';
import { PlanLines } from './PlanLines.tsx';

/** Contribution room left in one account for both plans, month by month. */
export function RoomChart(props: { series: LineSeries[]; snapshot: Snapshot; measure: string }) {
  return <PlanLines {...props} />;
}
