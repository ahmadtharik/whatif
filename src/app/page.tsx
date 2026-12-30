import { getModel } from './config';
import { Home } from './Home';
import { LINKS } from './links';

// The model is read on each request, so `WHATIF_MODEL` is set when the server runs, not when the site is built.
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      {/* The example answer and its controls come first, so a keyboard needs a way past them. */}
      <a href="#questions-heading" className="sr-only focus:not-sr-only">
        Skip to the questions
      </a>
      <h1 className="text-3xl font-bold">WhatIf</h1>
      <p className="mt-2 max-w-2xl text-lg">
        Ask a money question in plain English and get real numbers, with a chart. Claude reads the question.
        Tested code does the math.
      </p>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        <a href={LINKS.code}>Code on GitHub</a>
        <a href={LINKS.results}>How accurate it is</a>
      </p>
      <Home modelName={getModel()?.name} />
    </main>
  );
}
