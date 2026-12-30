import type { Metadata } from 'next';
import type { ResultsInput, Reviews } from '@/evals/report';
import results from '../../../evals/results.json';
import reviews from '../../../evals/reviews.json';
import { LINKS } from '../links';
import { SiteHeader } from '../SiteHeader';
import { score } from './score';
import { Scores } from './Scores';

export const metadata: Metadata = {
  title: 'How accurate WhatIf is',
  description: 'How often Claude models read a money question right, misses included.',
};

const H2 = 'text-[23px] font-semibold tracking-tight';

/** The results of the published run, worked out when the site is built. */
export default function AccuracyPage() {
  const { day, times, questions, models, groups, missed } = score(results as unknown as ResultsInput, reviews as Reviews);
  const missedTries = missed.reduce((sum, one) => sum + one.missed, 0);
  return (
    <div className="mx-auto max-w-[1320px] px-5 pb-20 text-lg sm:px-10">
      <SiteHeader page="accuracy" />
      <main>
        <h1 className="mt-7 max-w-[13em] text-[clamp(2.375rem,5.6vw,5.375rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance">
          How often does Claude read the question right?
        </h1>
        <p className="mt-5 max-w-[62ch]">
          I asked {questions.length} test questions {times} times on each of {models.length} models, on {day}. Each bar is one
          question. An orange bar was misread at least once.
        </p>
        <Scores models={models} questions={questions} times={times} />

        <section aria-labelledby="groups-heading" className="mt-10">
          <h2 id="groups-heading" className={H2}>
            What kinds of question it gets right
          </h2>
          <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-5">
            {groups.map((group) => (
              <div key={group.label} className="flex flex-col-reverse justify-end border-t border-edge pt-3">
                <dt className="text-[17px] leading-snug text-mute">{group.label}</dt>
                <dd className="text-[26px] leading-tight font-semibold tabular-nums">
                  {group.right} of {group.tries}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="misses-heading" className="mt-16">
          <h2 id="misses-heading" className={H2}>
            Every miss, and why
          </h2>
          <p className="mt-3 max-w-[62ch]">
            All {missedTries} misses came from {missed.length} questions. Each was compared with the instructions the
            models were given. The models were not asked why, so each cause is the likely one.
          </p>
          {missed.map(({ id, question, missed: wrong, tries, byModel, review }) => (
            <article key={id} aria-labelledby={`miss-${id}`} className="mt-9 border-t border-edge pt-6">
              <h3 id={`miss-${id}`} className="text-[clamp(1.625rem,2.6vw,2.25rem)] leading-tight font-semibold tracking-tight">
                “{question}”
              </h3>
              <p className="mt-2 text-mute tabular-nums">
                <strong className="text-hot">
                  Missed in {wrong} of {tries} tries.
                </strong>{' '}
                {byModel.join(', ')}.
              </p>
              {review ? (
                <dl className="mt-5 grid gap-x-14 gap-y-6 md:grid-cols-2">
                  {(
                    [
                      ['What happened', review.happened],
                      ['How it was scored', review.scored],
                      ['Likely cause', review.why],
                      ['What was done', review.next],
                    ] as const
                  ).map(([term, text]) => (
                    <div key={term} className="max-w-[58ch]">
                      <dt className="font-bold">{term}</dt>
                      <dd className="mt-1">{text}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-5">Not reviewed yet.</p>
              )}
            </article>
          ))}
        </section>

        <section aria-labelledby="limits-heading" className="mt-16 border-t-2 border-[#6d6b63] pt-6">
          <h2 id="limits-heading" className={H2}>
            What this doesn&apos;t show
          </h2>
          <p className="mt-3 max-w-[62ch]">
            Only {missed.length} questions tell the models apart, so the scores are too close to pick a best one. They are about one made-up person, in English, on one day. They
            cover how a question was read, not the explanations.{' '}
            <a href={LINKS.results}>See all {questions.length} questions and every wrong reply on GitHub</a>.
          </p>
        </section>
      </main>
    </div>
  );
}
