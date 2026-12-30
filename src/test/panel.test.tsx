import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildChart } from '@/core/chart';
import { compare } from '@/core/compare';
import { parseQuery } from '@/core/query';
import type { BarSeries, LineSeries, Query } from '@/core/types';
import { toExplanation } from '@/app/explain';
import { toAnswer } from '@/app/typed';
import {
  answerQuestion,
  answerTyped,
  chartTable,
  explainAnswer,
  FAILED_SENTENCE,
  followUp,
  INVALID_SENTENCE,
  queryAt,
  rerun,
  type Answer,
  type Ask,
  type Card,
  type Explanation,
  type Outcome,
  type Typed,
  type TypedRequest,
} from '@/panel/answer';
import { gapText } from '@/panel/BarsChart';
import { barsGoBelowZero, dollarAxis, goesBelowZero, spread, stackEdges } from '@/panel/chartParts';
import { formatCents, formatShortDollars } from '@/panel/format';
import { questions } from '@/panel/questions';
import type { Question } from '@/panel/types';
import { AnswerCard, sliderText, WhatIfPanel } from '@/panel/WhatIfPanel';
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

describe('chart labels', () => {
  it('say how a bar compares, rounded like the key facts', () => {
    expect([gapText(100, 1163.19), gapText(5000, 2000), gapText(10, 10.4)]).toEqual(['$1,063 more', '$3,000 less', 'No change']);
  });

  it('move apart when they would overlap, in the same order and above the bottom', () => {
    expect(spread([100, 200], 38, 300)).toEqual([100, 200]);
    expect(spread([110, 100], 38, 300)).toEqual([138, 100]);
    expect(spread([290, 295, 299], 38, 300)).toEqual([224, 262, 300]);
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

describe('the dollar axis', () => {
  it('has round steps that fit zero and every value', () => {
    expect(dollarAxis([13_800, -1_200, 30_200]).ticks).toEqual([-10_000, 0, 10_000, 20_000, 30_000, 40_000]);
    expect(dollarAxis([41_820, 157_125.84]).ticks).toEqual([0, 50_000, 100_000, 150_000, 200_000]);
    expect(dollarAxis([100_000, 40_000])).toEqual({ ticks: [0, 25_000, 50_000, 75_000, 100_000], domain: [0, 100_000] });
    expect(dollarAxis([-300, -900]).ticks).toEqual([-1_000, -750, -500, -250, 0]);
    expect(dollarAxis([36_000]).ticks).toEqual([0, 10_000, 20_000, 30_000, 40_000]);
  });

  it('still has an axis when every value is zero', () => {
    const { domain } = dollarAxis([0, 0]);
    expect(domain[0]).toBe(0);
    expect(domain[1]).toBeGreaterThan(0);
  });

  it('fits the running total of stacked accounts', () => {
    const area = (key: LineSeries['key'], ...values: number[]): LineSeries => ({
      key,
      label: key,
      points: values.map((value, month) => ({ month, date: '2027-01', value })),
    });
    expect(stackEdges([area('TFSA', 10, 20), area('RRSP', 1, 2), area('cash', -5, 3)])).toEqual([10, 20, 11, 22, 6, 25]);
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

describe('rerun', () => {
  const [, fourDays, , allTfsa, , , returns, tenYears] = questions;

  function result(question: Question, value: number, months: number) {
    const outcome = rerun(question, { value, months }, sam);
    if (outcome.kind !== 'result') throw new Error('expected a result');
    return outcome;
  }

  it("starts at the query's own period", async () => {
    const first = await answerQuestion(prepared, extraTfsa, sam);
    const ten = await answerQuestion(prepared, tenYears, sam);
    expect(first.kind === 'result' && first.months).toBe(60);
    expect(ten.kind === 'result' && ten.months).toBe(120);
  });

  it('uses the slider value and the time span together', () => {
    const outcome = result(extraTfsa, 1000, 120);
    expect(outcome.reading).toBe('Extra $1,000 a month to TFSA, 10 years, 6% return');
    expect(outcome.facts[0].text).toBe('Total after 10 years: $299,142, $4,200 more than the current plan.');
    const table = chartTable(outcome.chart, sam);
    expect(table.rows).toHaveLength(121);
    expect(table.rows[120].label).toBe('January 2037');
  });

  it('matches the calculator run on its own at the new settings', () => {
    const parsed = parseQuery({ ...(extraTfsa.toQuery(1000) as object), assumptions: { months: 120 } }, sam);
    if (!parsed.ok) throw new Error('did not parse');
    const months = compare(sam, parsed.query).changed.months;
    const chart = result(extraTfsa, 1000, 120).chart;
    if (chart.type !== 'lines') throw new Error('expected lines');
    expect(chart.series[1].points.at(-1)?.value).toBe(months.at(-1)?.total);
  });

  it("keeps a query's own assumptions and replaces only the period", () => {
    expect(result(returns, 7.5, 60).reading).toBe('No changes, 5 years, 7.5% return');
    expect(result(tenYears, 6, 12).reading).toBe('No changes, 1 year, 6% return');
  });

  it('reads percent sliders as whole percents', () => {
    expect(result(allTfsa, 0, 60).reading).toBe('Split 100% cash, 5 years, 6% return');
    expect(result(fourDays, 50, 360).reading).toBe('Income down 50% from July 2027, 30 years, 6% return');
  });

  it('gives a plain sentence when the query cannot be read', () => {
    const broken: Question = { ...extraTfsa, toQuery: () => ({ changes: 5 }) };
    expect(rerun(broken, { value: 500, months: 60 }, sam)).toEqual({ kind: 'sentence', text: INVALID_SENTENCE });
    const throwing: Question = {
      ...extraTfsa,
      toQuery: () => {
        throw new Error('bad');
      },
    };
    expect(rerun(throwing, { value: 500, months: 60 }, sam)).toEqual({ kind: 'sentence', text: FAILED_SENTENCE });
  });
});

describe('how an answer was worked out', () => {
  it('has the checked query and the totals that equal the last row of a total line chart', () => {
    const outcome = rerun(extraTfsa, { value: 500, months: 120 }, sam);
    if (outcome.kind !== 'result') throw new Error('expected a result');
    expect(outcome.query).toEqual(
      (parseQuery({ ...(extraTfsa.toQuery(500) as object), assumptions: { months: 120 } }, sam) as { query: Query }).query,
    );
    const last = chartTable(outcome.chart, sam).rows.at(-1);
    expect([outcome.totals.current, outcome.totals.changed]).toEqual(last?.values);
    expect(formatCents(outcome.totals.current)).toBe('$294,941.71');
    expect(formatCents(outcome.totals.changed)).toBe('$298,136.28');
  });

  it('is a closed region below the table button, read by the model or a prepared question', async () => {
    const outcome = await answerQuestion(prepared, extraTfsa, sam);
    const html = (readBy?: string) =>
      renderToStaticMarkup(<AnswerCard entry={{ id: 0, question: extraTfsa, outcome, readBy }} snapshot={sam} />);
    expect(html()).toMatch(/Show table.*aria-expanded="false"[^>]*>How this was worked out<\/button><div [^>]*hidden/);
    expect(html()).toContain('<dd class="tabular-nums">Prepared question</dd>');
    expect(html('Fake model')).toContain('<dd class="tabular-nums">Fake model</dd>');
    expect(html()).toContain('<dd class="tabular-nums">$157,125.84</dd>');
  });

  it('is not shown without a result', () => {
    expect(visibleText(car, { kind: 'sentence', text: 'No.' })).not.toContain('How this was worked out');
  });
});

describe('typed questions', () => {
  const typed = (answer: (request: TypedRequest) => Promise<Answer>): Typed => ({ modelName: 'Fake model', ask: answer });
  const panel = (props: { typed?: Typed }) =>
    renderToStaticMarkup(<WhatIfPanel snapshot={sam} questions={questions} ask={prepared} {...props} />);

  it('without a model, the page has no text box and keeps the prepared-only line', () => {
    const html = panel({});
    expect(html).toContain('This demo answers prepared questions only. Pick one to see the answer.');
    expect(html).not.toContain('Your question');
    expect(html).not.toContain('<input type="text"');
    expect(html).not.toContain('Claude reads your question');
  });

  it('with a model, there is a labelled box of 500 characters, an Ask button and the privacy line', () => {
    const html = panel({ typed: typed(async () => ({ kind: 'message', text: 'No.' })) });
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Your question<\/label><div[^>]*><input id="\1" type="text"/);
    expect(html).toContain('maxLength="500"');
    expect(html).toMatch(/<button type="submit"[^>]*>Ask<\/button>/);
    expect(html).toContain('Claude reads your question. The amounts in the plan are not sent.');
    expect(html).toContain('Or pick a prepared question.');
    expect(html).not.toContain('This demo answers prepared questions only.');
    expect(html).toContain('role="status"');
  });

  it('an answer has the reading, facts, table button and time span, and no slider', async () => {
    const input = extraTfsa.toQuery(500);
    const { question, outcome, failed } = await answerTyped(
      typed(async () => ({ kind: 'query', input })),
      'What if I put an extra $500 a month into my TFSA?',
      sam,
    );
    expect(failed).toBe(false);
    const html = renderToStaticMarkup(<AnswerCard entry={{ id: 0, question, outcome }} snapshot={sam} />);
    expect(html).toContain('Extra $500 a month to TFSA, 5 years, 6% return');
    expect(html).toContain('Key facts');
    expect(html).toContain('Show table');
    expect(html).toContain('>Time span</label>');
    expect(html).not.toContain('type="range"');
    expect(rerun(question, { value: 0, months: 120 }, sam)).toMatchObject({
      reading: 'Extra $500 a month to TFSA, 10 years, 6% return',
    });
  });

  it('a question back and a message are sentences, and a failing ask keeps the text', async () => {
    const back = await answerTyped(typed(async () => ({ kind: 'ask', text: 'How much?' })), 'A car?', sam);
    expect(back).toMatchObject({ outcome: { kind: 'sentence', text: 'How much?' }, failed: false });
    const thrown = await answerTyped(
      typed(async () => {
        throw new Error('offline');
      }),
      'A car?',
      sam,
    );
    expect(thrown).toMatchObject({ outcome: { kind: 'sentence', text: FAILED_SENTENCE }, failed: true });
    const declined = await answerTyped(typed(async () => ({ kind: 'message', text: 'No advice.' })), 'Tesla?', sam);
    expect(declined).toMatchObject({ outcome: { kind: 'sentence', text: 'No advice.' }, failed: false });
    const busy = await answerTyped(typed(async () => toAnswer(429, { error: 'Busy.' })), 'A car?', sam);
    expect(busy).toMatchObject({ outcome: { kind: 'sentence', text: 'Busy.' }, failed: true });
  });

  it('sends what it follows, and returns the question back', async () => {
    const sent: TypedRequest[] = [];
    const earlier = { question: 'Q', query: { changes: [] } };
    const pending = { question: 'A car?', ask: 'How much?' };
    const back = await answerTyped(
      typed(async (request) => (sent.push(request), { kind: 'ask', text: 'When?' })),
      '$15,000',
      sam,
      { earlier, pending },
    );
    expect(sent).toEqual([{ text: '$15,000', earlier, pending }]);
    expect(back.back).toBe('When?');
  });
});

describe('what a typed question follows', () => {
  const tfsa = async () => ({ question: extraTfsa, outcome: await answerQuestion(prepared, extraTfsa, sam) });

  it('is nothing without a card that has a result', () => {
    expect(followUp([], sam)).toBeNull();
    expect(followUp([{ question: car, outcome: { kind: 'sentence', text: 'No.' } }, { question: car, outcome: null }], sam)).toBeNull();
  });

  it('is the latest card with a result, at the settings it shows now', async () => {
    const card: Card = await tfsa();
    expect(followUp([card], sam)).toEqual({
      line: `Following up on: ${extraTfsa.text}`,
      earlier: { question: extraTfsa.text, query: queryAt(extraTfsa, { value: 500, months: 60 }) },
    });
    const changed = followUp([{ ...card, settings: { value: 800, months: 120 } }, { question: car, outcome: { kind: 'sentence', text: 'No.' } }], sam);
    expect(changed?.earlier?.query).toMatchObject({
      changes: [{ monthlyAmount: 800 }],
      assumptions: { months: 120 },
    });
  });

  it('skips a card whose settings give no answer', async () => {
    const card: Card = await tfsa();
    const broken: Card = { question: { text: 'X', toQuery: () => ({ changes: 'bad' }) }, outcome: card.outcome, settings: { value: 0, months: 60 } };
    expect(followUp([card, broken], sam)?.earlier?.question).toBe(extraTfsa.text);
  });

  it('is the question back when the latest card is one, with the earlier answer it was sent with', async () => {
    const card: Card = await tfsa();
    const earlier = followUp([card], sam)?.earlier;
    const back: Card = { question: { text: 'A car?', toQuery: () => null }, outcome: { kind: 'sentence', text: 'How much?' }, back: { ask: 'How much?', earlier } };
    expect(followUp([card, back], sam)).toEqual({
      line: 'Replying to: How much?',
      earlier,
      pending: { question: 'A car?', ask: 'How much?' },
    });
  });
});

describe('the reply from /api/ask', () => {
  it('passes a query and a question back through', () => {
    expect(toAnswer(200, { result: { kind: 'query', input: { changes: [] } } })).toEqual({
      kind: 'query',
      input: { changes: [] },
    });
    expect(toAnswer(200, { result: { kind: 'ask', text: 'How much?' } })).toEqual({ kind: 'ask', text: 'How much?' });
  });

  it('turns a decline, a failure, an error status and anything else into a message', () => {
    expect(toAnswer(200, { result: { kind: 'decline', reason: 'advice', text: 'No advice.' } })).toEqual({
      kind: 'message',
      text: 'No advice.',
    });
    expect(toAnswer(200, { result: { kind: 'failed', text: 'Could not read.' } })).toEqual({
      kind: 'message',
      text: 'Could not read.',
    });
    expect(toAnswer(429, { error: 'Busy.' })).toEqual({ kind: 'message', text: 'Busy.', error: true });
    expect(toAnswer(500, null)).toEqual({ kind: 'message', text: FAILED_SENTENCE, error: true });
    expect(toAnswer(200, { result: { kind: 'other' } })).toEqual({ kind: 'message', text: FAILED_SENTENCE, error: true });
  });
});

describe('explanations', () => {
  const text = { kind: 'text', text: 'It grows at 6%.', template: 'It grows at {return}.' } as const;
  const tfsaQuery = () => checked(extraTfsa);
  const card = (explanation: Card['explanation']) =>
    renderToStaticMarkup(
      <AnswerCard
        entry={{ id: 0, question: extraTfsa, readBy: 'Fake model', outcome: rerun(extraTfsa, { value: 500, months: 60 }, sam), explanation }}
        snapshot={sam}
      />,
    );

  it('sends the question and the checked query, and passes text through', async () => {
    const sent: unknown[] = [];
    const result = await explainAnswer(async (request) => (sent.push(request), text), 'Q', tfsaQuery());
    expect(sent).toEqual([{ question: 'Q', query: tfsaQuery() }]);
    expect(result).toEqual(text);
  });

  it('a failed or unexpected explain is none', async () => {
    const thrown = await explainAnswer(async () => {
      throw new Error('offline');
    }, 'Q', tfsaQuery());
    expect(thrown).toEqual({ kind: 'none' });
    const odd = await explainAnswer(async () => ({ kind: 'text' }) as unknown as Explanation, 'Q', tfsaQuery());
    expect(odd).toEqual({ kind: 'none' });
  });

  it('shows the text between the reading and the chart, with who wrote it', () => {
    const html = card(text);
    const at = (part: string) => html.indexOf(part);
    expect(at('It grows at 6%.')).toBeGreaterThan(at('Extra $500 a month to TFSA'));
    expect(at('It grows at 6%.')).toBeLessThan(at('<figure'));
    expect(html).toContain('Written by Fake model. The numbers come from the calculator.');
  });

  it('says when it is being written, or when there is none, and not otherwise', () => {
    expect(card('writing')).toContain('Writing an explanation...');
    expect(card({ kind: 'none' })).toContain('No explanation this time.');
    expect(card(undefined)).not.toMatch(/explanation/i);
  });

  it('has the Explain button only with a model, when none is shown or being written', () => {
    const withButton = (explanation: Card['explanation'], onExplain?: (query: Query) => void) =>
      renderToStaticMarkup(
        <AnswerCard
          entry={{ id: 0, question: extraTfsa, outcome: rerun(extraTfsa, { value: 500, months: 60 }, sam), explanation }}
          snapshot={sam}
          onExplain={onExplain}
        />,
      ).includes('>Explain</button>');
    const on = () => {};
    expect(withButton(undefined, on)).toBe(true);
    expect(withButton({ kind: 'none' }, on)).toBe(true);
    expect(withButton('writing', on)).toBe(false);
    expect(withButton(text, on)).toBe(false);
    expect(withButton(undefined)).toBe(false);
    expect(withButton({ kind: 'none' })).toBe(false);
  });

  it('has no Explain button on a sentence', () => {
    const html = renderToStaticMarkup(
      <AnswerCard entry={{ id: 0, question: car, outcome: { kind: 'sentence', text: 'No.' } }} snapshot={sam} onExplain={() => {}} />,
    );
    expect(html).not.toContain('Explain');
  });

  it('ends How this was worked out with the explanation as written, only while one is shown', () => {
    const lastRow = /<dt class="font-medium">([^<]*)<\/dt><dd[^>]*>(?:<span[^>]*>)?([^<]*)(?:<\/span>)?<\/dd><\/div><\/dl>/;
    expect(card(text).match(lastRow)?.slice(1)).toEqual(['Explanation as written', 'It grows at {return}.']);
    for (const explanation of [undefined, 'writing', { kind: 'none' }] as const) {
      expect(card(explanation)).not.toContain('Explanation as written');
    }
  });

  it('the line under the box says the answer is explained only when explanations are on', () => {
    const typed: Typed = { modelName: 'Fake model', ask: async () => ({ kind: 'message', text: 'No.' }) };
    const html = renderToStaticMarkup(
      <WhatIfPanel snapshot={sam} questions={questions} ask={prepared} typed={typed} explain={async () => text} />,
    );
    expect(html).toContain('Claude reads your question and explains the answer. The amounts in the plan are not sent.');
  });
});

describe('the reply from /api/explain', () => {
  it('passes text through, and anything else is none', () => {
    expect(toExplanation(200, { result: { ...text() }, model: 'Fake model' })).toEqual(text());
    expect(toExplanation(200, { result: { kind: 'none' } })).toEqual({ kind: 'none' });
    expect(toExplanation(429, { result: text() })).toEqual({ kind: 'none' });
    expect(toExplanation(500, null)).toEqual({ kind: 'none' });
    expect(toExplanation(200, { result: { kind: 'text', text: 'x' } })).toEqual({ kind: 'none' });
  });

  function text(): Explanation {
    return { kind: 'text', text: 'It grows at 6%.', template: 'It grows at {return}.' };
  }
});

describe('the controls of an answer', () => {
  it('show the time span, and the slider value written next to it and as its spoken value', async () => {
    const outcome = await answerQuestion(prepared, extraTfsa, sam);
    const html = renderToStaticMarkup(<AnswerCard entry={{ id: 0, question: extraTfsa, outcome }} snapshot={sam} />);
    expect(html).toContain('>Time span</label>');
    expect(html).toMatch(/<option value="60" selected="">5 years<\/option>/);
    expect(html).toContain('>Monthly amount</label>');
    expect(html).toContain('aria-valuetext="$500"');
    expect(html).toMatch(/<output[^>]*>\$500<\/output>/);
  });

  it('write percent values as percents', () => {
    expect(sliderText(questions[6].slider, 7.5)).toBe('7.5%');
    expect(sliderText(questions[1].slider, 20)).toBe('20%');
    expect(sliderText(extraTfsa.slider, 1500)).toBe('$1,500');
  });

  it('are not shown while waiting or for a plain sentence', () => {
    expect(visibleText(car, null)).not.toContain('Time span');
    expect(visibleText(car, { kind: 'sentence', text: 'No.' })).not.toContain('Time span');
  });
});
