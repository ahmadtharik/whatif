import { getModel } from './config';
import { Demo } from './Demo';
import { Home } from './Home';
import { SiteHeader } from './SiteHeader';

// The model is read on each request, so `WHATIF_MODEL` is set when the server runs, not when the site is built.
export const dynamic = 'force-dynamic';

/** The public demo with no model, or the panel with a box for typed questions when one is on. */
export default function Page() {
  const modelName = getModel()?.name;
  return (
    <div className={`mx-auto max-w-[1320px] px-5 pb-20 sm:px-10 ${modelName === undefined ? 'text-lg' : ''}`}>
      {/* The answer and its controls come first, so a keyboard needs a way past them. */}
      <a href="#questions-heading" className="sr-only focus:not-sr-only">
        Skip to the questions
      </a>
      <SiteHeader page="demo" />
      <main>
        {modelName === undefined ? (
          <Demo />
        ) : (
          <>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight">Ask a money question in plain English</h1>
            <Home modelName={modelName} />
          </>
        )}
      </main>
    </div>
  );
}
