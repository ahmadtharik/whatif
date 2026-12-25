import type { ModelAdapter } from '../agent/model.ts';
import { readQuestion, type Attempt, type ReadInput } from '../agent/read.ts';
import { parseQuery } from '../core/query.ts';
import type { Snapshot } from '../core/types.ts';
import { checkText, isObject, readRequest, refuse, reply, writeLog, type LogEntry } from './request.ts';

export type { LogEntry } from './request.ts';

export interface AskOptions {
  /** `null` when no model is set, as in the public demo. */
  model: ModelAdapter | null;
  snapshot: Snapshot;
  log: (entry: LogEntry) => void | Promise<void>;
}

export const ASK_ERRORS = {
  noModel: 'Typed questions are off, because no model is set.',
  forbidden: 'Typed questions are accepted only from the WhatIf page on this computer.',
  contentType: 'The request must be JSON.',
  notJson: 'The request is not valid JSON.',
  text: 'The question must be 1 to 500 characters.',
  earlier: 'The earlier question or its query is not valid.',
  pending: 'The question being answered is not valid.',
  busy: 'Another question is being read. Try again in a moment.',
} as const;

/** True while a question is being read. Only one is read at a time, apart from explanations. */
let busy = false;

/** Checks the body. Returns what `readQuestion` needs, or the sentence for a 400. */
function checkBody(body: unknown, snapshot: Snapshot): Omit<ReadInput, 'snapshot' | 'model'> | string {
  if (!isObject(body)) return ASK_ERRORS.text;
  const text = checkText(body.text);
  if (text === undefined) return ASK_ERRORS.text;
  const input: Omit<ReadInput, 'snapshot' | 'model'> = { text };
  if (body.earlier !== undefined) {
    if (!isObject(body.earlier)) return ASK_ERRORS.earlier;
    const question = checkText(body.earlier.question);
    const parsed = parseQuery(body.earlier.query, snapshot);
    if (question === undefined || !parsed.ok) return ASK_ERRORS.earlier;
    input.earlier = { question, query: parsed.query };
  }
  if (body.pending !== undefined) {
    if (!isObject(body.pending)) return ASK_ERRORS.pending;
    const question = checkText(body.pending.question);
    const ask = checkText(body.pending.ask);
    if (question === undefined || ask === undefined) return ASK_ERRORS.pending;
    input.pending = { question, ask };
  }
  return input;
}

const toLog = (attempts: Attempt[]): LogEntry['attempts'] =>
  attempts.map(({ reply, errors }) => ({
    reply,
    errors: errors.map(({ path, message }) => (path ? `${path}: ${message}` : message)),
  }));

/**
 * Handles `POST /api/ask` with web-standard objects only, so it runs in plain `node`.
 * Checks, in order: a model is set (404), the request is local (403), it is JSON (415),
 * the body is valid (400), and no other question is being read (429). Then reads the question.
 * A failed result, or one that needed a second try, goes to `log`. A failing log never changes the answer.
 */
export async function handleAsk(request: Request, { model: maybeModel, snapshot, log }: AskOptions): Promise<Response> {
  const read = await readRequest(request, maybeModel, ASK_ERRORS);
  if (read instanceof Response) return read;
  const { model, body } = read;
  const input = checkBody(body, snapshot);
  if (typeof input === 'string') return refuse(400, input);
  if (busy) return refuse(429, ASK_ERRORS.busy);
  busy = true;
  try {
    const { result, attempts } = await readQuestion({ ...input, snapshot, model });
    if (result.kind === 'failed' || attempts.length > 1) {
      const entry: LogEntry = { kind: 'question', model: model.name, question: input.text, result: result.kind, attempts: toLog(attempts) };
      await writeLog(log, entry);
    }
    return reply(200, { result, model: model.name });
  } finally {
    busy = false;
  }
}
