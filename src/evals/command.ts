import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CLAUDE_MESSAGES } from '../agent/claude.ts';
import type { ModelAdapter } from '../agent/model.ts';
import { draftSchema, SYSTEM_PROMPT } from '../agent/prompt.ts';
import type { Snapshot } from '../core/types.ts';
import { resultsPage, type ResultsInput, type Reviews, share, summarise } from './report.ts';
import { askOnce, type EvalModel, runEval, type Try } from './run.ts';
import type { EvalQuestion } from './score.ts';

export const MODEL_NAMES = ['haiku', 'sonnet', 'opus'] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

export interface EvalCommandInput {
  /** The command line after `npm run eval --`. */
  args: string[];
  questions: EvalQuestion[];
  snapshot: Snapshot;
  createModel: (name: ModelName) => ModelAdapter;
  /** The repo root. Tries go in `logs/evals/`, and the results page in `evals/`. */
  folder: string;
  print: (line: string) => void;
  env?: Record<string, string | undefined>;
  now?: () => number;
}

interface Options {
  models: ModelName[];
  times: number;
  heldOut: boolean;
  publish: boolean;
}

/** Asked of each model before the run. It is not in the questions. */
export const CHECK_QUESTION = 'What if my rent goes up $300?';

const OPTIONS_HELP = 'The options are --model, --times, --held-out and --publish.';

/** The options, or the message that says what is wrong with them. */
export function readOptions(args: string[]): Options | string {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      options: {
        model: { type: 'string' },
        times: { type: 'string' },
        'held-out': { type: 'boolean' },
        publish: { type: 'boolean' },
      },
    }));
  } catch {
    return `Unknown option or missing value. ${OPTIONS_HELP}`;
  }
  if (values.publish) {
    if (values.model !== undefined || values.times !== undefined || values['held-out'] !== undefined) {
      return '--publish cannot be combined with other options.';
    }
    return { models: [...MODEL_NAMES], times: 3, heldOut: true, publish: true };
  }
  const models = (values.model ?? 'sonnet').split(',').map((name) => name.trim());
  for (const [index, name] of models.entries()) {
    if (!(MODEL_NAMES as readonly string[]).includes(name)) return '--model takes haiku, sonnet and opus, separated by commas.';
    if (models.indexOf(name) !== index) return `--model lists ${name} twice.`;
  }
  const times = values.times ?? '1';
  if (!/^\d+$/.test(times) || Number(times) < 1 || Number(times) > 10) return '--times takes a whole number from 1 to 10.';
  return { models: models as ModelName[], times: Number(times), heldOut: values['held-out'] === true, publish: false };
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** A short code that changes whenever the prompt or schema does. */
export const promptCode = () => sha256(JSON.stringify([SYSTEM_PROMPT, draftSchema])).slice(0, 8);

const FINISHED = { finished: true };
const LOG_NAME = /^(\d+)-([0-9a-f]+)\.jsonl$/;

/** The tries in a log file, and whether it was finished. A line that does not read, such as one cut short by a stop, is skipped. */
function readLog(file: string): { tries: Try[]; finished: boolean } {
  const tries: Try[] = [];
  let finished = false;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null) continue;
    if ((parsed as { finished?: unknown }).finished === true) finished = true;
    else if (typeof (parsed as Try).id === 'string' && typeof (parsed as Try).model === 'string') tries.push(parsed as Try);
  }
  return { tries, finished };
}

/** The newest unfinished log with this code, or a new file name after every existing one. Never deletes a file. */
function openLog(logs: string, code: string): { file: string; saved: Try[] } {
  fs.mkdirSync(logs, { recursive: true });
  const found = fs
    .readdirSync(logs)
    .flatMap((name) => {
      const match = LOG_NAME.exec(name);
      return match ? [{ name, number: Number(match[1]), code: match[2] }] : [];
    })
    .sort((a, b) => b.number - a.number);
  for (const log of found.filter((log) => log.code === code)) {
    const file = path.join(logs, log.name);
    const { tries, finished } = readLog(file);
    if (finished) continue;
    const text = fs.readFileSync(file, 'utf8');
    // Start on a new line, so a line cut short stays on its own and is skipped.
    if (text !== '' && !text.endsWith('\n')) fs.appendFileSync(file, '\n');
    return { file, saved: tries };
  }
  const number = (found[0]?.number ?? 0) + 1;
  return { file: path.join(logs, `${String(number).padStart(4, '0')}-${code}.jsonl`), saved: [] };
}

