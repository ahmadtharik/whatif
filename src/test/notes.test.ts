import { describe, expect, it } from 'vitest';
import { NOTES } from '@/app/notes';
import { savedQuestions } from '@/app/saved';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import type { Comparison } from '@/core/types';
import { questions } from '@/panel/questions';
import { sliderText } from '@/panel/WhatIfPanel';
import { sam } from '@/snapshot/sam';

/** Compares the plans for a raw query. `returns` replaces its yearly return: at 0, any gap left is not growth. */
function run(input: unknown, returns?: number): Comparison {
  const raw = input as { assumptions?: object };
  const parsed = parseQuery(returns === undefined ? raw : { ...raw, assumptions: { ...raw.assumptions, annualReturn: returns } }, sam);
  if (!parsed.ok) throw new Error('does not parse');
  return compare(sam, parsed.query);
}

const end = (plan: Comparison['current']) => plan.months[plan.months.length - 1];
/** Months from July 2027 to the end of a 5-year plan that starts in January 2027. */
const FROM_JULY = 55;

/** Runs `check` at every slider position of a prepared question. */
function everywhere(id: string, check: (at: { value: number; note: string; input: unknown }) => void) {
  const question = questions.find((one) => one.id === id)!;
  const { min, max, step } = question.slider;
  for (let value = min; value <= max; value += step) {
    check({ value, note: NOTES[id](sliderText(question.slider, value), value), input: question.toQuery(value) });
  }
}

const saved = (id: string) => {
  const answer = savedQuestions.find((one) => one.id === id)!.answer;
  if (answer.kind !== 'query') throw new Error('not a query');
  return answer.input;
};

describe('the reason under each answer', () => {
  it('is there for every question that gets a worked-out answer', () => {
    const answered = savedQuestions.filter((one) => one.answer.kind === 'query').map((one) => one.id);
    expect(Object.keys(NOTES)).toEqual([...questions.map((one) => one.id), ...answered]);
  });

  it('extra-tfsa: the gap is only growth, on money that came from cash', () => {
    everywhere('extra-tfsa', ({ input }) => {
      const { current, changed } = run(input);
      expect(end(changed).total).toBeGreaterThan(end(current).total);
      expect(end(changed).cash).toBeLessThan(end(current).cash);
      expect(run(input, 0).difference.total).toBeCloseTo(0, 6);
    });
  });

  it('four-days: the gap without growth is the whole cut, and cash runs down only when the note says so', () => {
    everywhere('four-days', ({ value, note, input }) => {
      const flat = run(input, 0);
      expect(-flat.difference.total).toBeCloseTo(sam.monthlyIncome * (value / 100) * FROM_JULY, 4);
      const { months } = run(input).changed;
      expect(months[months.length - 1].cash < months[6].cash).toBe(note.includes('cash runs down'));
    });
  });

  it('rent: the gap without growth is the whole increase, and Sam still saves', () => {
    everywhere('rent', ({ value, input }) => {
      expect(-run(input, 0).difference.total).toBeCloseTo(value * 60, 4);
      expect(sam.monthlyIncome - sam.monthlyExpenses - value).toBeGreaterThan(0);
    });
  });

  it('all-tfsa: the same is saved, none of it in the RRSP', () => {
    everywhere('all-tfsa', ({ value, input }) => {
      const flat = run(input, 0);
      expect(flat.difference.total).toBeCloseTo(0, 6);
      expect(end(flat.changed).balances.RRSP).toBeCloseTo(sam.balances.RRSP, 6);
      if (value === 0) expect(end(flat.changed).balances.TFSA).toBeCloseTo(sam.balances.TFSA, 6);
      if (value === 100) expect(end(flat.changed).cash).toBeGreaterThan(sam.emergencyFund);
    });
  });

  it('car: only cash changes, by the price', () => {
    everywhere('car', ({ value, input }) => {
      const { current, changed } = run(input);
      expect(end(changed).balances).toEqual(end(current).balances);
      expect(end(current).cash - end(changed).cash).toBeCloseTo(value, 6);
    });
  });

  it('bonus: the RRSP fills sooner and ends higher, and so does cash', () => {
    everywhere('bonus', ({ value, input }) => {
      const { current, changed } = run(input);
      expect(changed.firstCappedMonth.RRSP!).toBeLessThan(current.firstCappedMonth.RRSP!);
      expect(end(changed).balances.RRSP).toBeGreaterThan(end(current).balances.RRSP);
      expect(end(changed).cash).toBeGreaterThan(end(current).cash);
      expect(run(input, 0).difference.total).toBeCloseTo(value, 6);
    });
  });

  it.each(['returns', 'ten-years'])('%s: only the return differs, and the note says when it does not', (id) => {
    everywhere(id, ({ note, input }) => {
      expect((input as { changes: unknown[] }).changes).toEqual([]);
      expect(Math.abs(run(input).difference.total) < 0.005).toBe(!note.includes('instead of'));
    });
  });

  it('saved: a raise is saved whole, a raise beats higher spending, and both plans grow at 7%', () => {
    expect(run(saved('S7'), 0).difference.total).toBeCloseTo(sam.monthlyIncome * 0.03 * 58, 4);
    expect(run(saved('C7'), 0).difference.total).toBeCloseTo((sam.monthlyIncome * 0.05 - 300) * FROM_JULY, 4);
    const { current, changed } = run(saved('F1'));
    expect([current.assumptions.annualReturn, changed.assumptions.annualReturn]).toEqual([0.07, 0.07]);
  });
});
