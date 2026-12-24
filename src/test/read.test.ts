import { describe, expect, it } from 'vitest';
import { createFakeModel, type ModelAdapter, type ModelRequest } from '@/agent/model';
import { draftSchema, SYSTEM_PROMPT } from '@/agent/prompt';
import { readQuestion, SENTENCES } from '@/agent/read';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { sam } from '@/snapshot/sam';

const draft = { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'bars' } };
const good = { reply: 'query', query: draft };
const bad = { reply: 'query', query: { changes: [], years: 31, chart: { type: 'bars' } } };

/** A model that records every request and answers from a list, one reply per call. */
function spy(...replies: unknown[]): ModelAdapter & { seen: ModelRequest[] } {
  const seen: ModelRequest[] = [];
  return {
    name: 'spy',
    seen,
    async complete(request) {
      seen.push(request);
      if (replies.length === 0) throw new Error('No more replies');
      return replies.shift();
    },
  };
}

const read = (model: ModelAdapter, extra: Partial<Parameters<typeof readQuestion>[0]> = {}) =>
  readQuestion({ text: 'add 500', snapshot: sam, model, ...extra });

const earlierQuery = (): Query => {
  const parsed = parseQuery({ changes: [{ kind: 'expenses', amount: { by: -200 }, from: 6 }], chart: { type: 'lines', metric: 'total' } }, sam);
  if (!parsed.ok) throw new Error('bad test query');
  return parsed.query;
};

describe('readQuestion: results', () => {
  it('returns a query, ready for parseQuery, after one try', async () => {
    const model = spy(good);
    const { result, attempts } = await read(model);
    expect(result).toEqual({
      kind: 'query',
      input: {
        changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }],
        assumptions: {},
        chart: { type: 'bars' },
      },
    });
    expect(attempts).toEqual([{ reply: good, errors: [] }]);
    expect(model.seen[0].system).toBe(SYSTEM_PROMPT);
    expect(model.seen[0].schema).toBe(draftSchema);
    expect(JSON.parse(model.seen[0].prompt)).toEqual({ startMonth: '2027-01', question: 'add 500' });
  });

  it('returns the model question when it is allowed', async () => {
    const { result } = await read(spy({ reply: 'ask', ask: 'Which account, for the 500?' }));
    expect(result).toEqual({ kind: 'ask', text: 'Which account, for the 500?' });
  });

  it.each(['advice', 'not-money', 'not-supported'] as const)('returns the %s sentence for a decline', async (reason) => {
    const { result } = await read(spy({ reply: 'decline', decline: reason }));
    expect(result).toEqual({ kind: 'decline', reason, text: SENTENCES[reason] });
  });

  it('fails at once, without a second try, when the model throws', async () => {
    const model = spy();
    const { result, attempts } = await read(model);
    expect(result).toEqual({ kind: 'failed', text: SENTENCES.failed });
    expect(attempts).toEqual([{ reply: undefined, errors: [{ path: '', message: 'No more replies' }] }]);
    expect(model.seen).toHaveLength(1);
  });

  it('fails, and never throws, when the model throws something that is not an Error', async () => {
    const model: ModelAdapter = { name: 'odd', complete: () => Promise.reject('timed out') };
    const { result, attempts } = await read(model);
    expect(result.kind).toBe('failed');
    expect(attempts[0].errors[0].message).toBe('timed out');
  });
});

describe('readQuestion: second try', () => {
  it('sends the errors from the first try, and uses the second reply', async () => {
    const model = spy(bad, good);
    const { result, attempts } = await read(model);
    expect(result.kind).toBe('query');
    expect(attempts).toHaveLength(2);
    expect(attempts[0].errors[0].path).toBe('assumptions.months');
    expect(JSON.parse(model.seen[1].prompt).errors).toEqual(attempts[0].errors);
    expect(JSON.parse(model.seen[0].prompt).errors).toBeUndefined();
  });

  it.each([
    ['not an object', 'just text'],
    ['an unknown reply', { reply: 'maybe' }],
    ['an unknown field', { reply: 'ask', ask: 'Which?', note: 'x' }],
    ['an empty question', { reply: 'ask', ask: '  ' }],
    ['an unknown decline', { reply: 'decline', decline: 'rude' }],
    ['a draft that does not convert', { reply: 'query', query: { changes: 'none', chart: { type: 'bars' } } }],
    ['a query parseQuery rejects', bad],
  ])('gets a second try for %s, and fails after two, never a third', async (_, reply) => {
    const model = spy(reply, reply, good);
    const { result, attempts } = await read(model);
    expect(result).toEqual({ kind: 'failed', text: SENTENCES.failed });
    expect(attempts).toHaveLength(2);
    expect(model.seen).toHaveLength(2);
    expect(attempts.every((attempt) => attempt.errors.length > 0)).toBe(true);
  });

  it('fails when the model throws on the second try', async () => {
    const { result, attempts } = await read(spy(bad));
    expect(result.kind).toBe('failed');
    expect(attempts).toHaveLength(2);
    expect(attempts[1].errors[0].message).toBe('No more replies');
  });
});

