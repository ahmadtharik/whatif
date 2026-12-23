import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildChart } from '@/core/chart';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import type { BarSeries, LineSeries, Query } from '@/core/types';
import { answerQuestion, chartTable, FAILED_SENTENCE, INVALID_SENTENCE, type Ask, type Outcome } from '@/panel/answer';
import { barsGoBelowZero, goesBelowZero } from '@/panel/chartParts';
import { formatCents, formatShortDollars } from '@/panel/format';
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

describe('the chart of an answer', () => {
  it('is named for what it shows', async () => {
    const names = await Promise.all(
      questions.map(async (question) => {
        const outcome = await answerQuestion(prepared, question, sam);
        return outcome.kind === 'result' ? outcome.figure.name : outcome.text;
      }),
    );
    expect(names).toEqual([
      'Total, current plan and changed plan',
      'Total, current plan and changed plan',
      'Total, current plan and changed plan',
      'TFSA room left, current plan and changed plan',
      'Cash, current plan and changed plan',
      'Balances in January 2032, current plan and changed plan',
      'Total, current plan and changed plan',
      'TFSA, RRSP and Cash by month',
    ]);
  });

  it('is shown above the key facts', async () => {
    const html = renderToStaticMarkup(
      <AnswerCard entry={{ id: 0, question: car, outcome: await answerQuestion(prepared, car, sam) }} snapshot={sam} />,
    );
    expect(html).toContain('<figure');
    expect(html.indexOf('<figure')).toBeLessThan(html.indexOf('Key facts'));
  });

  it('has short dollar amounts on its axis and amounts to the cent in its tooltip', () => {
    expect([150_000, 157_125.84, 1_250_000, -2_500, 0].map(formatShortDollars)).toEqual([
      '$150K',
      '$157.1K',
      '$1.3M',
      '-$2.5K',
      '$0',
    ]);
    expect([154_998.97, -1_200, 0].map(formatCents)).toEqual(['$154,998.97', '-$1,200.00', '$0.00']);
  });
});

describe('the zero line', () => {
  const line = (key: LineSeries['key'], ...values: number[]): LineSeries => ({
    key,
    label: key,
    points: values.map((value, month) => ({ month, date: `2027-0${month + 1}`, value })),
  });
  const bar = (key: BarSeries['key'], values: Partial<BarSeries['values']>): BarSeries => ({
    key,
    label: key,
    values: { TFSA: 100, RRSP: 100, cash: 100, total: 300, ...values },
  });

  it('is drawn on a line chart only when a value goes below zero, not when it reaches zero', () => {
    expect(goesBelowZero([line('current', 5, 3), line('changed', 5, -0.01)])).toBe(true);
    expect(goesBelowZero([line('current', 5, 3), line('changed', 5, 0)])).toBe(false);
    expect(goesBelowZero([line('current', 5, 3), line('changed', 5, 1)])).toBe(false);
  });

  it('is drawn on a bar chart only when a bar goes below zero, not when it reaches zero', () => {
    expect(barsGoBelowZero([bar('current', {}), bar('changed', { cash: -0.01 })])).toBe(true);
    expect(barsGoBelowZero([bar('current', { total: -5 }), bar('changed', {})])).toBe(true);
    expect(barsGoBelowZero([bar('current', {}), bar('changed', { cash: 0 })])).toBe(false);
    expect(barsGoBelowZero([bar('current', {}), bar('changed', {})])).toBe(false);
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
