'use client';

import { formatMonth } from '@/core/format';
import type { Question } from '@/panel/types';
import { questions } from '@/panel/questions';
import { WhatIfPanel, type Answer } from '@/panel/WhatIfPanel';
import { sam as snapshot } from '@/snapshot/sam';

/** M2 looks up the prepared question. M3 replaces this with a model. */
async function ask(question: Question): Promise<Answer> {
  return { kind: 'query', input: question.toQuery(question.slider.value) };
}

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">WhatIf</h1>
      <p className="mt-2">
        The answers use Sam&apos;s money. Sam is made up, and the plan starts in {formatMonth(snapshot, 0)}.
      </p>
      <WhatIfPanel snapshot={snapshot} questions={questions} ask={ask} />
    </main>
  );
}
