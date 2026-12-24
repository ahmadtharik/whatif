import type { ModelAdapter } from '../agent/model.ts';
import { readQuestion, type Attempt, type ReadInput, type ReadResult } from '../agent/read.ts';
import { parseQuery } from '../core/query.ts';
import type { Snapshot } from '../core/types.ts';

/** One line of the log: a question whose result was `failed`, or that needed a second try. */
export interface LogEntry {
  model: string;
  question: string;
  result: ReadResult['kind'];
  attempts: { reply: unknown; errors: string[] }[];
}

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

const MAX_TEXT = 500;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/** True while a question is being read. Only one is read at a time. */
let busy = false;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The trimmed text, or `undefined` when it is not a string of 1 to 500 characters after trimming. */
function checkText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length >= 1 && text.length <= MAX_TEXT ? text : undefined;
}

const reply = (status: number, body: object) => Response.json(body, { status });
const refuse = (status: number, error: string) => reply(status, { error });

/** True when the request comes from the WhatIf page on `localhost` or `127.0.0.1`. */
function isLocal(request: Request): boolean {
  const host = request.headers.get('host') ?? '';
  return LOCAL_HOST.test(host) && request.headers.get('origin') === `http://${host}`;
}

function isJson(request: Request): boolean {
  const type = request.headers.get('content-type') ?? '';
  return type.split(';')[0].trim().toLowerCase() === 'application/json';
}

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
export async function handleAsk(request: Request, { model, snapshot, log }: AskOptions): Promise<Response> {
  if (model === null) return refuse(404, ASK_ERRORS.noModel);
  if (!isLocal(request)) return refuse(403, ASK_ERRORS.forbidden);
  if (!isJson(request)) return refuse(415, ASK_ERRORS.contentType);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, ASK_ERRORS.notJson);
  }
  const input = checkBody(body, snapshot);
  if (typeof input === 'string') return refuse(400, input);
  if (busy) return refuse(429, ASK_ERRORS.busy);
  busy = true;
  try {
    const { result, attempts } = await readQuestion({ ...input, snapshot, model });
    if (result.kind === 'failed' || attempts.length > 1) {
      try {
        await log({ model: model.name, question: input.text, result: result.kind, attempts: toLog(attempts) });
      } catch {
        // The log is only for improving the prompt. The visitor still gets the answer.
      }
    }
    return reply(200, { result, model: model.name });
  } finally {
    busy = false;
  }
}
