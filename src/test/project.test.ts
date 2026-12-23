import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSUMPTIONS, project } from '@/core/project';
import { TFSA_LIMIT } from '@/core/tfsa-limit';
import type { Assumptions, Change, Snapshot } from '@/core/types';
import { sam } from '@/snapshot/sam';

const scenarios: Record<string, { changes?: Change[]; assumptions?: Partial<Assumptions> }> = {
  'Current plan': {},
  'Return 4%': { assumptions: { annualReturn: 0.04 } },
  'Extra $500 a month to TFSA': { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }] },
  'Income -20% from month 7': { changes: [{ kind: 'income', amount: { percent: -0.2 }, from: 7 }] },
  '$15,000 cost in month 12': { changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 }] },
};
/** The worked examples in HANDOFF.md section 6 were made with $7,000 of yearly TFSA room. */
const HANDOFF_TFSA_ROOM = 7000;
const run = (name: string) =>
  project(sam, scenarios[name].changes, { yearlyTfsaRoom: HANDOFF_TFSA_ROOM, ...scenarios[name].assumptions });
const cents = (value: number) => Math.round(value * 100) / 100;

describe('worked examples, HANDOFF.md section 6', () => {
  it.each([
    // case, month, TFSA, RRSP, cash, total, TFSA room, RRSP room
    ['Current plan', 1, 19894.5, 11424.6, 12150, 43469.1, 21700, 17850],
    ['Current plan', 12, 31167.72, 17144.52, 13800, 62112.24, 18800, 12900],
    ['Current plan', 60, 85762.22, 37015.18, 32200, 154977.4, 6100, 0],
    ['Return 4%', 60, 80229.88, 34196.62, 32200, 146626.5, 6100, 0],
    ['Extra $500 a month to TFSA', 12, 37335.5, 17144.52, 7800, 62280.02, 12800, 12900],
    ['Extra $500 a month to TFSA', 60, 88155.26, 37015.18, 31700, 156870.43, 5600, 0],
    ['Income -20% from month 7', 12, 26428.83, 14775.08, 13020, 54223.9, 23480, 15240],
    ['Income -20% from month 7', 60, 40069.28, 22017.45, 13980, 76066.72, 45720, 12360],
    ['$15,000 cost in month 12', 12, 31167.72, 17144.52, -1200, 47112.24, 18800, 12900],
    ['$15,000 cost in month 12', 60, 85762.22, 37015.18, 17200, 139977.4, 6100, 0],
  ])('%s, month %i', (name, month, tfsa, rrsp, cash, total, tfsaRoom, rrspRoom) => {
    const result = run(name).months[month];
    expect({
      month: result.month,
      tfsa: cents(result.balances.TFSA),
      rrsp: cents(result.balances.RRSP),
      cash: cents(result.cash),
      total: cents(result.total),
      tfsaRoom: cents(result.rooms.TFSA),
      rrspRoom: cents(result.rooms.RRSP),
    }).toEqual({ month, tfsa, rrsp, cash, total, tfsaRoom, rrspRoom });
  });

  it.each([
    // case, TFSA first capped, RRSP first capped, cash first below zero, emergency target reached
    ['Current plan', 57, 41, null, 20],
    ['Return 4%', 57, 41, null, 20],
    ['Extra $500 a month to TFSA', 22, 41, null, 44],
    ['Income -20% from month 7', null, null, null, null],
    ['$15,000 cost in month 12', 57, 41, 12, 58],
  ])('%s, key months', (name, tfsa, rrsp, cashBelowZero, emergencyTarget) => {
    const result = run(name);
    expect(result.firstCappedMonth).toEqual({ TFSA: tfsa, RRSP: rrsp });
    expect(result.firstMonthCashBelowZero).toBe(cashBelowZero);
    expect(result.emergencyTargetMonth).toBe(emergencyTarget);
  });
});

