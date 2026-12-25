import { describe, expect, it } from 'vitest';
import { draftToQuery, queryToDraft } from '@/agent/draft';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { questions } from '@/panel/questions';
import { sam } from '@/snapshot/sam';

const chart = { type: 'bars' };
/** The query a draft with one change turns into, or its error paths. */
function one(change: unknown): unknown {
  const result = draftToQuery({ changes: [change], chart });
  return result.ok ? (result.input.changes as unknown[])[0] : result.errors.map((error) => error.path);
}
/** Error paths, in the order found, or "ok". */
function paths(draft: unknown): string {
  const result = draftToQuery(draft);
  return result.ok ? 'ok' : result.errors.map((error) => error.path).join(',');
}
const income = (amount: unknown, extra: Record<string, unknown> = {}) => one({ kind: 'income', amount, ...extra });

describe('draftToQuery: conversions', () => {
  it('turns money a year into money a month, and keeps money a month', () => {
    expect(one({ kind: 'extraContribution', account: 'TFSA', monthlyAmount: { perYear: 6000 } })).toEqual({
      kind: 'extraContribution',
      account: 'TFSA',
      monthlyAmount: 500,
      from: 1,
    });
    expect(one({ kind: 'extraContribution', account: 'RRSP', monthlyAmount: 250 })).toMatchObject({ monthlyAmount: 250 });
    expect(income({ to: { perYear: 90000 } })).toMatchObject({ amount: { to: 7500 } });
    expect(income({ by: -300 })).toMatchObject({ amount: { by: -300 } });
  });

  it('divides percents by 100, so 7% is exactly 0.07', () => {
    expect(income({ percent: 7 })).toMatchObject({ amount: { percent: 0.07 } });
    expect(income({ percent: -20 })).toMatchObject({ amount: { percent: -0.2 } });
  });

  it('turns a ratio [new, old] into a percent change', () => {
    expect(income({ ratio: [4, 5] })).toMatchObject({ amount: { percent: -0.2 } });
    expect(one({ kind: 'expenses', amount: { ratio: [6, 4] } })).toMatchObject({ amount: { percent: 0.5 } });
  });

  it('works out the change from an old and a new amount', () => {
    expect(one({ kind: 'expenses', amount: { difference: { was: 1400, now: 1650 } } })).toMatchObject({ amount: { by: 250 } });
    expect(one({ kind: 'expenses', amount: { difference: { was: 450, now: 300 } } })).toMatchObject({ amount: { by: -150 } });
    expect(income({ difference: { was: { perYear: 60000 }, now: { perYear: 66000 } } })).toMatchObject({ amount: { by: 500 } });
    expect(income({ difference: { was: 5000, now: { perYear: 66000 } } })).toMatchObject({ amount: { by: 500 } });
  });

  it('turns a split in percents into fractions named allocation', () => {
    expect(one({ kind: 'split', percent: { TFSA: 60, RRSP: 30, CASH: 10 }, from: '2027-03' })).toEqual({
      kind: 'split',
      allocation: { TFSA: 0.6, RRSP: 0.3, CASH: 0.1 },
      from: '2027-03',
    });
  });

  it('converts every date form, and a missing from or month is 1', () => {
    expect(income({ by: 1 }, { from: '2027-07' })).toMatchObject({ from: '2027-07' });
    expect(income({ by: 1 }, { from: { inMonths: 3 } })).toMatchObject({ from: 3 });
    expect(income({ by: 1 }, { from: { inYears: 2 } })).toMatchObject({ from: 24 });
    expect(income({ by: 1 })).toMatchObject({ from: 1 });
    expect(one({ kind: 'oneOff', direction: 'income', amount: 15000 })).toEqual({
      kind: 'oneOff',
      direction: 'income',
      amount: 15000,
      month: 1,
    });
    expect(one({ kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: { inYears: 1 } })).toEqual({
      kind: 'oneTimeContribution',
      account: 'RRSP',
      amount: 5000,
      month: 12,
    });
  });

  it('converts assumptions and leaves them out when none are given', () => {
    expect(draftToQuery({ changes: [], returnPercent: 4.5, yearlyTfsaRoom: 7000, years: 20, chart })).toEqual({
      ok: true,
      input: { changes: [], assumptions: { annualReturn: 0.045, yearlyTfsaRoom: 7000, months: 240 }, chart },
    });
    expect(draftToQuery({ changes: [], months: 18, chart })).toEqual({
      ok: true,
      input: { changes: [], assumptions: { months: 18 }, chart },
    });
    expect(draftToQuery({ changes: [], chart })).toEqual({ ok: true, input: { changes: [], chart } });
  });

  it('passes every chart through', () => {
    for (const shape of [
      { type: 'lines', metric: 'total' },
      { type: 'lines', metric: 'TFSA' },
      { type: 'lines', metric: 'RRSP' },
      { type: 'lines', metric: 'cash' },
      { type: 'stacked', plan: 'current' },
      { type: 'stacked', plan: 'changed' },
      { type: 'bars' },
      { type: 'room', account: 'TFSA' },
    ]) {
      expect(draftToQuery({ changes: [], chart: shape })).toEqual({ ok: true, input: { changes: [], chart: shape } });
    }
  });

  it('gives a query that parseQuery accepts', () => {
    const result = draftToQuery({
      changes: [
        { kind: 'income', amount: { ratio: [4, 5] }, from: '2027-07' },
        { kind: 'oneOff', direction: 'cost', amount: 15000, month: { inMonths: 12 } },
      ],
      returnPercent: 4,
      chart: { type: 'lines', metric: 'total' },
    });
    expect(result.ok && parseQuery(result.input, sam).ok).toBe(true);
  });

  it('does not change the draft or share objects with it', () => {
    const draft = {
      changes: [{ kind: 'split', percent: { TFSA: 50, RRSP: 50, CASH: 0 } }],
      chart: { type: 'room', account: 'RRSP' },
    };
    const copy = structuredClone(draft);
    const result = draftToQuery(draft);
    expect(draft).toEqual(copy);
    expect(result.ok && result.input.chart).not.toBe(draft.chart);
  });
});

