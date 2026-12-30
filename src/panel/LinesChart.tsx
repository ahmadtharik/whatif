import { PlanLines, type PlanLinesProps } from './PlanLines.tsx';

/** A balance (total, cash or one account) for both plans, month by month. */
export function LinesChart(props: PlanLinesProps) {
  return <PlanLines {...props} />;
}
