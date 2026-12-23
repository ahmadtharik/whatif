import { describe, expect, it } from 'vitest';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import { questions } from '@/panel/questions';
import { sam } from '@/snapshot/sam';

const byId = (id: string) => {
  const question = questions.find((entry) => entry.id === id);
  if (!question) throw new Error(`No question ${id}`);
  return question;
};

function parse(id: string, value: number) {
  const result = parseQuery(byId(id).toQuery(value), sam);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.query;
}

/** Every position a slider can take, from min to max. */
function positions(slider: { min: number; max: number; step: number }): number[] {
  const count = Math.round((slider.max - slider.min) / slider.step);
  return Array.from({ length: count + 1 }, (_, index) => slider.min + index * slider.step);
}

describe('prepared questions', () => {
  it('match the spec table: ids, texts and sliders, in order', () => {
    expect(questions.map((question) => [question.id, question.text, question.slider])).toEqual([
      ['extra-tfsa', 'What if I add $500 a month to my TFSA?', { label: 'Monthly amount', unit: 'dollars', min: 50, max: 1500, step: 50, value: 500 }],
      ['four-days', 'What if I go to 4 days a week in July?', { label: 'Income cut', unit: 'percent', min: 5, max: 50, step: 5, value: 20 }],
      ['rent', 'What if my rent goes up $300?', { label: 'Increase', unit: 'dollars', min: 50, max: 1000, step: 50, value: 300 }],
      ['all-tfsa', 'What if I put it all in my TFSA?', { label: 'TFSA share', unit: 'percent', min: 0, max: 100, step: 5, value: 100 }],
      ['car', 'What if I buy a $15,000 car next January?', { label: 'Price', unit: 'dollars', min: 1000, max: 40000, step: 1000, value: 15000 }],
      ['bonus', 'What if I put a $5,000 bonus in my RRSP?', { label: 'Bonus', unit: 'dollars', min: 500, max: 10000, step: 500, value: 5000 }],
      ['returns', 'What if returns are 4%?', { label: 'Return', unit: 'percent', min: 0, max: 10, step: 0.5, value: 4 }],
      ['ten-years', 'What does my plan look like in 10 years?', { label: 'Return', unit: 'percent', min: 0, max: 10, step: 0.5, value: 6 }],
    ]);
  });

  it('give the queries in the spec table at their starting values', () => {
    const start = (id: string) => parse(id, byId(id).slider.value);
    const defaults = { annualReturn: 0.06, yearlyTfsaRoom: 7500, months: 60 };
    expect(start('extra-tfsa')).toEqual({
      changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }],
      assumptions: defaults,
      chart: { type: 'lines', metric: 'total' },
    });
    expect(start('four-days')).toEqual({
      changes: [{ kind: 'income', amount: { percent: -0.2 }, from: 6 }],
      assumptions: defaults,
      chart: { type: 'lines', metric: 'total' },
    });
    expect(start('rent')).toEqual({
      changes: [{ kind: 'expenses', amount: { by: 300 }, from: 1 }],
      assumptions: defaults,
      chart: { type: 'lines', metric: 'total' },
    });
    expect(start('all-tfsa')).toEqual({
      changes: [{ kind: 'split', allocation: { TFSA: 1, RRSP: 0, CASH: 0 }, from: 1 }],
      assumptions: defaults,
      chart: { type: 'room', account: 'TFSA' },
    });
    expect(start('car')).toEqual({
      changes: [{ kind: 'oneOff', direction: 'cost', amount: 15000, month: 12 }],
      assumptions: defaults,
      chart: { type: 'lines', metric: 'cash' },
    });
    expect(start('bonus')).toEqual({
      changes: [
        { kind: 'oneOff', direction: 'income', amount: 5000, month: 1 },
        { kind: 'oneTimeContribution', account: 'RRSP', amount: 5000, month: 1 },
      ],
      assumptions: defaults,
      chart: { type: 'bars' },
    });
    expect(start('returns')).toEqual({ changes: [], assumptions: { ...defaults, annualReturn: 0.04 }, chart: { type: 'lines', metric: 'total' } });
    expect(start('ten-years')).toEqual({ changes: [], assumptions: { ...defaults, months: 120 }, chart: { type: 'stacked', plan: 'changed' } });
  });

  it('move the right amounts with the slider', () => {
    expect(parse('all-tfsa', 35).changes).toEqual([{ kind: 'split', allocation: { TFSA: 0.35, RRSP: 0, CASH: 0.65 }, from: 1 }]);
    expect(parse('bonus', 500).changes).toEqual([
      { kind: 'oneOff', direction: 'income', amount: 500, month: 1 },
      { kind: 'oneTimeContribution', account: 'RRSP', amount: 500, month: 1 },
    ]);
    expect(parse('four-days', 50).changes).toEqual([{ kind: 'income', amount: { percent: -0.5 }, from: 6 }]);
    expect(parse('returns', 7.5).assumptions.annualReturn).toBe(0.075);
    expect(parse('ten-years', 0).assumptions).toEqual({ annualReturn: 0, yearlyTfsaRoom: 7500, months: 120 });
  });

  it('give a valid query at every slider position, at 1, 5, 10, 20 and 30 years', () => {
    const failures: string[] = [];
    let checked = 0;
    for (const question of questions) {
      for (const value of positions(question.slider)) {
        for (const months of [12, 60, 120, 240, 360]) {
          const input = question.toQuery(value) as { assumptions?: object };
          input.assumptions = { ...input.assumptions, months };
          const result = parseQuery(input, sam);
          checked++;
          if (!result.ok) failures.push(`${question.id} ${value} ${months}: ${JSON.stringify(result.errors)}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(checked).toBe(915);
  });

  it('return a new query on every call', () => {
    for (const question of questions) {
      expect(question.toQuery(question.slider.value)).not.toBe(question.toQuery(question.slider.value));
    }
  });

  it('give the expected totals at their starting values', () => {
    const totals = questions.map((question) => {
      const query = parse(question.id, question.slider.value);
      return `${question.id} ${compare(sam, query).changed.months.at(-1)!.total.toFixed(2)}`;
    });
    expect(totals).toEqual([
      'extra-tfsa 157125.84',
      'four-days 74405.10',
      'rent 134706.03',
      'all-tfsa 153300.95',
      'car 139998.97',
      'bonus 161062.16',
      'returns 146640.87',
      'ten-years 294941.71',
    ]);
  });
});
