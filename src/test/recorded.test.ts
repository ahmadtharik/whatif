import { describe, expect, it } from 'vitest';
import { createFakeModel } from '@/agent/model';
import { readQuestion, SENTENCES, type ReadInput } from '@/agent/read';
import { explainAnswer } from '@/agent/explain';
import { recordedExplanations, recordedReplies } from '@/agent/recorded';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { sam } from '@/snapshot/sam';

const model = createFakeModel(recordedReplies);
const read = async (text: string, extra: Partial<ReadInput> = {}) =>
  (await readQuestion({ text, snapshot: sam, model, ...extra })).result;

function checked(input: unknown): Query {
  const parsed = parseQuery(input, sam);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.query;
}

async function query(text: string, extra: Partial<ReadInput> = {}): Promise<Query> {
  const result = await read(text, extra);
  if (result.kind !== 'query') throw new Error(`Expected a query, got ${JSON.stringify(result)}`);
  return checked(result.input);
}

const tfsa = 'What if I put an extra $500 a month into my TFSA?';

describe('recorded replies', () => {
  it('read the TFSA question', async () => {
    const { changes } = await query(tfsa);
    expect(changes).toEqual([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }]);
  });

  it('turn $6,000 a year in 2 years into $500 a month from month 24', async () => {
    const { changes } = await query('What if I save $6,000 a year in my RRSP starting in 2 years?');
    expect(changes).toEqual([{ kind: 'extraContribution', account: 'RRSP', monthlyAmount: 500, from: 24 }]);
  });

  it('give a question back, and the three declines', async () => {
    expect(await read('What if I buy a car?')).toEqual({ kind: 'ask', text: 'How much would the car cost, and when would you buy it?' });
    expect(await read('Should I buy Tesla stock?')).toMatchObject({ kind: 'decline', reason: 'advice' });
    expect(await read('Write me a poem about cats')).toMatchObject({ kind: 'decline', reason: 'not-money' });
    expect(await read('How much tax would I save with an RRSP?')).toMatchObject({ kind: 'decline', reason: 'not-supported' });
  });

  it('fail on a question with nothing recorded', async () => {
    expect(await read('Gibberish please')).toEqual({ kind: 'failed', text: SENTENCES.failed });
  });

  it('"And at 4%?" keeps the earlier changes and sets the return', async () => {
    const earlier = { question: tfsa, query: await query(tfsa) };
    const next = await query('And at 4%?', { earlier });
    expect(next.changes).toEqual(earlier.query.changes);
    expect(next.chart).toEqual(earlier.query.chart);
    expect(next.assumptions.annualReturn).toBe(0.04);
  });

  it('"And at 4%?" with no earlier answer has no changes', async () => {
    const next = await query('And at 4%?');
    expect(next.changes).toEqual([]);
    expect(next.assumptions.annualReturn).toBe(0.04);
  });

  it('"no, $300" sets every monthly amount to 300', async () => {
    const earlier = { question: tfsa, query: await query(tfsa) };
    const next = await query('no, $300', { earlier });
    expect(next.changes).toEqual([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 300, from: 1 }]);
  });

  it('"$15,000, next January" is a cost in 2028-01 with the cash chart when answering, and a question otherwise', async () => {
    const pending = { question: 'What if I buy a car?', ask: 'How much would the car cost, and when would you buy it?' };
    const next = await query('$15,000, next January', { pending });
    expect(next.changes).toEqual([{ kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 }]);
    expect(next.chart).toEqual({ type: 'lines', metric: 'cash' });
    expect(await read('$15,000, next January')).toEqual({ kind: 'ask', text: 'What would the $15,000 be for?' });
  });

  it('"no, $300" with no earlier answer asks what should be $300', async () => {
    expect(await read('no, $300')).toEqual({ kind: 'ask', text: 'What should be $300?' });
  });
});

describe('recorded explanations', () => {
  const explainModel = createFakeModel(recordedReplies, recordedExplanations);
  const tfsaChange = { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 };
  const explain = (question: string, input: object) =>
    explainAnswer({ question, query: checked({ chart: { type: 'bars' }, ...input }), snapshot: sam, model: explainModel });

  it.each([
    [tfsa, { changes: [tfsaChange] }],
    ['And at 4%?', { changes: [tfsaChange], assumptions: { annualReturn: 0.04 } }],
    ['What if I buy a $15,000 car next January?', { changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' }] }],
  ])('pass the check for %j on the first try', async (question, input) => {
    const { result, attempts } = await explain(question, input);
    expect(attempts).toHaveLength(1);
    expect(attempts[0].errors).toEqual([]);
    expect(result.kind).toBe('text');
    if (result.kind === 'text') expect(result.text).not.toMatch(/[{}]/);
  });

  it('fill in the TFSA explanation from the calculator', async () => {
    const { result } = await explain(tfsa, { changes: [tfsaChange] });
    expect(result).toMatchObject({
      kind: 'text',
      text: 'The extra $500 a month is paid from cash and grows at 6% a year in the TFSA. Its room runs out in November 2028 instead of December 2031.',
    });
  });

  it('refuse the rent explanation twice, so its result is none', async () => {
    const { result, attempts } = await explain('What if my rent goes from $1,400 to $1,650?', { changes: [tfsaChange] });
    expect(result).toEqual({ kind: 'none' });
    expect(attempts).toHaveLength(2);
    for (const attempt of attempts) expect(attempt.errors.length).toBeGreaterThan(0);
  });

  it('have none for a question with nothing recorded', async () => {
    const { result, attempts } = await explain('Gibberish please', { changes: [tfsaChange] });
    expect(result).toEqual({ kind: 'none' });
    expect(attempts[0].errors[0]).toContain('No recorded explanation');
  });
});
