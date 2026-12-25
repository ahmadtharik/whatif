import type { Explanation } from '@/panel/answer';
import type { Query } from '@/core/types';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Turns a reply from `POST /api/explain` into an explanation. Any other status or anything unexpected is none. */
export function toExplanation(status: number, body: unknown): Explanation {
  const result = status === 200 && isObject(body) && isObject(body.result) ? body.result : {};
  if (result.kind === 'text' && typeof result.text === 'string' && typeof result.template === 'string') {
    return { kind: 'text', text: result.text, template: result.template };
  }
  return { kind: 'none' };
}

/** Posts the question and checked query for an explanation. A failed request is none. Never throws. */
export async function explainTyped({ question, query }: { question: string; query: Query }): Promise<Explanation> {
  try {
    const response = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, query }),
    });
    const body: unknown = await response.json().catch(() => null);
    return toExplanation(response.status, body);
  } catch {
    return { kind: 'none' };
  }
}
