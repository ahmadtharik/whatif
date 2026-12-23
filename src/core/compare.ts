import { project } from './project.ts';
import type { Comparison, Query, Snapshot } from './types.ts';

/**
 * Runs the current plan and the changed plan. `months` applies to both. With no changes, the return
 * and the TFSA room apply to the changed plan only. With at least one change, they apply to both.
 */
export function compare(snapshot: Snapshot, query: Query): Comparison {
  const { assumptions, changes } = query;
  const current = project(snapshot, [], changes.length === 0 ? { months: assumptions.months } : assumptions);
  const changed = project(snapshot, changes, assumptions);
  const before = current.months[current.months.length - 1];
  const after = changed.months[changed.months.length - 1];
  return {
    current,
    changed,
    difference: {
      TFSA: after.balances.TFSA - before.balances.TFSA,
      RRSP: after.balances.RRSP - before.balances.RRSP,
      cash: after.cash - before.cash,
      total: after.total - before.total,
    },
  };
}
