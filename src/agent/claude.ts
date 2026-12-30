import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ModelError, type ModelAdapter, type ModelRequest } from './model.ts';

export interface ClaudeOptions {
  /** The program and any arguments that come before WhatIf's own. Started without a shell. */
  command?: string[];
  model?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

export const CLAUDE_MESSAGES = {
  apiKey: 'ANTHROPIC_API_KEY is set. Remove it, so questions use the Claude plan and not paid API access.',
  notStarted: 'Could not start Claude Code. Install it and sign in with: claude auth login',
  timeout: (ms: number) => `Claude Code took longer than ${ms / 1000} seconds.`,
  noReply: (code: number | string | null) =>
    `Claude Code gave no usable reply (exit code ${code}). If you are signed out, run: claude auth login`,
} as const;

/**
 * The arguments after `command`: print mode, JSON out, no tools, no MCP servers, no settings, no saved session.
 * The typed question is never one of them. It goes in through standard input.
 */
export function claudeArguments(model: string, { system, schema }: Omit<ModelRequest, 'prompt'>): string[] {
  return [
    '-p',
    '--model',
    model,
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(schema),
    '--system-prompt',
    system,
    '--tools',
    '',
    '--strict-mcp-config',
    '--setting-sources',
    '',
    '--safe-mode',
    '--no-session-persistence',
  ];
}

/** An empty folder of its own, so Claude Code reads no project files. Created if missing, never deleted. */
export const claudeFolder = () => path.join(os.tmpdir(), 'whatif-claude');

/** The most of Claude Code's own error text that is added to a message. */
const SAID_LIMIT = 300;

/** What Claude Code printed, parsed, or undefined when it is not a JSON object. */
function readOutput(stdout: string): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  return parsed as Record<string, unknown>;
}

/** The `modelUsage` key that names the requested model, or else the first key. */
function readVersion(output: Record<string, unknown>, model: string): string | undefined {
  const usage = output.modelUsage;
  if (typeof usage !== 'object' || usage === null || Array.isArray(usage)) return undefined;
  const keys = Object.keys(usage);
  return keys.find((key) => key.includes(model)) ?? keys[0];
}

type Outcome = { reply: unknown; version: string | undefined } | { error: ModelError };

/** Turns how Claude Code exited and what it printed into a reply or a `ModelError`. */
function readOutcome(code: number | null, signal: string | null, stdout: string, model: string): Outcome {
  const output = readOutput(stdout);
  const isError = output?.is_error === true;
  if (code === 0 && output && !isError && Object.hasOwn(output, 'structured_output')) {
    return { reply: output.structured_output, version: readVersion(output, model) };
  }
  const failed = isError || code !== 0;
  // Reached, but never followed the schema. Any other failure means the model was not reached.
  const neverFollowed = isError && output?.subtype === 'error_max_structured_output_retries';
  const kind = neverFollowed || !failed ? 'unusable' : 'unavailable';
  const said = failed && typeof output?.result === 'string' ? output.result.trim().slice(0, SAID_LIMIT) : '';
  const message = CLAUDE_MESSAGES.noReply(code ?? signal) + (said ? ` (Claude Code said: ${said})` : '');
  return { error: new ModelError(kind, message) };
}

/** Asks Claude through the Claude Code command on this computer, signed in with a Claude plan. */
export function createClaudeModel({
  command = ['claude'],
  model = 'sonnet',
  timeoutMs = 60000,
  env = process.env,
}: ClaudeOptions = {}): ModelAdapter {
  let lastVersion: string | undefined;
  return {
    name: `Claude (${model})`,
    version: () => lastVersion,
    complete: (request) =>
      new Promise((resolve, reject) => {
        if (env.ANTHROPIC_API_KEY !== undefined) return reject(new ModelError('unavailable', CLAUDE_MESSAGES.apiKey));

        let settled = false;
        const finish = (error: ModelError | null, value?: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (error) reject(error);
          else resolve(value);
        };
        let timer: ReturnType<typeof setTimeout> | undefined;

        let child: ChildProcess;
        try {
          const cwd = claudeFolder();
          fs.mkdirSync(cwd, { recursive: true });
          // The comment stops the build from packing the whole project with the server.
          child = spawn(/* turbopackIgnore: true */ command[0], [...command.slice(1), ...claudeArguments(model, request)], {
            cwd,
            env,
            shell: false,
            stdio: ['pipe', 'pipe', 'ignore'],
            windowsHide: true,
          });
        } catch {
          return finish(new ModelError('unavailable', CLAUDE_MESSAGES.notStarted));
        }

        let stdout = '';
        child.stdout?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => (stdout += chunk));
        child.stdout?.on('error', () => {});
        child.on('error', () => {
          child.kill();
          finish(new ModelError('unavailable', CLAUDE_MESSAGES.notStarted));
        });
        child.on('close', (code, signal) => {
          if (settled) return;
          const outcome = readOutcome(code, signal, stdout, model);
          if ('error' in outcome) return finish(outcome.error);
          lastVersion = outcome.version;
          finish(null, outcome.reply);
        });

        timer = setTimeout(() => {
          child.kill();
          finish(new ModelError('timeout', CLAUDE_MESSAGES.timeout(timeoutMs)));
        }, timeoutMs);

        // The process may close standard input early. That shows up as its exit code, not here.
        child.stdin?.on('error', () => {});
        child.stdin?.end(request.prompt);
      }),
  };
}
