import { describe, expect, it } from 'vitest';
import { compare } from '@/core/compare';
import { keyFacts } from '@/core/facts';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { parseQuery } from '@/core/query';
import type { Comparison, MonthResult, ProjectionResult } from '@/core/types';
import { sam } from '@/snapshot/sam';

type Firsts = Partial<Pick<ProjectionResult, 'firstMonthCashBelowZero' | 'emergencyTargetMonth'>> & {
  TFSA?: number | null;
  RRSP?: number | null;
};

function plan(total: number, firsts: Firsts = {}, months = 60): ProjectionResult {
  const last: MonthResult = {
    month: months,
    balances: { TFSA: 0, RRSP: 0 },
    cash: total,
    total,
    contributions: { TFSA: 0, RRSP: 0 },
    rooms: { TFSA: 0, RRSP: 0 },
  };
  return {
    assumptions: { ...DEFAULT_ASSUMPTIONS, months },
    months: [last],
    firstCappedMonth: { TFSA: firsts.TFSA ?? null, RRSP: firsts.RRSP ?? null },
    firstMonthCashBelowZero: firsts.firstMonthCashBelowZero ?? null,
    emergencyTargetMonth: firsts.emergencyTargetMonth ?? null,
  };
}

function comparison(current: ProjectionResult, changed: ProjectionResult): Comparison {
  const total = changed.months[0].total - current.months[0].total;
  return { current, changed, difference: { TFSA: 0, RRSP: 0, cash: total, total } };
}

const texts = (c: Comparison) => keyFacts(sam, c).map((f) => f.text);
/** The last fact when neither plan reaches the emergency target. */
const NOT_REACHED = 'Emergency target not reached within this period.';

describe('keyFacts: total', () => {
  it('names the difference, more or less, in whole dollars', () => {
    expect(texts(comparison(plan(1000), plan(3127.4)))[0]).toBe(
      'Total after 5 years: $3,127, $2,127 more than the current plan.',
    );
    expect(texts(comparison(plan(3000), plan(999.6)))[0]).toBe(
      'Total after 5 years: $1,000, $2,000 less than the current plan.',
    );
  });

  it('leaves out a difference under half a dollar', () => {
    expect(texts(comparison(plan(1000), plan(1000.49)))[0]).toBe('Total after 5 years: $1,000.');
    expect(texts(comparison(plan(1000), plan(999.51)))[0]).toBe('Total after 5 years: $1,000.');
  });

  it('uses the period of the comparison', () => {
    expect(texts(comparison(plan(5, {}, 12), plan(5, {}, 12)))[0]).toBe('Total after 1 year: $5.');
    expect(texts(comparison(plan(5, {}, 18), plan(5, {}, 18)))[0]).toBe('Total after 18 months: $5.');
  });
});

describe('keyFacts: room', () => {
  it('is absent when neither plan runs out', () => {
    expect(texts(comparison(plan(0), plan(0)))).toEqual(['Total after 5 years: $0.', NOT_REACHED]);
  });

  it('names the month alone when both plans agree', () => {
    expect(texts(comparison(plan(0, { TFSA: 1 }), plan(0, { TFSA: 1 })))).toEqual([
      'Total after 5 years: $0.',
      'TFSA runs out of room in February 2027.',
      NOT_REACHED,
    ]);
  });

  it('names the current plan month when the plans differ', () => {
    expect(texts(comparison(plan(0, { RRSP: 11 }), plan(0, { RRSP: 2 })))[1]).toBe(
      'RRSP runs out of room in March 2027 (December 2027 in the current plan).',
    );
    expect(texts(comparison(plan(0), plan(0, { RRSP: 2 })))[1]).toBe(
      'RRSP runs out of room in March 2027 (not within this period in the current plan).',
    );
    expect(texts(comparison(plan(0, { TFSA: 11 }), plan(0)))[1]).toBe(
      'TFSA does not run out of room within this period (December 2027 in the current plan).',
    );
  });

  it('puts TFSA before RRSP', () => {
    expect(texts(comparison(plan(0, { TFSA: 1, RRSP: 1 }), plan(0, { TFSA: 1, RRSP: 1 }))).slice(1)).toEqual([
      'TFSA runs out of room in February 2027.',
      'RRSP runs out of room in February 2027.',
      NOT_REACHED,
    ]);
  });
});

describe('keyFacts: cash below zero', () => {
  it('is a warning when the changed plan goes below zero, and absent otherwise', () => {
    const facts = keyFacts(sam, comparison(plan(0), plan(0, { firstMonthCashBelowZero: 12 })));
    expect(facts[1]).toEqual({ text: 'Cash goes below zero in January 2028.', warning: true });
    expect(texts(comparison(plan(0, { firstMonthCashBelowZero: 12 }), plan(0)))).toEqual(['Total after 5 years: $0.', NOT_REACHED]);
  });
});

describe('keyFacts: emergency target', () => {
  it('names the month alone when the plans agree, and says when neither reaches it', () => {
    expect(texts(comparison(plan(0, { emergencyTargetMonth: 5 }), plan(0, { emergencyTargetMonth: 5 })))[1]).toBe(
      'Emergency target reached in June 2027.',
    );
    expect(texts(comparison(plan(0), plan(0)))[1]).toBe(NOT_REACHED);
  });

  it('names both months when the plans differ', () => {
    expect(texts(comparison(plan(0, { emergencyTargetMonth: 19 }), plan(0, { emergencyTargetMonth: 9 })))[1]).toBe(
      'Emergency target reached in October 2027 (August 2028 in the current plan).',
    );
    expect(texts(comparison(plan(0), plan(0, { emergencyTargetMonth: 1 })))[1]).toBe(
      'Emergency target reached in February 2027 (not within this period in the current plan).',
    );
    expect(texts(comparison(plan(0, { emergencyTargetMonth: 19 }), plan(0)))[1]).toBe(
      'Emergency target not reached within this period (August 2028 in the current plan).',
    );
  });
});

describe('keyFacts: order and arguments', () => {
  it('keeps the four facts in order, with only the cash fact a warning', () => {
    const facts = keyFacts(
      sam,
      comparison(plan(0), plan(0, { TFSA: 1, RRSP: 2, firstMonthCashBelowZero: 3, emergencyTargetMonth: 4 })),
    );
    expect(facts.map((f) => f.text.split(' ')[0])).toEqual(['Total', 'TFSA', 'RRSP', 'Cash', 'Emergency']);
    expect(facts.map((f) => f.warning)).toEqual([false, false, false, true, false]);
  });

  it('works on a real comparison and changes neither argument', () => {
    const parsed = parseQuery(
      { changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' }], chart: { type: 'bars' } },
      sam,
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const result = compare(sam, parsed.query);
    const snapshotBefore = structuredClone(sam);
    const resultBefore = structuredClone(result);
    expect(texts(result)).toEqual([
      'Total after 5 years: $139,999, $15,000 less than the current plan.',
      'TFSA runs out of room in December 2031.',
      'RRSP runs out of room in June 2030.',
      'Cash goes below zero in January 2028.',
      'Emergency target reached in January 2032 (September 2028 in the current plan).',
    ]);
    expect(sam).toEqual(snapshotBefore);
    expect(result).toEqual(resultBefore);
  });
});
