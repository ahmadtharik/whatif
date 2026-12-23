import { TFSA_LIMIT } from './tfsa-limit.ts';
import type { Amount, Assumptions, Change, MonthResult, ProjectionResult, Snapshot } from './types.ts';

export const DEFAULT_ASSUMPTIONS: Assumptions = { annualReturn: 0.06, yearlyTfsaRoom: TFSA_LIMIT.amount, months: 60 };
export const MAX_MONTHS = 360;

/** Half a cent. Keeps floating-point noise from counting as a real difference. */
const TOLERANCE = 0.005;

function applyAmount(current: number, amount: Amount): number {
  if ('to' in amount) return amount.to;
  if ('by' in amount) return current + amount.by;
  return current * (1 + amount.percent);
}

/** Runs the monthly steps in HANDOFF.md section 5, in that order. Nothing is rounded. */
export function project(
  snapshot: Snapshot,
  changes: Change[] = [],
  overrides: Partial<Assumptions> = {},
): ProjectionResult {
  const assumptions = { ...DEFAULT_ASSUMPTIONS, ...overrides };
  const { annualReturn, yearlyTfsaRoom, months: horizon } = assumptions;
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > MAX_MONTHS) {
    throw new RangeError(`Horizon must be 1 to ${MAX_MONTHS} whole months, got ${horizon}`);
  }

  const startMonth = Number(snapshot.asOf.slice(5, 7));
  const balances = { ...snapshot.balances };
  const rooms = { ...snapshot.rooms };
  let cash = snapshot.emergencyFund;
  const firstCappedMonth: ProjectionResult['firstCappedMonth'] = { TFSA: null, RRSP: null };

  const record = (month: number, contributions: MonthResult['contributions']): MonthResult => ({
    month,
    balances: { ...balances },
    cash,
    total: balances.TFSA + balances.RRSP + cash,
    contributions,
    rooms: { ...rooms },
  });
  const months = [record(0, { TFSA: 0, RRSP: 0 })];

  for (let month = 1; month <= horizon; month++) {
    if ((startMonth + month) % 12 === 1) rooms.TFSA += yearlyTfsaRoom;

    balances.TFSA *= 1 + annualReturn / 12;
    balances.RRSP *= 1 + annualReturn / 12;

    let income = snapshot.monthlyIncome;
    let expenses = snapshot.monthlyExpenses;
    let allocation = snapshot.accountAllocation;
    let oneOffs = 0;
    const extra = { TFSA: 0, RRSP: 0 };
    for (const change of changes) {
      switch (change.kind) {
        case 'extraContribution':
          if (month >= change.from) extra[change.account] += change.monthlyAmount;
          break;
        case 'oneTimeContribution':
          if (month === change.month) extra[change.account] += change.amount;
          break;
        case 'split':
          if (month >= change.from) allocation = change.allocation;
          break;
        case 'income':
          if (month >= change.from) income = applyAmount(income, change.amount);
          break;
        case 'expenses':
          if (month >= change.from) expenses = applyAmount(expenses, change.amount);
          break;
        case 'oneOff':
          if (month === change.month) oneOffs += change.direction === 'income' ? change.amount : -change.amount;
          break;
      }
    }

    const surplus = income - expenses;
    const contributions = { TFSA: 0, RRSP: 0 };
    for (const account of ['TFSA', 'RRSP'] as const) {
      const wanted = Math.max(surplus, 0) * allocation[account] + extra[account];
      if (wanted > rooms[account] + TOLERANCE) firstCappedMonth[account] ??= month;
      contributions[account] = Math.min(wanted, rooms[account]);
      balances[account] += contributions[account];
      rooms[account] -= contributions[account];
    }
    cash += surplus - contributions.TFSA - contributions.RRSP + oneOffs;

    months.push(record(month, contributions));
  }

  const firstMonth = (matches: (result: MonthResult) => boolean) => months.find(matches)?.month ?? null;
  return {
    assumptions,
    months,
    firstCappedMonth,
    firstMonthCashBelowZero: firstMonth((result) => result.cash < -TOLERANCE),
    emergencyTargetMonth: firstMonth((result) => result.cash >= snapshot.emergencyTarget - TOLERANCE),
  };
}
