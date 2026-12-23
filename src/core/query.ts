import { DEFAULT_ASSUMPTIONS, MAX_MONTHS } from './project.ts';
import type { Amount, Change, Query, Snapshot } from './types.ts';

export interface QueryError {
  /** Where the problem is, such as `changes[0].amount`. The root is an empty string. */
  path: string;
  /** Plain English, and says what is allowed. */
  message: string;
}

export type ParseResult = { ok: true; query: Query } | { ok: false; errors: QueryError[] };

export const MAX_CHANGES = 10;
export const MAX_MONEY = 10_000_000;
const ALLOCATION_TOLERANCE = 0.000001;
/** Half a cent, as in `project()`. Keeps floating-point noise from counting as below 0. */
const TOLERANCE = 0.005;

interface Context {
  errors: QueryError[];
  /** Last month a `from` or `month` may name. */
  horizon: number;
  asOfYear: number;
  asOfMonth: number;
}

type Reader = (ctx: Context, value: unknown, path: string) => unknown;
interface Field {
  read: Reader;
  /** Used when the field is missing. Without one, the field is required. */
  fallback?: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const own = (object: Record<string, unknown>, key: string) => (Object.hasOwn(object, key) ? object[key] : undefined);
const join = (base: string, key: string) => (base === '' ? key : `${base}.${key}`);
const list = (values: readonly string[]) => values.map((value) => `"${value}"`).join(', ');

function describe(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object') return 'an object';
  return `a ${typeof value}`;
}

function fail(ctx: Context, path: string, allowed: string, value: unknown): undefined {
  const message = value === undefined ? `Missing. Must be ${allowed}.` : `Must be ${allowed}. Got ${describe(value)}.`;
  ctx.errors.push({ path, message });
  return undefined;
}

const number =
  (allowed: string, ok: (value: number) => boolean): Reader =>
  (ctx, value, path) =>
    typeof value === 'number' && Number.isFinite(value) && ok(value) ? value : fail(ctx, path, allowed, value);

const oneOf =
  (values: readonly string[]): Reader =>
  (ctx, value, path) =>
    typeof value === 'string' && values.includes(value) ? value : fail(ctx, path, `one of ${list(values)}`, value);

const money = number(`an amount above 0 and up to ${MAX_MONEY}`, (value) => value > 0 && value <= MAX_MONEY);
const fraction = number('a fraction from 0 to 1', (value) => value >= 0 && value <= 1);
const account = oneOf(['TFSA', 'RRSP']);

function calendarMonth(ctx: Context, month: number): string {
  const index = ctx.asOfYear * 12 + ctx.asOfMonth - 1 + month;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** A whole month from 1 (the month after `asOf`), or a calendar month such as "2027-07". */
const month: Reader = (ctx, value, path) => {
  let result: number | undefined;
  if (typeof value === 'number') result = value;
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    const calendar = match && Number(match[2]);
    if (match && calendar && calendar >= 1 && calendar <= 12) {
      result = (Number(match[1]) - ctx.asOfYear) * 12 + calendar - ctx.asOfMonth;
    }
  }
  if (result !== undefined && Number.isInteger(result) && result >= 1 && result <= ctx.horizon) return result;
  const range = `${calendarMonth(ctx, 1)} to ${calendarMonth(ctx, ctx.horizon)}`;
  return fail(ctx, path, `a whole month from 1 to ${ctx.horizon}, or a calendar month from ${range}`, value);
};
const from: Field = { read: month, fallback: 1 };

/** Reads an object with exactly these fields. Returns undefined when anything in it is wrong. */
function readObject(
  ctx: Context,
  value: unknown,
  path: string,
  fields: Record<string, Field>,
  allowed: string,
  known: readonly string[] = [],
): Record<string, unknown> | undefined {
  if (!isObject(value)) return fail(ctx, path, allowed, value);
  const before = ctx.errors.length;
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(fields, key) && !known.includes(key)) {
      const names = Object.keys(fields);
      const expected = names.length === 0 ? 'no other fields' : `only ${list(names)}`;
      ctx.errors.push({ path: join(path, key), message: `Unknown field. Allowed here: ${expected}.` });
    }
  }
  const result: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fields)) {
    const raw = own(value, key);
    result[key] = raw === undefined && 'fallback' in field ? field.fallback : field.read(ctx, raw, join(path, key));
  }
  return ctx.errors.length === before ? result : undefined;
}

