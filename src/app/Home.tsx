'use client';

import { useMemo } from 'react';
import { formatMonth } from '@/core/format';
import type { Question } from '@/panel/types';
import { questions } from '@/panel/questions';
import { WhatIfPanel, type Answer, type Typed } from '@/panel/WhatIfPanel';
import { sam as snapshot } from '@/snapshot/sam';
import { explainTyped } from './explain';
import { LINKS } from './links';
import { SAVED_BY, SAVED_ON, savedQuestions } from './saved';
import { askTyped } from './typed';

/** A prepared question is looked up, not sent to a model. */
async function ask(question: Question): Promise<Answer> {
  return { kind: 'query', input: question.toQuery(question.slider.value) };
}

/** Its two plans end far apart, so the first chart makes the point by itself. */
const opening = questions.find((question) => question.id === 'four-days');

const plan = {
  title: "Sam's plan",
  about: `The answers use Sam's money. Sam is made up, and the plan starts in ${formatMonth(snapshot, 0)}.`,
};

const saved = {
  questions: savedQuestions,
  by: SAVED_BY,
  about: (
    <p>
      These replies from {SAVED_BY} are not live. They were saved from a test run on {SAVED_ON}. Five were picked from 50
      questions to show each kind. <a href={LINKS.results}>See every result, misses included</a>.
    </p>
  ),
};

/** The panel for typed questions, when the server has a model. With none, the page shows `Demo` instead. */
export function Home({ modelName }: { modelName: string }) {
  const typed = useMemo<Typed>(() => ({ modelName, ask: askTyped }), [modelName]);
  return (
    <WhatIfPanel
      snapshot={snapshot}
      questions={questions}
      ask={ask}
      typed={typed}
      explain={explainTyped}
      plan={plan}
      opening={opening}
      saved={saved}
    />
  );
}
