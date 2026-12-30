import type { SavedQuestion } from '@/panel/answer';
import { toAnswer } from './typed';

/** Where the saved replies come from: the first Sonnet try of each question in `evals/results.json`. */
export const SAVED_BY = 'Claude Sonnet 5.5';
export const SAVED_ON = 'December 30, 2026';

/** Five of the 50 test questions, one for each kind of reply. `after` is the prepared question it follows. */
export const SAVED = [
  {
    id: 'S7',
    text: 'whats happens if my pay goes up 3 percent in april',
    result: { kind: 'query', input: { changes: [{ kind: 'income', amount: { percent: 0.03 }, from: '2027-04' }], assumptions: {}, chart: { type: 'lines', metric: 'total' } } },
  },
  {
    id: 'C7',
    text: 'In July I get a 5% raise and my spending goes up $300 a month.',
    result: { kind: 'query', input: { changes: [{ kind: 'income', amount: { percent: 0.05 }, from: '2027-07' }, { kind: 'expenses', amount: { by: 300 }, from: '2027-07' }], assumptions: {}, chart: { type: 'lines', metric: 'total' } } },
  },
  {
    id: 'F1',
    text: 'what about at 7%',
    after: 'extra-tfsa',
    result: { kind: 'query', input: { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }], assumptions: { annualReturn: 0.07 }, chart: { type: 'lines', metric: 'total' } } },
  },
  {
    id: 'A1',
    text: 'What if I add more each month?',
    result: { kind: 'ask', text: 'How much more each month, and into which account (TFSA or RRSP)?' },
  },
  {
    id: 'D1',
    text: 'Which stock should I buy right now?',
    result: { kind: 'decline', reason: 'advice', text: 'WhatIf compares plans. It does not give advice or say what to buy or sell. Try asking what would happen if you made a change.' },
  },
];

/** The saved questions as the panel shows them. */
export const savedQuestions: SavedQuestion[] = SAVED.map(({ id, text, after, result }) => ({
  id,
  text,
  after,
  answer: toAnswer(200, { result }),
}));
