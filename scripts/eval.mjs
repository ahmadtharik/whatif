// `npm run eval`: asks Claude the questions in evals/questions.json through Claude Code and its Claude plan.
// See src/evals/command.ts for the options. Tests never run this file.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClaudeModel } from '../src/agent/claude.ts';
import { evalCommand } from '../src/evals/command.ts';
import { sam } from '../src/snapshot/sam.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const questions = JSON.parse(fs.readFileSync(new URL('../evals/questions.json', import.meta.url), 'utf8'));

process.exitCode = await evalCommand({
  args: process.argv.slice(2),
  questions,
  snapshot: sam,
  createModel: (model) => createClaudeModel({ model }),
  folder: root,
  print: (line) => console.log(line),
});
