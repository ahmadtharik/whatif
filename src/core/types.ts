/** Names and units match the Investment Planner's `PlanInput`: CAD as numbers, rates as fractions. */
export interface Snapshot {
  /** YYYY-MM-DD. Month 0 is this month. */
  asOf: string;
  /** Take-home. */
  monthlyIncome: number;
  monthlyExpenses: number;
  /** Treated as the cash balance. */
  emergencyFund: number;
  emergencyTarget: number;
  /** Fractions that sum to 1. */
  accountAllocation: { TFSA: number; RRSP: number; CASH: number };
  /** Contribution room left. */
  rooms: { TFSA: number; RRSP: number };
  balances: { TFSA: number; RRSP: number };
}

export type InvestableAccount = 'TFSA' | 'RRSP';

export interface Assumptions {
  /** Yearly fraction, compounded monthly. Cash earns nothing. */
  annualReturn: number;
  /** Added every January. RRSP room is never added. */
  yearlyTfsaRoom: number;
  months: number;
}

/** Months count from 1. */
export type Change =
  | { kind: 'extraContribution'; account: InvestableAccount; monthlyAmount: number }
  /** -0.2 means 20% less than the snapshot's income. */
  | { kind: 'incomePercent'; percent: number; fromMonth: number }
  | { kind: 'oneOffCost'; amount: number; month: number };

export interface MonthResult {
  /** 0 is the starting position. */
  month: number;
  balances: { TFSA: number; RRSP: number };
  cash: number;
  total: number;
  contributions: { TFSA: number; RRSP: number };
  rooms: { TFSA: number; RRSP: number };
}

/** Every "first" month is null when it does not happen within the horizon. */
export interface ProjectionResult {
  assumptions: Assumptions;
  months: MonthResult[];
  firstCappedMonth: { TFSA: number | null; RRSP: number | null };
  firstMonthCashBelowZero: number | null;
  emergencyTargetMonth: number | null;
}