const AMOUNT_FIELDS: Record<string, Field> = {
  to: { read: number(`a new amount from 0 to ${MAX_MONEY}`, (value) => value >= 0 && value <= MAX_MONEY) },
  by: {
    read: number(
      `an amount to add, from -${MAX_MONEY} to ${MAX_MONEY} and not 0 (negative subtracts)`,
      (value) => value !== 0 && Math.abs(value) <= MAX_MONEY,
    ),
  },
  percent: {
    read: number('a fraction from -1 to 5 and not 0 (-0.2 is 20% less)', (value) => value !== 0 && value >= -1 && value <= 5),
  },
};
const AMOUNT_ALLOWED = 'an object with exactly one of "to", "by" or "percent"';

const amount: Reader = (ctx, value, path) => {
  if (!isObject(value)) return fail(ctx, path, AMOUNT_ALLOWED, value);
  const keys = Object.keys(AMOUNT_FIELDS).filter((key) => Object.hasOwn(value, key));
  if (keys.length !== 1) return fail(ctx, path, AMOUNT_ALLOWED, value);
  return readObject(ctx, value, path, { [keys[0]]: AMOUNT_FIELDS[keys[0]] }, AMOUNT_ALLOWED);
};

const allocation: Reader = (ctx, value, path) => {
  const fields = { TFSA: { read: fraction }, RRSP: { read: fraction }, CASH: { read: fraction } };
  const allowed = 'an object with fractions "TFSA", "RRSP" and "CASH" that sum to 1';
  const result = readObject(ctx, value, path, fields, allowed);
  if (!result) return undefined;
  const sum = (result.TFSA as number) + (result.RRSP as number) + (result.CASH as number);
  if (Math.abs(sum - 1) > ALLOCATION_TOLERANCE) {
    ctx.errors.push({ path, message: `The fractions must sum to 1. They sum to ${sum}.` });
    return undefined;
  }
  return result;
};

const CHANGE_FIELDS: Record<Change['kind'], Record<string, Field>> = {
  income: { amount: { read: amount }, from },
  expenses: { amount: { read: amount }, from },
  split: { allocation: { read: allocation }, from },
  extraContribution: { account: { read: account }, monthlyAmount: { read: money }, from },
  oneOff: { direction: { read: oneOf(['cost', 'income']) }, amount: { read: money }, month: { read: month } },
  oneTimeContribution: { account: { read: account }, amount: { read: money }, month: { read: month } },
};

const change: Reader = (ctx, value, path) => {
  if (!isObject(value)) return fail(ctx, path, 'an object with a "kind"', value);
  const kind = own(value, 'kind');
  if (typeof kind !== 'string' || !Object.hasOwn(CHANGE_FIELDS, kind)) {
    return fail(ctx, join(path, 'kind'), `one of ${list(Object.keys(CHANGE_FIELDS))}`, kind);
  }
  const fields = CHANGE_FIELDS[kind as Change['kind']];
  const result = readObject(ctx, value, path, fields, `a "${kind}" change`, ['kind']);
  return result && { kind, ...result };
};

const changes: Reader = (ctx, value, path) => {
  const allowed = `a list of 0 to ${MAX_CHANGES} changes`;
  if (!Array.isArray(value)) return fail(ctx, path, allowed, value);
  const before = ctx.errors.length;
  if (value.length > MAX_CHANGES) ctx.errors.push({ path, message: `Must be ${allowed}. Got ${value.length}.` });
  const result = value.map((item, index) => change(ctx, item, `${path}[${index}]`));
  return ctx.errors.length === before ? result : undefined;
};

const isMonths = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_MONTHS;

const ASSUMPTION_FIELDS: Record<string, Field> = {
  annualReturn: {
    read: number('a yearly fraction from -0.2 to 0.2 (6% is 0.06)', (value) => value >= -0.2 && value <= 0.2),
    fallback: DEFAULT_ASSUMPTIONS.annualReturn,
  },
  yearlyTfsaRoom: {
    read: number(`an amount from 0 to ${MAX_MONEY}`, (value) => value >= 0 && value <= MAX_MONEY),
    fallback: DEFAULT_ASSUMPTIONS.yearlyTfsaRoom,
  },
  months: {
    read: (ctx, value, path) => (isMonths(value) ? value : fail(ctx, path, `a whole number from 1 to ${MAX_MONTHS}`, value)),
    fallback: DEFAULT_ASSUMPTIONS.months,
  },
};

