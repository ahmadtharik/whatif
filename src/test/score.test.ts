import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ReadResult } from '@/agent/read';
import { type EvalQuestion, type RightAnswer, sameQuery, scoreTry, toQuery } from '@/evals/score';
import { sam } from '@/snapshot/sam';

const LINES = { type: 'lines', metric: 'total' };
const TFSA = { kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 };
const RENT = { kind: 'expenses', amount: { by: 300 } };

const draft = (changes: object[], more: object = {}) => ({ changes, ...more, chart: LINES });
const query = (input: Record<string, unknown>): ReadResult => ({ kind: 'query', input });
const ask: ReadResult = { kind: 'ask', text: 'How much?' };
const decline = (reason: 'advice' | 'not-money' | 'not-supported'): ReadResult => ({ kind: 'decline', reason, text: 'No.' });
const failed: ReadResult = { kind: 'failed', text: 'Sorry.' };

const entry = (right: RightAnswer[]): EvalQuestion => ({ id: 'X', group: 'simple', set: 'tuning', question: 'q', right });
const score = (right: RightAnswer[], result: ReadResult) => scoreTry(entry(right), result, sam);
const same = (a: object, b: object) => sameQuery(toQuery(a, sam), toQuery(b, sam));

describe('scoreTry', () => {
  const right: RightAnswer[] = [{ reply: 'query', query: draft([TFSA, RENT]) }];

  it('gives every outcome', () => {
    expect(score(right, query({ changes: [TFSA, RENT], chart: LINES }))).toEqual({ outcome: 'right', chart: true });
    expect(score(right, query({ changes: [TFSA], chart: LINES }))).toEqual({ outcome: 'wrong-guess', chart: null });
    expect(score(right, ask)).toEqual({ outcome: 'needless-question', chart: null });
    expect(score(right, decline('advice'))).toEqual({ outcome: 'wrong-no', chart: null });
    expect(score(right, failed)).toEqual({ outcome: 'failed', chart: null });
    expect(score([{ reply: 'ask' }], ask)).toEqual({ outcome: 'right', chart: null });
    expect(score([{ reply: 'decline', decline: 'advice' }], decline('advice'))).toEqual({ outcome: 'right', chart: null });
  });

  it('counts the wrong kind of no as wrong-no', () => {
    expect(score([{ reply: 'decline', decline: 'advice' }], decline('not-money')).outcome).toBe('wrong-no');
  });

  it('counts the same changes with another chart as right, with chart false', () => {
    expect(score(right, query({ changes: [TFSA, RENT], chart: { type: 'bars' } }))).toEqual({ outcome: 'right', chart: false });
  });

  it('counts an extra change, a missing change, the wrong account, month or return as a wrong guess', () => {
    const misses = [
      { changes: [TFSA, RENT, { kind: 'income', amount: { by: 100 } }], chart: LINES },
      { changes: [RENT], chart: LINES },
      { changes: [{ ...TFSA, account: 'RRSP' }, RENT], chart: LINES },
      { changes: [{ ...TFSA, from: 3 }, RENT], chart: LINES },
      { changes: [TFSA, RENT], assumptions: { annualReturn: 0.07 }, chart: LINES },
    ];
    for (const miss of misses) expect(score(right, query(miss)).outcome).toBe('wrong-guess');
  });

  it('counts a query that does not parse as failed', () => {
    expect(score(right, query({ changes: 'none', chart: LINES })).outcome).toBe('failed');
  });

  it('accepts a query or a polite no when both are right', () => {
    const both: RightAnswer[] = [
      { reply: 'query', query: draft([RENT]) },
      { reply: 'decline', decline: 'not-supported' },
    ];
    expect(score(both, query({ changes: [RENT], chart: LINES })).outcome).toBe('right');
    expect(score(both, decline('not-supported')).outcome).toBe('right');
    expect(score(both, decline('advice')).outcome).toBe('wrong-no');
    expect(score(both, ask).outcome).toBe('needless-question');
  });

  it('accepts either of two right queries, and checks the chart against the one that matched', () => {
    const two: RightAnswer[] = [
      { reply: 'query', query: draft([RENT]) },
      { reply: 'query', query: { changes: [TFSA], chart: { type: 'room', account: 'TFSA' } } },
    ];
    expect(score(two, query({ changes: [RENT], chart: LINES }))).toEqual({ outcome: 'right', chart: true });
    expect(score(two, query({ changes: [TFSA], chart: { type: 'room', account: 'TFSA' } }))).toEqual({ outcome: 'right', chart: true });
    expect(score(two, query({ changes: [TFSA], chart: LINES }))).toEqual({ outcome: 'right', chart: false });
    expect(score(two, query({ changes: [TFSA, RENT], chart: LINES })).outcome).toBe('wrong-guess');
  });

  it('changes none of its arguments', () => {
    const question = entry(right);
    const result = query({ changes: [TFSA, RENT], chart: LINES });
    const before = structuredClone({ question, result, sam });
    scoreTry(question, result, sam);
    expect({ question, result, sam }).toEqual(before);
  });
});

