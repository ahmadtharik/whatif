import { expect, test, type Locator, type Page } from '@playwright/test';

const QUESTIONS = [
  'What if I add $500 a month to my TFSA?',
  'What if I go to 4 days a week in July?',
  'What if my rent goes up $300?',
  'What if I put it all in my TFSA?',
  'What if I buy a $15,000 car next January?',
  'What if I put a $5,000 bonus in my RRSP?',
  'What if returns are 4%?',
  'What does my plan look like in 10 years?',
];
const [extraTfsa, , , , car, bonus, , tenYears] = QUESTIONS;

async function ask(page: Page, question: string): Promise<Locator> {
  await page.getByRole('button', { name: question }).click();
  const answer = page.getByRole('article', { name: question }).last();
  await expect(answer.getByRole('list', { name: 'Key facts' })).toBeVisible();
  return answer;
}

/** Each row's cells as text, the month or account first. */
async function rows(table: Locator): Promise<string[][]> {
  return table.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => Array.from(tr.querySelectorAll('th, td'), (cell) => cell.textContent?.trim() ?? '')),
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the questions are buttons, with the prepared-only line and the notes always visible', async ({ page }) => {
  for (const question of QUESTIONS) await expect(page.getByRole('button', { name: question })).toBeVisible();
  await expect(page.getByText('This demo answers prepared questions only.')).toBeVisible();
  await expect(page.getByText('Not financial advice')).toBeVisible();
  await expect(page.getByText(/income tax, RRSP refunds, inflation and currency conversion/)).toBeVisible();
  await expect(page.getByText(/Sam is made up/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'WhatIf', level: 1 })).toBeVisible();
});

test('the $500 question shows its reading and key facts', async ({ page }) => {
  const answer = await ask(page, extraTfsa);
  await expect(answer.getByText('Extra $500 a month to TFSA, 5 years, 6% return')).toBeVisible();
  await expect(answer.getByRole('list', { name: 'Key facts' }).getByRole('listitem')).toHaveText([
    'Total after 5 years: $157,126, $2,127 more than the current plan.',
    'TFSA runs out of room in November 2028 (December 2031 in the current plan).',
    'RRSP runs out of room in June 2030.',
    'Emergency target reached in October 2030 (September 2028 in the current plan).',
  ]);
});

test('Show table shows every month to the cent, and Hide table hides it', async ({ page }) => {
  const answer = await ask(page, extraTfsa);
  await answer.getByRole('button', { name: 'Show table' }).click();
  const table = answer.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Current plan', 'Changed plan']);
  const cells = await rows(table);
  expect(cells).toHaveLength(61);
  expect(cells[0]).toEqual(['January 2027', '$41,820.00', '$41,820.00']);
  expect(cells[60]).toEqual(['January 2032', '$154,998.97', '$157,125.84']);
  await answer.getByRole('button', { name: 'Hide table' }).click();
  await expect(table).toHaveCount(0);
});

test('the car question warns that cash goes below zero, and the table shows it', async ({ page }) => {
  const answer = await ask(page, car);
  await expect(answer.getByText('Warning: Cash goes below zero in January 2028.')).toBeVisible();
  await answer.getByRole('button', { name: 'Show table' }).click();
  const cells = await rows(answer.getByRole('table'));
  expect(cells.find((row) => row[0] === 'January 2028')).toEqual(['January 2028', '$13,800.00', '-$1,200.00']);
});

test('the bonus question has a table of accounts, one column per plan', async ({ page }) => {
  const answer = await ask(page, bonus);
  await answer.getByRole('button', { name: 'Show table' }).click();
  const table = answer.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Account', 'Current plan', 'Changed plan']);
  expect(await rows(table)).toEqual([
    ['TFSA', '$87,783.80', '$87,783.80'],
    ['RRSP', '$37,015.18', '$38,078.37'],
    ['Cash', '$30,200.00', '$35,200.00'],
    ['Total', '$154,998.97', '$161,062.16'],
  ]);
});

test('every question can be clicked in turn, and earlier answers still work', async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  await page.waitForLoadState('networkidle');
  page.on('request', (request) => requests.push(request.url()));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  for (const question of QUESTIONS) {
    const answer = await ask(page, question);
    const facts = answer.getByRole('list', { name: 'Key facts' });
    await expect(facts.getByRole('listitem').first()).toHaveText(/^Total after \d+ years?: \$[\d,]+/);
    await expect(answer.getByRole('figure').locator('.recharts-surface')).toBeVisible();
    await expect(answer.getByRole('button', { name: 'Show table' })).toBeVisible();
  }

  const answers = page.getByRole('article');
  await expect(answers).toHaveCount(8);
  await expect(answers.locator('h3')).toHaveText(QUESTIONS);

  const last = page.getByRole('article', { name: tenYears });
  await expect(last.getByText('No changes, 10 years, 6% return')).toBeVisible();
  await expect(last.getByText('Total after 10 years: $294,942.')).toBeVisible();

  const first = answers.first();
  await first.getByRole('button', { name: 'Show table' }).click();
  await expect(first.getByRole('table')).toBeVisible();
  await first.getByRole('button', { name: 'Hide table' }).click();
  await expect(first.getByRole('table')).toHaveCount(0);

  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test('answers are announced to screen readers', async ({ page }) => {
  const log = page.getByRole('log', { name: 'Answers' });
  await expect(log).toHaveAttribute('aria-live', 'polite');
  await ask(page, extraTfsa);
  await expect(log.getByRole('article', { name: extraTfsa })).toBeVisible();
});

test('focus is visible on the buttons', async ({ page }) => {
  await page.getByRole('button', { name: extraTfsa }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const outline = await page
    .getByRole('button', { name: extraTfsa })
    .evaluate((button) => getComputedStyle(button).outlineStyle);
  expect(outline).not.toBe('none');
});

test('at 375 pixels the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const answer = await ask(page, car);
  await answer.getByRole('button', { name: 'Show table' }).click();
  await expect(answer.getByRole('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByText('Not financial advice')).toBeVisible();
});
