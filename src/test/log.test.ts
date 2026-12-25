import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ModelAdapter } from '@/agent/model';
import { createLog } from '@/app/log';
import { handleAsk } from '@/server/ask';
import { appendLog } from '@/server/log';
import { sam } from '@/snapshot/sam';

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'whatif-log-'));
});
afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

it('appends one JSON line per entry, each with a time, in a folder it creates', async () => {
  const file = path.join(folder, 'new', 'logs', 'model.jsonl');
  expect(fs.existsSync(path.dirname(file))).toBe(false);
  await appendLog(file, { question: 'a' });
  await appendLog(file, { question: 'b' });
  const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  expect(lines.map((line) => line.question)).toEqual(['a', 'b']);
  for (const line of lines) expect(Number.isNaN(Date.parse(line.time))).toBe(false);
});

it('createLog prints what a failing model said, then appends the entry', async () => {
  const file = path.join(folder, 'model.jsonl');
  const printed = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await createLog(file)({
      kind: 'explanation',
      model: 'Test model',
      question: 'a',
      result: 'none',
      attempts: [{ reply: { text: '$99' }, errors: ['Take out "$99".'] }, { reply: undefined, errors: ['down'] }],
    });
    expect(printed.mock.calls).toEqual([['[whatif] Test model: down']]);
  } finally {
    printed.mockRestore();
  }
  expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ kind: 'explanation', result: 'none' });
});

it('both routes use the one log from src/app/log.ts', () => {
  for (const route of ['ask', 'explain']) {
    const source = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'app', 'api', route, 'route.ts'), 'utf8');
    expect(source).toContain("import { log } from '../../log';");
    expect(source).not.toMatch(/function log|appendLog/);
  }
});

it('rejects when it cannot write, and handleAsk still sends the same answer', async () => {
  const blocker = path.join(folder, 'not-a-folder');
  fs.writeFileSync(blocker, '');
  const file = path.join(blocker, 'model.jsonl');
  await expect(appendLog(file, { question: 'a' })).rejects.toThrow();

  const down: ModelAdapter = { name: 'Test model', complete: () => Promise.reject(new Error('down')) };
  const send = (log: (entry: object) => Promise<void>) =>
    handleAsk(
      new Request('http://localhost:4173/api/ask', {
        method: 'POST',
        headers: { host: 'localhost:4173', origin: 'http://localhost:4173', 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'a' }),
      }),
      { model: down, snapshot: sam, log },
    );
  const failing = await send((entry) => appendLog(file, entry));
  const working = await send((entry) => appendLog(path.join(folder, 'ok.jsonl'), entry));
  expect(failing.status).toBe(200);
  expect(await failing.json()).toEqual(await working.json());
  expect(fs.readFileSync(path.join(folder, 'ok.jsonl'), 'utf8').trimEnd().split('\n')).toHaveLength(1);
});
