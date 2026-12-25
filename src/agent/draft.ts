import { DEFAULT_ASSUMPTIONS } from '../core/project.ts';
import type { QueryError } from '../core/query.ts';
import type { Amount, Change, Query, Snapshot } from '../core/types.ts';

/**
 * Turns the model's draft, with numbers as the visitor typed them, into the raw query `parseQuery` reads.
 * Shapes, types and unknown fields are checked here. Ranges are left to `parseQuery`.
 * Every conversion divides, so 7% is exactly 0.07.
 */
export type DraftResult = { ok: true; input: Record<string, unknown> } | { ok: false; errors: QueryError[] };

type Reader = (errors: QueryError[], value: unknown, path: string) => unknown;
interface Field {
  read: Reader;
  /** Used when the field is missing. */
  fallback?: unknown;
  /** A missing optional field is left out. */
  optional?: boolean;
  /** The field's name in the query, when it differs from the draft. */
  as?: string;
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

function fail(errors: QueryError[], path: string, allowed: string, value: unknown): undefined {
  const message = value === undefined ? `Missing. Must be ${allowed}.` : `Must be ${allowed}. Got ${describe(value)}.`;
  errors.push({ path, message });
  return undefined;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const number =
  (convert: (value: number) => number = (value) => value): Reader =>
  (errors, value, path) =>
    isNumber(value) ? convert(value) : fail(errors, path, 'a number', value);

const oneOf =
  (values: readonly string[]): Reader =>
  (errors, value, path) =>
    typeof value === 'string' && values.includes(value) ? value : fail(errors, path, `one of ${list(values)}`, value);

/** Reads an object with exactly these fields, under their query names. Returns undefined when anything in it is wrong. */
function readObject(
  errors: QueryError[],
  value: unknown,
  path: string,
  fields: Record<string, Field>,
  allowed: string,
  known: readonly string[] = [],
): Record<string, unknown> | undefined {
  if (!isObject(value)) return fail(errors, path, allowed, value);
  const before = errors.length;
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(fields, key) && !known.includes(key)) {
      errors.push({ path: join(path, key), message: `Unknown field. Allowed here: only ${list(Object.keys(fields))}.` });
    }
  }
  const result: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fields)) {
    const raw = own(value, key);
    if (raw === undefined && field.optional) continue;
    result[field.as ?? key] =
      raw === undefined && 'fallback' in field ? field.fallback : field.read(errors, raw, join(path, key));
  }
  return errors.length === before ? result : undefined;
}

/** An object with exactly one of these fields. Returns the field's name and its converted value. */
function readVariant(
  errors: QueryError[],
  value: unknown,
  path: string,
  fields: Record<string, Reader>,
  allowed: string,
): [string, unknown] | undefined {
  if (!isObject(value)) return fail(errors, path, allowed, value);
  const keys = Object.keys(fields).filter((key) => Object.hasOwn(value, key));
  if (keys.length !== 1) return fail(errors, path, allowed, value);
  const result = readObject(errors, value, path, { [keys[0]]: { read: fields[keys[0]] } }, allowed);
  return result && [keys[0], result[keys[0]]];
}

/** Dollars a month as a number, or a year as `{ perYear: n }`. */
const money: Reader = (errors, value, path) => {
  if (isNumber(value)) return value;
  const allowed = 'a number of dollars a month, or an object with "perYear"';
  if (!isObject(value)) return fail(errors, path, allowed, value);
  const result = readVariant(errors, value, path, { perYear: number((perYear) => perYear / 12) }, allowed);
  return result && result[1];
};

const percent = number((value) => value / 100);

/** `[new, old]`, such as `[4, 5]` for "4 days a week instead of 5". */
const ratio: Reader = (errors, value, path) => {
  const allowed = 'a list of two numbers, [new, old], with old not 0';
  if (!Array.isArray(value) || value.length !== 2 || !isNumber(value[0]) || !isNumber(value[1]) || value[1] === 0) {
    return fail(errors, path, allowed, value);
  }
  return (value[0] - value[1]) / value[1];
};

