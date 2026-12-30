import { describe, expect, it } from 'vitest';
import type { ReadResult } from '@/agent/read';
import { resultsPage, share, summarise } from '@/evals/report';
import type { Try } from '@/evals/run';
import type { EvalQuestion, Outcome } from '@/evals/score';
import { sam } from '@/snapshot/sam';

const RENT = { changes: [{ kind: 'expenses', amount: { by: 300 } }], chart: { type: 'bars' } };
const good: ReadResult = { kind: 'query', input: RENT };
const asked = (text = 'How much?'): ReadResult => ({ kind: 'ask', text });
const no: ReadResult = { kind: 'decline', reason: 'advice', text: 'No.' };

const question = (id: string, set: EvalQuestion['set'], group: EvalQuestion['group'], text = `Question ${id}?`): EvalQuestion => ({
  id,
  group,
  set,
  question: text,
  right:
    group === 'should ask'
      ? [{ reply: 'ask' }]
      : group === 'should decline'
        ? [{ reply: 'decline', decline: 'advice' }]
        : [{ reply: 'query', query: RENT }],
});

const attempt = (model: string, id: string, time: number, outcome: Outcome, result: ReadResult, more: Partial<Try> = {}): Try => ({
  model,
  version: `${model}-1`,
  id,
  time,
  outcome,
  chart: outcome === 'right' && result.kind === 'query' ? true : null,
  secondTry: false,
  ms: 1000,
  result,
  ...more,
});

const QUESTIONS = [question('S1', 'tuning', 'simple', 'What if my rent goes up $300?'), question('A1', 'held-out', 'should ask')];
const TRIES = [
  attempt('haiku', 'S1', 1, 'right', good, { ms: 1000 }),
  attempt('haiku', 'S1', 2, 'needless-question', asked(), { ms: 3000, secondTry: true }),
  attempt('haiku', 'A1', 1, 'right', asked(), { ms: 2000 }),
  attempt('haiku', 'A1', 2, 'right', asked(), { ms: 1500 }),
  attempt('opus', 'S1', 1, 'right', good, { chart: false }),
  attempt('opus', 'S1', 2, 'right', good),
  attempt('opus', 'A1', 1, 'wrong-no', no),
  attempt('opus', 'A1', 2, 'wrong-no', no),
];
const page = (questions = QUESTIONS, tries = TRIES, times = 2) =>
  resultsPage({ date: '2027-01-02', promptCode: 'abc12345', times, questions, tries }, sam);

