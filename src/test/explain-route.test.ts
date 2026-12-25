import { describe, expect, it } from 'vitest';
import type { ModelAdapter } from '@/agent/model';
import { handleAsk } from '@/server/ask';
import { EXPLAIN_ERRORS, handleExplain } from '@/server/explain';
import type { LogEntry } from '@/server/request';
import { sam } from '@/snapshot/sam';

const query = { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'bars' } };
const ok = { question: 'Add 500?', query };
const good = { text: 'It fills in {tfsaFull}.' };
const bad = { text: '$99' };

/** A model that answers from a list, one reply per call, after a short wait. Throws when the list is empty. */
function model(...replies: unknown[]): ModelAdapter & { prompts: Record<string, unknown>[] } {
  const prompts: Record<string, unknown>[] = [];
  return {
    name: 'Test model',
    prompts,
    async complete({ prompt }) {
      prompts.push(JSON.parse(prompt));
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (replies.length === 0) throw new Error('down');
      return replies.shift();
    },
  };
}

const HEADERS = { host: 'localhost:4173', origin: 'http://localhost:4173', 'content-type': 'application/json' };

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:4173${path}`, {
    method: 'POST',
    headers: { ...HEADERS, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function explain(
  body: unknown,
  { headers = {}, use = model(good), log = () => {} }: {
    headers?: Record<string, string>;
    use?: ModelAdapter | null;
    log?: (entry: LogEntry) => void | Promise<void>;
  } = {},
) {
  return handleExplain(post('/api/explain', body, headers), { model: use, snapshot: sam, log });
}

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

describe('handleExplain: checks', () => {
  it('answers 404 with no model, before any other check', async () => {
    await expectError(await explain('{', { use: null, headers: { host: 'evil.com', 'content-type': 'text/plain' } }), 404, EXPLAIN_ERRORS.noModel);
  });

  it.each([
    ['another host', { host: 'evil.com' }],
    ['another origin', { origin: 'http://evil.com' }],
    ['a missing origin', { origin: '' }],
  ])('answers 403 for %s, before the content type', async (_, headers) => {
    await expectError(await explain('{', { headers: { ...headers, 'content-type': 'text/plain' } }), 403, EXPLAIN_ERRORS.forbidden);
  });

  it('answers 415 for another content type, before reading the body', async () => {
    await expectError(await explain('{', { headers: { 'content-type': 'text/plain' } }), 415, EXPLAIN_ERRORS.contentType);
  });

  it.each([
    ['a body that is not JSON', '{', EXPLAIN_ERRORS.notJson],
    ['a body that is not an object', [], EXPLAIN_ERRORS.question],
    ['no question', { query }, EXPLAIN_ERRORS.question],
    ['only spaces', { ...ok, question: '  ' }, EXPLAIN_ERRORS.question],
    ['501 characters', { ...ok, question: 'a'.repeat(501) }, EXPLAIN_ERRORS.question],
    ['no query', { question: 'a' }, EXPLAIN_ERRORS.query],
    ['a query that fails parseQuery', { ...ok, query: { changes: [] } }, EXPLAIN_ERRORS.query],
  ])('answers 400 for %s', async (_, body, error) => {
    const use = model(good);
    await expectError(await explain(body, { use }), 400, error);
    expect(use.prompts).toEqual([]);
  });

  it('sends the trimmed question, and ignores results sent by the page', async () => {
    const use = model(good);
    const response = await explain({ question: ' Add 500? ', query, result: { kind: 'text', text: 'forged' } }, { use });
    expect(response.status).toBe(200);
    expect(use.prompts[0].question).toBe('Add 500?');
    expect((await response.json()).result.text).toBe('It fills in November 2028.');
  });
});

describe('handleExplain: one explanation at a time', () => {
  it('answers 429 while another explanation is being written, and writes again after', async () => {
    const [first, second] = await Promise.all([explain(ok), explain(ok)]);
    expect(first.status).toBe(200);
    await expectError(second, 429, EXPLAIN_ERRORS.busy);
    expect((await explain(ok)).status).toBe(200);
  });

  it('checks the body before saying it is busy', async () => {
    const [, second] = await Promise.all([explain(ok), explain({ ...ok, question: '' })]);
    expect(second.status).toBe(400);
  });

  it('is free again after a refused reply, a model that throws, and a log that throws', async () => {
    expect((await explain(ok, { use: model(bad, bad) })).status).toBe(200);
    expect((await explain(ok, { use: model() })).status).toBe(200);
    const throws = () => {
      throw new Error('disk full');
    };
    expect((await explain(ok, { use: model(), log: throws })).status).toBe(200);
    expect((await explain(ok)).status).toBe(200);
  });

  it('never waits for a question, and a question never waits for it', async () => {
    const slow: ModelAdapter = {
      name: 'Slow model',
      complete: () => new Promise((resolve) => setTimeout(() => resolve({ reply: 'decline', decline: 'advice' }), 30)),
    };
    const ask = (text: string) => handleAsk(post('/api/ask', { text }), { model: slow, snapshot: sam, log: () => {} });
    const [asked, explained] = await Promise.all([ask('a'), explain(ok)]);
    expect([asked.status, explained.status]).toEqual([200, 200]);
    const [explained2, asked2] = await Promise.all([explain(ok), ask('b')]);
    expect([explained2.status, asked2.status]).toEqual([200, 200]);
  });
});

describe('handleExplain: answer and log', () => {
  it('returns the result and the model name, and logs nothing after one good try', async () => {
    const logs: LogEntry[] = [];
    const response = await explain(ok, { log: (entry) => void logs.push(entry) });
    expect(await response.json()).toEqual({
      result: { kind: 'text', text: 'It fills in November 2028.', template: 'It fills in {tfsaFull}.' },
      model: 'Test model',
    });
    expect(logs).toEqual([]);
  });

  it('logs an explanation that needed a second try', async () => {
    const logs: LogEntry[] = [];
    const response = await explain(ok, { use: model(bad, good), log: (entry) => void logs.push(entry) });
    expect((await response.json()).result.kind).toBe('text');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: 'explanation', model: 'Test model', question: 'Add 500?', result: 'text' });
    expect(logs[0].attempts).toHaveLength(2);
    expect(logs[0].attempts[0].reply).toEqual(bad);
    expect(logs[0].attempts[0].errors.length).toBeGreaterThan(0);
    expect(logs[0].attempts[1]).toEqual({ reply: good, errors: [] });
  });

  it('logs a none with its errors', async () => {
    const logs: LogEntry[] = [];
    const response = await explain(ok, { use: model(), log: (entry) => void logs.push(entry) });
    expect(await response.json()).toEqual({ result: { kind: 'none' }, model: 'Test model' });
    expect(logs).toEqual([{ kind: 'explanation', model: 'Test model', question: 'Add 500?', result: 'none', attempts: [{ reply: undefined, errors: ['down'] }] }]);
  });

  it('gives the same answer when the log fails', async () => {
    const response = await explain(ok, { use: model(), log: () => Promise.reject(new Error('disk full')) });
    expect(await response.json()).toEqual({ result: { kind: 'none' }, model: 'Test model' });
  });
});
