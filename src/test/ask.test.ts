import { describe, expect, it } from 'vitest';
import type { ModelAdapter } from '@/agent/model';
import { SENTENCES } from '@/agent/read';
import { ASK_ERRORS, handleAsk, type LogEntry } from '@/server/ask';
import { sam } from '@/snapshot/sam';

const decline = { reply: 'decline', decline: 'advice' };
const good = { reply: 'query', query: { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'bars' } } };
const bad = { reply: 'query', query: { changes: [], years: 31, chart: { type: 'bars' } } };
const earlierQuery = { changes: [], chart: { type: 'bars' } };

/** A model that answers from a list, one reply per call, after a short wait. Records every prompt. */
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

function ask(
  body: unknown,
  { headers = {}, use = model(decline), log = () => {} }: {
    headers?: Record<string, string>;
    use?: ModelAdapter | null;
    log?: (entry: LogEntry) => void | Promise<void>;
  } = {},
) {
  const request = new Request('http://localhost:4173/api/ask', {
    method: 'POST',
    headers: { ...HEADERS, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return handleAsk(request, { model: use, snapshot: sam, log });
}

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

describe('handleAsk: checks', () => {
  it('answers 404 with no model, before any other check', async () => {
    await expectError(await ask('{', { use: null, headers: { host: 'evil.com', 'content-type': 'text/plain' } }), 404, ASK_ERRORS.noModel);
  });

  it.each([
    ['another host', { host: 'evil.com' }],
    ['a host that only starts with localhost', { host: 'localhost.evil.com', origin: 'http://localhost.evil.com' }],
    ['another origin', { origin: 'http://evil.com' }],
    ['an https origin', { origin: 'https://localhost:4173' }],
    ['an origin with another port', { origin: 'http://localhost:3000' }],
    ['a missing origin', { origin: '' }],
    ['a host that only ends in localhost', { host: 'evil.localhost:4173', origin: 'http://evil.localhost:4173' }],
    ['a port longer than 5 digits', { host: 'localhost:123456', origin: 'http://localhost:123456' }],
    ['a host with other characters in place of the dots', { host: '127a0a0a1', origin: 'http://127a0a0a1' }],
    ['a colon with no port', { host: 'localhost:', origin: 'http://localhost:' }],
  ])('answers 403 for %s, before the content type', async (_, headers) => {
    await expectError(await ask('{', { headers: { ...headers, 'content-type': 'text/plain' } }), 403, ASK_ERRORS.forbidden);
  });

  it('accepts 127.0.0.1 without a port, and JSON with a charset', async () => {
    const response = await ask({ text: 'a' }, {
      headers: { host: '127.0.0.1', origin: 'http://127.0.0.1', 'content-type': 'application/json; charset=utf-8' },
    });
    expect(response.status).toBe(200);
  });

  it('accepts a 5-digit port', async () => {
    const response = await ask({ text: 'a' }, { headers: { host: 'localhost:54321', origin: 'http://localhost:54321' } });
    expect(response.status).toBe(200);
  });

  it.each([
    ['in upper case', 'Application/JSON'],
    ['with spaces around the type', ' application/json ; charset=utf-8'],
  ])('accepts JSON %s', async (_, type) => {
    const response = await ask({ text: 'a' }, { headers: { 'content-type': type } });
    expect(response.status).toBe(200);
  });

  it('answers 415 for another content type, before reading the body', async () => {
    await expectError(await ask('{', { headers: { 'content-type': 'text/plain' } }), 415, ASK_ERRORS.contentType);
  });

  it.each([
    ['a body that is not JSON', '{', ASK_ERRORS.notJson],
    ['a body that is not an object', [], ASK_ERRORS.text],
    ['no text', {}, ASK_ERRORS.text],
    ['text that is not a string', { text: 5 }, ASK_ERRORS.text],
    ['only spaces', { text: '   ' }, ASK_ERRORS.text],
    ['501 characters', { text: 'a'.repeat(501) }, ASK_ERRORS.text],
    ['an earlier that is not an object', { text: 'a', earlier: 'b' }, ASK_ERRORS.earlier],
    ['an earlier with an empty question', { text: 'a', earlier: { question: ' ', query: earlierQuery } }, ASK_ERRORS.earlier],
    ['an earlier with a long question', { text: 'a', earlier: { question: 'b'.repeat(501), query: earlierQuery } }, ASK_ERRORS.earlier],
    ['an earlier query that fails parseQuery', { text: 'a', earlier: { question: 'b', query: {} } }, ASK_ERRORS.earlier],
    ['a pending that is not an object', { text: 'a', pending: 'b' }, ASK_ERRORS.pending],
    ['a pending with no ask', { text: 'a', pending: { question: 'b' } }, ASK_ERRORS.pending],
    ['a pending with an empty question', { text: 'a', pending: { question: '', ask: 'Which account?' } }, ASK_ERRORS.pending],
  ])('answers 400 for %s', async (_, body, error) => {
    const use = model(decline);
    await expectError(await ask(body, { use }), 400, error);
    expect(use.prompts).toEqual([]);
  });

  it('accepts 500 characters, and sends the trimmed text', async () => {
    const use = model(decline);
    expect((await ask({ text: ` ${'a'.repeat(500)} ` }, { use })).status).toBe(200);
    expect(use.prompts[0].question).toBe('a'.repeat(500));
  });

  it('sends a valid earlier and pending to the model', async () => {
    const use = model(decline);
    const body = { text: 'and at 4%?', earlier: { question: 'b', query: earlierQuery }, pending: { question: 'c', ask: 'Which account?' } };
    expect((await ask(body, { use })).status).toBe(200);
    expect(use.prompts[0]).toMatchObject({ earlier: { question: 'b' }, pending: { question: 'c', ask: 'Which account?' } });
  });
});

describe('handleAsk: one question at a time', () => {
  it('answers 429 while another question is being read, and reads again after', async () => {
    const [first, second] = await Promise.all([ask({ text: 'a' }), ask({ text: 'b' })]);
    expect(first.status).toBe(200);
    await expectError(second, 429, ASK_ERRORS.busy);
    expect((await ask({ text: 'c' })).status).toBe(200);
  });

  it('checks the body before saying it is busy', async () => {
    const [, second] = await Promise.all([ask({ text: 'a' }), ask({ text: '' })]);
    expect(second.status).toBe(400);
  });

  it('is free again after the model throws', async () => {
    expect((await ask({ text: 'a' }, { use: model() })).status).toBe(200);
    expect((await ask({ text: 'b' })).status).toBe(200);
  });

  it('is free again after the log throws or rejects', async () => {
    const throws = () => {
      throw new Error('disk full');
    };
    expect((await ask({ text: 'a' }, { use: model(), log: throws })).status).toBe(200);
    expect((await ask({ text: 'a' }, { use: model(), log: () => Promise.reject(new Error('disk full')) })).status).toBe(200);
    expect((await ask({ text: 'b' })).status).toBe(200);
  });
});

describe('handleAsk: answer and log', () => {
  it('returns the result and the model name, and logs nothing after one good try', async () => {
    const logs: LogEntry[] = [];
    const response = await ask({ text: 'a' }, { log: (entry) => void logs.push(entry) });
    expect(await response.json()).toEqual({ result: { kind: 'decline', reason: 'advice', text: SENTENCES.advice }, model: 'Test model' });
    expect(logs).toEqual([]);
  });

  it('logs a question that needed a second try', async () => {
    const logs: LogEntry[] = [];
    const response = await ask({ text: ' add 500 ' }, { use: model(bad, good), log: (entry) => void logs.push(entry) });
    expect((await response.json()).result.kind).toBe('query');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: 'question', model: 'Test model', question: 'add 500', result: 'query' });
    expect(logs[0].attempts).toHaveLength(2);
    expect(logs[0].attempts[0].reply).toEqual(bad);
    expect(logs[0].attempts[0].errors.length).toBeGreaterThan(0);
    expect(logs[0].attempts[1]).toEqual({ reply: good, errors: [] });
  });

  it('logs a failed question with its error sentences', async () => {
    const logs: LogEntry[] = [];
    const response = await ask({ text: 'a' }, { use: model(), log: (entry) => void logs.push(entry) });
    expect(await response.json()).toEqual({ result: { kind: 'failed', text: SENTENCES.failed }, model: 'Test model' });
    expect(logs).toEqual([{ kind: 'question', model: 'Test model', question: 'a', result: 'failed', attempts: [{ reply: undefined, errors: ['down'] }] }]);
  });

  it('gives the same answer when the log fails', async () => {
    const response = await ask({ text: 'a' }, { use: model(), log: () => Promise.reject(new Error('disk full')) });
    expect(await response.json()).toEqual({ result: { kind: 'failed', text: SENTENCES.failed }, model: 'Test model' });
  });
});