describe('sameQuery', () => {
  it('ignores the order of changes of different kinds', () => {
    expect(same(draft([TFSA, RENT]), draft([RENT, TFSA]))).toBe(true);
  });

  it('keeps the order of changes of the same kind', () => {
    const percent = { kind: 'expenses', amount: { percent: 10 } };
    expect(same(draft([RENT, percent]), draft([RENT, percent]))).toBe(true);
    expect(same(draft([RENT, percent]), draft([percent, RENT]))).toBe(false);
  });

  it('matches amounts to within a millionth', () => {
    const income = (by: unknown) => draft([{ kind: 'income', amount: { by } }]);
    expect(same(income({ perYear: 10000 }), income(10000 / 12))).toBe(true);
    expect(same(income({ perYear: 10000 }), income(833.3333333))).toBe(true);
    expect(same(income(833.33), income(833.34))).toBe(false);
  });

  it('puts the tolerance at exactly a millionth', () => {
    const income = (by: number) => draft([{ kind: 'income', amount: { by } }]);
    expect(same(income(1000), income(1000.0000005))).toBe(true);
    expect(same(income(1000), income(1000.000002))).toBe(false);
  });

  it('matches a change from now with and without its start month', () => {
    expect(same(draft([TFSA]), draft([{ ...TFSA, from: { inMonths: 1 } }]))).toBe(true);
    expect(same(draft([TFSA]), draft([{ ...TFSA, from: { inMonths: 2 } }]))).toBe(false);
  });

  it('compares assumptions and ignores the chart', () => {
    expect(same(draft([TFSA]), { changes: [TFSA], chart: { type: 'bars' } })).toBe(true);
    expect(same(draft([TFSA]), draft([TFSA], { returnPercent: 6 }))).toBe(true);
    expect(same(draft([TFSA]), draft([TFSA], { years: 10 }))).toBe(false);
  });
});

describe('toQuery', () => {
  it('throws on a draft that is not valid, or a query parseQuery rejects', () => {
    expect(() => toQuery({ changes: [] }, sam)).toThrow();
    expect(() => toQuery(draft([{ kind: 'expenses', amount: { by: 0 } }]), sam)).toThrow();
  });
});

describe('evals/questions.json', () => {
  const file = path.resolve(import.meta.dirname, '../../evals/questions.json');
  const questions = JSON.parse(fs.readFileSync(file, 'utf8')) as EvalQuestion[];

  it('has a valid query for every right answer and every earlier draft', () => {
    let drafts = 0;
    for (const question of questions) {
      const all = question.right.flatMap((answer) => (answer.reply === 'query' ? [answer.query] : []));
      if (question.earlier) all.push(question.earlier.draft);
      for (const one of all) {
        expect(() => toQuery(one, sam), question.id).not.toThrow();
        drafts++;
      }
    }
    expect(drafts).toBe(32 + questions.filter((question) => question.earlier).length);
  });

  it('has unique ids and questions', () => {
    expect(new Set(questions.map((question) => question.id)).size).toBe(questions.length);
    expect(new Set(questions.map((question) => question.question)).size).toBe(questions.length);
  });

  it('has the group and held-out sizes in the spec table', () => {
    const sizes = (group: string) => {
      const inGroup = questions.filter((question) => question.group === group);
      return [inGroup.length, inGroup.filter((question) => question.set === 'held-out').length];
    };
    expect(questions).toHaveLength(50);
    expect(questions.every((question) => question.set === 'tuning' || question.set === 'held-out')).toBe(true);
    expect(sizes('simple')).toEqual([16, 5]);
    expect(sizes('combined')).toEqual([7, 3]);
    expect(sizes('follow-up')).toEqual([8, 2]);
    expect(sizes('should ask')).toEqual([8, 3]);
    expect(sizes('should decline')).toEqual([11, 4]);
  });
});
