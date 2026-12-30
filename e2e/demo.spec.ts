import { expect, test, type Page } from '@playwright/test';

// The site with no model, as visitors to the public demo get it.
const EXAMPLE = 'What if I go to 4 days a week in July?';
const TFSA = 'What if I add $500 a month to my TFSA?';
const CREDIT = 'Written ahead of time by Claude. The numbers come from the calculator.';

const answers = (page: Page) => page.getByRole('log', { name: 'Answers' }).getByRole('article');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('opens with Sam in figures and one answer, and does not scroll or announce it', async ({ page }) => {
  const plan = page.getByRole('region', { name: "Sam's plan" });
  await expect(plan.getByText('Sam is made up')).toBeVisible();
  const figures = await plan.locator('dl > div').evaluateAll((rows) => rows.map((row) => Array.from(row.children, (cell) => cell.textContent)));
  expect(figures).toEqual([
    ['Take-home pay a month', '$6,500'],
    ['Spending a month', '$5,000'],
    ['Cash', '$12,000'],
    ['Emergency target', '$15,000'],
    ['TFSA', '$18,900'],
    ['TFSA room left', '$22,600'],
    ['RRSP', '$10,920'],
    ['RRSP room left', '$18,300'],
  ]);
  await expect(plan.getByText('60% to the TFSA, 30% to the RRSP and 10% to cash')).toBeVisible();

  const example = page.getByRole('region', { name: 'An example answer' }).getByRole('article', { name: EXAMPLE });
  await expect(example.getByText('Total after 5 years: $74,405, $80,594 less than the current plan.')).toBeVisible();
  await expect(example.locator('.recharts-surface')).toBeVisible();
  await expect(example.getByText(CREDIT)).toBeVisible();
  await expect(answers(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a shared link has a title, a sentence and a picture', async ({ page, request }) => {
  const content = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute('content');
  expect(await content('og:title')).toBe('WhatIf');
  expect(await content('og:description')).toContain('Ask a money question in plain English');
  expect(await content('og:image:alt')).toContain('four-day week');
  const image = await request.get(new URL((await content('og:image'))!).pathname);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/png');
});

test('has no text box and no Explain button, and both Claude routes answer 404', async ({ page, request, baseURL }) => {
  await expect(page.getByText('This demo answers prepared questions only.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Explain' })).toHaveCount(0);
  for (const route of ['/api/ask', '/api/explain']) {
    const response = await request.post(route, { headers: { Origin: baseURL! }, data: { text: 'hi' } });
    expect(response.status()).toBe(404);
  }
});

test('an explanation hides when the slider or time span changes, and comes back', async ({ page }) => {
  await page.getByRole('button', { name: TFSA }).click();
  const card = answers(page).last();
  const text = card.getByText(/That is why your total of \$157,126 is \$2,127 more than the current plan\./);
  await expect(text).toBeVisible();

  await card.getByRole('slider').press('ArrowRight');
  await expect(card.locator('output')).toHaveText('$550');
  await expect(text).toHaveCount(0);
  await expect(card.getByText(CREDIT)).toHaveCount(0);
  await card.getByRole('slider').press('ArrowLeft');
  await expect(text).toBeVisible();

  await card.getByRole('combobox', { name: 'Time span' }).selectOption('10 years');
  await expect(text).toHaveCount(0);
  await card.getByRole('combobox', { name: 'Time span' }).selectOption('5 years');
  await expect(text).toBeVisible();
});

test('the example can be changed, and picking its question adds a second card', async ({ page }) => {
  const example = page.getByRole('region', { name: 'An example answer' }).getByRole('article');
  await example.getByRole('slider').press('ArrowRight');
  await expect(example.getByText('Income down 25% from July 2027')).toBeVisible();
  await page.getByRole('button', { name: EXAMPLE }).click();
  await expect(answers(page).getByText('Income down 20% from July 2027')).toBeVisible();
  await expect(example.getByText('Income down 25% from July 2027')).toBeVisible();
});

test('the saved questions show what Claude replied, worked out by the calculator', async ({ page }) => {
  const errors: string[] = [];
  const sent: string[] = [];
  await page.waitForLoadState('networkidle');
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => sent.push(request.url()));
  const saved = page.getByRole('region', { name: 'Typed questions, already answered' });
  await expect(saved.getByText('are not live')).toBeVisible();
  await expect(saved.getByText('Five were picked from 50 questions')).toBeVisible();
  await expect(saved.getByRole('link', { name: 'run WhatIf on your computer' })).toBeVisible();

  const pick = async (question: string) => {
    await saved.getByRole('button', { name: question }).click();
    const card = answers(page).filter({ has: page.getByRole('heading', { name: question, exact: true }) }).last();
    await expect(card.getByText('Saved reply from Claude Sonnet 5.5')).toBeVisible();
    return card;
  };

  const raise = await pick('whats happens if my pay goes up 3 percent in april');
  await expect(raise.getByText('Income up 3% from April 2027, 5 years, 6% return')).toBeVisible();
  await expect(raise.locator('.recharts-surface')).toBeVisible();

  const both = await pick('In July I get a 5% raise and my spending goes up $300 a month.');
  await expect(both.getByText('Income up 5% from July 2027, Expenses up $300 a month from July 2027')).toBeVisible();

  // The follow-up brings the question it follows with it.
  const follow = await pick('what about at 7%');
  await expect(follow.getByText('Extra $500 a month to TFSA, 5 years, 7% return')).toBeVisible();
  await expect(answers(page).nth(2).getByRole('heading')).toHaveText(TFSA);
  await expect(answers(page).nth(3).getByRole('heading')).toHaveText('what about at 7%');

  const vague = await pick('What if I add more each month?');
  await expect(vague.getByText('How much more each month, and into which account (TFSA or RRSP)?')).toBeVisible();
  const stock = await pick('Which stock should I buy right now?');
  await expect(stock.getByText('It does not give advice or say what to buy or sell.')).toBeVisible();
  await expect(stock.locator('figure')).toHaveCount(0);

  await expect(answers(page)).toHaveCount(6);
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});

test('picking several questions quickly answers each one', async ({ page }) => {
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    for (const text of ['what about at 7%', 'What if returns are 4%?', 'what about at 7%']) {
      buttons.find((button) => button.textContent === text)?.click();
    }
  });
  await expect(answers(page)).toHaveCount(5);
  await expect(answers(page).getByRole('list', { name: 'Key facts' })).toHaveCount(5);
});

test('Back to the questions brings them into view', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Back to the questions' })).toHaveCount(0);
  await page.getByRole('button', { name: TFSA }).click();
  await page.getByRole('link', { name: 'Back to the questions' }).click();
  await expect(page.getByRole('heading', { name: 'Questions', exact: true })).toBeInViewport();
});

for (const [name, size] of [
  ['a phone', { width: 375, height: 812 }],
  ['200% zoom on a small laptop', { width: 640, height: 360 }],
] as const) {
  test(`does not scroll sideways on ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'what about at 7%' }).click();
    await expect(answers(page)).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}