describe('draftToQuery: errors', () => {
  it('rejects anything that is not a draft object', () => {
    for (const value of [null, undefined, 5, 'x', [], true]) expect(paths(value)).toBe('');
    expect(paths({})).toBe('changes,chart');
  });

  it('rejects unknown fields everywhere', () => {
    expect(paths({ changes: [], chart, year: 3 })).toBe('year');
    expect(one({ kind: 'income', amount: { by: 1 }, note: 'x' })).toEqual(['changes[0].note']);
    expect(income({ by: 1, extra: 1 })).toEqual(['changes[0].amount.extra']);
    expect(income({ by: { perYear: 1, perMonth: 1 } })).toEqual(['changes[0].amount.by.perMonth']);
    expect(income({ by: 1 }, { from: { inMonths: 1, day: 2 } })).toEqual(['changes[0].from.day']);
    expect(one({ kind: 'split', percent: { TFSA: 100, RRSP: 0, CASH: 0, GOLD: 0 } })).toEqual(['changes[0].percent.GOLD']);
    expect(paths({ changes: [], chart: { type: 'bars', metric: 'total' } })).toBe('chart.metric');
  });

  it('rejects unknown kinds and chart types, including inherited names', () => {
    expect(one({ kind: 'loan' })).toEqual(['changes[0].kind']);
    expect(one({ kind: 'toString' })).toEqual(['changes[0].kind']);
    expect(one({ amount: { by: 1 } })).toEqual(['changes[0].kind']);
    expect(one(null)).toEqual(['changes[0]']);
    expect(paths({ changes: [], chart: { type: 'pie' } })).toBe('chart.type');
    expect(paths({ changes: {}, chart })).toBe('changes');
  });

  it('rejects years together with months', () => {
    expect(paths({ changes: [], years: 1, months: 12, chart })).toBe('years');
  });

  it('rejects wrong amounts', () => {
    expect(income({ to: 1, by: 2 })).toEqual(['changes[0].amount']);
    expect(income({})).toEqual(['changes[0].amount']);
    expect(income(5)).toEqual(['changes[0].amount']);
    expect(income({ ratio: [4, 0] })).toEqual(['changes[0].amount.ratio']);
    expect(income({ ratio: [4] })).toEqual(['changes[0].amount.ratio']);
    expect(income({ ratio: ['4', 5] })).toEqual(['changes[0].amount.ratio']);
    expect(income({ difference: 250 })).toEqual(['changes[0].amount.difference']);
    expect(income({ difference: { now: 1650 } })).toEqual(['changes[0].amount.difference.was']);
    expect(income({ difference: { was: 1400 } })).toEqual(['changes[0].amount.difference.now']);
    expect(income({ difference: { was: '1400', now: { perYear: 'x' } } })).toEqual([
      'changes[0].amount.difference.was',
      'changes[0].amount.difference.now.perYear',
    ]);
    expect(income({ difference: { was: 1, now: 2, by: 1 } })).toEqual(['changes[0].amount.difference.by']);
    expect(income({ to: 1650, difference: { was: 1400, now: 1650 } })).toEqual(['changes[0].amount']);
    expect(income({ percent: '5' })).toEqual(['changes[0].amount.percent']);
    expect(income({ by: Number.NaN })).toEqual(['changes[0].amount.by']);
    expect(income({ to: { perYear: '1' } })).toEqual(['changes[0].amount.to.perYear']);
    expect(one({ kind: 'income' })).toEqual(['changes[0].amount']);
  });

  it('rejects wrong dates', () => {
    expect(income({ by: 1 }, { from: 'July' })).toEqual(['changes[0].from']);
    expect(income({ by: 1 }, { from: 3 })).toEqual(['changes[0].from']);
    expect(income({ by: 1 }, { from: { inMonths: 1, inYears: 1 } })).toEqual(['changes[0].from']);
    expect(income({ by: 1 }, { from: { inYears: '2' } })).toEqual(['changes[0].from.inYears']);
  });

  it('rejects wrong fields in each kind of change, and wrong assumptions', () => {
    expect(one({ kind: 'extraContribution', account: 'FHSA', monthlyAmount: 1 })).toEqual(['changes[0].account']);
    expect(one({ kind: 'oneOff', direction: 'gift', amount: { perYear: 1 } })).toEqual([
      'changes[0].direction',
      'changes[0].amount',
    ]);
    expect(one({ kind: 'split', percent: { TFSA: 100 } })).toEqual(['changes[0].percent.RRSP', 'changes[0].percent.CASH']);
    expect(paths({ changes: [], returnPercent: '4', yearlyTfsaRoom: null, years: 'two', chart })).toBe(
      'returnPercent,yearlyTfsaRoom,years',
    );
    expect(paths({ changes: [], chart: { type: 'room' } })).toBe('chart.account');
  });

  it('lists every problem it finds, in order', () => {
    expect(
      paths({ changes: [{ kind: 'income', amount: { ratio: [4, 0] } }, { kind: 'loan' }, { kind: 'expenses', amount: { to: 1, by: 2 } }], year: 3 }),
    ).toBe('year,changes[0].amount.ratio,changes[1].kind,changes[2].amount,chart');
  });

  it('never throws, even on hostile input', () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('boom');
        },
      },
    );
    const getter = Object.defineProperty({ changes: [] }, 'chart', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    expect(() => draftToQuery(hostile)).not.toThrow();
    expect(draftToQuery(hostile).ok).toBe(false);
    expect(draftToQuery(getter).ok).toBe(false);
  });
});

