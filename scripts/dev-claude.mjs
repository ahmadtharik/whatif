// Starts `next dev` on 127.0.0.1 with typed questions read by Claude, through Claude Code
// on this computer and its Claude plan. Works the same on Windows and Linux: no shell is used.
import { createRequire } from 'node:module';

if (process.env.ANTHROPIC_API_KEY !== undefined) {
  console.error('ANTHROPIC_API_KEY is set. Remove it, so questions use the Claude plan and not paid API access.');
  process.exit(1);
}

const require = createRequire(import.meta.url);
const next = require.resolve('next/dist/bin/next');

process.env.WHATIF_MODEL = 'claude';
// Run the server in this process, so stopping this command stops the server too.
process.argv = [process.execPath, next, 'dev', '-H', '127.0.0.1', ...process.argv.slice(2)];
require(next);
