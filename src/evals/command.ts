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

/** Claude Code's short names. Each means whichever version it uses now, so published runs name exact versions. */
const SHORT_NAMES = ['haiku', 'sonnet', 'opus'];
const EXACT_NAME = /^claude-(haiku|sonnet|opus)-\d+(-\d+)?$/;

/** The models on the results page, in its order. */
export const PUBLISHED = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-opus-5-6'];
const PUBLISHED_TIMES = 3;

export interface EvalCommandInput {
  /** The command line after `npm run eval --`. */
  args: string[];
  questions: EvalQuestion[];
  snapshot: Snapshot;
  createModel: (name: string) => ModelAdapter;
  /** The repo root. Tries go in `logs/evals/`, and the results page in `evals/`. */
  folder: string;
  print: (line: string) => void;
  env?: Record<string, string | undefined>;
  now?: () => number;
}

interface Options {
  models: string[];
  times: number;
  heldOut: boolean;
  publish: boolean;
  /** Adds the models to the published run, and keeps every try already in it. */
  add: boolean;
}

/** Asked of each model before the run. It is not in the questions. */
export const CHECK_QUESTION = 'What if my rent goes up $300?';

const OPTIONS_HELP = 'The options are --model, --times, --held-out, --publish and --add.';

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
        add: { type: 'string' },
      },
    }));
  } catch {
    return `Unknown option or missing value. ${OPTIONS_HELP}`;
  }
  const { publish = false, add } = values;
  const option = publish ? '--publish' : add === undefined ? '--model' : '--add';
  if (option !== '--model' && Object.keys(values).length > 1) return `${option} cannot be combined with other options.`;
  const models = publish ? [...PUBLISHED] : (add ?? values.model ?? 'sonnet').split(',').map((name) => name.trim());
  for (const [index, name] of models.entries()) {
    if (!EXACT_NAME.test(name) && (option === '--add' || !SHORT_NAMES.includes(name))) {
      return option === '--add'
        ? '--add takes exact versions such as claude-opus-5-6, separated by commas.'
        : '--model takes haiku, sonnet, opus or exact versions such as claude-opus-5-6, separated by commas.';
    }
    if (models.indexOf(name) !== index) return `${option} lists ${name} twice.`;
  }
  if (option !== '--model') return { models, times: PUBLISHED_TIMES, heldOut: true, publish, add: !publish };
  const times = values.times ?? '1';
  if (!/^\d+$/.test(times) || Number(times) < 1 || Number(times) > 10) return '--times takes a whole number from 1 to 10.';
  return { models, times: Number(times), heldOut: values['held-out'] === true, publish: false, add: false };
}

/**
 * The published run that `--add` adds to, or why it cannot. The questions, the instructions and the number of times
 * must be the same, or the scores could not be compared.
 */
function publishedRun(file: string, models: string[], questions: EvalQuestion[], code: string): ResultsInput | string {
  if (!fs.existsSync(file)) return 'There is no published run to add to. Run it with --publish first.';
  const run = JSON.parse(fs.readFileSync(file, 'utf8')) as ResultsInput;
  if (run.promptCode !== code) return 'The instructions have changed since the published run, so the scores cannot be compared.';
  if (run.times !== PUBLISHED_TIMES || JSON.stringify(run.questions) !== JSON.stringify(questions)) {
    return 'The questions have changed since the published run, so the scores cannot be compared.';
  }
  const there = models.find((name) => run.tries.some((one) => one.version === name));
  return there === undefined ? run : `${there} is already in the published run.`;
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

  const questions = input.questions.filter((question) => options.heldOut || question.set === 'tuning');
  const code = promptCode();
  const out = path.join(folder, 'evals');
  const resultsFile = path.join(out, 'results.json');
  const published = options.add ? publishedRun(resultsFile, options.models, questions, code) : undefined;
  if (typeof published === 'string') {
    print(published);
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

  if (options.publish || published) {
    const date = new Date(now()).toISOString().slice(0, 10);
    const place = ({ model }: Try) => (PUBLISHED.includes(model) ? PUBLISHED.indexOf(model) : PUBLISHED.length);
    const results: ResultsInput = published
      ? {
          ...published,
          added: [...(published.added ?? []), ...options.models.map((model) => ({ model, date }))],
          // Older runs saved the short names, which now mean other versions.
          tries: [...published.tries.map((one) => ({ ...one, model: one.version })), ...result.tries].sort((x, y) => place(x) - place(y)),
        }
      : { date, promptCode: code, times: options.times, questions, tries: result.tries };
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(resultsFile, `${JSON.stringify(results, null, 2)}\n`);
    // Reviews are written by hand after a run, so a new run has none until someone reads its misses.
    const reviewsFile = path.join(out, 'reviews.json');
    const reviews = fs.existsSync(reviewsFile) ? (JSON.parse(fs.readFileSync(reviewsFile, 'utf8')) as Reviews) : undefined;
    fs.writeFileSync(path.join(out, 'results.md'), resultsPage(results, snapshot, reviews));
    print('Wrote evals/results.md and evals/results.json.');
  }
  return 0;
}
