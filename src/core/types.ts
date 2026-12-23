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

/** A new amount, an amount added (negative to subtract), or a fraction of the amount at that point (-0.2 is 20% less). */
export type Amount = { to: number } | { by: number } | { percent: number };

/** Months count from 1. Changes to the same thing apply in the order listed. */
export type Change =
  | { kind: 'extraContribution'; account: InvestableAccount; monthlyAmount: number; from: number }
  | { kind: 'income'; amount: Amount; from: number }
  | { kind: 'expenses'; amount: Amount; from: number }
  /** Replaces the whole allocation from its start month. Fractions that sum to 1. */
  | { kind: 'split'; allocation: { TFSA: number; RRSP: number; CASH: number }; from: number }
  /** One-off income goes to cash and is not split between accounts. */
  | { kind: 'oneOff'; direction: 'cost' | 'income'; amount: number; month: number }
  /** Paid from cash, and capped together with the other contributions to that account in its month. */
  | { kind: 'oneTimeContribution'; account: InvestableAccount; amount: number; month: number };

export type ChartRequest =
  | { type: 'lines'; metric: 'total' | 'TFSA' | 'RRSP' | 'cash' }
  | { type: 'stacked'; plan: 'current' | 'changed' }
  | { type: 'bars' }
  | { type: 'room'; account: InvestableAccount };

/** A checked query: every month is a number and every default is filled in. */
export interface Query {
  changes: Change[];
  assumptions: Assumptions;
  chart: ChartRequest;
}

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

export interface Comparison {
  current: ProjectionResult;
  changed: ProjectionResult;
  /** Changed minus current at the last month. */
  difference: { TFSA: number; RRSP: number; cash: number; total: number };
}

export interface ChartPoint {
  month: number;
  /** Calendar month, such as "2027-02". */
  date: string;
  value: number;
}

export interface LineSeries {
  key: 'current' | 'changed' | 'TFSA' | 'RRSP' | 'cash';
  label: string;
  points: ChartPoint[];
}

export interface BarSeries {
  key: 'current' | 'changed';
  label: string;
  values: { TFSA: number; RRSP: number; cash: number; total: number };
}

/** Nothing is rounded, and cash below zero is kept as it is. */
export type ChartData =
  | { type: 'lines' | 'stacked' | 'room'; series: LineSeries[] }
  | { type: 'bars'; month: number; date: string; series: BarSeries[] };
