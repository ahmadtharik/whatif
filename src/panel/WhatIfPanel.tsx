'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatDollars, formatPercent, formatPeriod } from '../core/format.ts';
import { DEFAULT_ASSUMPTIONS } from '../core/project.ts';
import type { Query, Snapshot } from '../core/types.ts';
import {
  answerQuestion,
  answerTyped,
  chartTable,
  explainAnswer,
  followUp,
  rerun,
  type Ask,
  type Asked,
  type Card,
  type Explain,
  type Outcome,
  type Settings,
  type Typed,
} from './answer.ts';
import { Chart } from './Chart.tsx';
import { formatCents } from './format.ts';
import type { Question } from './types.ts';

export type { Answer, Ask, Explain, Explanation, Typed, TypedRequest } from './answer.ts';

interface Props {
  snapshot: Snapshot;
  questions: Question[];
  ask: Ask;
  /** Typed questions, only when a model is on. */
  typed?: Typed;
  /** Explanations, only when a model is on. */
  explain?: Explain;
}

interface Entry extends Card {
  id: number;
}

const MAX_TEXT = 500;

export function WhatIfPanel({ snapshot, questions, ask, typed, explain }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  // True after `Start over`, until a question is answered: the next typed question is sent alone.
  const [alone, setAlone] = useState(false);
  const nextId = useRef(0);
  const textId = useId();
  const noteId = useId();
  const followId = useId();
  const box = useRef<HTMLInputElement>(null);
  const answers = useRef<HTMLDivElement>(null);
  const follows = useMemo(() => (alone ? null : followUp(entries, snapshot)), [alone, entries, snapshot]);
  // Explanations are written one at a time, in the order the answers came.
  const explaining = useRef<Promise<void>>(Promise.resolve());
  // How many times each card's settings changed. An explanation asked for before a change is not sent, or its
  // reply is thrown away, even if the settings were changed back.
  const changes = useRef(new Map<number, number>());
  const changesOf = (id: number) => changes.current.get(id) ?? 0;

  function setSettings(id: number, settings: Settings) {
    changes.current.set(id, changesOf(id) + 1);
    setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, settings, explanation: undefined } : entry)));
  }

  function setExplanation(id: number, explanation: Card['explanation']) {
    setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, explanation } : entry)));
  }

  function queueExplanation(explain: Explain, id: number, question: string, query: Query) {
    const asked = changesOf(id);
    explaining.current = explaining.current.then(async () => {
      if (changesOf(id) !== asked) return;
      const explanation = await explainAnswer(explain, question, query);
      if (changesOf(id) === asked) setExplanation(id, explanation);
    });
  }

  /** Asks for an explanation of a card at the query it shows now. */
  function explainCard(explain: Explain, id: number, question: string, query: Query) {
    setExplanation(id, 'writing');
    queueExplanation(explain, id, question, query);
  }

  function startOver() {
    setAlone(true);
    box.current?.focus();
  }

  // Brings a new answer into view once it is worked out. Changing an older answer does not scroll.
  const latest = entries.at(-1);
  const latestReady = latest !== undefined && latest.outcome !== null;
  useEffect(() => {
    if (latestReady) answers.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [latest?.id, latestReady]);

  async function choose(question: Question) {
    const id = nextId.current++;
    setEntries((list) => [...list, { id, question, outcome: null }]);
    setAlone(false);
    const outcome = await answerQuestion(ask, question, snapshot);
    setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, outcome } : entry)));
  }

  /**
   * Sends the typed text, with what it follows. Only spaces are not sent. The text stays in the box, and a
   * `Start over` still applies, if sending failed.
   */
  async function send(typed: Typed) {
    const question = text.trim();
    if (question === '' || reading) return;
    setReading(true);
    const earlier = follows?.earlier;
    const sent = { earlier, pending: follows?.pending };
    const { question: asked, outcome, failed, back } = await answerTyped(typed, question, snapshot, sent);
    const id = nextId.current++;
    const explains = explain !== undefined && outcome.kind === 'result';
    const card = { id, question: asked, readBy: typed.modelName, outcome, explanation: explains ? ('writing' as const) : undefined };
    setEntries((list) => [...list, { ...card, back: back === undefined ? undefined : { ask: back, earlier } }]);
    if (explains) queueExplanation(explain, id, asked.text, outcome.query);
    if (!failed) {
      setText('');
      setAlone(false);
    }
    setReading(false);
  }

  const { annualReturn, yearlyTfsaRoom } = DEFAULT_ASSUMPTIONS;

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="text-lg font-semibold">
          Questions
        </h2>
        {typed && (
          <form
            className="mt-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send(typed);
            }}
          >
            {follows && (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <p id={followId} className="min-w-0 break-words">
                  {follows.line}
                </p>
                <button
                  type="button"
                  onClick={startOver}
                  className="rounded border border-slate-500 bg-white px-3 py-1 hover:bg-slate-100"
                >
                  Start over
                </button>
              </div>
            )}
            <label htmlFor={textId} className="block font-medium">
              Your question
            </label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input
                ref={box}
                id={textId}
                type="text"
                value={text}
                maxLength={MAX_TEXT}
                aria-describedby={follows ? `${followId} ${noteId}` : noteId}
                onChange={(event) => setText(event.target.value)}
                className="min-w-0 flex-1 basis-60 rounded border border-slate-500 bg-white px-3 py-2"
              />
              <button
                type="submit"
                disabled={reading}
                className="rounded border border-slate-500 bg-white px-4 py-2 hover:bg-slate-100 disabled:opacity-50"
              >
                Ask
              </button>
            </div>
            <p id={noteId} className="mt-1 text-sm text-slate-700">
              {explain
                ? 'Claude reads your question and explains the answer. The amounts in the plan are not sent.'
                : 'Claude reads your question. The amounts in the plan are not sent.'}
            </p>
            <p role="status" className="mt-1">
              {reading ? 'Reading your question...' : ''}
            </p>
          </form>
        )}
        <p className="mt-1">
          {typed ? 'Or pick a prepared question.' : 'This demo answers prepared questions only. Pick one to see the answer.'}
        </p>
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
          <AnswerCard
            key={entry.id}
            entry={entry}
            snapshot={snapshot}
            onSettings={(settings) => setSettings(entry.id, settings)}
            onExplain={explain && ((query) => explainCard(explain, entry.id, entry.question.text, query))}
            modelName={typed?.modelName}
          />
        ))}
      </div>
    </div>
  );
}

