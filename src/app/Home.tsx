'use client';

import { useMemo } from 'react';
import type { Question } from '@/panel/types';
import { questions } from '@/panel/questions';
import { WhatIfPanel, type Answer, type Typed } from '@/panel/WhatIfPanel';
import { sam as snapshot } from '@/snapshot/sam';
import { explainTyped } from './explain';
import { askTyped } from './typed';

/** A prepared question is looked up, not sent to a model. */
async function ask(question: Question): Promise<Answer> {
  return { kind: 'query', input: question.toQuery(question.slider.value) };
}

/** The panel, with typed questions and their explanations when the server has a model. */
export function Home({ modelName }: { modelName?: string }) {
  const typed = useMemo<Typed | undefined>(
    () => (modelName === undefined ? undefined : { modelName, ask: askTyped }),
    [modelName],
  );
  const explain = modelName === undefined ? undefined : explainTyped;
  return <WhatIfPanel snapshot={snapshot} questions={questions} ask={ask} typed={typed} explain={explain} />;
}
