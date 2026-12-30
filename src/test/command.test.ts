import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ModelAdapter, ModelError } from '@/agent/model';
import { evalCommand, type EvalCommandInput, type ModelName, readOptions } from '@/evals/command';
import { resultsPage } from '@/evals/report';
import type { EvalQuestion } from '@/evals/score';
import { sam } from '@/snapshot/sam';

const questions = JSON.parse(fs.readFileSync('evals/questions.json', 'utf8')) as EvalQuestion[];
const heldOut = new Set(questions.filter((q) => q.set === 'held-out').map((q) => q.question));

/** A stub that answers every question with its first right answer, and is signed out after `limit` calls. */
function stub(limit = Infinity, version = '1') {
  const state = { calls: 0, created: 0, asked: [] as string[] };
  const createModel = (name: ModelName): ModelAdapter => {
    state.created += 1;
    return {
      name,
      version: () => `${name}-${version}`,
      async complete({ prompt }) {
        if (++state.calls > limit) throw new ModelError('unavailable', 'signed out');
        const text = String((JSON.parse(prompt) as { question: string }).question);
        state.asked.push(text);
        const right = questions.find((q) => q.question === text)?.right[0];
        return !right || right.reply === 'ask' ? { reply: 'ask', ask: 'How much?' } : right;
      },
    };
  };
  return { state, createModel };
}

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
  vi.doUnmock('@/agent/prompt');
  vi.resetModules();
});

function newFolder() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'whatif-eval-test-'));
  folders.push(folder);
  return folder;
}

async function go(folder: string, args: string, model = stub(), more: Partial<EvalCommandInput> = {}, command = evalCommand) {
  const lines: string[] = [];
  const code = await command({
    args: args.split(' ').filter(Boolean),
    questions,
    snapshot: sam,
    createModel: model.createModel,
    folder,
    print: (line) => lines.push(line),
    env: {},
    now: () => Date.UTC(2026, 11, 29),
    ...more,
  });
  return { code, text: lines.join('\n'), ...model.state };
}

const logs = (folder: string) => fs.readdirSync(path.join(folder, 'logs', 'evals')).sort();
const logLines = (folder: string, name: string) =>
  fs.readFileSync(path.join(folder, 'logs', 'evals', name), 'utf8').trim().split('\n');

describe('evalCommand options', () => {
  it.each([
    ['--times 0', '--times takes a whole number from 1 to 10.'],
    ['--times 1.5', '--times takes a whole number from 1 to 10.'],
    ['--times 11', '--times takes a whole number from 1 to 10.'],
    ['--times x', '--times takes a whole number from 1 to 10.'],
    ['--model fable', '--model takes haiku, sonnet and opus, separated by commas.'],
    ['--model sonnet,', '--model takes haiku, sonnet and opus, separated by commas.'],
    ['--model sonnet,haiku,sonnet', '--model lists sonnet twice.'],
    ['--what', 'Unknown option or missing value.'],
    ['--model', 'Unknown option or missing value.'],
    ['extra', 'Unknown option or missing value.'],
    ['--held-out=yes', 'Unknown option or missing value.'],
    ['--publish --times 2', '--publish cannot be combined with other options.'],
    ['--publish --held-out', '--publish cannot be combined with other options.'],
    ['--publish --model opus', '--publish cannot be combined with other options.'],
  ])('%s stops before any model is made', async (args, message) => {
    const r = await go(newFolder(), args);
    expect(r).toMatchObject({ code: 1, created: 0, calls: 0 });
    expect(r.text).toContain(message);
  });

  it.each([
    ['--times 1', 1],
    ['--times 10', 10],
  ])('accepts %s', (args, times) => {
    expect(readOptions(args.split(' '))).toMatchObject({ times });
  });

  it('stops when ANTHROPIC_API_KEY is set, without asking a model', async () => {
    const r = await go(newFolder(), '', stub(), { env: { ANTHROPIC_API_KEY: 'x' } });
    expect(r).toMatchObject({ code: 1, created: 0, calls: 0 });
    expect(r.text).toBe('ANTHROPIC_API_KEY is set. Remove it, so questions use the Claude plan and not paid API access.');
  });

  it('does not start when a model does not reply to the check question', async () => {
    const folder = newFolder();
    const r = await go(folder, '--model haiku,opus', stub(0));
    expect(r.code).toBe(1);
    expect(r.text).toBe('Not started, because a model did not reply.\nhaiku: signed out\nopus: signed out');
    expect(fs.existsSync(path.join(folder, 'logs'))).toBe(false);
  });
});

describe('evalCommand held-out questions', () => {
  it.each(['', '--times 2', '--model haiku,opus'])('never sends one with "%s"', async (args) => {
    const r = await go(newFolder(), args);
    expect(r.code).toBe(0);
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.asked.filter((text) => heldOut.has(text))).toEqual([]);
  });

  it('sends every one with --held-out', async () => {
    const r = await go(newFolder(), '--held-out');
    expect(new Set(r.asked.filter((text) => heldOut.has(text))).size).toBe(17);
  });
});

