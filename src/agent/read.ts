import { parseQuery, type QueryError } from '../core/query.ts';
import type { Query, Snapshot } from '../core/types.ts';
import { draftToQuery, queryToDraft } from './draft.ts';
import type { ModelAdapter } from './model.ts';
import { draftSchema, SYSTEM_PROMPT } from './prompt.ts';

/** Every sentence the visitor sees that is written in code, not by the model. */
export const SENTENCES = {
  advice:
    'WhatIf compares plans. It does not give advice or say what to buy or sell. Try asking what would happen if you made a change.',
  'not-money': 'WhatIf only answers what-if questions about a money plan. Try one about saving, spending or income.',
  'not-supported':
    'WhatIf cannot answer that. It leaves out income tax, RRSP refunds, inflation, currencies, loans and single investments.',
  ask: 'Could you add more detail, such as an amount, an account or a date?',
  failed: 'Sorry, that question could not be read. Try wording it another way.',
} as const;

export type DeclineReason = 'advice' | 'not-money' | 'not-supported';
export type ReadResult =
  | { kind: 'query'; input: Record<string, unknown> }
  | { kind: 'ask'; text: string }
  | { kind: 'decline'; reason: DeclineReason; text: string }
  | { kind: 'failed'; text: string };

export interface Attempt {
  reply: unknown;
  errors: QueryError[];
}

export interface ReadInput {
  text: string;
  /** The earlier question and its checked query, for a follow-up. */
  earlier?: { question: string; query: Query };
  /** The question the visitor is answering, and what the model asked about it. */
  pending?: { question: string; ask: string };
  snapshot: Snapshot;
  model: ModelAdapter;
}

const MAX_ASK = 200;
const REASONS: readonly string[] = ['advice', 'not-money', 'not-supported'];
const REPLY_FIELDS = ['reply', 'ask', 'decline', 'query'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every number in a text, without "$" or commas, so "$15,000" and "15000" are the same. */
function numbersIn(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((found) => Number(found.replaceAll(',', '')));
}

/** The model's question, or the general sentence if it is too long or has a number the visitor did not type. */
function checkAsk(ask: string, input: ReadInput): string {
  const typed = [input.text, input.earlier?.question ?? '', input.pending?.question ?? '', input.pending?.ask ?? ''];
  const allowed = new Set(typed.flatMap(numbersIn));
  const ok = ask.length <= MAX_ASK && numbersIn(ask).every((number) => allowed.has(number));
  return ok ? ask : SENTENCES.ask;
}

/** An error message as the model may see it. "Below 0" errors name an amount worked out from the snapshot, so it is cut. */
const forModel = (error: QueryError): QueryError => ({
  path: error.path,
  message: error.message.replace(/ In month \d+ it would be [^ ]*$/, ''),
});

/** Checks one reply. Returns the result, or the errors for a second try. */
function check(reply: unknown, input: ReadInput): ReadResult | QueryError[] {
  if (!isObject(reply)) return [{ path: '', message: 'Must be an object with "reply".' }];
  const unknown = Object.keys(reply).filter((key) => !REPLY_FIELDS.includes(key));
  if (unknown.length > 0) {
    return unknown.map((key) => ({ path: key, message: 'Unknown field. Allowed here: only "reply", "ask", "decline", "query".' }));
  }
  if (reply.reply === 'ask') {
    if (typeof reply.ask !== 'string' || reply.ask.trim() === '') {
      return [{ path: 'ask', message: 'Must be one short question when "reply" is "ask".' }];
    }
    return { kind: 'ask', text: checkAsk(reply.ask.trim(), input) };
  }
  if (reply.reply === 'decline') {
    if (typeof reply.decline !== 'string' || !REASONS.includes(reply.decline)) {
      return [{ path: 'decline', message: 'Must be one of "advice", "not-money", "not-supported" when "reply" is "decline".' }];
    }
    const reason = reply.decline as DeclineReason;
    return { kind: 'decline', reason, text: SENTENCES[reason] };
  }
  if (reply.reply === 'query') {
    const draft = draftToQuery(reply.query);
    if (!draft.ok) return draft.errors;
    const { changes, assumptions = {}, chart } = draft.input;
    const query = { changes, assumptions, chart };
    const parsed = parseQuery(query, input.snapshot);
    return parsed.ok ? { kind: 'query', input: query } : parsed.errors;
  }
  return [{ path: 'reply', message: 'Must be one of "query", "ask", "decline".' }];
}

/** The prompt, as JSON. It holds the start month and what the visitor typed, never an amount from the snapshot. */
function buildPrompt(input: ReadInput, errors?: QueryError[]): string {
  const { text, earlier, pending, snapshot } = input;
  return JSON.stringify({
    startMonth: snapshot.asOf.slice(0, 7),
    earlier: earlier && { question: earlier.question, draft: queryToDraft(earlier.query, snapshot) },
    pending: pending && { question: pending.question, ask: pending.ask },
    question: text,
    errors: errors?.map(forModel),
  });
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sends a typed question to the model and turns the reply into a query, a question back, a polite no, or a failure.
 * A reply that cannot be used gets one second try with its errors. Never throws.
 */
export async function readQuestion(input: ReadInput): Promise<{ result: ReadResult; attempts: Attempt[] }> {
  const attempts: Attempt[] = [];
  const failed: ReadResult = { kind: 'failed', text: SENTENCES.failed };
  try {
    let errors: QueryError[] | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt = buildPrompt(input, errors);
      let reply: unknown;
      try {
        reply = await input.model.complete({ system: SYSTEM_PROMPT, prompt, schema: draftSchema });
      } catch (error) {
        attempts.push({ reply: undefined, errors: [{ path: '', message: errorMessage(error) }] });
        return { result: failed, attempts };
      }
      const result = check(reply, input);
      errors = Array.isArray(result) ? result : [];
      attempts.push({ reply, errors });
      if (!Array.isArray(result)) return { result, attempts };
    }
  } catch (error) {
    attempts.push({ reply: undefined, errors: [{ path: '', message: errorMessage(error) }] });
  }
  return { result: failed, attempts };
}
