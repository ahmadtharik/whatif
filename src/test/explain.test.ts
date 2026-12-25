import { describe, expect, it } from 'vitest';
import { compare } from '@/core/compare';
import { explanationFacts } from '@/core/explain';
import { keyFacts } from '@/core/facts';
import { formatMonth } from '@/core/format';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { parseQuery } from '@/core/query';
import type { Comparison, MonthResult, ProjectionResult, Query } from '@/core/types';
import { questions } from '@/panel/questions';
import { sam } from '@/snapshot/sam';

type Firsts = Partial<Pick<ProjectionResult, 'firstMonthCashBelowZero' | 'emergencyTargetMonth'>> & {
  TFSA?: number | null;
  RRSP?: number | null;
  annualReturn?: number;
};

function plan(total: number, cash: number, firsts: Firsts = {}): ProjectionResult {
  const last: MonthResult = {
    month: 60,
    balances: { TFSA: total - cash, RRSP: 0 },
    cash,
    total,
    contributions: { TFSA: 0, RRSP: 0 },
    rooms: { TFSA: 0, RRSP: 0 },
  };
  return {
    assumptions: { ...DEFAULT_ASSUMPTIONS, months: 60, annualReturn: firsts.annualReturn ?? DEFAULT_ASSUMPTIONS.annualReturn },
    months: [last],
    firstCappedMonth: { TFSA: firsts.TFSA ?? null, RRSP: firsts.RRSP ?? null },
    firstMonthCashBelowZero: firsts.firstMonthCashBelowZero ?? null,
    emergencyTargetMonth: firsts.emergencyTargetMonth ?? null,
  };
}

const ONE_CHANGE: Query = {
  changes: [{ kind: 'oneOff', direction: 'cost', amount: 1, month: 1 }],
  assumptions: { ...DEFAULT_ASSUMPTIONS, months: 60 },
  chart: { type: 'lines', metric: 'total' },
};
const NO_CHANGE: Query = { ...ONE_CHANGE, changes: [] };

function facts(current: ProjectionResult, changed: ProjectionResult, query = ONE_CHANGE) {
  const [before, after] = [current.months[0], changed.months[0]];
  const difference = { TFSA: 0, RRSP: 0, cash: after.cash - before.cash, total: after.total - before.total };
  const comparison: Comparison = { current, changed, difference };
  return explanationFacts(sam, query, comparison);
}
const byName = (list: ReturnType<typeof facts>) => Object.fromEntries(list.map((f) => [f.name, f]));
const names = (list: ReturnType<typeof facts>) => list.map((f) => f.name);

