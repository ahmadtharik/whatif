import { defineConfig } from '@playwright/test';

// Not start:test's own port, so a server left open there is never tested by mistake.
const PORT = '4174';
/** The same build with no model, as in the public demo. */
const DEMO_PORT = '4175';
const TYPED = /(ask|explain|typed|followup|workedout)\.spec\.ts$/;
const DEMO = /demo\.spec\.ts$/;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  // The server reads one typed question at a time, so the tests that send one take turns. The rest run in parallel.
  projects: [
    { name: 'typed', testMatch: TYPED, workers: 1 },
    { name: 'page', testIgnore: [TYPED, DEMO] },
    { name: 'demo', testMatch: DEMO, use: { baseURL: `http://localhost:${DEMO_PORT}` } },
  ],
  // The Chrome already on the machine, so no browser is downloaded.
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome', screenshot: 'only-on-failure' },
  // They start in this order, so the second one finds the build that the first one made.
  webServer: [
    {
      command: 'npm run start:test',
      env: { PORT },
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx next start -p ${DEMO_PORT}`,
      env: { WHATIF_MODEL: '' },
      url: `http://localhost:${DEMO_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
