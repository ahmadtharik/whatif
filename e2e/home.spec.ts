import { expect, test } from '@playwright/test';

test('the page loads with no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
  });
  page.on('pageerror', (error) => errors.push(error.message));

  // The icon loads last. Without this wait, a missing one is caught only sometimes.
  await page.goto('/', { waitUntil: 'networkidle' });

  await expect(page.getByRole('heading', { name: 'Ask a money question in plain English', level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});
