import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { CLAUDE_MESSAGES, claudeFolder, createClaudeModel } from '@/agent/claude';

// The real spawn, watched, so one test can check the default program without starting it.
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return { ...actual, spawn: vi.fn(actual.spawn) };
});

const env = { ...process.env };
delete env.ANTHROPIC_API_KEY;
const request = { system: 'S', prompt: 'P', schema: { type: 'object' } };

/** A stand-in for `claude`: plain node running `script`, with WhatIf's arguments after `--`. */
const stub = (script: string) => [process.execPath, '-e', script, '--'];
const model = (script: string, options: { timeoutMs?: number; model?: string } = {}) =>
  createClaudeModel({ env, command: stub(script), ...options });

const temporary: string[] = [];
afterEach(() => {
  for (const folder of temporary.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

it('passes exactly the agreed arguments, sends the prompt on standard input and runs in its own folder', async () => {
  const echo = `let input = '';
    process.stdin.on('data', (d) => (input += d));
    process.stdin.on('end', () => console.log(JSON.stringify({
      structured_output: { args: process.argv.slice(1), stdin: input, cwd: process.cwd() },
    })));`;
  const claude = model(echo, { model: 'haiku' });
  expect(claude.name).toBe('Claude (haiku)');
  const reply = (await claude.complete({ ...request, prompt: 'What if I save $50 more?' })) as Record<string, unknown>;
  expect(reply.args).toEqual([
    '-p', '--model', 'haiku', '--output-format', 'json', '--json-schema', '{"type":"object"}',
    '--system-prompt', 'S', '--tools', '', '--strict-mcp-config', '--setting-sources', '',
    '--safe-mode', '--no-session-persistence',
  ]);
  expect(reply.args).not.toContain('What if I save $50 more?');
  expect(reply.stdin).toBe('What if I save $50 more?');
  expect(fs.realpathSync(String(reply.cwd))).toBe(fs.realpathSync(claudeFolder()));
});

it('is named after Sonnet by default', () => {
  expect(createClaudeModel({ env }).name).toBe('Claude (sonnet)');
});

it('refuses to start when ANTHROPIC_API_KEY is set', async () => {
  const marker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'whatif-test-')), 'started');
  temporary.push(path.dirname(marker));
  const claude = createClaudeModel({
    env: { ...env, ANTHROPIC_API_KEY: 'x' },
    command: stub(`require('fs').writeFileSync(${JSON.stringify(marker)}, '')`),
  });
  await expect(claude.complete(request)).rejects.toThrow(CLAUDE_MESSAGES.apiKey);
  await new Promise((done) => setTimeout(done, 300));
  expect(fs.existsSync(marker)).toBe(false);
});

it('says Claude Code could not start when the command is missing', async () => {
  const claude = createClaudeModel({ env, command: ['whatif-no-such-program'] });
  await expect(claude.complete(request)).rejects.toThrow(CLAUDE_MESSAGES.notStarted);
});

it('stops the process after the time limit and names the real limit', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'whatif-test-'));
  temporary.push(folder);
  const pidFile = path.join(folder, 'pid');
  const claude = model(`require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 9000)`, {
    timeoutMs: 1500,
  });
  await expect(claude.complete(request)).rejects.toThrow('Claude Code took longer than 1.5 seconds.');
  const pid = Number(fs.readFileSync(pidFile, 'utf8'));
  await expect.poll(() => isRunning(pid), { timeout: 3000 }).toBe(false);
});

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

it('starts claude by default and stops it after 60 seconds', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: Object.assign(new EventEmitter(), { setEncoding: () => {} }),
    stdin: Object.assign(new EventEmitter(), { end: () => {} }),
    kill: vi.fn(),
  });
  vi.mocked(spawn).mockImplementationOnce(() => child as never);
  vi.useFakeTimers();
  try {
    const settled = vi.fn();
    const reply = createClaudeModel({ env }).complete(request);
    reply.catch(settled);
    expect(vi.mocked(spawn).mock.lastCall?.[0]).toBe('claude');
    expect(vi.mocked(spawn).mock.lastCall?.[1]).toContain('sonnet');
    await vi.advanceTimersByTimeAsync(59999);
    expect(settled).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(reply).rejects.toThrow('Claude Code took longer than 60 seconds.');
    expect(child.kill).toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

const noReply = (code: number) => CLAUDE_MESSAGES.noReply(code);

it.each([
  ['output that is not JSON', `console.log('hi')`, 0],
  ['no output at all', ``, 0],
  ['JSON that is not an object', `console.log('[1]')`, 0],
  ['no structured_output', `console.log(JSON.stringify({ result: 'hi' }))`, 0],
  ['is_error true', `console.log(JSON.stringify({ is_error: true, structured_output: {} }))`, 0],
  ['a failing exit code', `console.log(JSON.stringify({ is_error: true, structured_output: {} })); process.exitCode = 1`, 1],
  ['a failing exit code with a reply', `console.log(JSON.stringify({ structured_output: {} })); process.exitCode = 3`, 3],
])('gives no usable reply for %s', async (_, script, code) => {
  await expect(model(script).complete(request)).rejects.toThrow(noReply(code));
});

it('returns structured_output, even when it is null or false', async () => {
  await expect(model(`console.log(JSON.stringify({ structured_output: { reply: 'ask' } }))`).complete(request)).resolves.toEqual({
    reply: 'ask',
  });
  await expect(model(`console.log(JSON.stringify({ structured_output: false }))`).complete(request)).resolves.toBe(false);
});

it('never uses --bare', () => {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '../agent/claude.ts'), 'utf8');
  expect(source).not.toContain('--bare');
});