describe('changes to income, expenses and one-offs', () => {
  // Sam in month 1 with no change: income 6,500, expenses 5,000, surplus 1,500,
  // 60% (900) to TFSA, 30% (450) to RRSP, 10% (150) stays in cash on top of 12,000.
  const month1 = (changes: Change[]) => project(sam, changes, { months: 1, yearlyTfsaRoom: HANDOFF_TFSA_ROOM }).months[1];

  it.each<[string, Change, number, number, number]>([
    // name, change, TFSA contribution, RRSP contribution, cash
    ['income to 7,000', { kind: 'income', amount: { to: 7000 }, from: 1 }, 1200, 600, 12200],
    ['income by -500', { kind: 'income', amount: { by: -500 }, from: 1 }, 600, 300, 12100],
    ['income -20%', { kind: 'income', amount: { percent: -0.2 }, from: 1 }, 120, 60, 12020],
    ['expenses to 5,300', { kind: 'expenses', amount: { to: 5300 }, from: 1 }, 720, 360, 12120],
    ['expenses by 300', { kind: 'expenses', amount: { by: 300 }, from: 1 }, 720, 360, 12120],
    ['expenses +10%', { kind: 'expenses', amount: { percent: 0.1 }, from: 1 }, 600, 300, 12100],
  ])('%s', (_name, change, tfsa, rrsp, cash) => {
    const result = month1([change]);
    expect(result.contributions.TFSA).toBeCloseTo(tfsa, 9);
    expect(result.contributions.RRSP).toBeCloseTo(rrsp, 9);
    expect(result.cash).toBeCloseTo(cash, 9);
  });

  it('starts a change in its start month, not before', () => {
    const { months } = project(sam, [{ kind: 'income', amount: { to: 7000 }, from: 2 }], { months: 2 });
    expect(months[1].cash).toBeCloseTo(12150, 9);
    // Surplus 2,000 in month 2: 200 more cash.
    expect(months[2].cash).toBeCloseTo(12350, 9);
  });

  it('starts an expenses change in its start month and keeps it after', () => {
    const { months } = project(sam, [{ kind: 'expenses', amount: { by: 300 }, from: 2 }], { months: 3 });
    // Month 1 unchanged: surplus 1,500, cash +150.
    expect(months[1].cash).toBeCloseTo(12150, 9);
    // Months 2 and 3: surplus 1,200, cash +120 each.
    expect(months[2].cash).toBeCloseTo(12270, 9);
    expect(months[3].cash).toBeCloseTo(12390, 9);
  });

  it('applies changes to the same thing in the order listed', () => {
    // (6,500 + 500) * 1.1 = 7,700: surplus 2,700, cash +270.
    expect(month1([
      { kind: 'income', amount: { by: 500 }, from: 1 },
      { kind: 'income', amount: { percent: 0.1 }, from: 1 },
    ]).cash).toBeCloseTo(12270, 9);
    // 6,500 * 1.1 + 500 = 7,650: surplus 2,650, cash +265.
    expect(month1([
      { kind: 'income', amount: { percent: 0.1 }, from: 1 },
      { kind: 'income', amount: { by: 500 }, from: 1 },
    ]).cash).toBeCloseTo(12265, 9);
    // 6,000 - 200 = 5,800: surplus 700, cash +70. The other way round, 6,000: surplus 500, cash +50.
    expect(month1([
      { kind: 'expenses', amount: { to: 6000 }, from: 1 },
      { kind: 'expenses', amount: { by: -200 }, from: 1 },
    ]).cash).toBeCloseTo(12070, 9);
    expect(month1([
      { kind: 'expenses', amount: { by: -200 }, from: 1 },
      { kind: 'expenses', amount: { to: 6000 }, from: 1 },
    ]).cash).toBeCloseTo(12050, 9);
  });

  it('adds one-off income to cash only, in its month', () => {
    const { months } = project(sam, [{ kind: 'oneOff', direction: 'income', amount: 5000, month: 2 }], { months: 2 });
    expect(months[1].cash).toBeCloseTo(12150, 9);
    expect(months[2].contributions).toEqual({ TFSA: 900, RRSP: 450 });
    expect(months[2].cash).toBeCloseTo(12300 + 5000, 9);
  });

  it('takes a one-off cost from cash only', () => {
    const result = month1([{ kind: 'oneOff', direction: 'cost', amount: 2000, month: 1 }]);
    expect(result.contributions).toEqual({ TFSA: 900, RRSP: 450 });
    expect(result.cash).toBeCloseTo(12150 - 2000, 9);
  });
});