/** `{ was, now }`, such as rent that was $1,400 and is now $1,650. The change is worked out here, not by the model. */
const difference: Reader = (errors, value, path) => {
  const fields = { was: { read: money }, now: { read: money } };
  const result = readObject(errors, value, path, fields, 'an object with "was" and "now"');
  return result && (result.now as number) - (result.was as number);
};

/** The query's name for each amount form in the draft. */
const AMOUNT_NAMES: Record<string, string> = { to: 'to', by: 'by', percent: 'percent', ratio: 'percent', difference: 'by' };

const amount: Reader = (errors, value, path) => {
  const fields = { to: money, by: money, percent, ratio, difference };
  const allowed = 'an object with exactly one of "to", "by", "percent", "ratio" or "difference"';
  const result = readVariant(errors, value, path, fields, allowed);
  return result && { [AMOUNT_NAMES[result[0]]]: result[1] };
};

/** A calendar month "YYYY-MM", `{ inMonths: n }` or `{ inYears: n }`. */
const when: Reader = (errors, value, path) => {
  const allowed = 'a calendar month "YYYY-MM", or an object with "inMonths" or "inYears"';
  if (typeof value === 'string') return /^\d{4}-\d{2}$/.test(value) ? value : fail(errors, path, allowed, value);
  const result = readVariant(errors, value, path, { inMonths: number(), inYears: number((years) => years * 12) }, allowed);
  return result && result[1];
};

const account = oneOf(['TFSA', 'RRSP']);
const split: Reader = (errors, value, path) => {
  const fields = { TFSA: { read: percent }, RRSP: { read: percent }, CASH: { read: percent } };
  return readObject(errors, value, path, fields, 'an object with percents "TFSA", "RRSP" and "CASH"');
};
const from: Field = { read: when, fallback: 1 };

const CHANGE_FIELDS: Record<string, Record<string, Field>> = {
  income: { amount: { read: amount }, from },
  expenses: { amount: { read: amount }, from },
  split: { percent: { read: split, as: 'allocation' }, from },
  extraContribution: { account: { read: account }, monthlyAmount: { read: money }, from },
  oneOff: { direction: { read: oneOf(['cost', 'income']) }, amount: { read: number() }, month: from },
  oneTimeContribution: { account: { read: account }, amount: { read: number() }, month: from },
};

/** Reads an object whose `tag` field picks its other fields. */
const tagged =
  (tag: string, kinds: Record<string, Record<string, Field>>): Reader =>
  (errors, value, path) => {
    if (!isObject(value)) return fail(errors, path, `an object with a "${tag}"`, value);
    const kind = own(value, tag);
    if (typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) {
      return fail(errors, join(path, tag), `one of ${list(Object.keys(kinds))}`, kind);
    }
    const result = readObject(errors, value, path, kinds[kind], `a "${kind}" ${tag === 'kind' ? 'change' : 'chart'}`, [tag]);
    return result && { [tag]: kind, ...result };
  };

const change = tagged('kind', CHANGE_FIELDS);
const chart = tagged('type', {
  lines: { metric: { read: oneOf(['total', 'TFSA', 'RRSP', 'cash']) } },
  stacked: { plan: { read: oneOf(['current', 'changed']) } },
  bars: {},
  room: { account: { read: account } },
});

const changes: Reader = (errors, value, path) => {
  if (!Array.isArray(value)) return fail(errors, path, 'a list of changes', value);
  const before = errors.length;
  const result = value.map((item, index) => change(errors, item, `${path}[${index}]`));
  return errors.length === before ? result : undefined;
};

const QUERY_FIELDS: Record<string, Field> = {
  changes: { read: changes },
  returnPercent: { read: percent, optional: true, as: 'annualReturn' },
  yearlyTfsaRoom: { read: number(), optional: true },
  years: { read: number((years) => years * 12), optional: true, as: 'months' },
  months: { read: number(), optional: true },
  chart: { read: chart },
};
const QUERY_ALLOWED = 'an object with "changes" and "chart"';

