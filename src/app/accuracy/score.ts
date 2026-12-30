import { summarise, type ResultsInput, type Reviews } from '@/evals/report';
import type { EvalQuestion } from '@/evals/score';

/** `claude-haiku-5-5` as `Haiku 5.5`. */
export function modelName(version: string): string {
  const [family, ...numbers] = version.replace('claude-', '').split('-');
  return `${family[0].toUpperCase()}${family.slice(1)} ${numbers.join('.')}`;
}

/** The groups of test questions, in plain words. */
const GROUPS: [EvalQuestion['group'], string][] = [
  ['simple', 'One change'],
  ['combined', 'Several changes at once'],
  ['follow-up', 'A follow-up'],
  ['should ask', 'Something is missing, so it should ask'],
  ['should decline', 'It should say no'],
];

/** The published run as the accuracy page shows it. Every number on that page comes from here. */
export function score({ date, times, questions, tries }: ResultsInput, reviews: Reviews) {
  const day = new Date(`${date}T00:00:00Z`);
  const wrong = (own: typeof tries) => own.filter((one) => one.outcome !== 'right').length;
  return {
    day: day.toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }),
    times,
    questions: questions.map(({ question }) => question),
    models: summarise(tries).map((model) => ({
      name: modelName(model.version),
      right: model.counts.right,
      tries: model.tries,
      seconds: (model.middleMs / 1000).toFixed(1),
      /** How many tries at each question went wrong, in the order of `questions`. */
      misses: questions.map(
        ({ id }) => tries.filter((one) => one.version === model.version && one.id === id && one.outcome !== 'right').length,
      ),
    })),
    groups: GROUPS.map(([group, label]) => {
      const ids = new Set(questions.filter((one) => one.group === group).map((one) => one.id));
      const own = tries.filter((one) => ids.has(one.id));
      return { label, right: own.length - wrong(own), tries: own.length };
    }),
    /** Every missed question with its review, and how many tries each model missed. */
    missed: questions.flatMap(({ id, question }) => {
      const own = tries.filter((one) => one.id === id);
      if (wrong(own) === 0) return [];
      const review = reviews.date === date ? reviews.reviews.find((one) => one.id === id) : undefined;
      const byModel = [...new Set(own.map((one) => one.version))].map((version) => {
        const mine = own.filter((one) => one.version === version);
        return `${modelName(version)}: ${wrong(mine)} of ${mine.length}`;
      });
      return [{ id, question, missed: wrong(own), tries: own.length, byModel, review }];
    }),
  };
}
