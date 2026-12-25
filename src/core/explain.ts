import { formatDollars, formatMonth, formatPercent } from './format.ts';
import type { Comparison, ProjectionResult, Query, Snapshot } from './types.ts';

/** `means` says what the fact is in words, with no amount and no month, so a model can use it safely. */
export interface ExplanationFact {
  name: string;
  means: string;
  value: string;
}

type MonthEvent = 'tfsaFull' | 'rrspFull' | 'cashBelowZero' | 'targetReached';

/** In the order used when two events fall in the same month. */
const EVENTS: { name: MonthEvent; means: string; month: (plan: ProjectionResult) => number | null }[] = [
  { name: 'tfsaFull', means: 'the month the TFSA runs out of room', month: (p) => p.firstCappedMonth.TFSA },
  { name: 'rrspFull', means: 'the month the RRSP runs out of room', month: (p) => p.firstCappedMonth.RRSP },
  { name: 'cashBelowZero', means: 'the month cash goes below zero', month: (p) => p.firstMonthCashBelowZero },
  { name: 'targetReached', means: 'the month cash reaches the emergency target', month: (p) => p.emergencyTargetMonth },
];

/** Added to `difference` when only cash differs. Without it, a model says a one-off cost loses growth. */
const ONLY_CASH = '; the TFSA and RRSP are the same in both plans, so all of the difference is cash and no growth is gained or lost';

/** `higher`, `lower` or `same`, from a difference rounded to whole dollars. */
function direction(difference: number): 'higher' | 'lower' | 'same' {
  if (Math.round(Math.abs(difference)) === 0) return 'same';
  return difference > 0 ? 'higher' : 'lower';
}

/**
 * The facts an explanation may use, each named so code can fill it into a sentence. In order: the
 * return, the total, the difference, cash at the end, then the months each event happens, earliest
 * first. A fact that does not apply is left out. With no changes and the same assumptions in both
 * plans, there is only one plan, so there are no facts or words about a second one.
 */
export function explanationFacts(snapshot: Snapshot, query: Query, comparison: Comparison): ExplanationFact[] {
  const { current, changed } = comparison;
  const twoPlans = query.changes.length > 0 || !sameAssumptions(current, changed);
  const inChanged = twoPlans ? ', in the changed plan' : '';
  const facts: ExplanationFact[] = [];
  const add = (name: string, means: string, value: string) => facts.push({ name, means, value });

  const RETURN = 'the yearly return on the TFSA and RRSP';
  add('return', RETURN + inChanged, formatPercent(changed.assumptions.annualReturn));
  if (twoPlans && current.assumptions.annualReturn !== changed.assumptions.annualReturn) {
    add('returnCurrent', `${RETURN}, in the current plan`, formatPercent(current.assumptions.annualReturn));
  }

  const after = changed.months[changed.months.length - 1];
  add('total', `the total at the end${inChanged}`, formatDollars(Math.round(after.total)));
  if (twoPlans) {
    // Rounded once, as in `keyFacts`, so the two never show amounts a dollar apart.
    const { total } = comparison.difference;
    const way = direction(total);
    const amount = formatDollars(Math.round(Math.abs(total)));
    add(
      'difference',
      `how the changed plan's total at the end compares: it is ${way === 'same' ? 'the same' : way}${way !== 'same' && sameAccounts(current, changed) ? ONLY_CASH : ''}`,
      way === 'same' ? 'the same as the current plan' : `${amount} ${way === 'higher' ? 'more' : 'less'} than the current plan`,
    );
  }
  const cashWay = direction(comparison.difference.cash);
  const cashCompared = cashWay === 'same' ? 'the same as in the current plan' : `${cashWay} than in the current plan`;
  add('cashEnd', twoPlans ? `cash at the end${inChanged}; ${cashCompared}` : 'cash at the end', formatDollars(Math.round(after.cash)));

  const firstFull = minMonth(changed.firstCappedMonth.TFSA, changed.firstCappedMonth.RRSP);
  const events: { month: number; fact: ExplanationFact }[] = [];
  for (const event of EVENTS) {
    const mine = event.month(changed);
    const theirs = twoPlans ? event.month(current) : mine;
    if (mine !== null) {
      let means = event.means + inChanged;
      if (twoPlans) means += `; ${compareMonths(mine, theirs)}`;
      if (event.name === 'targetReached') {
        // Without this, a model credits full accounts that come later, or leaves out ones that came first.
        means +=
          firstFull === null || mine <= firstFull
            ? '; no account is out of room before then'
            : '; an account is out of room before then, so money that did not fit there also went into cash';
      }
      events.push({ month: mine, fact: { name: event.name, means, value: formatMonth(snapshot, mine) } });
    }
    if (theirs !== null && theirs !== mine) {
      const means = `${event.means}, in the current plan${mine === null ? '; it does not happen in the changed plan' : ''}`;
      events.push({ month: theirs, fact: { name: `${event.name}Current`, means, value: formatMonth(snapshot, theirs) } });
    }
  }
  // Array.prototype.sort is stable, so events in the same month keep the order above.
  events.sort((a, b) => a.month - b.month);
  for (const { fact } of events) facts.push(fact);
  return facts;
}

/** True when the TFSA and RRSP hold the same in both plans every month, to the cent. */
function sameAccounts(a: ProjectionResult, b: ProjectionResult): boolean {
  const close = (x: number, y: number) => Math.abs(x - y) < 0.01;
  return a.months.every(({ balances }, index) => {
    const other = b.months[index].balances;
    return close(balances.TFSA, other.TFSA) && close(balances.RRSP, other.RRSP);
  });
}

function sameAssumptions(a: ProjectionResult, b: ProjectionResult): boolean {
  const x = a.assumptions;
  const y = b.assumptions;
  return x.annualReturn === y.annualReturn && x.yearlyTfsaRoom === y.yearlyTfsaRoom && x.months === y.months;
}

function minMonth(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

function compareMonths(mine: number, theirs: number | null): string {
  if (theirs === null) return 'it does not happen in the current plan';
  if (mine === theirs) return 'the same month in both plans';
  return mine < theirs ? 'earlier than in the current plan' : 'later than in the current plan';
}