/**
 * `npm run eval`. Checks the options, then the API key, then that each model replies, and then asks the questions,
 * saving each try in `logs/evals/` so a stopped run can be continued. Returns the exit code:
 * 0 when every try was made, 1 when it could not start or stopped.
 */
export async function evalCommand(input: EvalCommandInput): Promise<number> {
  const { args, snapshot, createModel, folder, print, env = process.env, now = Date.now } = input;
  const options = readOptions(args);
  if (typeof options === 'string') {
    print(options);
    return 1;
  }
  if (env.ANTHROPIC_API_KEY !== undefined) {
    print(CLAUDE_MESSAGES.apiKey);
    return 1;
  }

  const models: EvalModel[] = options.models.map((name) => ({ name, adapter: createModel(name) }));
  const check: EvalQuestion = { id: 'check', group: 'simple', set: 'tuning', question: CHECK_QUESTION, right: [] };
  const versions: string[] = [];
  const down: string[] = [];
  for (const model of models) {
    const asked = await askOnce(check, model, snapshot);
    if ('unavailable' in asked) down.push(`${model.name}: ${asked.unavailable}`);
    versions.push(model.adapter.version?.() ?? 'unknown');
  }
  if (down.length > 0) {
    print(['Not started, because a model did not reply.', ...down].join('\n'));
    return 1;
  }

  const questions = input.questions.filter((question) => options.heldOut || question.set === 'tuning');
  const code = promptCode();
  const runCode = sha256(JSON.stringify([code, questions, options, versions])).slice(0, 12);
  const { file, saved } = openLog(path.join(folder, 'logs', 'evals'), runCode);
  const total = questions.length * options.times * models.length;
  print(`${total} tries: ${questions.length} questions, ${options.times} each, on ${options.models.join(', ')}.`);
  if (saved.length > 0) print(`Continuing a stopped run. ${saved.length} are already done.`);

  const result = await runEval({
    questions,
    models,
    times: options.times,
    snapshot,
    saved,
    now,
    save: (one) => fs.appendFileSync(file, `${JSON.stringify(one)}\n`),
  });
  if (!result.ok) {
    print(`Stopped after ${result.tries.length} of ${total}. ${result.reason}`);
    print('Run the same command to continue.');
    return 1;
  }
  fs.appendFileSync(file, `${JSON.stringify(FINISHED)}\n`);

  for (const summary of summarise(result.tries)) {
    const missed = [...new Set(result.tries.filter((one) => one.model === summary.model && one.outcome !== 'right').map((one) => one.id))];
    print(`${summary.model}: ${share(summary.counts.right, summary.tries)} right${missed.length > 0 ? `. Missed: ${missed.join(', ')}` : ''}`);
  }

  if (options.publish) {
    const results: ResultsInput = {
      date: new Date(now()).toISOString().slice(0, 10),
      promptCode: code,
      times: options.times,
      questions,
      tries: result.tries,
    };
    const out = path.join(folder, 'evals');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
    // Reviews are written by hand after a run, so a new run has none until someone reads its misses.
    const reviewsFile = path.join(out, 'reviews.json');
    const reviews = fs.existsSync(reviewsFile) ? (JSON.parse(fs.readFileSync(reviewsFile, 'utf8')) as Reviews) : undefined;
    fs.writeFileSync(path.join(out, 'results.md'), resultsPage(results, snapshot, reviews));
    print('Wrote evals/results.md and evals/results.json.');
  }
  return 0;
}
