// Builds the app, then serves it on PORT (default 4173).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const next = require.resolve('next/dist/bin/next');

const build = spawnSync(process.execPath, [next, 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

// The fake model with recorded replies, so no other program is ever started.
process.env.WHATIF_MODEL = 'fake';
// Run the server in this process, so stopping this command stops the server too.
process.argv = [process.execPath, next, 'start', '-p', process.env.PORT || '4173'];
require(next);
