'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatDollars, formatPercent, formatPeriod } from '@/core/format';
import { DEFAULT_ASSUMPTIONS } from '@/core/project';
import { readAnswer, type Asked, type Outcome, type SavedQuestion } from '@/panel/answer';
import { Chart } from '@/panel/Chart';
import { stackEdges } from '@/panel/chartParts';
import { questions } from '@/panel/questions';
import type { Question } from '@/panel/types';
import { ChartTable, sliderText, WorkedOut } from '@/panel/WhatIfPanel';
import { sam as snapshot } from '@/snapshot/sam';
import { LINKS } from './links';
import { NOTES } from './notes';
import { SAVED_BY, savedQuestions } from './saved';
import { writtenFor } from './written';

type Result = Extract<Outcome, { kind: 'result' }>;

/** A question a visitor can pick, with its answer at every slider position worked out by the calculator. */
interface Item {
  id: string;
  question: Asked;
  /** The slider's positions. A saved question has one, with no value. */
  values: number[];
  start: number;
  outcomes: Outcome[];
  saved?: SavedQuestion;
}

function prepared(question: Question): Item {
  const { min, max, step, value } = question.slider;
  const values = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step);
  return {
    id: question.id,
    question,
    values,
    start: values.indexOf(value),
    outcomes: values.map((one) => readAnswer({ kind: 'query', input: question.toQuery(one) }, snapshot)),
  };
}

function savedItem(saved: SavedQuestion): Item {
  const input = saved.answer.kind === 'query' ? saved.answer.input : null;
  return {
    id: saved.id,
    question: { text: saved.text, toQuery: () => input },
    values: [],
    start: 0,
    outcomes: [readAnswer(saved.answer, snapshot)],
    saved,
  };
}

/** Its two plans end far apart, so the first chart makes the point by itself. */
const OPENING = 'four-days';
const SHOWN_FIRST = 4;
const TYPING_STEPS = 24;

type Phase = 'typing' | 'reading' | 'running' | 'done';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The question with the slider's amount in it, when the question names that amount. */
export function textAt({ text, slider }: Asked, value: number | undefined): string {
  if (!slider || value === undefined) return text;
  return text.replace(sliderText(slider, slider.value), () => sliderText(slider, value));
}

/** Every value the chart shows at any slider position, so its scale stays still while the slider moves. */
function chartValues(outcomes: Outcome[]): number[] {
  return outcomes.flatMap((outcome) => {
    if (outcome.kind !== 'result' || outcome.chart.type === 'bars') return [];
    const { type, series } = outcome.chart;
    return type === 'stacked' ? stackEdges(series) : series.flatMap((s) => s.points.map((point) => point.value));
  });
}

/** The amount in large type, the sentence under it, and both totals. Rounded like the key facts. */
function headline({ totals, months }: Result) {
  const gap = Math.round(Math.abs(totals.changed - totals.current));
  const total = (amount: number) => formatDollars(Math.round(amount));
  return {
    big: gap === 0 ? total(totals.changed) : `${formatDollars(gap)} ${totals.changed > totals.current ? 'more' : 'less'}`,
    after: `after ${formatPeriod(months)}`,
    changed: gap === 0 ? undefined : total(totals.changed),
    current: total(totals.current),
  };
}

