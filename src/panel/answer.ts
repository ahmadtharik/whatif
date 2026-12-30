import { buildChart } from '../core/chart.ts';
import { compare } from '../core/compare.ts';
import { describeQuery } from '../core/describe.ts';
import { keyFacts, type KeyFact } from '../core/facts.ts';
import { formatMonth } from '../core/format.ts';
import { parseQuery } from '../core/query.ts';
import type { ChartData, ChartRequest, Query, Snapshot } from '../core/types.ts';
import type { Question } from './types.ts';

/**
 * What `ask` returns: a raw query for `parseQuery`, a question back, or a plain message to show as it is.
 * `error` marks a message that reports an error rather than answers, so a typed question can stay in the box.
 */
export type Answer =
  | { kind: 'query'; input: unknown }
  | { kind: 'ask'; text: string }
  | { kind: 'message'; text: string; error?: true };

export type Ask = (question: Question) => Promise<Answer>;

/** An earlier answer that a typed question follows up: its question, and its query as the card shows it now. */
export interface Earlier {
  question: string;
  query: unknown;
}

/** A question back that a typed question replies to: the first question, and what was asked about it. */
export interface Pending {
  question: string;
  ask: string;
}

/** What a typed question sends. */
export interface TypedRequest {
  text: string;
  earlier?: Earlier;
  pending?: Pending;
}

/** Typed questions, when a model is on. */
export interface Typed {
  modelName: string;
  ask(request: TypedRequest): Promise<Answer>;
}

/** An explanation: the text with its blanks filled in, and the template as the model wrote it. Or none. */
export type Explanation = { kind: 'text'; text: string; template: string } | { kind: 'none' };

/** Writes an explanation of an answer from its question and checked query, when a model is on. */
export type Explain = (request: { question: string; query: Query }) => Promise<Explanation>;

/** Asks for an explanation. A failing `explain` or an unexpected reply is none. Never throws. */
export async function explainAnswer(explain: Explain, question: string, query: Query): Promise<Explanation> {
  try {
    const result = await explain({ question, query });
    if (result?.kind === 'text' && typeof result.text === 'string' && typeof result.template === 'string') {
      return { kind: 'text', text: result.text, template: result.template };
    }
  } catch {
    // A failed request is no explanation.
  }
  return { kind: 'none' };
}

/** What an answer card needs from its question. A typed question has no slider. */
export type Asked = Pick<Question, 'text' | 'toQuery'> & { slider?: Question['slider'] };

/** The total of each plan at the last month. */
export interface Totals {
  current: number;
  changed: number;
}

/** A worked-out answer, with its checked query and totals, or a plain sentence when there is none. */
export type Outcome =
  | {
      kind: 'result';
      reading: string;
      facts: KeyFact[];
      chart: ChartData;
      figure: Figure;
      months: number;
      query: Query;
      totals: Totals;
    }
  | { kind: 'sentence'; text: string };

export const INVALID_SENTENCE = 'Sorry, that question could not be read, so there is no answer. Try another question.';
export const FAILED_SENTENCE = 'Sorry, something went wrong while answering. Try again or pick another question.';

/** Turns an answer into what the panel shows. Never throws. */
export function readAnswer(answer: Answer, snapshot: Snapshot): Outcome {
  if (answer.kind !== 'query') return { kind: 'sentence', text: answer.text };
  const parsed = parseQuery(answer.input, snapshot);
  if (!parsed.ok) return { kind: 'sentence', text: INVALID_SENTENCE };
  const comparison = compare(snapshot, parsed.query);
  const chart = buildChart(snapshot, comparison, parsed.query.chart);
  return {
    kind: 'result',
    reading: describeQuery(parsed.query, snapshot),
    facts: keyFacts(snapshot, comparison),
    chart,
    figure: describeChart(parsed.query.chart, chart, snapshot),
    months: parsed.query.assumptions.months,
    query: parsed.query,
    totals: { current: lastTotal(comparison.current.months), changed: lastTotal(comparison.changed.months) },
  };
}

function lastTotal(months: { total: number }[]): number {
  return months[months.length - 1].total;
}

/** What a chart shows: its accessible name, and what its values are, for the tooltip. */
export interface Figure {
  name: string;
  measure: string;
}

const BOTH_PLANS = 'current plan and changed plan';

export function describeChart(request: ChartRequest, chart: ChartData, snapshot: Snapshot): Figure {
  switch (request.type) {
    case 'lines': {
      const measure = request.metric === 'total' ? 'Total' : request.metric === 'cash' ? 'Cash' : request.metric;
      return { name: `${measure}, ${BOTH_PLANS}`, measure };
    }
    case 'room': {
      const measure = `${request.account} room left`;
      return { name: `${measure}, ${BOTH_PLANS}`, measure };
    }
    case 'stacked':
      return { name: 'TFSA, RRSP and Cash by month', measure: 'Balances' };
    case 'bars': {
      const month = chart.type === 'bars' ? ` in ${formatMonth(snapshot, chart.month)}` : '';
      return { name: `Balances${month}, ${BOTH_PLANS}`, measure: `Balance${month}` };
    }
  }
}

/** A typed question with a reply saved ahead of time. `after` is the ID of the prepared question it follows. */
export interface SavedQuestion {
  id: string;
  text: string;
  after?: string;
  answer: Answer;
}

/** A prepared question's answer at its starting settings, without asking. Never throws. */
export function openingOutcome(question: Question, snapshot: Snapshot): Outcome {
  try {
    return readAnswer({ kind: 'query', input: question.toQuery(question.slider.value) }, snapshot);
  } catch {
    return { kind: 'sentence', text: FAILED_SENTENCE };
  }
}

