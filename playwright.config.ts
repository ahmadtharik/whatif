import { defineConfig } from '@playwright/test';

// Not start:test's own port, so a server left open there is never tested by mistake.
const PORT = '4174';
const TYPED = /(ask|explain|typed|followup|workedout)\.spec\.ts$/;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  // The server reads one typed question at a time, so the tests that send one take turns. The rest run in parallel.
  projects: [
    { name: 'typed', testMatch: TYPED, workers: 1 },
    { name: 'page', testIgnore: TYPED },
  ],
  // The Chrome already on the machine, so no browser is downloaded.
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run start:test',
    env: { PORT },
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