/** The public demo: one question at a time, answered from replies prepared ahead and a calculator that runs here. */
export function Demo() {
  const items = useMemo(() => [...questions.map(prepared), ...savedQuestions.map(savedItem)], []);
  const [id, setId] = useState(OPENING);
  const [index, setIndex] = useState(() => items.find((item) => item.id === OPENING)!.start);
  const [phase, setPhase] = useState<Phase>('done');
  const [typed, setTyped] = useState(0);
  const [more, setMore] = useState(false);
  // Counts the picks, so that an earlier one stops when the next begins.
  const run = useRef(0);
  const [picks, setPicks] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => void run.current++, []);

  const item = items.find((one) => one.id === id)!;
  const outcome = item.outcomes[index];
  const { question, saved } = item;
  const text = textAt(question, item.values[index]);

  async function pick(next: Item) {
    const mine = ++run.current;
    const stopped = () => run.current !== mine;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setId(next.id);
    setIndex(next.start);
    setPicks(mine);
    setPhase('typing');
    // The button that was clicked leaves the list, so the focus goes to the question it asked.
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    const { length } = next.question.text;
    const steps = calm ? 0 : Math.min(TYPING_STEPS, length);
    for (let step = 0; step < steps; step++) {
      setTyped(Math.ceil((length * step) / steps));
      await wait(24);
      if (stopped()) return;
    }
    setPhase('reading');
    await wait(420);
    if (stopped()) return;
    if (next.outcomes[next.start].kind === 'result') {
      setPhase('running');
      await wait(560);
      if (stopped()) return;
    }
    setPhase('done');
  }

  const others = items.filter((one) => one.id !== id);
  const shown = more ? others : others.slice(0, SHOWN_FIRST);

  return (
    <>
      <p className="mt-2 text-[17px] text-mute">
        You&apos;re asking for <strong className="text-ink">Sam</strong>, who is made up. Sam brings home{' '}
        {formatDollars(snapshot.monthlyIncome)} a month, spends {formatDollars(snapshot.monthlyExpenses)} and has{' '}
        {formatDollars(snapshot.balances.TFSA + snapshot.balances.RRSP + snapshot.emergencyFund)} saved so far.
      </p>
      <h1
        ref={heading}
        tabIndex={-1}
        aria-label={text}
        className="mt-2 grid text-[clamp(2.375rem,5.6vw,5.375rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance"
      >
        {/* Holds the space of the longest version, so nothing moves while it is typed or the slider changes it. */}
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
          {textAt(question, item.values.at(-1))}
        </span>
        <span aria-hidden="true" className={`col-start-1 row-start-1 ${phase === 'typing' ? 'caret' : ''}`}>
          {phase === 'typing' ? text.slice(0, typed) : text}
        </span>
      </h1>

      <div className="mt-5 flex min-h-[38px] flex-wrap items-center gap-2">
        {phase !== 'typing' && <Reading item={item} outcome={outcome} />}
      </div>

      <section aria-label="Answer" className="mt-6 min-h-[24rem]">
        {phase === 'running' && (
          <div className="pt-20">
            <p className="mb-3">Running the numbers</p>
            <div className="load h-0.5 bg-hot" />
          </div>
        )}
        {phase === 'done' && outcome.kind === 'sentence' && (
          <>
            <p className="max-w-[24em] text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
              {outcome.text}
            </p>
            {saved && <SavedNote />}
          </>
        )}
        {phase === 'done' && outcome.kind === 'result' && (
          <Answer key={`${id} ${picks}`} item={item} index={index} outcome={outcome} onIndex={setIndex} />
        )}
      </section>
      <p role="status" className="sr-only">
        {phase === 'done' && picks > 0 && (outcome.kind === 'result' ? `${headline(outcome).big} ${headline(outcome).after}` : outcome.text)}
      </p>

      <section aria-labelledby="questions-heading" className="mt-7 grid gap-x-8 gap-y-4 border-t-2 border-[#6d6b63] pt-5 md:grid-cols-[180px_1fr]">
        <h2 id="questions-heading" className="text-[23px] font-semibold tracking-tight">
          Try another
        </h2>
        <ul className="flex flex-wrap gap-2">
          {shown.map((one) => (
            <li key={one.id}>
              <button
                type="button"
                onClick={() => void pick(one)}
                className="rounded bg-raised px-4 py-2.5 text-left text-[17px] transition-colors hover:bg-hot hover:text-ground active:scale-[0.98]"
              >
                {one.question.text}
                {one.saved?.after && ' (after the TFSA question)'}
              </button>
            </li>
          ))}
          {!more && (
            <li>
              <button
                type="button"
                onClick={() => setMore(true)}
                className="px-4 py-2.5 text-[17px] underline underline-offset-4 hover:text-hot"
              >
                All questions
              </button>
            </li>
          )}
        </ul>
        <p className="text-[15px] text-mute md:col-start-2">
          {more && `The last five are test questions, picked to show each kind of reply from ${SAVED_BY}. `}A prepared demo.
          Claude&apos;s words were saved ahead of time. To type your own question, <a href={LINKS.run}>run WhatIf on your computer</a>.
          Not financial advice.
        </p>
      </section>
    </>
  );
}

/** What the question was understood as, or what kind of reply it got. */
function Reading({ item, outcome }: { item: Item; outcome: Outcome }) {
  const { saved } = item;
  const label = outcome.kind === 'sentence' ? "Claude's reply" : `${saved ? 'Claude' : 'WhatIf'} understood this as`;
  const parts =
    outcome.kind === 'result'
      ? outcome.reading.split(', ')
      : [saved?.answer.kind === 'ask' ? 'Asks for the missing part' : 'Says no to advice'];
  return (
    <>
      <span className="mr-1.5 text-lg">{label}</span>
      <ul aria-label={label} className="flex flex-wrap gap-2">
        {parts.map((part, position) => (
          <li
            key={position}
            className="on-hot pop rounded bg-hot px-3 py-2 font-mono text-[15px] leading-tight text-ground"
            style={{ animationDelay: `${position * 70}ms` }}
          >
            {part}
          </li>
        ))}
      </ul>
    </>
  );
}

function SavedNote() {
  return (
    <p className="mt-4 text-[15px] text-mute">
      Not live. {SAVED_BY} gave this reply in a test run. It is one of 50 test questions.
    </p>
  );
}

