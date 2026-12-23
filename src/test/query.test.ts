import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { parseQuery } from '@/core/query';
import { sam } from '@/snapshot/sam';

/** Paths of every error, sorted, or "ok". */
function paths(input: unknown): string {
  const result = parseQuery(input, sam);
  return result.ok ? 'ok' : result.errors.map((error) => error.path).sort().join(',');
}
const withChanges = (changes: unknown[], assumptions: unknown = {}) => paths({ changes, assumptions, chart: { type: 'bars' } });
const withAssumptions = (assumptions: unknown) => withChanges([], assumptions);
const withChart = (chart: unknown) => paths({ changes: [], chart });
const income = (amount: unknown) => withChanges([{ kind: 'income', amount }]);
const cost = (fields: Record<string, unknown>) => withChanges([{ kind: 'oneOff', direction: 'cost', amount: 1, month: 1, ...fields }]);

describe('parseQuery: valid queries', () => {
  it('fills every default and turns calendar months into numbers', () => {
    const result = parseQuery(
      {
        changes: [
          { kind: 'income', amount: { percent: -0.2 }, from: '2027-07' },
          { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 },
        ],
        chart: { type: 'lines', metric: 'total' },
      },
      sam,
    );
    expect(result).toEqual({
      ok: true,
      query: {
        changes: [
          { kind: 'income', amount: { percent: -0.2 }, from: 6 },
          { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 },
        ],
        assumptions: { annualReturn: 0.06, yearlyTfsaRoom: 7500, months: 60 },
        chart: { type: 'lines', metric: 'total' },
      },
    });
  });

  it('accepts an empty list of changes', () => {
    expect(paths({ changes: [], chart: { type: 'bars' } })).toBe('ok');
  });

  it('accepts every kind of change', () => {
    const changes = [
      { kind: 'income', amount: { to: 5000 }, from: 3 },
      { kind: 'expenses', amount: { by: 300 }, from: '2027-03' },
      { kind: 'split', allocation: { TFSA: 0.5, RRSP: 0.5, CASH: 0 } },
      { kind: 'extraContribution', account: 'RRSP', monthlyAmount: 200, from: 2 },
      { kind: 'oneOff', direction: 'income', amount: 15000, month: 12 },
      { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: '2027-02' },
    ];
    expect(withChanges(changes)).toBe('ok');
  });

  it('keeps assumptions that are given', () => {
    const result = parseQuery({ changes: [], assumptions: { annualReturn: 0.04, months: 120 }, chart: { type: 'bars' } }, sam);
    expect(result.ok && result.query.assumptions).toEqual({ annualReturn: 0.04, yearlyTfsaRoom: 7500, months: 120 });
  });

  it('never changes its input', () => {
    const input = { changes: [{ kind: 'income', amount: { by: 1 }, from: '2027-02' }], chart: { type: 'bars' } };
    const copy = structuredClone(input);
    parseQuery(input, sam);
    expect(input).toEqual(copy);
    expect(DEFAULT_ASSUMPTIONS).toEqual({ annualReturn: 0.06, yearlyTfsaRoom: 7500, months: 60 });
  });
});

describe('parseQuery: the shape of the query', () => {
  it.each([null, undefined, 5, 'x', [], true])('gives one root error for %j', (input) => {
    const result = parseQuery(input, sam);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.map((error) => error.path)).toEqual(['']);
  });

  it('names every missing and unknown field', () => {
    expect(paths({})).toBe('changes,chart');
    expect(paths({ changes: [], chart: { type: 'bars' }, extra: 1 })).toBe('extra');
    expect(withAssumptions({ inflation: 0.02 })).toBe('assumptions.inflation');
    expect(withAssumptions(5)).toBe('assumptions');
    expect(paths({ changes: {}, chart: { type: 'bars' } })).toBe('changes');
  });

  it('returns every problem, not just the first', () => {
    const input = {
      changes: [{ kind: 'income', amount: { by: 0 } }, 'x', { kind: 'sell' }],
      assumptions: { annualReturn: 6 },
      chart: { type: 'pie' },
    };
    expect(paths(input)).toBe('assumptions.annualReturn,changes[0].amount.by,changes[1],changes[2].kind,chart.type');
  });

  it('gives a message that says what is allowed', () => {
    const result = parseQuery({ changes: [], assumptions: { annualReturn: 6 }, chart: { type: 'bars' } }, sam);
    expect(!result.ok && result.errors).toEqual([
      { path: 'assumptions.annualReturn', message: 'Must be a yearly fraction from -0.2 to 0.2 (6% is 0.06). Got 6.' },
    ]);
  });

  it('never throws, even when reading the input fails', () => {
    const input = {
      get changes(): never {
        throw new Error('boom');
      },
      chart: { type: 'bars' },
    };
    expect(parseQuery(input, sam).ok).toBe(false);
    const cyclic: Record<string, unknown> = { kind: 'income' };
    cyclic.amount = cyclic;
    expect(withChanges([cyclic])).toBe('changes[0].amount');
    expect(withChanges([{ kind: 'income', amount: { by: 10n } }])).toBe('changes[0].amount.by');
  });
});

