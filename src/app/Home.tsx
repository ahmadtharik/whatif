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
import { writtenFor } from './written';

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

/** `modelOn` leaves out how to type a question, because the text box is already there. */
const savedFor = (modelOn: boolean) => ({
  questions: savedQuestions,
  by: SAVED_BY,
  about: (
    <>
      <p>
        These replies from {SAVED_BY} are not live. They were saved from a test run on {SAVED_ON}. Five were picked from 50
        questions to show each kind. <a href={LINKS.results}>See every result, misses included</a>.
      </p>
      {!modelOn && (
        <p className="mt-2">
          To type your own question, <a href={LINKS.run}>run WhatIf on your computer</a>. It needs Claude Code.
        </p>
      )}
    </>
  ),
});

const written = (question: Question) => writtenFor(question, snapshot);

/** The panel, with typed questions and their explanations when the server has a model. */
export function Home({ modelName }: { modelName?: string }) {
  const typed = useMemo<Typed | undefined>(
    () => (modelName === undefined ? undefined : { modelName, ask: askTyped }),
    [modelName],
  );
  const modelOn = modelName !== undefined;
  return (
    <WhatIfPanel
      snapshot={snapshot}
      questions={questions}
      ask={ask}
      typed={typed}
      explain={modelOn ? explainTyped : undefined}
      plan={plan}
      opening={opening}
      saved={savedFor(modelOn)}
      written={modelOn ? undefined : written}
    />
  );
}
