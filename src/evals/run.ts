import { type ModelAdapter, ModelError } from '../agent/model.ts';
import { type ReadResult, readQuestion } from '../agent/read.ts';
import type { Snapshot } from '../core/types.ts';
import { type EvalQuestion, type Outcome, scoreTry, toQuery } from './score.ts';

/** A model to run the questions on. `name` is how its tries are saved and continued. */
export interface EvalModel {
  name: string;
  adapter: ModelAdapter;
}

/** One question asked once on one model. `time` starts at 1. `ms` counts only the try that got a reply. */
export interface Try {
  model: string;
  version: string;
  id: string;
  time: number;
  outcome: Outcome;
  chart: boolean | null;
  secondTry: boolean;
  ms: number;
  result: ReadResult;
}

/** What `readQuestion` gave, or Claude Code's message when the model was not reached. */
export type Asked = { result: ReadResult; secondTry: boolean } | { unavailable: string };

export interface RunInput {
  questions: EvalQuestion[];
  models: EvalModel[];
  times: number;
  snapshot: Snapshot;
  /** Tries from a stopped run. They are kept and not asked again. */
  saved?: Try[];
  /** Called with each try as it finishes. */
  save: (saved: Try) => void | Promise<void>;
  /** How many questions are asked at the same time. */
  atOnce?: number;
  now?: () => number;
}

export type RunResult = { ok: true; tries: Try[] } | { ok: false; tries: Try[]; reason: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A slow or unreadable reply counts as an outcome. Anything else means the model was not reached. */
const counts = (error: unknown) => error instanceof ModelError && (error.kind === 'timeout' || error.kind === 'unusable');

function versionOf(adapter: ModelAdapter): string {
  try {
    return adapter.version?.() ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Asks one question through `readQuestion`, as the site does. `readQuestion` hides errors,
 * so the adapter is wrapped to see whether the model was reached. Never throws because of a model.
 */
export async function askOnce(question: EvalQuestion, model: EvalModel, snapshot: Snapshot): Promise<Asked> {
  let unavailable: string | undefined;
  const adapter: ModelAdapter = {
    name: model.adapter.name,
    async complete(request) {
      try {
        return await model.adapter.complete(request);
      } catch (error) {
        if (!counts(error)) unavailable = messageOf(error);
        throw error;
      }
    },
  };
  const earlier = question.earlier && {
    question: question.earlier.question,
    query: toQuery(question.earlier.draft, snapshot),
  };
  const { result, attempts } = await readQuestion({
    text: question.question,
    earlier,
    pending: question.pending,
    snapshot,
    model: adapter,
  });
  if (unavailable !== undefined) return { unavailable };
  return { result, secondTry: attempts.length > 1 };
}

/**
 * Asks every question `times` times on every model, `atOnce` at a time, and saves each try as it finishes.
 * A try where the model was not reached is repeated once. If it fails again, or a model's version changes,
 * no new question starts, the ones being asked finish and are saved, and the run stops with the reason.
 * Tries come back in the order of models, then times, then questions. Never throws because of a model.
 */
export async function runEval(input: RunInput): Promise<RunResult> {
  const { questions, models, times, snapshot, saved = [], save, atOnce = 3, now = Date.now } = input;
  const key = (model: string, time: number, id: string) => JSON.stringify([model, time, id]);
  const done = new Map(saved.map((done) => [key(done.model, done.time, done.id), done]));
  const versions = new Map<string, string>();
  for (const done of saved) if (!versions.has(done.model)) versions.set(done.model, done.version);

  const jobs = models.flatMap((model) =>
    Array.from({ length: times }, (_, index) => index + 1).flatMap((time) =>
      questions.map((question) => ({ model, time, question, key: key(model.name, time, question.id) })),
    ),
  );
  const todo = jobs.filter((job) => !done.has(job.key));
  let reason: string | undefined;
  let next = 0;

  async function ask({ model, time, question, key }: (typeof jobs)[number]): Promise<void> {
    let start = now();
    let asked = await askOnce(question, model, snapshot);
    if ('unavailable' in asked) {
      if (reason !== undefined) return;
      start = now();
      asked = await askOnce(question, model, snapshot);
    }
    if ('unavailable' in asked) {
      reason ??= asked.unavailable;
      return;
    }
    const ms = now() - start;
    const version = versionOf(model.adapter);
    const expected = versions.get(model.name);
    if (expected === undefined) versions.set(model.name, version);
    else if (expected !== version) {
      reason ??= `${model.name} answered as version ${version}, but its earlier tries were version ${expected}. Start the run again.`;
      return;
    }
    const { outcome, chart } = scoreTry(question, asked.result, snapshot);
    const asTry: Try = { model: model.name, version, id: question.id, time, outcome, chart, secondTry: asked.secondTry, ms, result: asked.result };
    done.set(key, asTry);
    await save(asTry);
  }

  async function worker(): Promise<void> {
    while (reason === undefined && next < todo.length) await ask(todo[next++]);
  }

  const width = Math.max(1, Math.floor(atOnce) || 1);
  await Promise.all(Array.from({ length: Math.min(width, todo.length) }, worker));
  const tries = jobs.flatMap((job) => done.get(job.key) ?? []);
  return reason === undefined ? { ok: true, tries } : { ok: false, tries, reason };
}