describe('changes to the split and contributions', () => {
  // Sam in month 1: surplus 1,500, room 22,600 TFSA and 18,300 RRSP, cash 12,000 before the month.
  const runSam = (changes: Change[], months = 1) => project(sam, changes, { months, yearlyTfsaRoom: HANDOFF_TFSA_ROOM });

  it('replaces the whole split from its start month', () => {
    const { months } = runSam([{ kind: 'split', allocation: { TFSA: 0, RRSP: 1, CASH: 0 }, from: 2 }], 2);
    // Month 1 keeps 60/30/10: 900, 450, cash +150.
    expect(months[1].contributions).toEqual({ TFSA: 900, RRSP: 450 });
    expect(months[1].cash).toBeCloseTo(12150, 9);
    // Month 2: all 1,500 to RRSP, cash unchanged.
    expect(months[2].contributions).toEqual({ TFSA: 0, RRSP: 1500 });
    expect(months[2].cash).toBeCloseTo(12150, 9);
  });

  it('keeps the CASH share of a split in cash', () => {
    const { months } = runSam([{ kind: 'split', allocation: { TFSA: 0.5, RRSP: 0, CASH: 0.5 }, from: 1 }]);
    expect(months[1].contributions).toEqual({ TFSA: 750, RRSP: 0 });
    expect(months[1].cash).toBeCloseTo(12750, 9);
  });

  it('uses the latest split listed once it has started', () => {
    const allTfsa: Change = { kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 }, from: 1 };
    const allCash: Change = { kind: 'split', allocation: { TFSA: 0, RRSP: 0, CASH: 1 }, from: 2 };
    // All cash is listed last: TFSA gets 1,500 in month 1, nothing in month 2.
    const later = runSam([allTfsa, allCash], 2).months;
    expect(later[1].contributions).toEqual({ TFSA: 1500, RRSP: 0 });
    expect(later[2].contributions).toEqual({ TFSA: 0, RRSP: 0 });
    expect(later[2].cash).toBeCloseTo(13500, 9);
    // All TFSA is listed last: it wins in month 2 as well.
    const earlier = runSam([allCash, allTfsa], 2).months;
    expect(earlier[2].contributions).toEqual({ TFSA: 1500, RRSP: 0 });
    expect(earlier[2].cash).toBeCloseTo(12000, 9);
  });

  it('pays a one-time contribution from cash in its month only', () => {
    const { months } = runSam([{ kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 }], 2);
    // 450 + 5,000 to RRSP. Cash 12,000 + 1,500 - 900 - 5,450 = 7,150.
    expect(months[1].contributions).toEqual({ TFSA: 900, RRSP: 5450 });
    expect(months[1].rooms.RRSP).toBeCloseTo(18300 - 5450, 9);
    expect(months[1].cash).toBeCloseTo(7150, 9);
    expect(months[2].contributions).toEqual({ TFSA: 900, RRSP: 450 });
    expect(months[2].cash).toBeCloseTo(7300, 9);
  });

  it('caps a one-time contribution at the room left and counts it as capped', () => {
    const result = runSam([{ kind: 'oneTimeContribution', account: 'RRSP', amount: 20000, month: 1 }]);
    // 20,450 wanted, 18,300 of room. Cash 12,000 + 1,500 - 900 - 18,300 = -5,700.
    expect(result.months[1].contributions.RRSP).toBe(18300);
    expect(result.months[1].rooms.RRSP).toBe(0);
    expect(result.months[1].cash).toBeCloseTo(-5700, 9);
    expect(result.firstCappedMonth).toEqual({ TFSA: null, RRSP: 1 });
    expect(result.firstMonthCashBelowZero).toBe(1);
  });

  it('caps all contributions to one account in a month together', () => {
    const { months } = runSam([
      { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 12000, from: 1 },
      { kind: 'oneTimeContribution', account: 'TFSA', amount: 12000, month: 1 },
    ]);
    // 900 + 12,000 + 12,000 = 24,900 wanted, 22,600 of room. Cash 12,000 + 1,500 - 22,600 - 450 = -9,550.
    expect(months[1].contributions).toEqual({ TFSA: 22600, RRSP: 450 });
    expect(months[1].cash).toBeCloseTo(-9550, 9);
  });

  it('starts an extra contribution in its start month', () => {
    const { months } = runSam([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 3 }], 4);
    expect(months.slice(1).map((m) => m.contributions.TFSA)).toEqual([900, 900, 1400, 1400]);
  });
});

