import type { ExplainResult } from '../agent/explain.ts';
import type { ReadResult } from '../agent/read.ts';

/** One line of the log: a question or an explanation whose result failed, or that needed a second try. */
export interface LogEntry {
  kind: 'question' | 'explanation';
  model: string;
  question: string;
  result: ReadResult['kind'] | ExplainResult['kind'];
  attempts: { reply: unknown; errors: string[] }[];
}

/** The sentences for the checks every route shares. */
export interface RequestErrors {
  noModel: string;
  forbidden: string;
  contentType: string;
  notJson: string;
}

const MAX_TEXT = 500;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The trimmed text, or `undefined` when it is not a string of 1 to 500 characters after trimming. */
export function checkText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length >= 1 && text.length <= MAX_TEXT ? text : undefined;
}

export const reply = (status: number, body: object) => Response.json(body, { status });
export const refuse = (status: number, error: string) => reply(status, { error });

/** True when the request comes from the WhatIf page on `localhost` or `127.0.0.1`. */
function isLocal(request: Request): boolean {
  const host = request.headers.get('host') ?? '';
  return LOCAL_HOST.test(host) && request.headers.get('origin') === `http://${host}`;
}

function isJson(request: Request): boolean {
  const type = request.headers.get('content-type') ?? '';
  return type.split(';')[0].trim().toLowerCase() === 'application/json';
}

/**
 * The checks every route runs first, in order: a model is set (404), the request is local (403),
 * it is JSON (415), and the body parses (400). Returns the refusal, or the model and the parsed body.
 */
export async function readRequest<Model>(
  request: Request,
  model: Model | null,
  errors: RequestErrors,
): Promise<Response | { model: Model; body: unknown }> {
  if (model === null) return refuse(404, errors.noModel);
  if (!isLocal(request)) return refuse(403, errors.forbidden);
  if (!isJson(request)) return refuse(415, errors.contentType);
  try {
    return { model, body: await request.json() };
  } catch {
    return refuse(400, errors.notJson);
  }
}

/** Sends the entry to `log`. The log is only for improving the prompt, so a failing log is ignored. */
export async function writeLog(log: (entry: LogEntry) => void | Promise<void>, entry: LogEntry): Promise<void> {
  try {
    await log(entry);
  } catch {
    // The visitor still gets the answer.
  }
}