describe('readQuestion: a question back', () => {
  const ask = (text: string, extra: Partial<Parameters<typeof readQuestion>[0]> = {}) =>
    read(spy({ reply: 'ask', ask: text }), { text: 'a car', ...extra }).then(({ result }) => result as { kind: string; text: string });

  it('is replaced when it is over 200 characters', async () => {
    expect(await ask('A'.repeat(199) + '?')).toEqual({ kind: 'ask', text: 'A'.repeat(199) + '?' });
    expect(await ask('A'.repeat(200) + '?')).toEqual({ kind: 'ask', text: SENTENCES.ask });
  });

  it('is replaced when it has a number the visitor did not type', async () => {
    expect((await ask('Is it $20,000?')).text).toBe(SENTENCES.ask);
    expect((await ask('Is it 20000 or 2000?', { text: 'a car for $20,000' })).text).toBe(SENTENCES.ask);
  });

  it('keeps a number from the typed text, the earlier question or the pending exchange', async () => {
    expect((await ask('Is it $15,000?', { text: 'a car for 15000' })).text).toBe('Is it $15,000?');
    expect((await ask('Still $1,200?', { earlier: { question: 'Spend 1200 less', query: earlierQuery() } })).text).toBe(
      'Still $1,200?',
    );
    expect((await ask('Is it 20000?', { pending: { question: 'a car for $20,000', ask: 'New?' } })).text).toBe('Is it 20000?');
    expect((await ask('In 2 years?', { pending: { question: 'a car', ask: 'Now or in 2 years?' } })).text).toBe('In 2 years?');
  });
});

describe('readQuestion: what the model receives', () => {
  it('sends the earlier question as a draft, and the pending exchange', async () => {
    const model = spy({ reply: 'decline', decline: 'advice' });
    await read(model, {
      text: '$300',
      earlier: { question: 'Spend $200 less from June', query: earlierQuery() },
      pending: { question: 'What if I save more?', ask: 'How much more?' },
    });
    expect(model.seen[0].prompt).toBe(
      JSON.stringify({
        startMonth: '2027-01',
        earlier: {
          question: 'Spend $200 less from June',
          draft: { changes: [{ kind: 'expenses', amount: { by: -200 }, from: '2027-07' }], chart: { type: 'lines', metric: 'total' } },
        },
        pending: { question: 'What if I save more?', ask: 'How much more?' },
        question: '$300',
      }),
    );
  });

  it('never holds an amount from the snapshot, even in errors', async () => {
    const amounts: number[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === 'number') amounts.push(value);
      else if (typeof value === 'object' && value !== null) Object.values(value).forEach(collect);
    };
    collect(sam);
    expect(amounts.length).toBeGreaterThan(8);

    // Cutting expenses by 6000 takes them below 0, and parseQuery names the amount it would be.
    const belowZero = { reply: 'query', query: { changes: [{ kind: 'expenses', amount: { by: -6000 } }], chart: { type: 'bars' } } };
    const model = spy(belowZero, { reply: 'ask', ask: 'Which?' });
    await read(model, {
      text: 'Spend 6000 less',
      earlier: { question: 'Spend $200 less', query: earlierQuery() },
      pending: { question: 'Save more', ask: 'How much?' },
    });
    expect(model.seen).toHaveLength(2);
    expect(JSON.parse(model.seen[1].prompt).errors).toHaveLength(1);
    for (const request of model.seen) {
      const sent = JSON.stringify(request);
      const numbers = (sent.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((found) => Math.abs(Number(found.replaceAll(',', ''))));
      for (const amount of amounts) expect(numbers, `${amount}`).not.toContain(amount);
      expect(numbers).not.toContain(1000);
    }
  });

  it('reads its replies from the fake model by question', async () => {
    const model = createFakeModel({ x: (prompt: Record<string, unknown>) => (prompt.errors ? good : bad) });
    const { result, attempts } = await readQuestion({ text: 'x', snapshot: sam, model });
    expect(result.kind).toBe('query');
    expect(attempts).toHaveLength(2);
  });
});
