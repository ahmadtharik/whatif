import { defineConfig } from '@playwright/test';

// Not start:test's own port, so a server left open there is never tested by mistake.
const PORT = '4174';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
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