describe('evalCommand runs', () => {
  it('prints the score and the IDs that were missed', async () => {
    const model = stub();
    const wrong = questions.find((q) => q.set === 'tuning' && q.right.every((a) => a.reply !== 'ask'))!;
    const createModel = (name: ModelName): ModelAdapter => {
      const adapter = model.createModel(name);
      return {
        ...adapter,
        async complete(request) {
          const answer = await adapter.complete(request);
          return JSON.parse(request.prompt).question === wrong.question ? { reply: 'ask', ask: 'How much?' } : answer;
        },
      };
    };
    const r = await go(newFolder(), '', { ...model, createModel });
    expect(r.text).toBe(`33 tries: 33 questions, 1 each, on sonnet.\nsonnet: 32 of 33 (96%) right. Missed: ${wrong.id}`);
  });

  it('starts a new file when a finished run is run again', async () => {
    const folder = newFolder();
    await go(folder, '');
    const again = await go(folder, '');
    expect(again.code).toBe(0);
    expect(again.calls).toBe(34);
    expect(again.text).not.toContain('Continuing');
    const names = logs(folder);
    expect(names).toHaveLength(2);
    for (const name of names) {
      const lines = logLines(folder, name);
      expect(lines).toHaveLength(34);
      expect(JSON.parse(lines.at(-1)!)).toEqual({ finished: true });
    }
  });

  it('continues a stopped run, and asks only what is left', async () => {
    const folder = newFolder();
    const first = await go(folder, '', stub(11));
    expect(first.code).toBe(1);
    expect(first.text).toBe('33 tries: 33 questions, 1 each, on sonnet.\nStopped after 10 of 33. signed out\nRun the same command to continue.');
    const second = await go(folder, '');
    expect(second.code).toBe(0);
    expect(second.text).toContain('Continuing a stopped run. 10 are already done.');
    expect(second.calls).toBe(1 + 23);
    expect(logs(folder)).toHaveLength(1);
  });

  it('continues the newest of two stopped runs with the same code', async () => {
    const folder = newFolder();
    await go(folder, '', stub(11));
    const [older] = logs(folder);
    const newer = older.replace(/^\d+/, '0002');
    const dir = path.join(folder, 'logs', 'evals');
    fs.writeFileSync(path.join(dir, newer), `${logLines(folder, older).slice(0, 5).join('\n')}\n`);
    const r = await go(folder, '');
    expect(r.code).toBe(0);
    expect(r.text).toContain('Continuing a stopped run. 5 are already done.');
    expect(logLines(folder, older)).toHaveLength(10);
    expect(logLines(folder, newer)).toHaveLength(34);
  });

  it('asks again a last line cut short by a stop', async () => {
    const folder = newFolder();
    await go(folder, '', stub(11));
    const [name] = logs(folder);
    const file = path.join(folder, 'logs', 'evals', name);
    const lines = logLines(folder, name);
    fs.writeFileSync(file, `${lines.slice(0, -1).join('\n')}\n${lines.at(-1)!.slice(0, 20)}`);
    const second = await go(folder, '');
    expect(second.text).toContain('9 are already done.');
    expect(second.calls).toBe(1 + 24);
    const tries = logLines(folder, name).flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
    expect(tries.filter((t) => t.id).length).toBe(33);
    expect(tries.at(-1)).toEqual({ finished: true });
  });

  it('starts over when a version has changed since the stop', async () => {
    const folder = newFolder();
    await go(folder, '', stub(11));
    const second = await go(folder, '', stub(Infinity, '2'));
    expect(second.calls).toBe(34);
    expect(second.text).not.toContain('Continuing');
    expect(logs(folder)).toHaveLength(2);
  });

  it('starts over when the questions have changed since the stop', async () => {
    const folder = newFolder();
    await go(folder, '', stub(11));
    const changed = questions.map((q, i) => (i === 0 ? { ...q, note: 'changed' } : q));
    const second = await go(folder, '', stub(), { questions: changed });
    expect(second.calls).toBe(34);
    expect(second.text).not.toContain('Continuing');
  });

  it('starts over when the prompt has changed since the stop', async () => {
    const folder = newFolder();
    await go(folder, '', stub(11));
    vi.resetModules();
    vi.doMock('@/agent/prompt', async (original) => ({
      ...(await original<typeof import('@/agent/prompt')>()),
      SYSTEM_PROMPT: 'A changed prompt.',
    }));
    const { evalCommand: changed } = await import('@/evals/command');
    const second = await go(folder, '', stub(), {}, changed);
    expect(second.calls).toBe(34);
    expect(second.text).not.toContain('Continuing');
  });
});

describe('evalCommand --publish', () => {
  it('writes a page that is made from the JSON, which holds every try', async () => {
    const folder = newFolder();
    const r = await go(folder, '--publish');
    expect(r.code).toBe(0);
    expect(r.text.split('\n').at(-1)).toBe('Wrote evals/results.md and evals/results.json.');
    const json = JSON.parse(fs.readFileSync(path.join(folder, 'evals', 'results.json'), 'utf8'));
    expect(json.tries).toHaveLength(450);
    expect(json.date).toBe('2026-12-29');
    expect(json.promptCode).toMatch(/^[0-9a-f]{8}$/);
    expect(fs.readFileSync(path.join(folder, 'evals', 'results.md'), 'utf8')).toBe(resultsPage(json, sam));
  });

  it('leaves an earlier page as it was when it stops', async () => {
    const folder = newFolder();
    fs.mkdirSync(path.join(folder, 'evals'));
    fs.writeFileSync(path.join(folder, 'evals', 'results.md'), 'earlier');
    const r = await go(folder, '--publish', stub(100));
    expect(r.code).toBe(1);
    expect(fs.readFileSync(path.join(folder, 'evals', 'results.md'), 'utf8')).toBe('earlier');
    expect(fs.existsSync(path.join(folder, 'evals', 'results.json'))).toBe(false);
  });

  it('writes no page without --publish', async () => {
    const folder = newFolder();
    await go(folder, '--held-out --times 3 --model haiku,sonnet,opus');
    expect(fs.existsSync(path.join(folder, 'evals'))).toBe(false);
  });
});