describe('parseQuery: the validation table, both sides of each limit', () => {
  it('money is finite and up to 10,000,000', () => {
    expect(cost({ amount: 10_000_000 })).toBe('ok');
    expect(cost({ amount: 10_000_001 })).toBe('changes[0].amount');
    expect(cost({ amount: Infinity })).toBe('changes[0].amount');
    expect(cost({ amount: '100' })).toBe('changes[0].amount');
  });

  it('money other than by, to and TFSA room is above 0', () => {
    expect(cost({ amount: 0.01 })).toBe('ok');
    expect(cost({ amount: 0 })).toBe('changes[0].amount');
    const extra = (monthlyAmount: number) => withChanges([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount }]);
    expect(extra(1)).toBe('ok');
    expect(extra(0)).toBe('changes[0].monthlyAmount');
  });

  it('to may be 0 but not below', () => {
    expect(income({ to: 0 })).toBe('ok');
    expect(income({ to: -1 })).toBe('changes[0].amount.to');
    expect(income({ to: 10_000_000 })).toBe('ok');
    expect(income({ to: 10_000_001 })).toBe('changes[0].amount.to');
  });

  it('by may be negative but not 0', () => {
    expect(income({ by: -1 })).toBe('ok');
    expect(income({ by: 0 })).toBe('changes[0].amount.by');
    expect(income({ by: NaN })).toBe('changes[0].amount.by');
    expect(income({ by: 10_000_000 })).toBe('ok');
    expect(income({ by: 10_000_001 })).toBe('changes[0].amount.by');
    // -10,000,000 passes the amount check, so only the below-0 check (path `changes`) is left.
    expect(withChanges([{ kind: 'expenses', amount: { by: -10_000_000 } }])).toBe('changes');
    expect(withChanges([{ kind: 'expenses', amount: { by: -10_000_001 } }])).toBe('changes[0].amount.by');
  });

  it('percent is -1 to 5 and not 0', () => {
    expect(income({ percent: 5 })).toBe('ok');
    expect(income({ percent: 5.1 })).toBe('changes[0].amount.percent');
    expect(income({ percent: -1 })).toBe('ok');
    expect(income({ percent: -1.1 })).toBe('changes[0].amount.percent');
    expect(income({ percent: 0 })).toBe('changes[0].amount.percent');
  });

  it('an amount has exactly one known key', () => {
    expect(income({ to: 1, by: 1 })).toBe('changes[0].amount');
    expect(income({})).toBe('changes[0].amount');
    expect(income(300)).toBe('changes[0].amount');
    expect(income({ by: 1, note: 'x' })).toBe('changes[0].amount.note');
  });

  it('annualReturn is -0.2 to 0.2', () => {
    expect(withAssumptions({ annualReturn: 0.2 })).toBe('ok');
    expect(withAssumptions({ annualReturn: 0.21 })).toBe('assumptions.annualReturn');
    expect(withAssumptions({ annualReturn: -0.2 })).toBe('ok');
    expect(withAssumptions({ annualReturn: -0.21 })).toBe('assumptions.annualReturn');
  });

  it('yearlyTfsaRoom is 0 to 10,000,000', () => {
    expect(withAssumptions({ yearlyTfsaRoom: 0 })).toBe('ok');
    expect(withAssumptions({ yearlyTfsaRoom: -1 })).toBe('assumptions.yearlyTfsaRoom');
    expect(withAssumptions({ yearlyTfsaRoom: 10_000_000 })).toBe('ok');
    expect(withAssumptions({ yearlyTfsaRoom: 10_000_001 })).toBe('assumptions.yearlyTfsaRoom');
  });

  it('months is a whole number from 1 to 360', () => {
    expect(withAssumptions({ months: 1 })).toBe('ok');
    expect(withAssumptions({ months: 0 })).toBe('assumptions.months');
    expect(withAssumptions({ months: 360 })).toBe('ok');
    expect(withAssumptions({ months: 361 })).toBe('assumptions.months');
    expect(withAssumptions({ months: 1.5 })).toBe('assumptions.months');
  });

  it('from and month run from month 1 to the end of the horizon', () => {
    expect(cost({ month: 1 })).toBe('ok');
    expect(cost({ month: 0 })).toBe('changes[0].month');
    expect(cost({ month: 60 })).toBe('ok');
    expect(cost({ month: 61 })).toBe('changes[0].month');
    expect(cost({ month: 2.5 })).toBe('changes[0].month');
    expect(cost({ month: undefined })).toBe('changes[0].month');
    expect(withChanges([{ kind: 'expenses', amount: { by: 1 }, from: 0 }])).toBe('changes[0].from');
  });

  it('accepts calendar months inside the horizon only', () => {
    expect(cost({ month: '2027-02' })).toBe('ok');
    expect(cost({ month: '2027-01' })).toBe('changes[0].month');
    expect(cost({ month: '2032-01' })).toBe('ok');
    expect(cost({ month: '2032-02' })).toBe('changes[0].month');
    expect(cost({ month: '2027-13' })).toBe('changes[0].month');
    expect(cost({ month: '2027-7' })).toBe('changes[0].month');
  });

  it('checks months against the horizon that is asked for', () => {
    const at = (month: number, months: unknown) => withChanges([{ kind: 'oneOff', direction: 'cost', amount: 1, month }], { months });
    expect(at(120, 120)).toBe('ok');
    expect(at(121, 120)).toBe('changes[0].month');
    // A wrong horizon is reported on its own, and month numbers are checked against 360.
    expect(at(200, 400)).toBe('assumptions.months');
    expect(at(361, 400)).toBe('assumptions.months,changes[0].month');
  });

  it('allocation is three fractions from 0 to 1 that sum to 1', () => {
    const split = (allocation: unknown) => withChanges([{ kind: 'split', allocation }]);
    expect(split({ TFSA: 1, RRSP: 0, CASH: 0 })).toBe('ok');
    expect(split({ TFSA: 0.1, RRSP: 0.2, CASH: 0.7 })).toBe('ok');
    expect(split({ TFSA: 0.5, RRSP: 0.5, CASH: 0.0000009 })).toBe('ok');
    expect(split({ TFSA: 0.5, RRSP: 0.5, CASH: 0.0000011 })).toBe('changes[0].allocation');
    expect(split({ TFSA: 0.5, RRSP: 0.4, CASH: 0 })).toBe('changes[0].allocation');
    expect(split({ TFSA: 1.1, RRSP: 0, CASH: 0 })).toBe('changes[0].allocation.TFSA');
    expect(split({ TFSA: 1, RRSP: 0, CASH: -0.1 })).toBe('changes[0].allocation.CASH');
    expect(split({ TFSA: 1, RRSP: 0 })).toBe('changes[0].allocation.CASH');
  });

  it('allows 0 to 10 changes', () => {
    const change = { kind: 'income', amount: { by: 1 }, from: 1 };
    expect(withChanges(Array(10).fill(change))).toBe('ok');
    expect(withChanges(Array(11).fill(change))).toBe('changes');
  });

  it('keeps income and expenses at 0 or above after all changes', () => {
    expect(income({ by: -6500 })).toBe('ok');
    expect(income({ by: -6501 })).toBe('changes');
    // Up to half a cent below 0 counts as rounding, not as falling below 0.
    expect(income({ by: -6500.004 })).toBe('ok');
    expect(income({ by: -6500.006 })).toBe('changes');
    expect(withChanges([{ kind: 'expenses', amount: { by: -5000 } }])).toBe('ok');
    expect(withChanges([{ kind: 'expenses', amount: { by: -5001 } }])).toBe('changes');
    // Changes add up month by month: -3,000 from month 1, then -3,501 more from month 60.
    const steps = [
      { kind: 'income', amount: { by: -3000 } },
      { kind: 'income', amount: { by: -3501 }, from: 60 },
    ];
    expect(withChanges(steps)).toBe('changes');
    expect(withChanges(steps, { months: 59 })).toBe('changes[1].from');
  });

  it('checks income and expenses only when nothing else is wrong', () => {
    expect(withChanges([{ kind: 'income', amount: { by: -6501 } }, { kind: 'sell' }])).toBe('changes[1].kind');
  });

  it('names unknown kinds and fields', () => {
    expect(withChanges([{ kind: 'sell', amount: 1 }])).toBe('changes[0].kind');
    expect(withChanges([{ kind: 'toString' }])).toBe('changes[0].kind');
    expect(withChanges([{ amount: 1 }])).toBe('changes[0].kind');
    expect(withChanges([{ kind: 'oneTimeContribution', account: 'CASH', amount: 0, month: 1, note: 'x' }])).toBe(
      'changes[0].account,changes[0].amount,changes[0].note',
    );
    expect(withChanges([{ kind: 'oneOff', direction: 'gift', amount: 1, month: 1 }])).toBe('changes[0].direction');
  });
});

describe('parseQuery: charts', () => {
  it.each([
    [{ type: 'lines', metric: 'cash' }, 'ok'],
    [{ type: 'lines', metric: 'TFSA' }, 'ok'],
    [{ type: 'lines', metric: 'RRSP' }, 'ok'],
    [{ type: 'lines', metric: 'total' }, 'ok'],
    [{ type: 'lines' }, 'chart.metric'],
    [{ type: 'lines', metric: 'debt' }, 'chart.metric'],
    [{ type: 'stacked', plan: 'changed' }, 'ok'],
    [{ type: 'stacked', plan: 'current' }, 'ok'],
    [{ type: 'stacked', plan: 'old' }, 'chart.plan'],
    [{ type: 'bars' }, 'ok'],
    [{ type: 'bars', metric: 'total' }, 'chart.metric'],
    [{ type: 'room', account: 'RRSP' }, 'ok'],
    [{ type: 'room', account: 'CASH' }, 'chart.account'],
    [{ type: 'pie' }, 'chart.type'],
    [{}, 'chart.type'],
    ['bars', 'chart'],
  ])('%j gives %s', (chart, expected) => {
    expect(withChart(chart)).toBe(expected);
  });
});
