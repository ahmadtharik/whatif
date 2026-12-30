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
const [extraTfsa, fourDays, rent, allTfsa, car, bonus, returns, tenYears] = QUESTIONS;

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

// start:test runs the fake model, so the prepared questions are offered after the text box. The page
// without a model is checked in demo.spec.ts.
test('the questions are buttons, with the prepared-questions line and the notes always visible', async ({ page }) => {
  for (const question of QUESTIONS) await expect(page.getByRole('button', { name: question })).toBeVisible();
  await expect(page.getByText('Or pick a prepared question.')).toBeVisible();
  await expect(page.getByText('Not financial advice')).toBeVisible();
  await expect(page.getByText(/income tax, RRSP refunds, inflation and currency conversion/)).toBeVisible();
  await expect(page.getByText(/Sam is made up/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ask a money question in plain English', level: 1 })).toBeVisible();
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

const EXACT = [
  {
    question: fourDays,
    reading: 'Income down 20% from July 2027, 5 years, 6% return',
    facts: [
      'Total after 5 years: $74,405, $80,594 less than the current plan.',
      'TFSA does not run out of room within this period (December 2031 in the current plan).',
      'RRSP does not run out of room within this period (June 2030 in the current plan).',
      'Emergency target not reached within this period (September 2028 in the current plan).',
    ],
  },
  {
    question: rent,
    reading: 'Expenses up $300 a month, 5 years, 6% return',
    facts: [
      'Total after 5 years: $134,706, $20,293 less than the current plan.',
      'TFSA does not run out of room within this period (December 2031 in the current plan).',
      'RRSP runs out of room in April 2031 (June 2030 in the current plan).',
      'Emergency target reached in February 2029 (September 2028 in the current plan).',
    ],
  },
  {
    question: allTfsa,
    reading: 'Split 100% TFSA, 5 years, 6% return',
    facts: [
      'Total after 5 years: $153,301, $1,698 less than the current plan.',
      'TFSA runs out of room in October 2028 (December 2031 in the current plan).',
      'RRSP does not run out of room within this period (June 2030 in the current plan).',
      'Emergency target reached in December 2028 (September 2028 in the current plan).',
    ],
  },
  {
    question: returns,
    reading: 'No changes, 5 years, 4% return',
    facts: [
      'Total after 5 years: $146,641, $8,358 less than the current plan.',
      'TFSA runs out of room in December 2031.',
      'RRSP runs out of room in June 2030.',
      'Emergency target reached in September 2028.',
    ],
  },
];

for (const { question, reading, facts } of EXACT) {
  test(`exact reading and key facts: ${question}`, async ({ page }) => {
    const answer = await ask(page, question);
    await expect(answer.getByText(reading, { exact: true })).toBeVisible();
    await expect(answer.getByRole('list', { name: 'Key facts' }).getByRole('listitem')).toHaveText(facts);
  });
}

test('the all-in-TFSA question has a table of the room left each month', async ({ page }) => {
  const answer = await ask(page, allTfsa);
  await answer.getByRole('button', { name: 'Show table' }).click();
  const table = answer.getByRole('table', { name: 'Contribution room by month' });
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Current plan', 'Changed plan']);
  const cells = await rows(table);
  expect(cells).toHaveLength(61);
  expect(cells[0]).toEqual(['January 2027', '$22,600.00', '$22,600.00']);
  expect(cells[21]).toEqual(['October 2028', '$11,200.00', '$0.00']);
  expect(cells[60]).toEqual(['January 2032', '$6,600.00', '$6,000.00']);
});

test('each new answer comes into view, and changing an older one does not scroll', async ({ page }) => {
  for (const question of QUESTIONS) {
    await ask(page, question);
    await expect(page.getByRole('log').getByRole('heading', { name: question, level: 3 })).toBeInViewport();
  }
  const first = page.getByRole('article', { name: extraTfsa });
  await first.getByRole('slider').scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await first.getByRole('slider').press('ArrowRight');
  await expect(first.locator('output')).toHaveText('$550');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('the table button says whether the table is open once, in its label', async ({ page }) => {
  const answer = await ask(page, car);
  const button = answer.getByRole('button', { name: /table$/ });
  await expect(button).toHaveText('Show table');
  await expect(button).not.toHaveAttribute('aria-expanded');
  await button.click();
  await expect(button).toHaveText('Hide table');
  await expect(button).not.toHaveAttribute('aria-expanded');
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
    await expect(answer.getByRole('figure').locator('.recharts-surface, [data-bar=total]')).toBeVisible();
    await expect(answer.getByRole('button', { name: 'Show table' })).toBeVisible();
  }

  // Not the example answer, which is open at the start.
  const answers = page.getByRole('log', { name: 'Answers' }).getByRole('article');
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
