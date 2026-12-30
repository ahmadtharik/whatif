import { describeQuery } from '../core/describe.ts';
import { parseQuery } from '../core/query.ts';
import type { Snapshot } from '../core/types.ts';
import type { ReadResult } from '../agent/read.ts';
import type { Try } from './run.ts';
import { type EvalQuestion, type Outcome, type RightAnswer, toQuery } from './score.ts';

const OUTCOMES: Outcome[] = ['right', 'wrong-guess', 'needless-question', 'wrong-no', 'failed'];
const MISS: Record<Exclude<Outcome, 'right'>, string> = {
  'wrong-guess': 'Wrong guess',
  'needless-question': 'Needless question',
  'wrong-no': 'Wrong no',
  failed: 'Failed',
};
const GROUPS: EvalQuestion['group'][] = ['simple', 'combined', 'follow-up', 'should ask', 'should decline'];
/** Models whose "right every time" counts are this close or closer are too close to mean much. */
const TOO_CLOSE = 5;

/** The totals for one model. `always` counts questions right on every try; `queries` counts right queries. */
export interface ModelSummary {
  model: string;
  version: string;
  tries: number;
  counts: Record<Outcome, number>;
  questions: number;
  always: number;
  queries: number;
  charts: number;
  secondTries: number;
  middleMs: number;
  slowestMs: number;
}

export interface ResultsInput {
  date: string;
  promptCode: string;
  times: number;
  questions: EvalQuestion[];
  tries: Try[];
  /** Models added after the first run, with the same questions and instructions. */
  added?: { model: string; date: string }[];
}

/** What reading the misses on one question found. Kept in `evals/reviews.json`. */
export interface Review {
  id: string;
  happened: string;
  /** Why it counts as that kind of miss, and how much it matters. */
  scored: string;
  /** The likely cause. Models are not asked why, so this is a reading of the instructions they were given. */
  why: string;
  next: string;
}

/** Reviews belong to one run. Those of another date are left out, because its misses may differ. */
export interface Reviews {
  date: string;
  reviews: Review[];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** One summary per model, in the order the models first appear. */
export function summarise(tries: Try[]): ModelSummary[] {
  const byModel = new Map<string, Try[]>();
  for (const one of tries) byModel.set(one.model, [...(byModel.get(one.model) ?? []), one]);
  return [...byModel].map(([model, own]) => {
    const counts = Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0])) as Record<Outcome, number>;
    for (const one of own) counts[one.outcome] += 1;
    const ids = [...new Set(own.map((one) => one.id))];
    const rightQueries = own.filter((one) => one.outcome === 'right' && one.result.kind === 'query');
    return {
      model,
      version: own[0].version,
      tries: own.length,
      counts,
      questions: ids.length,
      always: ids.filter((id) => own.every((one) => one.id !== id || one.outcome === 'right')).length,
      queries: rightQueries.length,
      charts: rightQueries.filter((one) => one.chart === true).length,
      secondTries: own.filter((one) => one.secondTry).length,
      middleMs: median(own.map((one) => one.ms)),
      slowestMs: Math.max(...own.map((one) => one.ms)),
    };
  });
}

/** Counts before percents, such as `141 of 150 (94%)`. Rounded down, so only a perfect score says 100%. */
export function share(part: number, whole: number): string {
  if (whole === 0) return `${part} of 0`;
  return `${part} of ${whole} (${Math.floor((part * 100) / whole)}%)`;
}