/** One answer. The panel keeps its settings, so a follow-up can use what the card shows now. */
export function AnswerCard({
  entry,
  snapshot,
  onSettings = () => {},
  onExplain,
  modelName,
}: {
  entry: Entry;
  snapshot: Snapshot;
  onSettings?: (settings: Settings) => void;
  /** Who writes explanations, for a prepared question's card. */
  modelName?: string;
  /** Asks for an explanation of the query the card shows now. Unset when no model is on. */
  onExplain?: (query: Query) => void;
}) {
  const headingId = useId();
  // Takes focus from the Explain button, which goes away once clicked.
  const explanationBox = useRef<HTMLDivElement>(null);
  const [showTable, setShowTable] = useState(false);
  // Null until a control changes.
  const settings = entry.settings ?? null;
  const { question } = entry;
  const first = entry.outcome;
  const outcome = useMemo(
    () => (settings === null ? first : rerun(question, settings, snapshot)),
    [settings, first, question, snapshot],
  );
  const { explanation } = entry;
  // None shown and none being written, so the Explain button is there.
  const noExplanation = explanation === undefined || (explanation !== 'writing' && explanation.kind === 'none');
  const current: Settings | null =
    settings ?? (first?.kind === 'result' ? { value: question.slider?.value ?? 0, months: first.months } : null);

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
          <div ref={explanationBox} tabIndex={-1}>
            {explanation !== undefined && (
              <ExplanationText explanation={explanation} writtenBy={entry.readBy ?? modelName ?? 'Claude'} />
            )}
            {onExplain && noExplanation && (
              <button
                type="button"
                onClick={() => {
                  explanationBox.current?.focus();
                  onExplain(outcome.query);
                }}
                className="mt-2 rounded border border-slate-500 bg-white px-3 py-1 hover:bg-slate-100"
              >
                Explain
              </button>
            )}
          </div>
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
      {current !== null && <Controls question={question} settings={current} onChange={onSettings} />}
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
          <WorkedOut
            question={question.text}
            readBy={entry.readBy ?? 'Prepared question'}
            outcome={outcome}
            template={explanation !== undefined && explanation !== 'writing' && explanation.kind === 'text' ? explanation.template : undefined}
          />
        </>
      )}
    </article>
  );
}

