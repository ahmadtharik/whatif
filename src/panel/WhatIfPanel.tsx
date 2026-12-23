'use client';

import { useId, useRef, useState } from 'react';
import { formatDollars, formatPercent } from '../core/format.ts';
import { DEFAULT_ASSUMPTIONS } from '../core/project.ts';
import type { Snapshot } from '../core/types.ts';
import { answerQuestion, chartTable, type Ask, type Outcome } from './answer.ts';
import type { Question } from './types.ts';

export type { Answer, Ask } from './answer.ts';

interface Props {
  snapshot: Snapshot;
  questions: Question[];
  ask: Ask;
}

interface Entry {
  id: number;
  question: Question;
  /** Null while the answer is being worked out. */
  outcome: Outcome | null;
}

/** The table shows every amount to the cent, as in the chart data. */
const cents = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function WhatIfPanel({ snapshot, questions, ask }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const nextId = useRef(0);

  async function choose(question: Question) {
    const id = nextId.current++;
    setEntries((list) => [...list, { id, question, outcome: null }]);
    const outcome = await answerQuestion(ask, question, snapshot);
    setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, outcome } : entry)));
  }

  const { annualReturn, yearlyTfsaRoom } = DEFAULT_ASSUMPTIONS;

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="text-lg font-semibold">
          Questions
        </h2>
        <p className="mt-1">This demo answers prepared questions only. Pick one to see the answer.</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {questions.map((question) => (
            <li key={question.id}>
              <button
                type="button"
                onClick={() => void choose(question)}
                className="rounded border border-slate-500 bg-white px-3 py-2 text-left hover:bg-slate-100"
              >
                {question.text}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-slate-700">
        Unless a question says otherwise, this assumes a {formatPercent(annualReturn)} yearly return, 0% on cash and{' '}
        {formatDollars(yearlyTfsaRoom)} of new TFSA room each January. It leaves out income tax, RRSP refunds,
        inflation and currency conversion. Not financial advice.
      </p>

      <div role="log" aria-live="polite" aria-label="Answers" className="space-y-6">
        {entries.map((entry) => (
          <AnswerCard key={entry.id} entry={entry} snapshot={snapshot} />
        ))}
      </div>
    </div>
  );
}

export function AnswerCard({ entry, snapshot }: { entry: Entry; snapshot: Snapshot }) {
  const headingId = useId();
  const [showTable, setShowTable] = useState(false);
  const { outcome } = entry;

  return (
    <article aria-labelledby={headingId} className="min-w-0 rounded border border-slate-300 p-4">
      <h3 id={headingId} className="font-semibold">
        {entry.question.text}
      </h3>
      {outcome === null && <p className="mt-2">Working it out...</p>}
      {outcome?.kind === 'sentence' && <p className="mt-2">{outcome.text}</p>}
      {outcome?.kind === 'result' && (
        <>
          <p className="mt-2">{outcome.reading}</p>
          <ul aria-label="Key facts" className="mt-2 list-disc pl-5">
            {outcome.facts.map((fact) => (
              <li key={fact.text}>
                {fact.warning && <strong>Warning: </strong>}
                {fact.text}
              </li>
            ))}
          </ul>
          <button
            type="button"
            aria-expanded={showTable}
            onClick={() => setShowTable((shown) => !shown)}
            className="mt-3 rounded border border-slate-500 bg-white px-3 py-1 hover:bg-slate-100"
          >
            {showTable ? 'Hide table' : 'Show table'}
          </button>
          {showTable && <ChartTable outcome={outcome} snapshot={snapshot} />}
        </>
      )}
    </article>
  );
}

function ChartTable({ outcome, snapshot }: { outcome: Extract<Outcome, { kind: 'result' }>; snapshot: Snapshot }) {
  const table = chartTable(outcome.chart, snapshot);
  return (
    // Focusable, so the table can be scrolled with the keyboard.
    <div tabIndex={0} role="region" aria-label={table.caption} className="mt-3 max-h-96 overflow-auto">

      <table className="w-full text-right tabular-nums">
        <caption className="sr-only">{table.caption}</caption>
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th key={column} scope="col" className={`p-2 ${index === 0 ? 'text-left' : ''}`}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.label} className="border-t">
              <th scope="row" className="p-2 text-left font-normal whitespace-nowrap">
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td key={table.columns[index + 1]} className="p-2 whitespace-nowrap">
                  {cents.format(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
