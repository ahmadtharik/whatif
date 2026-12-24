import { expect, it } from 'vitest';
import { createFakeModel } from '@/agent/model';

const request = (question: string, extra: Record<string, unknown> = {}) => ({
  system: 'system',
  prompt: JSON.stringify({ question, ...extra }),
  schema: {},
});

it('replays a recorded reply by the prompt question and fails on anything else', async () => {
  const model = createFakeModel({ hello: { reply: 'ask', ask: 'Which account?' } });
  expect(model.name).toBe('Fake model');
  await expect(model.complete(request('hello'))).resolves.toEqual({ reply: 'ask', ask: 'Which account?' });
  await expect(model.complete(request('something new'))).rejects.toThrow('No recorded reply');
});

it('calls a recorded function with the parsed prompt', async () => {
  const model = createFakeModel({ x: (prompt: Record<string, unknown>) => (prompt.errors ? 'second' : 'first') });
  await expect(model.complete(request('x'))).resolves.toBe('first');
  await expect(model.complete(request('x', { errors: [] }))).resolves.toBe('second');
});

it('returns a copy, so a caller cannot change the recording', async () => {
  const model = createFakeModel({ x: { reply: 'ask', ask: 'Which?' } });
  const first = (await model.complete(request('x'))) as Record<string, unknown>;
  first.ask = 'changed';
  await expect(model.complete(request('x'))).resolves.toEqual({ reply: 'ask', ask: 'Which?' });
});
