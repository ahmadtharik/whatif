import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { type ResultsInput, share, summarise } from '@/evals/report';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const readme = read('README.md');

describe('README.md', () => {
  const results = JSON.parse(read('evals/results.json')) as ResultsInput;

  it('has the numbers of the published run in its results table', () => {
    const rows = summarise(results.tries).map((s) => [
      s.version,
      share(s.counts.right, s.tries),
      `${s.always} of ${s.questions}`,
      String(s.counts['wrong-guess']),
      String(s.counts['needless-question']),
      String(s.counts['wrong-no']),
      String(s.counts.failed),
      `${(s.middleMs / 1000).toFixed(1)} s`,
    ]);
    const shown = readme.split('\n').filter((line) => line.startsWith('| claude-'));
    expect(shown.map((line) => line.slice(2, -2).split(' | '))).toEqual(rows);
    const date = new Date(`${results.date}T00:00:00Z`);
    const day = date.toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
    expect(readme).toContain(`${results.questions.length} questions, each asked ${results.times} times on each model, on ${day}.`);
  });

  it('counts the miss it describes', () => {
    const later = results.tries.filter((one) => results.questions.find(({ id }) => id === one.id)?.question === 'How much will I have later?');
    expect(readme).toContain(`In ${later.filter((one) => one.outcome !== 'right').length} of ${later.length} tries, Claude showed 5 years`);
  });

  it('adds up the tickets in the run reports', () => {
    const sum = (label: string) =>
      fs
        .readdirSync(path.join(root, 'reports'))
        .map((name) => Number(new RegExp(`\\| ${label} \\| (\\d+) of`).exec(read(`reports/${name}`))?.[1]))
        .reduce((total, count) => total + count, 0);
    expect(readme).toContain(`built ${sum('Tickets done')} tickets`);
    expect(readme).toContain(`${sum('Done without a human')} of them never stopped to wait for a person`);
  });

  it('links only to files that exist', () => {
    const links = [...readme.matchAll(/\]\(([^)#]+)\)/g)].map((match) => match[1]).filter((link) => !link.startsWith('http'));
    expect(links.length).toBeGreaterThan(5);
    expect(links.filter((link) => !fs.existsSync(path.join(root, link)))).toEqual([]);
  });
});