function Answer({ item, index, outcome, onIndex }: { item: Item; index: number; outcome: Result; onIndex: (index: number) => void }) {
  const sliderId = useId();
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const { question, saved, values, outcomes } = item;
  const { slider } = question;
  const { big, after, changed, current } = headline(outcome);
  const value = slider ? sliderText(slider, values[index]) : '';
  const warnings = outcome.facts.filter((fact) => fact.warning);

  /** Moves the slider to the position whose line ends nearest the amount the handle was dragged to. */
  const drag = useCallback(
    (amount: number) => {
      const end = ({ chart }: Result) =>
        chart.type === 'lines' ? (chart.series.find((s) => s.key === 'changed')?.points.at(-1)?.value ?? 0) : 0;
      const distance = outcomes.map((one) => (one.kind === 'result' ? Math.abs(end(one) - amount) : Infinity));
      onIndex(distance.indexOf(Math.min(...distance)));
    },
    [outcomes, onIndex],
  );
  const ends = useMemo(
    () => ({ values: chartValues(outcomes), onDrag: slider && outcome.chart.type === 'lines' ? drag : undefined }),
    [outcomes, slider, outcome.chart.type, drag],
  );

  return (
    <>
      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="wipe">
            <Chart chart={outcome.chart} figure={outcome.figure} snapshot={snapshot} ends={ends} tall />
          </div>
          {slider && (
            <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_4.75rem] items-center gap-x-4">
              <label htmlFor={sliderId}>{slider.label}</label>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={values.length - 1}
                value={index}
                aria-valuetext={value}
                onChange={(event) => onIndex(Number(event.target.value))}
                className="range"
              />
              <output htmlFor={sliderId} className="text-right font-bold tabular-nums">
                {value}
              </output>
            </div>
          )}
        </div>

        <div className="lg:order-none">
          <p className="text-[clamp(2.75rem,4.6vw,3.875rem)] leading-none font-semibold tracking-[-0.045em] text-hot tabular-nums">
            {big}
          </p>
          <p className="mt-1.5 text-lg font-semibold">{after}</p>
          <p className="mt-3.5">
            {changed === undefined ? (
              "That's what Sam has if nothing changes."
            ) : (
              <>
                Sam ends up with <strong className="tabular-nums">{changed}</strong> instead of{' '}
                <strong className="tabular-nums">{current}</strong>.
              </>
            )}{' '}
            {NOTES[item.id]?.(value, values[index])}
          </p>
          {warnings.map((fact) => (
            <p key={fact.text} className="mt-3">
              <strong className="text-hot">Warning:</strong> {fact.text}
            </p>
          ))}
          <div className="mt-4 border-t border-edge pt-4">
            {saved ? <SavedNote /> : <Written id={item.id} value={value} atStart={index === item.start} />}
          </div>
        </div>
      </div>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((shown) => !shown)}
        className="mt-6 underline underline-offset-4 hover:text-hot"
      >
        Check the numbers
      </button>
      <div id={detailsId} hidden={!open} className="mt-4 grid gap-x-14 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0">
          <ul aria-label="Key facts" className="list-disc space-y-1 pl-5">
            {outcome.facts.map((fact) => (
              <li key={fact.text}>
                {fact.warning && <strong>Warning: </strong>}
                {fact.text}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[15px] text-mute">
            Unless a question says otherwise, this assumes a {formatPercent(DEFAULT_ASSUMPTIONS.annualReturn)} yearly return,
            0% on cash and {formatDollars(DEFAULT_ASSUMPTIONS.yearlyTfsaRoom)} of new TFSA room each January. It leaves out
            income tax, RRSP refunds, inflation and currency conversion.
          </p>
          <WorkedOut
            question={textAt(question, values[index])}
            readBy={saved ? `${SAVED_BY}, saved reply` : 'Prepared question'}
            outcome={outcome}
          />
        </div>
        {open && <ChartTable outcome={outcome} snapshot={snapshot} />}
      </div>
    </>
  );
}

/** Claude's explanation. It was written for the starting amount, so it always says which amount it is about. */
function Written({ id, value, atStart }: { id: string; value: string; atStart: boolean }) {
  const question = questions.find((one) => one.id === id);
  const written = useMemo(() => question && writtenFor(question, snapshot), [question]);
  if (!question || written?.kind !== 'text') return null;
  const own = sliderText(question.slider, question.slider.value);
  return (
    <>
      <h2 className="font-bold">Claude&apos;s explanation at {own}</h2>
      <p className={`mt-1 text-[17px] ${atStart ? '' : 'text-mute'}`}>{written.text}</p>
      <p className="mt-1.5 text-[15px] text-mute">
        {atStart
          ? 'Written ahead of time by Claude. The numbers come from the calculator.'
          : `You're now at ${value}, so these numbers are for ${own}. The answer above is up to date.`}
      </p>
    </>
  );
}
