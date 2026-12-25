import { formatDollars, formatMonth, formatPeriod } from './format.ts';
import type { Comparison, InvestableAccount, Snapshot } from './types.ts';

export interface KeyFact {
  text: string;
  warning: boolean;
}

/**
 * The key facts of a comparison, in order: the total, when each account runs out of room, when cash
 * goes below zero, and when the emergency target is reached. The total and the emergency target always
 * appear, the others only when they have something to say. Where the plans differ, the current plan's month is named too.
 */
export function keyFacts(snapshot: Snapshot, comparison: Comparison): KeyFact[] {
  const { current, changed, difference } = comparison;
  const facts: KeyFact[] = [];
  const add = (text: string, warning = false) => facts.push({ text, warning });
  const month = (m: number) => formatMonth(snapshot, m);
  const inCurrentPlan = (before: number | null, after: number | null) => {
    if (before === after) return '';
    return before === null ? ' (not within this period in the current plan)' : ` (${month(before)} in the current plan)`;
  };

  const last = changed.months[changed.months.length - 1];
  const total = `Total after ${formatPeriod(changed.assumptions.months)}: ${formatDollars(Math.round(last.total))}`;
  const gap = Math.round(Math.abs(difference.total));
  add(gap === 0 ? `${total}.` : `${total}, ${formatDollars(gap)} ${difference.total > 0 ? 'more' : 'less'} than the current plan.`);

  for (const account of ['TFSA', 'RRSP'] as InvestableAccount[]) {
    const before = current.firstCappedMonth[account];
    const after = changed.firstCappedMonth[account];
    if (after !== null) add(`${account} runs out of room in ${month(after)}${inCurrentPlan(before, after)}.`);
    else if (before !== null) add(`${account} does not run out of room within this period${inCurrentPlan(before, after)}.`);
  }

  if (changed.firstMonthCashBelowZero !== null) {
    add(`Cash goes below zero in ${month(changed.firstMonthCashBelowZero)}.`, true);
  }

  const before = current.emergencyTargetMonth;
  const after = changed.emergencyTargetMonth;
  const reached = after === null ? 'not reached within this period' : `reached in ${month(after)}`;
  add(`Emergency target ${reached}${inCurrentPlan(before, after)}.`);

  return facts;
}