/** Text that shows as typed in a Markdown table cell. */
function escape(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[\\`*_[<>|~]/g, (char) => `\\${char}`);
}

const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
const table = (head: string[], rows: (string | number)[][]) =>
  [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function scoreTable(summaries: ModelSummary[]): string {
  if (summaries.length === 0) return 'None in this run.';
  return table(
    ['Model', 'Right', 'Wrong guesses', 'Needless questions', 'Wrong noes', 'Failed', 'Questions right every time'],
    summaries.map((s) => [
      s.model,
      ...OUTCOMES.map((outcome) => share(s.counts[outcome], s.tries)),
      share(s.always, s.questions),
    ]),
  );
}

function tooClose(summaries: ModelSummary[]): string[] {
  const always = summaries.map((s) => s.always);
  const apart = Math.max(...always) - Math.min(...always);
  // With many models, one line in place of one for each pair.
  if (summaries.length > 3 && apart <= TOO_CLOSE) {
    return [`All ${summaries.length} models are within ${apart} ${apart === 1 ? 'question' : 'questions'} of each other on questions right every time. That is too close to mean much.`];
  }
  return summaries.flatMap((a, index) =>
    summaries
      .slice(index + 1)
      .map((b) => ({ b, apart: Math.abs(a.always - b.always) }))
      .filter(({ apart }) => apart <= TOO_CLOSE)
      .map(
        ({ b, apart }) =>
          `${a.model} and ${b.model} are ${apart} ${apart === 1 ? 'question' : 'questions'} apart on questions right every time. That is too close to mean much.`,
      ),
  );
}

function expected(answer: RightAnswer, snapshot: Snapshot): string {
  switch (answer.reply) {
    case 'query':
      return describeQuery(toQuery(answer.query, snapshot), snapshot);
    case 'ask':
      return 'Asks a question';
    case 'decline':
      return `Says no (${answer.decline})`;
  }
}

function gave(result: ReadResult, snapshot: Snapshot): string {
  switch (result.kind) {
    case 'query': {
      const parsed = parseQuery(result.input, snapshot);
      return parsed.ok ? describeQuery(parsed.query, snapshot) : 'A query that does not check';
    }
    case 'ask':
      return `Asked: ${result.text}`;
    case 'decline':
      return `Said no (${result.reason}): ${result.text}`;
    case 'failed':
      return `Nothing usable: ${result.text}`;
  }
}

function misses(input: ResultsInput, models: string[], snapshot: Snapshot): string {
  const byId = new Map(input.questions.map((question) => [question.id, question]));
  const ids = [...new Set([...input.questions.map((question) => question.id), ...input.tries.map((one) => one.id)])];
  const rows = ids.flatMap((id) =>
    models.flatMap((model) => {
      const own = input.tries.filter((one) => one.id === id && one.model === model);
      const grouped = new Map<string, { outcome: Outcome; text: string; count: number }>();
      for (const one of own) {
        if (one.outcome === 'right') continue;
        const text = gave(one.result, snapshot);
        const key = JSON.stringify([one.outcome, text]);
        const seen = grouped.get(key) ?? { outcome: one.outcome, text, count: 0 };
        grouped.set(key, { ...seen, count: seen.count + 1 });
      }
      const question = byId.get(id);
      const want = question ? question.right.map((answer) => expected(answer, snapshot)).join(' or ') : '';
      return [...grouped.values()].map((miss) => [
        escape(id),
        escape(question?.question ?? '(not in the questions)'),
        escape(want),
        model,
        MISS[miss.outcome as Exclude<Outcome, 'right'>],
        escape(miss.text),
        `${miss.count} of ${own.length}`,
      ]);
    }),
  );
  if (rows.length === 0) return 'None.';
  return table(['ID', 'Question', 'Expected', 'Model', 'Miss', 'What it gave', 'Times'], rows);
}

/** One line that says how many tries were right and how many questions the misses came from. */
function summary({ questions, tries }: ResultsInput): string[] {
  if (tries.length === 0) return [];
  const wrong = tries.filter((one) => one.outcome !== 'right');
  if (wrong.length === 0) return [`All ${tries.length} tries were right.`, ''];
  const ids = new Set(wrong.map((one) => one.id));
  const named = questions.filter(({ id }) => ids.has(id)).map(({ question }) => `"${escape(question)}"`);
  const from = ids.size <= 3 && named.length === ids.size ? `: ${named.join(' and ')}` : '';
  return [
    `${share(tries.length - wrong.length, tries.length)} tries were right. The other ${wrong.length} came from ${ids.size} ${ids.size === 1 ? 'question' : 'questions'}${from}. [Why each miss happened](#why-each-miss-happened) explains them.`,
    '',
  ];
}

/** Each missed question with what its review found, in the order of the questions. */
function reviewed({ date, questions, tries }: ResultsInput, given: Reviews | undefined): string {
  const missed = questions.filter(({ id }) => tries.some((one) => one.id === id && one.outcome !== 'right'));
  if (missed.length === 0) return 'Nothing was missed.';
  return missed
    .map(({ id, question }) => {
      const own = tries.filter((one) => one.id === id);
      const wrong = own.filter((one) => one.outcome !== 'right').length;
      const review = given?.date === date ? given.reviews.find((one) => one.id === id) : undefined;
      const found = review
        ? [
            `**What happened.** ${escape(review.happened)}`,
            `**How it was scored.** ${escape(review.scored)}`,
            `**Likely cause.** ${escape(review.why)}`,
            `**What was done.** ${escape(review.next)}`,
          ]
        : ['Not reviewed yet.'];
      return [`### ${id}: ${escape(question)}`, `Missed in ${wrong} of ${own.length} tries.`, ...found].join('\n\n');
    })
    .join('\n\n');
}

/** Every question with its expected answer and how often each model got it right. */
function everyQuestion({ questions, tries }: ResultsInput, models: string[], snapshot: Snapshot): string {
  if (questions.length === 0) return 'None in this run.';
  return table(
    ['ID', 'Group', 'Set', 'Question', 'Expected', ...models],
    questions.map((one) => {
      const before = one.earlier?.question ?? one.pending?.question;
      return [
        escape(one.id),
        one.group,
        one.set,
        `${escape(one.question)}${before === undefined ? '' : ` (after: ${escape(before)})`}`,
        one.right.map((answer) => escape(expected(answer, snapshot))).join(' or '),
        ...models.map((model) => {
          const own = tries.filter((t) => t.model === model && t.id === one.id);
          return `${own.filter((t) => t.outcome === 'right').length} of ${own.length}`;
        }),
      ];
    }),
  );
}

/** The questions for which `counts` is true at least once, with how many tries that was on each model. */
function countedBy({ questions, tries }: ResultsInput, models: string[], counts: (one: Try) => boolean): string {
  const rows = questions
    .filter(({ id }) => tries.some((one) => one.id === id && counts(one)))
    .map(({ id, question }) => [
      escape(id),
      escape(question),
      ...models.map((model) => {
        const own = tries.filter((one) => one.model === model && one.id === id);
        return `${own.filter(counts).length} of ${own.length}`;
      }),
    ]);
  return rows.length === 0 ? 'None.' : table(['ID', 'Question', ...models], rows);
}

/** The results page in Markdown. Every number comes from `summarise` or a count of the tries. It never names a winner. */
export function resultsPage(input: ResultsInput, snapshot: Snapshot, reviews?: Reviews): string {
  const { date, promptCode, times, questions, tries } = input;
  const summaries = summarise(tries);
  const models = summaries.map((s) => s.model);
  const setOf = new Map(questions.map((question) => [question.id, question.set]));
  const groupOf = new Map(questions.map((question) => [question.id, question.group]));
  const inSet = (set: EvalQuestion['set']) => {
    if (!questions.some((question) => question.set === set)) return 'None in this run.';
    return scoreTable(summarise(tries.filter((one) => setOf.get(one.id) === set)));
  };
  const groups = GROUPS.filter((group) => questions.some((question) => question.group === group));
  const ofModel = (model: string) => tries.filter((one) => one.model === model);
  const byGroup = table(
    ['Group', ...models],
    groups.map((group) => [
      group,
      ...models.map((model) => {
        const own = ofModel(model).filter((one) => groupOf.get(one.id) === group);
        return share(own.filter((one) => one.outcome === 'right').length, own.length);
      }),
    ]),
  );
  const close = tooClose(summaries);

  return [
    '# Accuracy by model',
    '',
    `Run on ${date}. ${questions.length} questions, each asked ${times} ${times === 1 ? 'time' : 'times'} on each model, ${tries.length} tries in all. Prompt and schema code: \`${promptCode}\`.`,
    ...[...new Set((input.added ?? []).map((one) => one.date))].flatMap((day) => {
      const names = input.added!.filter((one) => one.date === day).map((one) => escape(one.model));
      return ['', `Added on ${day}, with the same questions and instructions: ${names.join(', ')}.`];
    }),
    '',
    'This page is generated from `evals/results.json` and the reviews in `evals/reviews.json`. Do not edit it by hand.',
    '',
    // Published runs name each model by its exact version, so the table would say everything twice.
    ...(summaries.every((s) => s.model === s.version) ? [] : [table(['Model', 'Exact version'], summaries.map((s) => [s.model, escape(s.version)])), '']),
    '## Score',
    '',
    ...summary(input),
    scoreTable(summaries),
    ...(close.length > 0 ? ['', ...close] : []),
    '',
    '## How a try is scored',
    '',
    table(
      ['Result', 'What it means'],
      [
        ['Right', 'The query means the same as the expected one, or the model asked or said no as expected. The words of a question back are not scored, and neither is the chart.'],
        ['Wrong guess', 'It answered with a query that differs from the expected one, or answered when it should have asked or said no. The worst kind, because the visitor gets a confident answer to a different question.'],
        ['Needless question', 'It asked when the question was already clear.'],
        ['Wrong no', 'It said no to a question it should answer, or gave the wrong reason for a no.'],
        ['Failed', 'It gave nothing usable, even after a second try.'],
      ],
    ),
    '',
    '## Every miss',
    '',
    misses(input, models, snapshot),
    '',
    '## Why each miss happened',
    '',
    'Each miss was compared with the instructions the models were given. The models were not asked why, so each cause is the likely one. No changed instructions were tested.',
    '',
    reviewed(input, reviews),
    '',
    '## Tuning questions',
    '',
    'These were used while the instructions were being written, so a high score is expected.',
    '',
    inSet('tuning'),
    '',
    '## Held-out questions',
    '',
    'These were not run while the instructions were being changed, so they are the fairer test.',
    '',
    inSet('held-out'),
    '',
    '## Right answers by group',
    '',
    groups.length === 0 ? 'None in this run.' : byGroup,
    '',
    '## Charts, second tries and time',
    '',
    'Expected chart counts the right queries that picked the expected chart.',
    '',
    table(
      ['Model', 'Expected chart', 'Second tries', 'Middle time', 'Slowest time'],
      summaries.map((s) => [s.model, share(s.charts, s.queries), share(s.secondTries, s.tries), seconds(s.middleMs), seconds(s.slowestMs)]),
    ),
    '',
    '## Right answers with a different chart',
    '',
    'These count as right, because the numbers are the same. The model picked another chart than the expected one.',
    '',
    countedBy(input, models, (one) => one.outcome === 'right' && one.chart === false),
    '',
    '## Questions that needed a second try',
    '',
    'Code checks each reply. When one is not usable, the model gets the errors and one more try.',
    '',
    countedBy(input, models, (one) => one.secondTry),
    '',
    '## Every question',
    '',
    'How many tries each model got right.',
    '',
    everyQuestion(input, models, snapshot),
    '',
    '## What this does not show',
    '',
    `These are ${questions.length} questions about one made-up person, mostly written by Claude and reviewed by Ahmad, asked in English on one day. They score how each model read the question, not the explanations or the calculator. A few questions apart is not a real difference.`,
    '',
  ].join('\n');
}