/** The cells of every table row under a heading, without the header and divider rows. */
function rows(text: string, heading: string): string[][] {
  const lines = text.split('\n');
  const start = lines.indexOf(`## ${heading}`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .filter((line) => line.startsWith('| '))
    .slice(2)
    .map((line) => line.slice(2, -2).split(' | '));
}

describe('share', () => {
  it('puts the count first and rounds down', () => {
    expect(share(0, 0)).toBe('0 of 0');
    expect(share(0, 5)).toBe('0 of 5 (0%)');
    expect(share(299, 300)).toBe('299 of 300 (99%)');
    expect(share(5, 5)).toBe('5 of 5 (100%)');
    expect(share(141, 150)).toBe('141 of 150 (94%)');
  });
});

describe('summarise', () => {
  it('gives one entry per model, in the order they first appear', () => {
    const [haiku, opus] = summarise(TRIES);
    expect(haiku).toEqual({
      model: 'haiku',
      version: 'haiku-1',
      tries: 4,
      counts: { right: 3, 'wrong-guess': 0, 'needless-question': 1, 'wrong-no': 0, failed: 0 },
      questions: 2,
      always: 1,
      queries: 1,
      charts: 1,
      secondTries: 1,
      middleMs: 1750,
      slowestMs: 3000,
    });
    expect(opus).toMatchObject({ model: 'opus', tries: 4, always: 1, queries: 2, charts: 1, secondTries: 0 });
  });

  it('takes the middle time of 1, 2 and 3 tries', () => {
    const times = (...ms: number[]) => summarise(ms.map((one, index) => attempt('m', 'S1', index + 1, 'right', good, { ms: one })))[0];
    expect(times(700).middleMs).toBe(700);
    expect(times(700, 400).middleMs).toBe(550);
    expect(times(900, 100, 300)).toMatchObject({ middleMs: 300, slowestMs: 900 });
    expect(times(10000, 9000, 2000).middleMs).toBe(9000);
  });
});

describe('resultsPage', () => {
  const text = page();

  it('has its parts in order, and the versions and prompt code at the top', () => {
    const headings = text.split('\n').filter((line) => line.startsWith('## '));
    expect(headings).toEqual([
      '## Score',
      '## How a try is scored',
      '## Every miss',
      '## Why each miss happened',
      '## Tuning questions',
      '## Held-out questions',
      '## Right answers by group',
      '## Charts, second tries and time',
      '## Right answers with a different chart',
      '## Questions that needed a second try',
      '## Every question',
      '## What this does not show',
    ]);
    expect(text.indexOf('opus-1')).toBeLessThan(text.indexOf('## Score'));
    expect(text).toContain('`abc12345`');
    expect(text).not.toMatch(/winner|best|NaN|undefined/i);
  });

  it('counts each table from the tries', () => {
    expect(rows(text, 'Score')).toEqual([
      ['haiku', '3 of 4 (75%)', '0 of 4 (0%)', '1 of 4 (25%)', '0 of 4 (0%)', '0 of 4 (0%)', '1 of 2 (50%)'],
      ['opus', '2 of 4 (50%)', '0 of 4 (0%)', '0 of 4 (0%)', '2 of 4 (50%)', '0 of 4 (0%)', '1 of 2 (50%)'],
    ]);
    expect(rows(text, 'Tuning questions')).toEqual([
      ['haiku', '1 of 2 (50%)', '0 of 2 (0%)', '1 of 2 (50%)', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 1 (0%)'],
      ['opus', '2 of 2 (100%)', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 2 (0%)', '1 of 1 (100%)'],
    ]);
    expect(rows(text, 'Held-out questions')).toEqual([
      ['haiku', '2 of 2 (100%)', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 2 (0%)', '1 of 1 (100%)'],
      ['opus', '0 of 2 (0%)', '0 of 2 (0%)', '0 of 2 (0%)', '2 of 2 (100%)', '0 of 2 (0%)', '0 of 1 (0%)'],
    ]);
    expect(rows(text, 'Right answers by group')).toEqual([
      ['simple', '1 of 2 (50%)', '2 of 2 (100%)'],
      ['should ask', '2 of 2 (100%)', '0 of 2 (0%)'],
    ]);
    expect(rows(text, 'Charts, second tries and time')).toEqual([
      ['haiku', '1 of 1 (100%)', '1 of 4 (25%)', '1.8 s', '3.0 s'],
      ['opus', '1 of 2 (50%)', '0 of 4 (0%)', '1.0 s', '1.0 s'],
    ]);
    expect(rows(text, 'Every miss')).toEqual([
      ['S1', 'What if my rent goes up $300?', 'Expenses up $300 a month, 5 years, 6% return', 'haiku', 'Needless question', 'Asked: How much?', '1 of 2'],
      ['A1', 'Question A1?', 'Asks a question', 'opus', 'Wrong no', 'Said no (advice): No.', '2 of 2'],
    ]);
  });

  it('starts with how many were right and where the misses came from', () => {
    expect(text).toContain('5 of 8 (62%) tries were right. The other 3 came from 2 questions: "What if my rent goes up $300?" and "Question A1?".');
    expect(page([QUESTIONS[0]], [attempt('haiku', 'S1', 1, 'right', good)], 1)).toContain('All 1 tries were right.');
  });

  it('lists other charts, second tries and every question', () => {
    expect(rows(text, 'Right answers with a different chart')).toEqual([['S1', 'What if my rent goes up $300?', '0 of 2', '1 of 2']]);
    expect(rows(text, 'Questions that needed a second try')).toEqual([['S1', 'What if my rent goes up $300?', '1 of 2', '0 of 2']]);
    expect(rows(text, 'Every question')).toEqual([
      ['S1', 'simple', 'tuning', 'What if my rent goes up $300?', 'Expenses up $300 a month, 5 years, 6% return', '1 of 2', '2 of 2'],
      ['A1', 'should ask', 'held-out', 'Question A1?', 'Asks a question', '2 of 2', '0 of 2'],
    ]);
  });

  it('explains a miss only with a review of the same run', () => {
    const review = { id: 'A1', happened: 'It said *no*.', scored: 'Mild.', why: 'Unclear.', next: 'Nothing.' };
    const input = { date: '2027-01-02', promptCode: 'abc12345', times: 2, questions: QUESTIONS, tries: TRIES };
    const same = resultsPage(input, sam, { date: '2027-01-02', reviews: [review] });
    expect(same).toContain('### A1: Question A1?\n\nMissed in 2 of 4 tries.\n\n**What happened.** It said \\*no\\*.');
    expect(same).toContain('### S1: What if my rent goes up $300?\n\nMissed in 1 of 4 tries.\n\nNot reviewed yet.');
    const older = resultsPage(input, sam, { date: '2027-01-01', reviews: [review] });
    expect(older).not.toContain('**What happened.**');
    expect(older.match(/Not reviewed yet\./g)).toHaveLength(2);
  });

  it('gives two different misses by one model on one question two rows', () => {
    const tries = [
      attempt('haiku', 'S1', 1, 'needless-question', asked()),
      attempt('haiku', 'S1', 2, 'wrong-no', no),
      attempt('haiku', 'S1', 3, 'needless-question', asked()),
    ];
    const misses = rows(page([QUESTIONS[0]], tries, 3), 'Every miss');
    expect(misses.map((cells) => [cells[4], cells[6]])).toEqual([
      ['Needless question', '2 of 3'],
      ['Wrong no', '1 of 3'],
    ]);
  });

  it('shows questions and model text as typed', () => {
    const odd = question('X1', 'tuning', 'should ask', 'A | b [c](d) *e* <script>');
    const misses = rows(page([odd], [attempt('haiku', 'X1', 1, 'wrong-no', { kind: 'decline', reason: 'advice', text: '_x_ `y`\nz' })], 1), 'Every miss');
    expect(misses).toHaveLength(1);
    expect(misses[0][1]).toBe('A \\| b \\[c](d) \\*e\\* \\<script\\>');
    expect(misses[0][5]).toBe('Said no (advice): \\_x\\_ \\`y\\` z');
  });

  it('names the other groups and misses, and escapes a backslash and a tilde', () => {
    const questions = [question('C1', 'tuning', 'combined'), question('F1', 'tuning', 'follow-up'), question('D1', 'held-out', 'should decline')];
    const tries = [
      attempt('haiku', 'C1', 1, 'wrong-guess', { kind: 'query', input: { changes: 'bad' } }),
      attempt('haiku', 'F1', 1, 'failed', { kind: 'failed', text: 'x' }),
      attempt('haiku', 'D1', 1, 'right', no),
      attempt('haiku', 'D1', 2, 'needless-question', asked('a\\b ~c~')),
    ];
    const text = page(questions, tries, 2);
    expect(rows(text, 'Right answers by group')).toEqual([
      ['combined', '0 of 1 (0%)'],
      ['follow-up', '0 of 1 (0%)'],
      ['should decline', '1 of 2 (50%)'],
    ]);
    expect(rows(text, 'Every miss').map((cells) => [cells[0], cells[2], cells[4], cells[5]])).toEqual([
      ['C1', 'Expenses up $300 a month, 5 years, 6% return', 'Wrong guess', 'A query that does not check'],
      ['F1', 'Expenses up $300 a month, 5 years, 6% return', 'Failed', 'Nothing usable: x'],
      ['D1', 'Says no (advice)', 'Needless question', 'Asked: a\\\\b \\~c\\~'],
    ]);
  });

  it('leaves wrong queries out of the chart counts, joins right answers with or, and keeps tries for unknown IDs', () => {
    const two: EvalQuestion = { ...question('M1', 'tuning', 'should ask'), right: [{ reply: 'ask' }, { reply: 'decline', decline: 'advice' }] };
    const tries = [attempt('m', 'M1', 1, 'wrong-guess', good, { chart: true }), attempt('m', 'Z9', 1, 'failed', { kind: 'failed', text: 'boom' })];
    expect(summarise(tries)[0]).toMatchObject({ queries: 0, charts: 0 });
    const text = page([two], tries, 1);
    expect(text).toContain('each asked 1 time on each model');
    expect(page()).toContain('each asked 2 times on each model');
    expect(rows(text, 'Charts, second tries and time')[0][1]).toBe('0 of 0');
    expect(rows(text, 'Every miss')).toEqual([
      ['M1', 'Question M1?', 'Asks a question or Says no (advice)', 'm', 'Wrong guess', 'Expenses up $300 a month, 5 years, 6% return', '1 of 1'],
      ['Z9', '(not in the questions)', '', 'm', 'Failed', 'Nothing usable: boom', '1 of 1'],
    ]);
  });

  it('says None. with no misses', () => {
    const text = page([QUESTIONS[0]], [attempt('haiku', 'S1', 1, 'right', good)], 1);
    expect(text.split('## Every miss\n\n')[1]).toMatch(/^None\.\n/);
  });

  it('names models 5 apart as too close, and not 6 apart', () => {
    const ids = Array.from({ length: 6 }, (_, index) => `S${index + 1}`);
    const questions = ids.map((id) => question(id, 'tuning', 'simple'));
    const all = (model: string, right: number) =>
      ids.map((id, index) => attempt(model, id, 1, index < right ? 'right' : 'wrong-guess', index < right ? good : asked()));
    expect(page(questions, [...all('a', 5), ...all('b', 0)], 1)).toContain('a and b are 5 questions apart');
    expect(page(questions, [...all('a', 6), ...all('b', 0)], 1)).not.toContain('too close');
    expect(page(questions, [...all('a', 6), ...all('b', 5)], 1)).toContain('a and b are 1 question apart');
  });

  it('works with tuning questions only, and with no tries', () => {
    for (const text of [page([QUESTIONS[0]], TRIES.filter((one) => one.id === 'S1')), page([QUESTIONS[0]], [])]) {
      expect(text).toContain('are the fairer test.\n\nNone in this run.');
      expect(text).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(rows(page([QUESTIONS[0]], TRIES.filter((one) => one.id === 'S1')), 'Tuning questions')).toHaveLength(2);
    const empty = page([QUESTIONS[0]], []);
    expect(empty).toContain('## Score\n\nNone in this run.');
    expect(empty).toContain('so a high score is expected.\n\nNone in this run.');
    expect(page([], [])).toContain('## Right answers by group\n\nNone in this run.');
  });
});
