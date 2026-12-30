import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkExplanation } from '@/agent/explain';
import { SAVED, SAVED_BY, SAVED_ON, savedQuestions } from '@/app/saved';
import { WRITTEN, writtenFor } from '@/app/written';
import { compare } from '@/core/compare';
import { describeQuery } from '@/core/describe';
import { explanationFacts } from '@/core/explain';
import { parseQuery } from '@/core/query';
import type { ResultsInput } from '@/evals/report';
import { readAnswer } from '@/panel/answer';
import { questions } from '@/panel/questions';
import { sam } from '@/snapshot/sam';

const results = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../evals/results.json'), 'utf8')) as ResultsInput;

describe('saved replies', () => {
  it.each(SAVED)('$id is what Sonnet first replied in the published run', ({ id, text, after, result }) => {
    const question = results.questions.find((one) => one.id === id);
    const first = results.tries.find((one) => one.id === id && one.version === 'claude-sonnet-5-5' && one.time === 1);
    expect(text).toBe(question?.question);
    expect(result).toEqual(first?.result);
    expect(first?.outcome).toBe('right');
    expect(questions.find((one) => one.id === after)?.text).toBe(question?.earlier?.question);
  });

  it('names the model and date of that run', () => {
    const version = results.tries.find((one) => one.version === 'claude-sonnet-5-5')?.version;
    expect(SAVED_BY.toLowerCase().replaceAll(/[ .]/g, '-')).toBe(version);
    const date = new Date(`${results.date}T00:00:00Z`);
    expect(SAVED_ON).toBe(date.toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }));
    expect(results.questions).toHaveLength(50);
  });

  it('gives three worked-out answers, a question back and a no', () => {
    expect(savedQuestions.map(({ answer }) => answer.kind)).toEqual(['query', 'query', 'query', 'ask', 'message']);
    expect(savedQuestions.map(({ answer }) => readAnswer(answer, sam).kind)).toEqual(['result', 'result', 'result', 'sentence', 'sentence']);
  });
});

describe('explanations written ahead of time', () => {
  it('has one for each prepared question', () => {
    expect(Object.keys(WRITTEN)).toEqual(questions.map((question) => question.id));
  });

  it.each(questions)('$id passes the same checks as a live one, with every blank filled in', (question) => {
    const parsed = parseQuery(question.toQuery(question.slider.value), sam);
    if (!parsed.ok) throw new Error('does not parse');
    const facts = explanationFacts(sam, parsed.query, compare(sam, parsed.query));
    expect(checkExplanation(WRITTEN[question.id], facts, `${question.text}\n${describeQuery(parsed.query, sam)}`)).toEqual([]);
    const written = writtenFor(question, sam);
    if (written?.kind !== 'text') throw new Error('no text');
    expect(written.text).not.toMatch(/[{}]/);
    expect(written.template).toBe(WRITTEN[question.id]);
  });

  it('gives none for a question it does not know', () => {
    expect(writtenFor({ ...questions[0], id: 'toString' }, sam)).toBeUndefined();
  });
});