/** Turns a draft into the raw query `parseQuery` reads, or lists every problem found. Never throws and never changes its input. */
export function draftToQuery(draft: unknown): DraftResult {
  const errors: QueryError[] = [];
  try {
    const query = readObject(errors, draft, '', QUERY_FIELDS, QUERY_ALLOWED);
    if (isObject(draft) && own(draft, 'years') !== undefined && own(draft, 'months') !== undefined) {
      errors.push({ path: 'years', message: 'Give "years" or "months", not both.' });
    }
    if (!query || errors.length > 0) return { ok: false, errors };
    const { changes: list, chart: shape, ...assumptions } = query;
    const input: Record<string, unknown> = { changes: list };
    if (Object.keys(assumptions).length > 0) input.assumptions = assumptions;
    input.chart = shape;
    return { ok: true, input };
  } catch {
    return { ok: false, errors: [...errors, { path: '', message: `Could not read the draft. Must be ${QUERY_ALLOWED}.` }] };
  }
}

/** A fraction as a percent, without floating-point noise: 0.35 is 35, not 35.00000000000001. */
const toPercent = (fraction: number) => Number((fraction * 100).toPrecision(14));

/** The calendar month `month` months after the snapshot's `asOf`, such as "2027-07". */
function toCalendar(snapshot: Snapshot, month: number): string {
  const index = Number(snapshot.asOf.slice(0, 4)) * 12 + Number(snapshot.asOf.slice(5, 7)) - 1 + month;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function amountToDraft(amount: Amount): Record<string, number> {
  if ('to' in amount) return { to: amount.to };
  if ('by' in amount) return { by: amount.by };
  return { percent: toPercent(amount.percent) };
}

function changeToDraft(change: Change, snapshot: Snapshot): Record<string, unknown> {
  const from = (month: number) => (month === 1 ? {} : { from: toCalendar(snapshot, month) });
  switch (change.kind) {
    case 'income':
    case 'expenses':
      return { kind: change.kind, amount: amountToDraft(change.amount), ...from(change.from) };
    case 'split': {
      const { TFSA, RRSP, CASH } = change.allocation;
      const percent = { TFSA: toPercent(TFSA), RRSP: toPercent(RRSP), CASH: toPercent(CASH) };
      return { kind: change.kind, percent, ...from(change.from) };
    }
    case 'extraContribution':
      return { kind: change.kind, account: change.account, monthlyAmount: change.monthlyAmount, ...from(change.from) };
    case 'oneOff':
      return { kind: change.kind, direction: change.direction, amount: change.amount, month: toCalendar(snapshot, change.month) };
    case 'oneTimeContribution':
      return { kind: change.kind, account: change.account, amount: change.amount, month: toCalendar(snapshot, change.month) };
  }
}

/**
 * Writes a checked query as a draft, so an earlier answer can be sent along with a follow-up.
 * Percents are multiplied by 100, months become calendar months, and defaults are left out.
 * `draftToQuery` turns the result back into the same query. Never changes its arguments.
 */
export function queryToDraft(query: Query, snapshot: Snapshot): Record<string, unknown> {
  const { annualReturn, yearlyTfsaRoom, months } = query.assumptions;
  const draft: Record<string, unknown> = { changes: query.changes.map((change) => changeToDraft(change, snapshot)) };
  if (annualReturn !== DEFAULT_ASSUMPTIONS.annualReturn) draft.returnPercent = toPercent(annualReturn);
  if (yearlyTfsaRoom !== DEFAULT_ASSUMPTIONS.yearlyTfsaRoom) draft.yearlyTfsaRoom = yearlyTfsaRoom;
  if (months !== DEFAULT_ASSUMPTIONS.months) {
    if (months % 12 === 0) draft.years = months / 12;
    else draft.months = months;
  }
  draft.chart = { ...query.chart };
  return draft;
}
