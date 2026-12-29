import { parseQuery } from '../core/query.ts';
import type { Change, Query, Snapshot } from '../core/types.ts';
import { draftToQuery } from '../agent/draft.ts';
import type { DeclineReason, ReadResult } from '../agent/read.ts';

/** One answer that counts as right. A query is written as a draft, with numbers as the visitor typed them. */
export type RightAnswer =
  | { reply: 'query'; query: Record<string, unknown> }
  | { reply: 'ask' }
  | { reply: 'decline'; decline: DeclineReason };

/** One entry in `evals/questions.json`. */
export interface EvalQuestion {
  id: string;
  group: 'simple' | 'combined' | 'follow-up' | 'should ask' | 'should decline';
  set: 'tuning' | 'held-out';
  question: string;
  right: RightAnswer[];
  /** The earlier question and its answer, for a follow-up. */
  earlier?: { question: string; draft: Record<string, unknown> };
  /** The question the visitor is answering, and what was asked about it. */
  pending?: { question: string; ask: string };
  /** Why more than one answer counts, or what is missing. */
  note?: string;
}

export type Outcome = 'right' | 'wrong-guess' | 'needless-question' | 'wrong-no' | 'failed';

/** `chart` is true or false when the query was right, and null otherwise. */
export interface Score {
  outcome: Outcome;
  chart: boolean | null;
}

/** Amounts closer than this are the same, so 10000 / 12 matches 833.3333333. */
const TOLERANCE = 1e-6;

/**
 * Turns a draft from the questions file into a checked query.
 * Throws when it is not valid, because the file is ours and a bad entry is a bug in it.
 */
export function toQuery(draft: unknown, snapshot: Snapshot): Query {
  const converted = draftToQuery(draft);
  if (!converted.ok) throw new Error(`Draft is not valid: ${JSON.stringify(converted.errors)}`);
  const parsed = parseQuery(converted.input, snapshot);
  if (!parsed.ok) throw new Error(`Draft is not a valid query: ${JSON.stringify(parsed.errors)}`);
  return parsed.query;
}

/** The same value, with numbers allowed to differ by less than the tolerance. */
function near(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < TOLERANCE;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) => Object.hasOwn(b, key) && near((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/**
 * Whether two checked queries mean the same thing: the same assumptions and the same changes. The chart is ignored.
 * Changes of different kinds may be in any order. Changes of the same kind must be in the same order, because they apply in order.
 */
export function sameQuery(a: Query, b: Query): boolean {
  if (a.changes.length !== b.changes.length || !near(a.assumptions, b.assumptions)) return false;
  const ofKind = (changes: Change[], kind: Change['kind']) => changes.filter((change) => change.kind === kind);
  const kinds = new Set([...a.changes, ...b.changes].map((change) => change.kind));
  return [...kinds].every((kind) => near(ofKind(a.changes, kind), ofKind(b.changes, kind)));
}

/**
 * Scores what `readQuestion` returned against the question's right answers.
 * A query that does not pass `parseQuery` cannot come from `readQuestion`; it counts as `failed`.
 */
export function scoreTry(question: EvalQuestion, result: ReadResult, snapshot: Snapshot): Score {
  const none = (outcome: Outcome): Score => ({ outcome, chart: null });
  switch (result.kind) {
    case 'failed':
      return none('failed');
    case 'ask':
      return none(question.right.some((answer) => answer.reply === 'ask') ? 'right' : 'needless-question');
    case 'decline': {
      const right = question.right.some((answer) => answer.reply === 'decline' && answer.decline === result.reason);
      return none(right ? 'right' : 'wrong-no');
    }
    case 'query': {
      const parsed = parseQuery(result.input, snapshot);
      if (!parsed.ok) return none('failed');
      const matched = question.right
        .flatMap((answer) => (answer.reply === 'query' ? [toQuery(answer.query, snapshot)] : []))
        .filter((query) => sameQuery(query, parsed.query));
      if (matched.length === 0) return none('wrong-guess');
      return { outcome: 'right', chart: matched.some((query) => near(query.chart, parsed.query.chart)) };
    }
  }
}