const CHART_FIELDS: Record<Query['chart']['type'], Record<string, Field>> = {
  lines: { metric: { read: oneOf(['total', 'TFSA', 'RRSP', 'cash']) } },
  stacked: { plan: { read: oneOf(['current', 'changed']) } },
  bars: {},
  room: { account: { read: account } },
};

const chart: Reader = (ctx, value, path) => {
  if (!isObject(value)) return fail(ctx, path, 'an object with a "type"', value);
  const type = own(value, 'type');
  if (typeof type !== 'string' || !Object.hasOwn(CHART_FIELDS, type)) {
    return fail(ctx, join(path, 'type'), `one of ${list(Object.keys(CHART_FIELDS))}`, type);
  }
  const result = readObject(ctx, value, path, CHART_FIELDS[type as Query['chart']['type']], `a "${type}" chart`, ['type']);
  return result && { type, ...result };
};

/** Month numbers are checked against the horizon. A wrong `months` is reported on its own and the widest horizon is used. */
function horizonOf(input: Record<string, unknown>): number {
  const assumptions = own(input, 'assumptions');
  const months = isObject(assumptions) ? own(assumptions, 'months') : undefined;
  if (isMonths(months)) return months as number;
  return assumptions === undefined || months === undefined ? DEFAULT_ASSUMPTIONS.months : MAX_MONTHS;
}

function applyAmount(current: number, change: Amount): number {
  if ('to' in change) return change.to;
  if ('by' in change) return current + change.by;
  return current * (1 + change.percent);
}

/** Income and expenses after all changes, month by month, the same way `project()` works them out. */
function belowZero(snapshot: Snapshot, query: Query): QueryError[] {
  const errors: QueryError[] = [];
  const found = { income: false, expenses: false };
  for (let month = 1; month <= query.assumptions.months; month++) {
    const values = { income: snapshot.monthlyIncome, expenses: snapshot.monthlyExpenses };
    for (const change of query.changes) {
      if ((change.kind === 'income' || change.kind === 'expenses') && month >= change.from) {
        values[change.kind] = applyAmount(values[change.kind], change.amount);
      }
    }
    for (const kind of ['income', 'expenses'] as const) {
      if (!found[kind] && values[kind] < -TOLERANCE) {
        found[kind] = true;
        const message = `Monthly ${kind} must stay at 0 or above after all changes. In month ${month} it would be ${values[kind]}.`;
        errors.push({ path: 'changes', message });
      }
    }
  }
  return errors;
}

const QUERY_ALLOWED = 'an object with "changes" and "chart", and optionally "assumptions"';

/** Turns unknown input into a checked query, or lists every problem found. Never throws and never changes its input. */
export function parseQuery(input: unknown, snapshot: Snapshot): ParseResult {
  const ctx: Context = {
    errors: [],
    horizon: DEFAULT_ASSUMPTIONS.months,
    asOfYear: Number(snapshot.asOf.slice(0, 4)),
    asOfMonth: Number(snapshot.asOf.slice(5, 7)),
  };
  try {
    if (!isObject(input)) {
      fail(ctx, '', QUERY_ALLOWED, input);
      return { ok: false, errors: ctx.errors };
    }
    ctx.horizon = horizonOf(input);
    const fields: Record<string, Field> = {
      changes: { read: changes },
      assumptions: {
        read: (inner, value, path) => readObject(inner, value, path, ASSUMPTION_FIELDS, 'an object'),
        fallback: { ...DEFAULT_ASSUMPTIONS },
      },
      chart: { read: chart },
    };
    const query = readObject(ctx, input, '', fields, QUERY_ALLOWED) as Query | undefined;
    if (!query) return { ok: false, errors: ctx.errors };
    const errors = belowZero(snapshot, query);
    return errors.length > 0 ? { ok: false, errors } : { ok: true, query };
  } catch {
    return { ok: false, errors: [...ctx.errors, { path: '', message: `Could not read the query. Must be ${QUERY_ALLOWED}.` }] };
  }
}
