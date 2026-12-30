import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { modelName, score } from '@/app/accuracy/score';
import { resultsPage, type ResultsInput, type Reviews } from '@/evals/report';
import { sam } from '@/snapshot/sam';

const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, '../../evals', file), 'utf8');
const results = JSON.parse(read('results.json')) as ResultsInput;
const reviews = JSON.parse(read('reviews.json')) as Reviews;

describe('the accuracy page', () => {
  const page = score(results, reviews);

  it('shows the published scores', () => {
    expect(page.day).toBe('December 30, 2026');
    expect(page.models.map(({ name, right, tries, seconds }) => [name, right, tries, seconds])).toEqual([
      ['Haiku 5.5', 147, 150, '2.7'],
      ['Sonnet 5.5', 149, 150, '2.0'],
      ['Sonnet 5.6', 146, 150, '2.1'],
      ['Opus 5.5', 145, 150, '3.5'],
      ['Opus 5.6', 150, 150, '2.3'],
    ]);
    expect(page.models.map(({ misses }) => misses.filter((missed) => missed === 0).length)).toEqual([49, 49, 48, 48, 50]);
    expect(page.groups.map(({ right, tries }) => `${right} of ${tries}`)).toEqual([
      '240 of 240',
      '105 of 105',
      '120 of 120',
      '111 of 120',
      '161 of 165',
    ]);
  });

  it('explains every miss, and only questions that were missed', () => {
    expect(page.missed.map(({ id, missed, tries }) => [id, missed, tries])).toEqual([
      ['A2', 9, 15],
      ['D3', 4, 15],
    ]);
    expect(page.missed.map(({ review }) => review?.id)).toEqual(reviews.reviews.map(({ id }) => id));
    expect(page.missed[1].byModel).toEqual(['Haiku 5.5: 0 of 3', 'Sonnet 5.5: 0 of 3', 'Sonnet 5.6: 2 of 3', 'Opus 5.5: 2 of 3', 'Opus 5.6: 0 of 3']);
  });

  it('leaves out reviews of another run', () => {
    expect(score(results, { ...reviews, date: '2026-01-01' }).missed.map(({ review }) => review)).toEqual([undefined, undefined]);
  });

  it('names a model from its version', () => {
    expect(modelName('claude-opus-5')).toBe('Opus 5');
  });
});

it('evals/results.md is what the results and reviews make', () => {
  expect(read('results.md').replaceAll('\r\n', '\n')).toBe(resultsPage(results, sam, reviews));
});