describe('explanationFacts', () => {
  it('gives the return, total, difference and cash for two plans', () => {
    const f = byName(facts(plan(1000.4, 500), plan(1200.6, 400)));
    expect(f.return).toEqual({ name: 'return', means: 'the yearly return on the TFSA and RRSP, in the changed plan', value: '6%' });
    expect(f.returnCurrent).toBeUndefined();
    expect(f.total.value).toBe('$1,201');
    expect(f.difference.value).toBe('$200 more than the current plan');
    expect(f.difference.means).toBe("how the changed plan's total at the end compares: it is higher");
    expect(f.cashEnd).toEqual({ name: 'cashEnd', means: 'cash at the end, in the changed plan; lower than in the current plan', value: '$400' });
  });

  it('says less, and the same, from the difference rounded to whole dollars', () => {
    const less = byName(facts(plan(1000, 300), plan(800, 500)));
    expect(less.difference.value).toBe('$200 less than the current plan');
    expect(less.difference.means).toMatch(/it is lower$/);
    expect(less.cashEnd.means).toMatch(/; higher than in the current plan$/);
    const same = byName(facts(plan(1000.2, 300.1), plan(999.8, 299.9)));
    expect(same.difference.value).toBe('the same as the current plan');
    expect(same.difference.means).toMatch(/it is the same$/);
    expect(same.cashEnd.means).toMatch(/; the same as in the current plan$/);
  });

  it('shows the same difference as the key facts, for every prepared question, slider value and time span', () => {
    for (const { toQuery, slider } of questions) {
      for (let value = slider.min; value <= slider.max; value += slider.step) {
        for (const months of [12, 60, 120, 240, 360]) {
          const input = toQuery(value) as { assumptions?: object };
          const parsed = parseQuery({ ...input, assumptions: { ...input.assumptions, months } }, sam);
          if (!parsed.ok) throw new Error('prepared question did not parse');
          const comparison = compare(sam, parsed.query);
          const found = byName(explanationFacts(sam, parsed.query, comparison));
          const [total] = keyFacts(sam, comparison);
          expect(total.text).toContain(found.total.value);
          const shown = found.difference?.value ?? 'the same as the current plan';
          if (shown === 'the same as the current plan') expect(total.text).not.toContain('than the current plan');
          else expect(total.text).toContain(`, ${shown}.`);
        }
      }
    }
  });

  it('gives both returns when only the return differs', () => {
    const f = facts(plan(1000, 0), plan(900, 0, { annualReturn: 0.04 }), NO_CHANGE);
    expect(names(f)).toEqual(['return', 'returnCurrent', 'total', 'difference', 'cashEnd']);
    expect(byName(f).return.value).toBe('4%');
    expect(byName(f).returnCurrent).toEqual({
      name: 'returnCurrent',
      means: 'the yearly return on the TFSA and RRSP, in the current plan',
      value: '6%',
    });
  });

  it('gives two plans when only the TFSA room or the length differs', () => {
    const base = plan(1000, 0, { TFSA: 5 });
    for (const other of [{ yearlyTfsaRoom: 10000 }, { months: 120 }]) {
      const changed = plan(1000, 0, { TFSA: 7 });
      changed.assumptions = { ...changed.assumptions, ...other };
      const f = facts(base, changed, NO_CHANGE);
      expect(names(f)).toEqual(['return', 'total', 'difference', 'cashEnd', 'tfsaFullCurrent', 'tfsaFull']);
      expect(byName(f).tfsaFull.means).toMatch(/, in the changed plan; later than in the current plan$/);
    }
  });

  it('leaves out the second plan when nothing changes', () => {
    const same = plan(1000, 200, { TFSA: 5, emergencyTargetMonth: 3 });
    const f = facts(same, same, NO_CHANGE);
    expect(names(f)).toEqual(['return', 'total', 'cashEnd', 'targetReached', 'tfsaFull']);
    expect(f.every((x) => !/plan/.test(x.means))).toBe(true);
  });

  it('compares each month in words', () => {
    const f = byName(
      facts(
        plan(0, 0, { TFSA: 10, RRSP: 20, firstMonthCashBelowZero: 30 }),
        plan(0, 0, { TFSA: 5, RRSP: 25, emergencyTargetMonth: 40 }),
      ),
    );
    expect(f.tfsaFull.means).toBe('the month the TFSA runs out of room, in the changed plan; earlier than in the current plan');
    expect(f.rrspFull.means).toBe('the month the RRSP runs out of room, in the changed plan; later than in the current plan');
    expect(f.targetReached.means).toBe(
      'the month cash reaches the emergency target, in the changed plan; it does not happen in the current plan; an account is out of room before then, so money that did not fit there also went into cash',
    );
    expect(f.tfsaFullCurrent.means).toBe('the month the TFSA runs out of room, in the current plan');
    expect(f.rrspFullCurrent.means).toBe('the month the RRSP runs out of room, in the current plan');
    expect(f.cashBelowZeroCurrent.means).toBe('the month cash goes below zero, in the current plan; it does not happen in the changed plan');
    expect(f.cashBelowZero).toBeUndefined();
    expect(f.tfsaFull.value).toBe(formatMonth(sam, 5));
  });

  it('gives one fact for a month both plans share', () => {
    const f = facts(plan(0, 0, { firstMonthCashBelowZero: 8 }), plan(0, 0, { firstMonthCashBelowZero: 8 }));
    expect(byName(f).cashBelowZero.means).toBe('the month cash goes below zero, in the changed plan; the same month in both plans');
    expect(byName(f).cashBelowZeroCurrent).toBeUndefined();
  });

  it('sorts months earliest first, keeping the listed order within a month', () => {
    const f = facts(
      plan(0, 0, { TFSA: 4, RRSP: 1, emergencyTargetMonth: 9 }),
      plan(0, 0, { TFSA: 9, RRSP: 4, firstMonthCashBelowZero: 4, emergencyTargetMonth: 2 }),
    );
    expect(names(f).slice(4)).toEqual([
      'rrspFullCurrent',
      'targetReached',
      'tfsaFullCurrent',
      'rrspFull',
      'cashBelowZero',
      'tfsaFull',
      'targetReachedCurrent',
    ]);
  });

  it('says all of the difference is cash only when both accounts are the same every month', () => {
    const means = (changes: object[]) => {
      const parsed = parseQuery({ changes, chart: { type: 'bars' } }, sam);
      if (!parsed.ok) throw new Error('bad test query');
      return byName(explanationFacts(sam, parsed.query, compare(sam, parsed.query))).difference.means;
    };
    const say = '; the TFSA and RRSP are the same in both plans, so all of the difference is cash and no growth is gained or lost';
    expect(means([{ kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 }])).toBe(`how the changed plan's total at the end compares: it is lower${say}`);
    expect(means([{ kind: 'oneOff', direction: 'income', amount: 9000, month: 1 }])).toBe(`how the changed plan's total at the end compares: it is higher${say}`);
    expect(means([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 200, from: 30 }])).not.toContain('all of the difference');
    expect(means([{ kind: 'oneOff', direction: 'cost', amount: 0.4, month: 12 }])).toMatch(/it is the same$/);
    expect(means([{ kind: 'extraContribution', account: 'RRSP', monthlyAmount: 100, from: 1 }])).not.toContain('all of the difference');
  });

  it('says no account is out of room before the target only when that is true', () => {
    const say = '; no account is out of room before then';
    const means = (firsts: Firsts) => byName(facts(plan(0, 0), plan(0, 0, firsts))).targetReached.means;
    expect(means({ emergencyTargetMonth: 5 })).toMatch(new RegExp(`${say}$`));
    expect(means({ emergencyTargetMonth: 5, TFSA: 5, RRSP: 9 })).toMatch(new RegExp(`${say}$`));
    const full = '; an account is out of room before then, so money that did not fit there also went into cash';
    expect(means({ emergencyTargetMonth: 5, RRSP: 4 })).toMatch(new RegExp(`current plan${full}$`));
    expect(means({ emergencyTargetMonth: 5, TFSA: 2 })).toMatch(new RegExp(`current plan${full}$`));
  });

  it('never puts a digit or a month name in means, and changes no argument', () => {
    const monthNames = /January|February|March|April|May|June|July|August|September|October|November|December/;
    const inputs = [
      { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }] },
      { changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' }] },
      { changes: [{ kind: 'income', amount: { percent: -0.2 }, from: '2027-07' }] },
      { changes: [], assumptions: { annualReturn: 0.04 } },
      { changes: [], assumptions: { months: 120 } },
    ];
    for (const input of inputs) {
      const parsed = parseQuery({ ...input, chart: { type: 'lines', metric: 'total' } }, sam);
      if (!parsed.ok) throw new Error('bad query');
      const query = parsed.query;
      const comparison = compare(sam, query);
      const before = JSON.stringify([sam, query, comparison]);
      const list = explanationFacts(sam, query, comparison);
      expect(JSON.stringify([sam, query, comparison])).toBe(before);
      for (const f of list) {
        expect(f.means).not.toMatch(/[0-9]/);
        expect(f.means).not.toMatch(monthNames);
      }
    }
  });
});
