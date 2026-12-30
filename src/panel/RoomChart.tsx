import { PlanLines, type PlanLinesProps } from './PlanLines.tsx';

/** Contribution room left in one account for both plans, month by month. */
export function RoomChart(props: PlanLinesProps) {
  return <PlanLines {...props} />;
}
