import type { RecordedReply } from './model.ts';

type Draft = Record<string, unknown> & { changes?: Record<string, unknown>[] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The earlier answer's draft, from the prompt, or undefined when there is none. */
const earlierDraft = (prompt: Record<string, unknown>): Draft | undefined =>
  isObject(prompt.earlier) && isObject(prompt.earlier.draft) ? (prompt.earlier.draft as Draft) : undefined;

/**
 * The fake model's replies for `npm run start:test`, CI and the browser tests, keyed by the typed question.
 * They are what a model would write: drafts with numbers as typed, questions back, and declines.
 */
export const recordedReplies: Record<string, RecordedReply> = {
  'What if I put an extra $500 a month into my TFSA?': {
    reply: 'query',
    query: { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'lines', metric: 'total' } },
  },
  'What if I save $6,000 a year in my RRSP starting in 2 years?': {
    reply: 'query',
    query: {
      changes: [{ kind: 'extraContribution', account: 'RRSP', monthlyAmount: { perYear: 6000 }, from: { inYears: 2 } }],
      chart: { type: 'lines', metric: 'total' },
    },
  },
  'What if my rent goes from $1,400 to $1,650?': {
    reply: 'query',
    query: {
      changes: [{ kind: 'expenses', amount: { difference: { was: 1400, now: 1650 } } }],
      chart: { type: 'lines', metric: 'total' },
    },
  },
  'When do I reach my emergency target?': {
    reply: 'query',
    query: { changes: [], chart: { type: 'lines', metric: 'cash' } },
  },
  'And at 4%?': (prompt: Record<string, unknown>) => ({
    reply: 'query',
    query: { ...(earlierDraft(prompt) ?? { changes: [], chart: { type: 'lines', metric: 'total' } }), returnPercent: 4 },
  }),
  'no, $300': (prompt: Record<string, unknown>) => {
    const earlier = earlierDraft(prompt);
    if (!earlier) return { reply: 'ask', ask: 'What should be $300?' };
    const changes = (earlier.changes ?? []).map((change) =>
      Object.hasOwn(change, 'monthlyAmount') ? { ...change, monthlyAmount: 300 } : change,
    );
    return { reply: 'query', query: { ...earlier, changes } };
  },
  'What if I buy a car?': { reply: 'ask', ask: 'How much would the car cost, and when would you buy it?' },
  '$15,000, next January': (prompt: Record<string, unknown>) =>
    prompt.pending
      ? {
          reply: 'query',
          query: {
            changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: '2028-01' }],
            chart: { type: 'lines', metric: 'cash' },
          },
        }
      : { reply: 'ask', ask: 'What would the $15,000 be for?' },
  'Should I buy Tesla stock?': { reply: 'decline', decline: 'advice' },
  'Write me a poem about cats': { reply: 'decline', decline: 'not-money' },
  'How much tax would I save with an RRSP?': { reply: 'decline', decline: 'not-supported' },
};

/**
 * The fake model's explanations, keyed by the typed question, as `{ text }` replies with blanks. The rent one
 * gives advice and a made-up amount, so it is refused twice and its result is `none`.
 */
export const recordedExplanations: Record<string, RecordedReply> = {
  'What if I put an extra $500 a month into my TFSA?': {
    text: 'The extra $500 a month is paid from cash and grows at {return} a year in the TFSA. Its room runs out in {tfsaFull} instead of {tfsaFullCurrent}.',
  },
  'And at 4%?': { text: 'The TFSA and RRSP grow at {return} a year, so you end with {difference}.' },
  'What if I buy a $15,000 car next January?': {
    text: 'The car is paid from cash, which goes below zero in {cashBelowZero}, so you end with {difference}.',
  },
  'What if my rent goes from $1,400 to $1,650?': { text: 'You should expect $99.' },
};