/** The checked query for this raw input. Fails the test if it does not parse. */
function check(input: unknown): Query {
  const result = parseQuery(input, sam);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.query;
}
/** A checked query turned into a draft and back into a checked query. */
function roundTrip(query: Query): Query {
  const result = draftToQuery(queryToDraft(query, sam));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return check(result.input);
}
/** Equal, with numbers within 0.000000001 and keys in the same order. */
function near(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const keys = Object.keys(a);
    const record = (value: object) => value as Record<string, unknown>;
    return keys.join() === Object.keys(b).join() && keys.every((key) => near(record(a)[key], record(b)[key]));
  }
  return a === b;
}
const draftOf = (input: unknown) => queryToDraft(check(input), sam);

describe('queryToDraft', () => {
  it('writes income and expenses with every amount, and a start month as a calendar month', () => {
    expect(
      draftOf({
        changes: [
          { kind: 'income', amount: { percent: -0.2 }, from: '2027-07' },
          { kind: 'income', amount: { to: 7500 }, from: 13 },
          { kind: 'expenses', amount: { by: -300 } },
        ],
        chart,
      }).changes,
    ).toEqual([
      { kind: 'income', amount: { percent: -20 }, from: '2027-07' },
      { kind: 'income', amount: { to: 7500 }, from: '2028-02' },
      { kind: 'expenses', amount: { by: -300 } },
    ]);
  });

  it('writes a split as clean percents', () => {
    expect(draftOf({ changes: [{ kind: 'split', allocation: { TFSA: 0.55, RRSP: 0.35, CASH: 0.1 }, from: 2 }], chart }).changes).toEqual([
      { kind: 'split', percent: { TFSA: 55, RRSP: 35, CASH: 10 }, from: '2027-03' },
    ]);
  });

  it('writes contributions and one-off events, always with their month', () => {
    expect(
      draftOf({
        changes: [
          { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 },
          { kind: 'extraContribution', account: 'RRSP', monthlyAmount: 250, from: 11 },
          { kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 },
          { kind: 'oneOff', direction: 'income', amount: 2000, month: 1 },
          { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 },
        ],
        chart,
      }).changes,
    ).toEqual([
      { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 },
      { kind: 'extraContribution', account: 'RRSP', monthlyAmount: 250, from: '2027-12' },
      { kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' },
      { kind: 'oneOff', direction: 'income', amount: 2000, month: '2027-02' },
      { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: '2027-02' },
    ]);
  });

  it('leaves out default assumptions, and uses years for whole years', () => {
    expect(draftOf({ changes: [], chart })).toEqual({ changes: [], chart });
    expect(draftOf({ changes: [], assumptions: { annualReturn: 0.07, yearlyTfsaRoom: 7000, months: 240 }, chart })).toEqual({
      changes: [],
      returnPercent: 7,
      yearlyTfsaRoom: 7000,
      years: 20,
      chart,
    });
    expect(draftOf({ changes: [], assumptions: { months: 18 }, chart })).toEqual({ changes: [], months: 18, chart });
    expect(draftOf({ changes: [], assumptions: { months: 12, annualReturn: -0.035 }, chart })).toEqual({
      changes: [],
      returnPercent: -3.5,
      years: 1,
      chart,
    });
  });

  it('keeps fields in the draft order', () => {
    const draft = draftOf({
      changes: [{ kind: 'oneOff', month: 3, amount: 100, direction: 'cost' }],
      assumptions: { months: 18, yearlyTfsaRoom: 1, annualReturn: 0.05 },
      chart: { account: 'TFSA', type: 'room' },
    });
    expect(JSON.stringify(draft)).toBe(
      '{"changes":[{"kind":"oneOff","direction":"cost","amount":100,"month":"2027-04"}],"returnPercent":5,"yearlyTfsaRoom":1,"months":18,"chart":{"type":"room","account":"TFSA"}}',
    );
  });

  it('turns every chart type into a draft that comes back the same', () => {
    for (const shape of [
      { type: 'lines', metric: 'total' },
      { type: 'lines', metric: 'cash' },
      { type: 'stacked', plan: 'changed' },
      { type: 'bars' },
      { type: 'room', account: 'RRSP' },
    ]) {
      const query = check({ changes: [], chart: shape });
      expect(queryToDraft(query, sam).chart).toEqual(shape);
      expect(roundTrip(query)).toEqual(query);
    }
  });

  it('round-trips every change kind', () => {
    const query = check({
      changes: [
        { kind: 'income', amount: { percent: 0.123456789 }, from: 4 },
        { kind: 'expenses', amount: { to: 3100.5 } },
        { kind: 'split', allocation: { TFSA: 0.7, RRSP: 0.2, CASH: 0.1 }, from: 60 },
        { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 333.33, from: 7 },
        { kind: 'oneOff', direction: 'income', amount: 1234, month: 59 },
        { kind: 'oneTimeContribution', account: 'TFSA', amount: 5000, month: 1 },
      ],
      assumptions: { annualReturn: 0.0725, months: 60 },
      chart: { type: 'lines', metric: 'RRSP' },
    });
    expect(near(roundTrip(query), query)).toBe(true);
  });

  it('round-trips the eight prepared questions at every slider value and several horizons', () => {
    let count = 0;
    for (const question of questions) {
      const { min, max, step } = question.slider;
      for (let value = min; value <= max; value += step) {
        for (const months of [12, 18, 60, 240, 360]) {
          const input = question.toQuery(value) as Record<string, unknown>;
          const query = check({ ...input, assumptions: { ...(input.assumptions as object), months } });
          expect(near(roundTrip(query), query), `${question.id} ${value} ${months}`).toBe(true);
          count++;
        }
      }
    }
    expect(count).toBe(915);
  });

  it('does not change its arguments or share objects with them', () => {
    const query = check({
      changes: [{ kind: 'split', allocation: { TFSA: 0.5, RRSP: 0.5, CASH: 0 } }],
      chart: { type: 'room', account: 'RRSP' },
    });
    const before = structuredClone([query, sam]);
    const draft = queryToDraft(query, sam);
    expect([query, sam]).toEqual(before);
    expect(draft.chart).not.toBe(query.chart);
  });
});