/** Asks, then reads the answer. A failing `ask` or calculation becomes a plain sentence. */
export async function answerQuestion(ask: Ask, question: Question, snapshot: Snapshot): Promise<Outcome> {
  let answer: Answer;
  try {
    answer = await ask(question);
  } catch {
    return { kind: 'sentence', text: FAILED_SENTENCE };
  }
  try {
    return readAnswer(answer, snapshot);
  } catch {
    return { kind: 'sentence', text: FAILED_SENTENCE };
  }
}

/**
 * Asks a typed question, with the earlier answer or question back it follows, if any. Returns the question for
 * its card and what the card shows. `failed` is true when `ask` threw or returned an error message, so the
 * visitor's text can stay in the box. `back` is the model's question, when it asked one. Never throws.
 */
export async function answerTyped(
  typed: Typed,
  text: string,
  snapshot: Snapshot,
  follows: Omit<TypedRequest, 'text'> = {},
): Promise<{ question: Asked; outcome: Outcome; failed: boolean; back?: string }> {
  let answer: Answer;
  try {
    answer = await typed.ask({ text, ...follows });
  } catch {
    return { question: { text, toQuery: () => null }, outcome: { kind: 'sentence', text: FAILED_SENTENCE }, failed: true };
  }
  const input = answer.kind === 'query' ? answer.input : null;
  const question: Asked = { text, toQuery: () => structuredClone(input) };
  const failed = answer.kind === 'message' && answer.error === true;
  const back = answer.kind === 'ask' ? answer.text : undefined;
  try {
    return { question, outcome: readAnswer(answer, snapshot), failed, back };
  } catch {
    return { question, outcome: { kind: 'sentence', text: FAILED_SENTENCE }, failed: false };
  }
}

/** What the visitor set on an answer's controls. */
export interface Settings {
  /** The slider's value. */
  value: number;
  /** The time span, in months. */
  months: number;
}

/** The question's raw query at these settings. May throw, as `toQuery` may. */
export function queryAt(question: Asked, settings: Settings): unknown {
  const input = question.toQuery(settings.value) as { assumptions?: object };
  return { ...input, assumptions: { ...input.assumptions, months: settings.months } };
}

/** The question's query at these settings, read the same way as an answer. Never throws. */
export function rerun(question: Asked, settings: Settings, snapshot: Snapshot): Outcome {
  try {
    return readAnswer({ kind: 'query', input: queryAt(question, settings) }, snapshot);
  } catch {
    return { kind: 'sentence', text: FAILED_SENTENCE };
  }
}

/** An answer card, as the panel keeps it. */
export interface Card {
  question: Asked;
  /** The model's name for a typed question, or who gave a saved reply. Unset for a prepared one. */
  readBy?: string;
  /** Null while the answer is being worked out. */
  outcome: Outcome | null;
  /** What the visitor set on the card's controls, once changed. */
  settings?: Settings;
  /** For a question back: what was asked, and the earlier answer its question was sent with. */
  back?: { ask: string; earlier?: Earlier };
  /** `writing` while the explanation is being written. Unset when there is none to show. */
  explanation?: 'writing' | Explanation;
}

/** What the next typed question follows, and the line that says so above the box. */
export interface FollowUp {
  line: string;
  earlier?: Earlier;
  pending?: Pending;
}

/** The card's query at the settings it shows now, or undefined when it shows no result. Never throws. */
function earlierOf({ question, outcome, settings }: Card, snapshot: Snapshot): Earlier | undefined {
  if (outcome?.kind !== 'result') return undefined;
  if (settings && rerun(question, settings, snapshot).kind !== 'result') return undefined;
  try {
    const current = settings ?? { value: question.slider?.value ?? 0, months: outcome.months };
    return { question: question.text, query: queryAt(question, current) };
  } catch {
    return undefined;
  }
}

/**
 * What the next typed question follows: the question back, when the latest card is one, or else the latest card
 * with a result. Null when there is neither. Never throws.
 */
export function followUp(cards: Card[], snapshot: Snapshot): FollowUp | null {
  const latest = cards.at(-1);
  if (latest?.back) {
    const { ask, earlier } = latest.back;
    return { line: `Replying to: ${ask}`, earlier, pending: { question: latest.question.text, ask } };
  }
  for (let index = cards.length - 1; index >= 0; index--) {
    const earlier = earlierOf(cards[index], snapshot);
    if (earlier) return { line: `Following up on: ${earlier.question}`, earlier };
  }
  return null;
}

/** The chart data as table rows. Amounts are as in the chart data, not rounded. */
export interface Table {
  caption: string;
  columns: string[];
  rows: { label: string; values: number[] }[];
}

export function chartTable(chart: ChartData, snapshot: Snapshot): Table {
  if (chart.type === 'bars') {
    const accounts = [
      ['TFSA', 'TFSA'],
      ['RRSP', 'RRSP'],
      ['Cash', 'cash'],
      ['Total', 'total'],
    ] as const;
    return {
      caption: `Balances in ${formatMonth(snapshot, chart.month)}`,
      columns: ['Account', ...chart.series.map((s) => s.label)],
      rows: accounts.map(([label, key]) => ({ label, values: chart.series.map((s) => s.values[key]) })),
    };
  }
  const [first] = chart.series;
  return {
    caption: chart.type === 'room' ? 'Contribution room by month' : 'Balances by month',
    columns: ['Month', ...chart.series.map((s) => s.label)],
    rows: first.points.map((point, index) => ({
      label: formatMonth(snapshot, point.month),
      values: chart.series.map((s) => s.points[index].value),
    })),
  };
}
