import { describe, expect, it } from 'vitest';
import { describeQuery } from '@/core/describe';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { sam } from '@/snapshot/sam';

function query(changes: unknown[], assumptions?: unknown): Query {
  const result = parseQuery({ changes, ...(assumptions ? { assumptions } : {}), chart: { type: 'bars' } }, sam);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.query;
}
const read = (changes: unknown[], assumptions?: unknown) => describeQuery(query(changes, assumptions), sam);
const TAIL = '5 years, 6% return';

describe('describeQuery', () => {
  it('says No changes when there are none', () => {
    expect(read([])).toBe(`No changes, ${TAIL}`);
  });

  it.each(['income', 'expenses'] as const)('%s: each form of amount', (kind) => {
    const name = kind === 'income' ? 'Income' : 'Expenses';
    expect(read([{ kind, amount: { to: 7000 } }])).toBe(`${name} $7,000 a month, ${TAIL}`);
    expect(read([{ kind, amount: { to: 7000.5 } }])).toBe(`${name} $7,000.50 a month, ${TAIL}`);
    expect(read([{ kind, amount: { by: 300 } }])).toBe(`${name} up $300 a month, ${TAIL}`);
    expect(read([{ kind, amount: { by: -250.25 } }])).toBe(`${name} down $250.25 a month, ${TAIL}`);
    expect(read([{ kind, amount: { percent: -0.2 } }])).toBe(`${name} down 20%, ${TAIL}`);
    expect(read([{ kind, amount: { percent: 0.075 } }])).toBe(`${name} up 7.5%, ${TAIL}`);
  });

  it('split: shares in order, leaving out zero shares', () => {
    expect(read([{ kind: 'split', allocation: { TFSA: 0.6, RRSP: 0.3, CASH: 0.1 } }])).toBe(
      `Split 60% TFSA / 30% RRSP / 10% cash, ${TAIL}`,
    );
    expect(read([{ kind: 'split', allocation: { TFSA: 0, RRSP: 0.5, CASH: 0.5 } }])).toBe(
      `Split 50% RRSP / 50% cash, ${TAIL}`,
    );
    expect(read([{ kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 } }])).toBe(`Split 100% TFSA, ${TAIL}`);
  });

  it('extra contribution', () => {
    expect(read([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }])).toBe(
      `Extra $500 a month to TFSA, ${TAIL}`,
    );
    expect(read([{ kind: 'extraContribution', account: 'RRSP', monthlyAmount: 250.5 }])).toBe(
      `Extra $250.50 a month to RRSP, ${TAIL}`,
    );
  });

  it('one-off cost and income, always with their month', () => {
    expect(read([{ kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' }])).toBe(
      `$15,000 cost in January 2028, ${TAIL}`,
    );
    expect(read([{ kind: 'oneOff', direction: 'income', amount: 5000, month: 1 }])).toBe(
      `$5,000 income in February 2027, ${TAIL}`,
    );
  });

  it('one-time contribution, always with its month', () => {
    expect(read([{ kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 }])).toBe(
      `$5,000 into RRSP in February 2027, ${TAIL}`,
    );
    expect(read([{ kind: 'oneTimeContribution', account: 'TFSA', amount: 1000.75, month: 60 }])).toBe(
      `$1,000.75 into TFSA in January 2032, ${TAIL}`,
    );
  });

  it('names a start month only when it is not month 1', () => {
    expect(read([{ kind: 'income', amount: { by: 300 }, from: 1 }])).toBe(`Income up $300 a month, ${TAIL}`);
    expect(read([{ kind: 'income', amount: { by: 300 }, from: '2027-02' }])).toBe(`Income up $300 a month, ${TAIL}`);
    expect(read([{ kind: 'income', amount: { percent: -0.2 }, from: '2027-07' }])).toBe(
      `Income down 20% from July 2027, ${TAIL}`,
    );
    expect(read([{ kind: 'expenses', amount: { to: 4000 }, from: 2 }])).toBe(
      `Expenses $4,000 a month from March 2027, ${TAIL}`,
    );
    expect(read([{ kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 }, from: 12 }])).toBe(
      `Split 100% TFSA from January 2028, ${TAIL}`,
    );
    expect(read([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 7 }])).toBe(
      `Extra $500 a month to TFSA from August 2027, ${TAIL}`,
    );
  });

  it('lists several changes in the order given', () => {
    expect(
      read([
        { kind: 'income', amount: { to: 7000.5 } },
        { kind: 'income', amount: { by: -250 } },
        { kind: 'expenses', amount: { percent: 0.075 } },
      ]),
    ).toBe(`Income $7,000.50 a month, Income down $250 a month, Expenses up 7.5%, ${TAIL}`);
    expect(
      read([
        { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 },
        { kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 },
      ]),
    ).toBe(`$5,000 into RRSP in February 2027, $15,000 cost in January 2028, ${TAIL}`);
  });

  it('writes the period in years or months, and the return', () => {
    expect(read([], { months: 1 })).toBe('No changes, 1 month, 6% return');
    expect(read([], { months: 18, annualReturn: 0.045 })).toBe('No changes, 18 months, 4.5% return');
    expect(read([], { months: 12, annualReturn: 0 })).toBe('No changes, 1 year, 0% return');
    expect(read([], { months: 120, annualReturn: -0.05 })).toBe('No changes, 10 years, -5% return');
    expect(read([], { annualReturn: 0.0625 })).toBe('No changes, 5 years, 6.25% return');
  });

  it('names new TFSA room only when it differs from the default', () => {
    expect(read([], { yearlyTfsaRoom: DEFAULT_ASSUMPTIONS.yearlyTfsaRoom })).toBe(`No changes, ${TAIL}`);
    expect(read([], { yearlyTfsaRoom: 7000 })).toBe(`No changes, ${TAIL}, $7,000 new TFSA room a year`);
    expect(read([], { yearlyTfsaRoom: 0 })).toBe(`No changes, ${TAIL}, $0 new TFSA room a year`);
    expect(read([], { annualReturn: -0.05, months: 120, yearlyTfsaRoom: 7000 })).toBe(
      'No changes, 10 years, -5% return, $7,000 new TFSA room a year',
    );
  });

  it('changes neither argument', () => {
    const q = query(
      [
        { kind: 'income', amount: { percent: -0.2 }, from: 7 },
        { kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 } },
        { kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 },
      ],
      { yearlyTfsaRoom: 7000 },
    );
    const snapshot = structuredClone(sam);
    const before = { q: structuredClone(q), snapshot: structuredClone(snapshot) };
    describeQuery(q, snapshot);
    expect(q).toEqual(before.q);
    expect(snapshot).toEqual(before.snapshot);
  });
});
