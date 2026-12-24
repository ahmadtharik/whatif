import { formatMonth } from '@/core/format';
import { getModel, snapshot } from './config';
import { Home } from './Home';

// The model is read on each request, so `WHATIF_MODEL` is set when the server runs, not when the site is built.
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">WhatIf</h1>
      <p className="mt-2">
        The answers use Sam&apos;s money. Sam is made up, and the plan starts in {formatMonth(snapshot, 0)}.
      </p>
      <Home modelName={getModel()?.name} />
    </main>
  );
}
