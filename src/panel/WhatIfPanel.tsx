'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatDollars, formatPercent, formatPeriod } from '../core/format.ts';
import { DEFAULT_ASSUMPTIONS } from '../core/project.ts';
import type { Snapshot } from '../core/types.ts';
import { answerQuestion, chartTable, rerun, type Ask, type Outcome, type Settings } from './answer.ts';
import { Chart } from './Chart.tsx';
import { formatCents } from './format.ts';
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

export function WhatIfPanel({ snapshot, questions, ask }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const nextId = useRef(0);
  const answers = useRef<HTMLDivElement>(null);

  // Brings a new answer into view once it is worked out. Changing an older answer does not scroll.
  const latest = entries.at(-1);
  const latestReady = latest !== undefined && latest.outcome !== null;
  useEffect(() => {
    if (latestReady) answers.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [latest?.id, latestReady]);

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

      <div ref={answers} role="log" aria-live="polite" aria-label="Answers" className="space-y-6">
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
  // Null until a control changes. Each card keeps its own.
  const [settings, setSettings] = useState<Settings | null>(null);
  const { question } = entry;
  const first = entry.outcome;
  const outcome = useMemo(
    () => (settings === null ? first : rerun(question, settings, snapshot)),
    [settings, first, question, snapshot],
  );
  const current: Settings | null =
    settings ?? (first?.kind === 'result' ? { value: question.slider.value, months: first.months } : null);

  return (
    <article aria-labelledby={headingId} className="min-w-0 scroll-my-4 rounded border border-slate-300 p-4">
      <h3 id={headingId} className="font-semibold">
        {question.text}
      </h3>
      {outcome === null && <p className="mt-2">Working it out...</p>}
      {outcome?.kind === 'sentence' && <p className="mt-2">{outcome.text}</p>}
      {outcome?.kind === 'result' && (
        <>
          <p className="mt-2">{outcome.reading}</p>
          <Chart chart={outcome.chart} figure={outcome.figure} snapshot={snapshot} />
          <ul aria-label="Key facts" className="mt-2 list-disc pl-5">
            {outcome.facts.map((fact) => (
              <li key={fact.text}>
                {fact.warning && <strong>Warning: </strong>}
                {fact.text}
              </li>
            ))}
          </ul>
        </>
      )}
      {/* Still shown if a change gives no answer, so it can be changed back. */}
      {current !== null && <Controls question={question} settings={current} onChange={setSettings} />}
      {outcome?.kind === 'result' && (
        <>
          {/* The label says whether the table is open, so aria-expanded would announce it twice. */}
          <button
            type="button"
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

const TIME_SPANS = [12, 60, 120, 240, 360];

/** The written value of a slider, such as `$500` or `20%`. */
export function sliderText(slider: Question['slider'], value: number): string {
  return slider.unit === 'dollars' ? formatDollars(value) : formatPercent(value / 100);
}

function Controls({
  question,
  settings,
  onChange,
}: {
  question: Question;
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  const spanId = useId();
  const sliderId = useId();
  const { slider } = question;
  const text = sliderText(slider, settings.value);
  // A query may have a period that is not in the list.
  const spans = TIME_SPANS.includes(settings.months) ? TIME_SPANS : [...TIME_SPANS, settings.months].sort((a, b) => a - b);

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex items-center gap-2">
        <label htmlFor={spanId}>Time span</label>
        <select
          id={spanId}
          value={settings.months}
          onChange={(event) => onChange({ ...settings, months: Number(event.target.value) })}
          className="rounded border border-slate-500 bg-white px-2 py-1"
        >
          {spans.map((months) => (
            <option key={months} value={months}>
              {formatPeriod(months)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <label htmlFor={sliderId}>{slider.label}</label>
        <input
          id={sliderId}
          type="range"
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={settings.value}
          aria-valuetext={text}
          onChange={(event) => onChange({ ...settings, value: Number(event.target.value) })}
          className="w-40 min-w-0 accent-blue-700"
        />
        <output htmlFor={sliderId} className="tabular-nums">
          {text}
        </output>
      </div>
    </div>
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
                  {formatCents(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
