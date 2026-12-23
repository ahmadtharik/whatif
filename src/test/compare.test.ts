import { describe, expect, it } from 'vitest';
import { compare } from '@/core/compare';
import { DEFAULT_ASSUMPTIONS, project } from '@/core/project';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { sam } from '@/snapshot/sam';

function query(input: unknown): Query {
  const result = parseQuery(input, sam);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.query;
}
const last = <T>(values: T[]) => values[values.length - 1];
const extraTfsa = { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 };

describe('compare', () => {
  it('applies months to both plans, with or without changes', () => {
    const none = compare(sam, query({ changes: [], assumptions: { months: 120 }, chart: { type: 'bars' } }));
    expect(none.current.months).toHaveLength(121);
    expect(none.changed.months).toHaveLength(121);
    expect(none.difference).toEqual({ TFSA: 0, RRSP: 0, cash: 0, total: 0 });

    const some = compare(sam, query({ changes: [extraTfsa], assumptions: { months: 24 }, chart: { type: 'bars' } }));
    expect(some.current.months).toHaveLength(25);
    expect(some.changed.months).toHaveLength(25);
  });

  it('with no changes, applies the return and the TFSA room to the changed plan only', () => {
    const r = compare(
      sam,
      query({ changes: [], assumptions: { annualReturn: 0.04, yearlyTfsaRoom: 0 }, chart: { type: 'bars' } }),
    );
    expect(r.current.assumptions).toEqual(DEFAULT_ASSUMPTIONS);
    expect(r.changed.assumptions).toEqual({ ...DEFAULT_ASSUMPTIONS, annualReturn: 0.04, yearlyTfsaRoom: 0 });
    expect(r.current).toEqual(project(sam));
    expect(r.changed).toEqual(project(sam, [], { annualReturn: 0.04, yearlyTfsaRoom: 0 }));
  });

  it('with at least one change, applies the return and the TFSA room to both plans', () => {
    const q = query({ changes: [extraTfsa], assumptions: { annualReturn: 0.04 }, chart: { type: 'bars' } });
    const r = compare(sam, q);
    expect(r.current.assumptions).toEqual(q.assumptions);
    expect(r.changed.assumptions).toEqual(q.assumptions);
    expect(r.current).toEqual(project(sam, [], q.assumptions));
    expect(r.changed).toEqual(project(sam, q.changes, q.assumptions));
  });

  it('returns changed minus current at the last month, unrounded', () => {
    const r = compare(sam, query({ changes: [extraTfsa], assumptions: { yearlyTfsaRoom: 7000 }, chart: { type: 'bars' } }));
    const before = last(r.current.months);
    const after = last(r.changed.months);
    expect(r.difference).toEqual({
      TFSA: after.balances.TFSA - before.balances.TFSA,
      RRSP: after.balances.RRSP - before.balances.RRSP,
      cash: after.cash - before.cash,
      total: after.total - before.total,
    });
    expect(r.difference.TFSA).toBeCloseTo(2393.04, 2);
    expect(r.difference.cash).toBeCloseTo(-500, 6);
    expect(r.difference.total).toBeCloseTo(1893.04, 2);
  });

  it('changes neither the snapshot nor the query', () => {
    const q = query({
      changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 }],
      assumptions: { annualReturn: 0.04 },
      chart: { type: 'bars' },
    });
    const snapshotBefore = structuredClone(sam);
    const queryBefore = structuredClone(q);
    compare(sam, q);
    expect(sam).toEqual(snapshotBefore);
    expect(q).toEqual(queryBefore);
  });
});
