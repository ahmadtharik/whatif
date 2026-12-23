import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildChart } from '@/core/chart';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import type { Query } from '@/core/types';
import { answerQuestion, chartTable, FAILED_SENTENCE, INVALID_SENTENCE, type Ask, type Outcome } from '@/panel/answer';
import { questions } from '@/panel/questions';
import type { Question } from '@/panel/types';
import { AnswerCard } from '@/panel/WhatIfPanel';
import { sam } from '@/snapshot/sam';

const [extraTfsa, , , , car, bonus] = questions;

/** The `ask` the page uses: looks up the prepared question. */
const prepared: Ask = async (question) => ({ kind: 'query', input: question.toQuery(question.slider.value) });

/** What the visitor sees for one answer, as plain text. */
function visibleText(question: Question, outcome: Outcome | null): string {
  const html = renderToStaticMarkup(<AnswerCard entry={{ id: 0, question, outcome }} snapshot={sam} />);
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function checked(question: Question): Query {
  const parsed = parseQuery(question.toQuery(question.slider.value), sam);
  if (!parsed.ok) throw new Error('prepared question did not parse');
  return parsed.query;
}

/** Answers `question` with a bad `ask`, then a good question with the page's `ask`. */
async function failThenRecover(bad: Ask) {
  const failed = await answerQuestion(bad, car, sam);
  const next = await answerQuestion(prepared, extraTfsa, sam);
  return { failed: visibleText(car, failed), next };
}

describe('when there is no answer', () => {
  it('a rejected ask shows a plain sentence, and the next question is still answered', async () => {
    const { failed, next } = await failThenRecover(async () => {
      throw new Error('offline');
    });
    expect(failed).toContain(FAILED_SENTENCE);
    expect(failed).not.toContain('Show table');
    expect(next.kind).toBe('result');
    expect(visibleText(extraTfsa, next)).toContain('Extra $500 a month to TFSA, 5 years, 6% return');
  });

  it('a message answer shows its text, and the next question is still answered', async () => {
    const { failed, next } = await failThenRecover(async () => ({ kind: 'message', text: 'Try a question above.' }));
    expect(failed).toContain('Try a question above.');
    expect(next.kind).toBe('result');
    expect(visibleText(extraTfsa, next)).toContain('Extra $500 a month to TFSA, 5 years, 6% return');
  });

  it('input that does not parse shows a plain sentence, and the next question is still answered', async () => {
    const { failed, next } = await failThenRecover(async () => ({ kind: 'query', input: { changes: 5 } }));
    expect(failed).toContain(INVALID_SENTENCE);
    expect(next.kind).toBe('result');
    expect(visibleText(extraTfsa, next)).toContain('Extra $500 a month to TFSA, 5 years, 6% return');
  });

  it('shows a waiting line while the answer is worked out', () => {
    expect(visibleText(car, null)).toContain('Working it out');
  });
});

describe('an answer', () => {
  it('shows the reading, the key facts and a Show table button', async () => {
    const text = visibleText(car, await answerQuestion(prepared, car, sam));
    expect(text).toContain('Warning: Cash goes below zero in January 2028.');
    expect(text).toContain('Show table');
  });
});

describe('chartTable', () => {
  it('has a row for every month of a line chart, with the chart values unrounded', () => {
    const query = checked(extraTfsa);
    const chart = buildChart(sam, compare(sam, query), query.chart);
    const table = chartTable(chart, sam);
    expect(table.columns).toEqual(['Month', 'Current plan', 'Changed plan']);
    expect(table.rows).toHaveLength(61);
    expect(table.rows[0].label).toBe('January 2027');
    expect(table.rows[60].label).toBe('January 2032');
    if (chart.type === 'bars') throw new Error('expected lines');
    table.rows.forEach((row, index) => {
      expect(row.values).toEqual(chart.series.map((s) => s.points[index].value));
    });
  });

  it('has TFSA, RRSP, Cash and Total rows for bars, one column per plan', () => {
    const query = checked(bonus);
    const chart = buildChart(sam, compare(sam, query), query.chart);
    const table = chartTable(chart, sam);
    if (chart.type !== 'bars') throw new Error('expected bars');
    const [current, changed] = chart.series;
    expect(table.columns).toEqual(['Account', 'Current plan', 'Changed plan']);
    expect(table.rows).toEqual([
      { label: 'TFSA', values: [current.values.TFSA, changed.values.TFSA] },
      { label: 'RRSP', values: [current.values.RRSP, changed.values.RRSP] },
      { label: 'Cash', values: [current.values.cash, changed.values.cash] },
      { label: 'Total', values: [current.values.total, changed.values.total] },
    ]);
  });
});
