import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModelAdapter, ModelRequest } from './model.ts';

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

/** Reads `structured_output` from what Claude Code printed, or undefined when there is no usable reply. */
function readReply(stdout: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const result = parsed as Record<string, unknown>;
  if (result.is_error === true || !Object.hasOwn(result, 'structured_output')) return undefined;
  return result.structured_output;
}

/** Asks Claude through the Claude Code command on this computer, signed in with a Claude plan. */
export function createClaudeModel({
  command = ['claude'],
  model = 'sonnet',
  timeoutMs = 60000,
  env = process.env,
}: ClaudeOptions = {}): ModelAdapter {
  return {
    name: `Claude (${model})`,
    complete: (request) =>
      new Promise((resolve, reject) => {
        if (env.ANTHROPIC_API_KEY !== undefined) return reject(new Error(CLAUDE_MESSAGES.apiKey));

        let settled = false;
        const finish = (error: Error | null, value?: unknown) => {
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
          child = spawn(command[0], [...command.slice(1), ...claudeArguments(model, request)], {
            cwd,
            env,
            shell: false,
            stdio: ['pipe', 'pipe', 'ignore'],
            windowsHide: true,
          });
        } catch {
          return finish(new Error(CLAUDE_MESSAGES.notStarted));
        }

        let stdout = '';
        child.stdout?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => (stdout += chunk));
        child.stdout?.on('error', () => {});
        child.on('error', () => {
          child.kill();
          finish(new Error(CLAUDE_MESSAGES.notStarted));
        });
        child.on('close', (code, signal) => {
          const reply = code === 0 ? readReply(stdout) : undefined;
          if (reply === undefined) finish(new Error(CLAUDE_MESSAGES.noReply(code ?? signal)));
          else finish(null, reply);
        });

        timer = setTimeout(() => {
          child.kill();
          finish(new Error(CLAUDE_MESSAGES.timeout(timeoutMs)));
        }, timeoutMs);

        // The process may close standard input early. That shows up as its exit code, not here.
        child.stdin?.on('error', () => {});
        child.stdin?.end(request.prompt);
      }),
  };
}
