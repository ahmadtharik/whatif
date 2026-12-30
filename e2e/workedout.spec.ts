import { expect, test, type Locator, type Page } from '@playwright/test';

// start:test runs the fake model with the replies in src/agent/recorded.ts.
const TFSA = 'What if I put an extra $500 a month into my TFSA?';
const CAR = 'What if I buy a $15,000 car next January?';
const LABEL = 'How this was worked out';

const box = (page: Page) => page.getByRole('textbox', { name: 'Your question' });

/** Types a question, presses Enter, and returns its card once it is answered. */
async function ask(page: Page, text: string): Promise<Locator> {
  const before = await page.getByRole('article').count();
  await box(page).fill(text);
  await box(page).press('Enter');
  await expect(page.getByRole('article')).toHaveCount(before + 1);
  return page.getByRole('article').last();
}

/** Opens the card's region and returns it. */
async function open(card: Locator): Promise<Locator> {
  const button = card.getByRole('button', { name: LABEL });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(card.getByRole('region', { name: LABEL })).toBeHidden();
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return card.getByRole('region', { name: LABEL });
}

/** The detail for each term in the region. */
async function details(region: Locator): Promise<Record<string, string>> {
  const terms = await region.locator('dt').allTextContents();
  const values = await region.locator('dd').allTextContents();
  return Object.fromEntries(terms.map((term, index) => [term, values[index]]));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('a typed answer shows the model, the checked query and the totals', async ({ page }) => {
  const card = await ask(page, TFSA);
  // Wait for the explanation, which adds the last row.
  await expect(card.getByText(/^Written by/)).toBeVisible();
  const region = await open(card);
  const shown = await details(region);
  expect(Object.keys(shown)).toEqual(['Question', 'Read by', 'Query', 'Current plan', 'Changed plan', 'Explanation as written']);
  expect(shown.Question).toBe(TFSA);
  expect(shown['Read by']).toBe('Fake model');
  const query = JSON.parse(shown.Query);
  expect(query.changes).toEqual([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }]);
  expect(query.assumptions).toEqual({ annualReturn: 0.06, yearlyTfsaRoom: 7500, months: 60 });
  expect(shown['Current plan']).toBe('$154,998.97');
  expect(shown['Changed plan']).toBe('$157,125.84');
});

test('a follow-up shows its own query', async ({ page }) => {
  await ask(page, TFSA);
  const shown = await details(await open(await ask(page, 'And at 4%?')));
  expect(JSON.parse(shown.Query).assumptions.annualReturn).toBe(0.04);
  expect(shown['Current plan']).toBe('$146,640.87');
  expect(shown['Changed plan']).toBe('$147,987.99');
});

test('a prepared answer is read by a prepared question', async ({ page }) => {
  await page.getByRole('button', { name: CAR }).click();
  const shown = await details(await open(page.getByRole('article', { name: CAR })));
  expect(shown['Read by']).toBe('Prepared question');
  expect(shown['Current plan']).toBe('$154,998.97');
  expect(shown['Changed plan']).toBe('$139,998.97');
});

test('the query and totals follow the time span and slider, and match the table', async ({ page }) => {
  const card = await ask(page, TFSA);
  const region = await open(card);
  await card.getByLabel('Time span').selectOption({ label: '10 years' });
  await expect(region.locator('dd').nth(3)).toHaveText('$294,941.71');
  const shown = await details(region);
  expect(JSON.parse(shown.Query).assumptions.months).toBe(120);
  expect(shown['Changed plan']).toBe('$298,136.28');
  await card.getByRole('button', { name: 'Show table' }).click();
  await expect(card.locator('tbody tr').last().locator('td')).toHaveText(['$294,941.71', '$298,136.28']);

  await page.getByRole('button', { name: CAR }).click();
  const prepared = page.getByRole('article', { name: CAR });
  const preparedRegion = await open(prepared);
  await prepared.getByRole('slider', { name: 'Price' }).press('ArrowLeft');
  const after = await details(preparedRegion);
  expect(JSON.parse(after.Query).changes[0].amount).toBe(14000);
  expect(after['Changed plan']).toBe('$140,998.97');
});

test('a declined question has no button', async ({ page }) => {
  const card = await ask(page, 'Should I buy Tesla stock?');
  await expect(card.getByRole('button', { name: LABEL })).toHaveCount(0);
});

test('at 375 pixels it opens by keyboard, keeps its label and scrolls inside', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // The first link skips the example answer.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type(TFSA);
  await page.keyboard.press('Enter');
  const card = page.getByRole('article', { name: TFSA });
  const button = card.getByRole('button', { name: LABEL });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  for (let press = 0; press < 40; press++) {
    if (await button.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(button).toHaveText(LABEL);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  const region = card.getByRole('region', { name: LABEL });
  await page.keyboard.press('Tab');
  await expect(region).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  // The query's lines fit at 375 pixels, so add a longer one to check that it scrolls inside the region.
  await region.locator('pre').evaluate((pre) => pre.append(`\n${'"x"'.repeat(100)}`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});
