import type { Question } from './types.ts';

/** The eight prepared questions, in the order of the spec's table. */
export const questions: Question[] = [
  {
    id: 'extra-tfsa',
    text: 'What if I add $500 a month to my TFSA?',
    slider: { label: 'Monthly amount', unit: 'dollars', min: 50, max: 1500, step: 50, value: 500 },
    toQuery: (value) => ({
      changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: value }],
      chart: { type: 'lines', metric: 'total' },
    }),
  },
  {
    id: 'four-days',
    text: 'What if I go to 4 days a week in July?',
    slider: { label: 'Income cut', unit: 'percent', min: 5, max: 50, step: 5, value: 20 },
    toQuery: (value) => ({
      changes: [{ kind: 'income', amount: { percent: -value / 100 }, from: '2027-07' }],
      chart: { type: 'lines', metric: 'total' },
    }),
  },
  {
    id: 'rent',
    text: 'What if my rent goes up $300?',
    slider: { label: 'Increase', unit: 'dollars', min: 50, max: 1000, step: 50, value: 300 },
    toQuery: (value) => ({
      changes: [{ kind: 'expenses', amount: { by: value } }],
      chart: { type: 'lines', metric: 'total' },
    }),
  },
  {
    id: 'all-tfsa',
    text: 'What if I put it all in my TFSA?',
    slider: { label: 'TFSA share', unit: 'percent', min: 0, max: 100, step: 5, value: 100 },
    // The rest goes to cash.
    toQuery: (value) => ({
      changes: [{ kind: 'split', allocation: { TFSA: value / 100, RRSP: 0, CASH: (100 - value) / 100 } }],
      chart: { type: 'room', account: 'TFSA' },
    }),
  },
  {
    id: 'car',
    text: 'What if I buy a $15,000 car next January?',
    slider: { label: 'Price', unit: 'dollars', min: 1000, max: 40000, step: 1000, value: 15000 },
    toQuery: (value) => ({
      changes: [{ kind: 'oneOff', direction: 'cost', amount: value, month: '2028-01' }],
      chart: { type: 'lines', metric: 'cash' },
    }),
  },
  {
    id: 'bonus',
    text: 'What if I put a $5,000 bonus in my RRSP?',
    slider: { label: 'Bonus', unit: 'dollars', min: 500, max: 10000, step: 500, value: 5000 },
    toQuery: (value) => ({
      changes: [
        { kind: 'oneOff', direction: 'income', amount: value, month: 1 },
        { kind: 'oneTimeContribution', account: 'RRSP', amount: value, month: 1 },
      ],
      chart: { type: 'bars' },
    }),
  },
  {
    id: 'returns',
    text: 'What if returns are 4%?',
    slider: { label: 'Return', unit: 'percent', min: 0, max: 10, step: 0.5, value: 4 },
    toQuery: (value) => ({
      changes: [],
      assumptions: { annualReturn: value / 100 },
      chart: { type: 'lines', metric: 'total' },
    }),
  },
  {
    id: 'ten-years',
    text: 'What does my plan look like in 10 years?',
    slider: { label: 'Return', unit: 'percent', min: 0, max: 10, step: 0.5, value: 6 },
    // The chart shows the changed plan, which equals the current plan until the slider moves.
    toQuery: (value) => ({
      changes: [],
      assumptions: { annualReturn: value / 100, months: 120 },
      chart: { type: 'stacked', plan: 'changed' },
    }),
  },
];