/** The explanation as plain text, with who wrote it. The answers are a live region, so this is announced. */
function ExplanationText({ explanation, writtenBy }: { explanation: NonNullable<Card['explanation']>; writtenBy: string }) {
  if (explanation === 'writing') return <p className="mt-2 text-slate-700">Writing an explanation...</p>;
  if (explanation.kind === 'none') return <p className="mt-2 text-slate-700">No explanation this time.</p>;
  return (
    <div className="mt-2">
      <p className="break-words">{explanation.text}</p>
      <p className="mt-1 text-sm text-slate-700">Written by {writtenBy}. The numbers come from the calculator.</p>
    </div>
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
  question: Asked;
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  const spanId = useId();
  const sliderId = useId();
  const { slider } = question;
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
      {/* A typed answer has no slider. A follow-up changes the amount instead. */}
      {slider && (
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor={sliderId}>{slider.label}</label>
          <input
            id={sliderId}
            type="range"
            min={slider.min}
            max={slider.max}
            step={slider.step}
            value={settings.value}
            aria-valuetext={sliderText(slider, settings.value)}
            onChange={(event) => onChange({ ...settings, value: Number(event.target.value) })}
            className="w-40 min-w-0 accent-blue-700"
          />
          <output htmlFor={sliderId} className="tabular-nums">
            {sliderText(slider, settings.value)}
          </output>
        </div>
      )}
    </div>
  );
}

const WORKED_OUT = 'How this was worked out';

/**
 * The question, who read it, the checked query and the totals, at the card's current settings, and the explanation
 * as the model wrote it while one is shown. Closed at first.
 */
function WorkedOut({
  question,
  readBy,
  outcome,
  template,
}: {
  question: string;
  readBy: string;
  outcome: Extract<Outcome, { kind: 'result' }>;
  template?: string;
}) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const rows: [string, ReactNode][] = [
    ['Question', question],
    ['Read by', readBy],
    ['Query', <pre className="whitespace-pre">{JSON.stringify(outcome.query, null, 2)}</pre>],
    ['Current plan', formatCents(outcome.totals.current)],
    ['Changed plan', formatCents(outcome.totals.changed)],
  ];
  if (template !== undefined) rows.push(['Explanation as written', <span className="break-words">{template}</span>]);
  return (
    <>
      {/* A fixed label, so aria-expanded alone says whether it is open. */}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((shown) => !shown)}
        className="mt-3 block rounded border border-slate-500 bg-white px-3 py-1 hover:bg-slate-100"
      >
        {WORKED_OUT}
      </button>
      {/* Focusable, so long lines can be scrolled with the keyboard. */}
      <div
        id={regionId}
        hidden={!open}
        tabIndex={0}
        role="region"
        aria-label={WORKED_OUT}
        className="mt-3 max-h-96 overflow-auto"
      >
        <dl>
          {rows.map(([term, detail]) => (
            <div key={term} className="mt-2">
              <dt className="font-medium">{term}</dt>
              <dd className="tabular-nums">{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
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
