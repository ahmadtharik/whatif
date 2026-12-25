import { explainAnswer } from '../agent/explain.ts';
import type { ModelAdapter } from '../agent/model.ts';
import { parseQuery } from '../core/query.ts';
import type { Query, Snapshot } from '../core/types.ts';
import { checkText, isObject, readRequest, refuse, reply, writeLog, type LogEntry } from './request.ts';

export interface ExplainOptions {
  /** `null` when no model is set, as in the public demo. */
  model: ModelAdapter | null;
  snapshot: Snapshot;
  log: (entry: LogEntry) => void | Promise<void>;
}

export const EXPLAIN_ERRORS = {
  noModel: 'Explanations are off, because no model is set.',
  forbidden: 'Explanations are written only for the WhatIf page on this computer.',
  contentType: 'The request must be JSON.',
  notJson: 'The request is not valid JSON.',
  question: 'The question must be 1 to 500 characters.',
  query: 'The query is not valid.',
  busy: 'Another explanation is being written. Try again in a moment.',
} as const;

/** True while an explanation is being written. Only one is written at a time, apart from questions. */
let busy = false;

/** Checks the body. Returns the trimmed question and the parsed query, or the sentence for a 400. */
function checkBody(body: unknown, snapshot: Snapshot): { question: string; query: Query } | string {
  if (!isObject(body)) return EXPLAIN_ERRORS.question;
  const question = checkText(body.question);
  if (question === undefined) return EXPLAIN_ERRORS.question;
  const parsed = parseQuery(body.query, snapshot);
  if (!parsed.ok) return EXPLAIN_ERRORS.query;
  return { question, query: parsed.query };
}

/**
 * Handles `POST /api/explain` with web-standard objects only, so it runs in plain `node`.
 * Checks, in order: a model is set (404), the request is local (403), it is JSON (415),
 * the body is valid (400), and no other explanation is being written (429). Then runs the
 * calculator and writes the explanation. Only the question and the query are used.
 * A `none`, or a result that needed a second try, goes to `log`. A failing log never changes the answer.
 */
export async function handleExplain(request: Request, { model: maybeModel, snapshot, log }: ExplainOptions): Promise<Response> {
  const read = await readRequest(request, maybeModel, EXPLAIN_ERRORS);
  if (read instanceof Response) return read;
  const { model, body } = read;
  const input = checkBody(body, snapshot);
  if (typeof input === 'string') return refuse(400, input);
  if (busy) return refuse(429, EXPLAIN_ERRORS.busy);
  busy = true;
  try {
    const { result, attempts } = await explainAnswer({ ...input, snapshot, model });
    if (result.kind === 'none' || attempts.length > 1) {
      const entry: LogEntry = { kind: 'explanation', model: model.name, question: input.question, result: result.kind, attempts };
      await writeLog(log, entry);
    }
    return reply(200, { result, model: model.name });
  } finally {
    busy = false;
  }
}
