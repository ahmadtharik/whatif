import { FAILED_SENTENCE, type Answer, type TypedRequest } from '@/panel/answer';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Turns a reply from `POST /api/ask` into what the panel shows. A query and a question back pass through.
 * `decline`, `failed`, any error status and anything unexpected become a plain message. An error status and
 * anything unexpected are marked as errors, so the visitor's text stays in the box.
 */
export function toAnswer(status: number, body: unknown): Answer {
  if (status !== 200) {
    const error = isObject(body) && typeof body.error === 'string' ? body.error : FAILED_SENTENCE;
    return { kind: 'message', text: error, error: true };
  }
  const result = isObject(body) && isObject(body.result) ? body.result : {};
  if (result.kind === 'query') return { kind: 'query', input: result.input };
  if (result.kind === 'ask' && typeof result.text === 'string') return { kind: 'ask', text: result.text };
  if ((result.kind === 'decline' || result.kind === 'failed') && typeof result.text === 'string') {
    return { kind: 'message', text: result.text };
  }
  return { kind: 'message', text: FAILED_SENTENCE, error: true };
}

/**
 * Posts a typed question, with the earlier answer and question back it follows, if any.
 * Throws only when the request itself fails, such as when the server is not reachable.
 */
export async function askTyped({ text, earlier, pending }: TypedRequest): Promise<Answer> {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, earlier, pending }),
  });
  const body: unknown = await response.json().catch(() => null);
  return toAnswer(response.status, body);
}