describe('edge cases', () => {
  const projectSam = (changes: Partial<Snapshot>, list: Change[] = [], months = 1) =>
    project({ ...sam, ...changes }, list, { months, yearlyTfsaRoom: HANDOFF_TFSA_ROOM });

  it('keeps contributions in cash when there is no room', () => {
    const result = projectSam({ rooms: { TFSA: 0, RRSP: 0 } });
    expect(result.months[1].contributions).toEqual({ TFSA: 0, RRSP: 0 });
    expect(result.months[1].cash).toBe(13500);
    expect(result.firstCappedMonth).toEqual({ TFSA: 1, RRSP: 1 });
  });

  it('starts from zero balances', () => {
    const result = projectSam({ balances: { TFSA: 0, RRSP: 0 }, emergencyFund: 0 }).months[1];
    expect(result).toMatchObject({ balances: { TFSA: 900, RRSP: 450 }, cash: 150, total: 1500 });
  });

  it('takes a negative surplus from cash and contributes nothing', () => {
    const result = projectSam({ monthlyExpenses: 7000 }, [], 25);
    expect(result.months[1].contributions).toEqual({ TFSA: 0, RRSP: 0 });
    expect(result.months[1].cash).toBe(11500);
    expect(result.months[24].cash).toBe(0);
    expect(result.firstMonthCashBelowZero).toBe(25);
  });

  it('still pays an extra contribution from cash when the surplus is negative', () => {
    const extra: Change = { kind: 'extraContribution', account: 'RRSP', monthlyAmount: 200, from: 1 };
    const result = projectSam({ monthlyExpenses: 7000 }, [extra]).months[1];
    expect(result.contributions).toEqual({ TFSA: 0, RRSP: 200 });
    expect(result.cash).toBe(11300);
  });

  it('adds TFSA room, and no RRSP room, when the year crosses into January', () => {
    const { months } = projectSam({ asOf: '2026-11-30' }, [], 14);
    expect(months[1].rooms).toEqual({ TFSA: 21700, RRSP: 17850 });
    expect(months[2].rooms).toEqual({ TFSA: 27800, RRSP: 17400 });
    expect(months[14].rooms.TFSA - months[13].rooms.TFSA).toBe(7000 - 900);
  });

  it('adds January room in month 1 when the snapshot is from December', () => {
    expect(projectSam({ asOf: '2026-12-01' }).months[1].rooms.TFSA).toBe(22600 + 7000 - 900);
  });

  it('counts a target that is already met as month 0', () => {
    expect(projectSam({ emergencyFund: 15000 }).emergencyTargetMonth).toBe(0);
  });

  it('does not change the snapshot and never overdraws room', () => {
    const before = structuredClone(sam);
    for (const { rooms } of run('Extra $500 a month to TFSA').months) {
      expect(Math.min(rooms.TFSA, rooms.RRSP)).toBeGreaterThanOrEqual(0);
    }
    expect(sam).toEqual(before);
  });

  it('uses the official TFSA limit as the default yearly room', () => {
    expect(TFSA_LIMIT).toMatchObject({ year: 2027, amount: 7500, checked: '2026-12-22' });
    expect(new URL(TFSA_LIMIT.source).hostname).toBe('www.canada.ca');
    expect(DEFAULT_ASSUMPTIONS.yearlyTfsaRoom).toBe(TFSA_LIMIT.amount);
    const { months } = project({ ...sam, asOf: '2026-12-01' }, [], { months: 1 });
    expect(months[1].rooms.TFSA).toBe(22600 + 7500 - 900);
  });

  it.each([0, 1.5, 361])('rejects a horizon of %d months', (months) => {
    expect(() => project(sam, [], { months })).toThrow(RangeError);
  });
});
