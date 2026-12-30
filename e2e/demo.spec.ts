import { expect, test, type Page } from '@playwright/test';

// The site with no model, as visitors to the public demo get it.
const OPENING = 'What if I go to 4 days a week in July?';
const TFSA = 'What if I add $500 a month to my TFSA?';
const CREDIT = 'Written ahead of time by Claude. The numbers come from the calculator.';

const answer = (page: Page) => page.getByRole('region', { name: 'Answer' });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** Picks a question and waits for its answer. */
async function pick(page: Page, question: string) {
  const all = page.getByRole('button', { name: 'All questions' });
  if (await all.isVisible()) await all.click();
  await page.getByRole('button', { name: question }).click();
  await expect(answer(page).locator('p').first()).not.toHaveText('Running the numbers');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('opens with Sam in figures and one answer, and does not scroll or announce it', async ({ page }) => {
  await expect(page.getByText("You're asking for Sam, who is made up. Sam brings home $6,500 a month, spends $5,000 and has $41,820 saved so far.")).toBeVisible();
  await expect(page.getByText('Claude reads the question. Tested code does the math.')).toBeVisible();
  await expect(heading(page, OPENING)).toBeVisible();
  await expect(page.getByRole('list', { name: 'WhatIf understood this as' }).getByRole('listitem')).toHaveText([
    'Income down 20% from July 2027',
    '5 years',
    '6% return',
  ]);
  await expect(answer(page).getByText('$80,594 less', { exact: true })).toBeVisible();
  await expect(answer(page).getByText('Sam ends up with $74,405 instead of $154,999.')).toBeVisible();
  await expect(answer(page).locator('.recharts-surface')).toBeVisible();
  await expect(answer(page).getByText(CREDIT)).toBeVisible();
  await expect(page.getByText('Not financial advice')).toBeVisible();
  await expect(page.locator('p[role=status]')).toHaveText('');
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

test('has no text box, and both Claude routes answer 404', async ({ page, request, baseURL }) => {
  await expect(page.getByText('A prepared demo.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'run WhatIf on your computer' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Video' })).toHaveAttribute('href', /#watch-it-in-60-seconds$/);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  for (const route of ['/api/ask', '/api/explain']) {
    const response = await request.post(route, { headers: { Origin: baseURL! }, data: { text: 'hi' } });
    expect(response.status()).toBe(404);
  }
});

test('a picked question is typed, read and worked out, and its answer is announced', async ({ page }) => {
  await page.getByRole('button', { name: TFSA }).click();
  await expect(heading(page, TFSA)).toBeFocused();
  await expect(page.getByText('Running the numbers')).toBeVisible();
  await expect(answer(page).getByText('$2,127 more', { exact: true })).toBeVisible();
  await expect(answer(page).getByText("The $500 a month isn't new money.")).toBeVisible();
  await expect(page.locator('p[role=status]')).toHaveText('$2,127 more after 5 years');
  // The question on screen is not offered again, and the one before it is back.
  await expect(page.getByRole('button', { name: TFSA })).toHaveCount(0);
  await expect(page.getByRole('button', { name: OPENING })).toBeVisible();
});

test('the slider changes the question, reading, amounts and reason, and keeps the explanation labelled', async ({ page }) => {
  await pick(page, TFSA);
  const written = answer(page).getByText(/That is why your total of \$157,126 is \$2,127 more than the current plan\./);
  await expect(answer(page).getByRole('heading', { name: "Claude's explanation at $500" })).toBeVisible();
  await expect(written).toBeVisible();

  await answer(page).getByRole('slider').press('ArrowRight');
  await expect(answer(page).locator('output')).toHaveText('$550');
  await expect(answer(page).getByRole('slider')).toHaveAttribute('aria-valuetext', '$550');
  await expect(heading(page, 'What if I add $550 a month to my TFSA?')).toBeVisible();
  await expect(page.getByText('Extra $550 a month to TFSA')).toBeVisible();
  await expect(answer(page).getByText("The $550 a month isn't new money.")).toBeVisible();
  await expect(answer(page).getByText('$2,127 more', { exact: true })).toHaveCount(0);
  await expect(written).toBeVisible();
  await expect(answer(page).getByText("You're now at $550, so these numbers are for $500.")).toBeVisible();

  await answer(page).getByRole('slider').press('ArrowLeft');
  await expect(answer(page).getByText('$2,127 more', { exact: true })).toBeVisible();
  await expect(answer(page).getByText(CREDIT)).toBeVisible();
});

test('dragging the end of the line moves the slider', async ({ page }) => {
  // The chart is uncovered from left to right, so the handle at its right end can be reached last.
  await expect(answer(page).locator('svg').getByText('Changed plan')).toBeVisible();
  await answer(page).locator('.wipe').evaluate((el) => Promise.all(el.getAnimations().map((one) => one.finished)));
  const handle = answer(page).locator('[data-handle]');
  const box = (await handle.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 40, { steps: 5 });
  await page.mouse.up();
  const value = Number.parseInt((await answer(page).locator('output').textContent())!);
  expect(value).toBeGreaterThanOrEqual(5);
  expect(value).toBeLessThan(20);
  // Let go, it stays where it is.
  await page.mouse.move(x, y + 60);
  await expect(answer(page).locator('output')).toHaveText(`${value}%`);
});

test('a warning shows with the answer, and the numbers can be checked', async ({ page }) => {
  await pick(page, 'What if I buy a $15,000 car next January?');
  await expect(answer(page).getByRole('paragraph').filter({ hasText: 'Warning: Cash goes below zero in January 2028.' })).toBeVisible();
  await expect(answer(page).getByRole('table')).toHaveCount(0);
  await answer(page).getByRole('button', { name: 'Check the numbers' }).click();
  await expect(answer(page).getByRole('list', { name: 'Key facts' }).getByRole('listitem').first()).toHaveText(
    'Total after 5 years: $139,999, $15,000 less than the current plan.',
  );
  await expect(answer(page).getByRole('row', { name: 'January 2028' })).toContainText('-$1,200.00');
  await expect(answer(page).getByText(/income tax, RRSP refunds, inflation and currency conversion/)).toBeVisible();
  await answer(page).getByRole('button', { name: 'How this was worked out' }).click();
  await expect(answer(page).getByText('Prepared question', { exact: true })).toBeVisible();
});

test('every question gets an answer, with no page error and nothing sent', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  const sent: string[] = [];
  await page.waitForLoadState('networkidle');
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => sent.push(request.url()));
  for (const [question, result] of [
    [TFSA, '$2,127 more'],
    ['What if my rent goes up $300?', '$20,293 less'],
    ['What if I put it all in my TFSA?', '$1,698 less'],
    ['What if I put a $5,000 bonus in my RRSP?', '$6,063 more'],
    ['What if returns are 4%?', '$8,358 less'],
    ['What does my plan look like in 10 years?', '$294,942'],
    ['whats happens if my pay goes up 3 percent in april', '$12,362 more'],
    ['In July I get a 5% raise and my spending goes up $300 a month.', '$1,518 more'],
    ['what about at 7%', '$2,546 more'],
    ['What if I add more each month?', 'How much more each month, and into which account (TFSA or RRSP)?'],
    ['Which stock should I buy right now?', 'It does not give advice or say what to buy or sell.'],
  ]) {
    await pick(page, question);
    await expect(answer(page).getByText(result).first()).toBeVisible();
  }
  await expect(answer(page).getByText('Claude Sonnet 5.5 gave this reply in a test run.')).toBeVisible();
  await expect(page.getByText('The last five are test questions, picked to show each kind of reply')).toBeVisible();
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});

test('picking several questions quickly shows only the last one', async ({ page }) => {
  for (const question of [TFSA, 'What if my rent goes up $300?', 'What if I put it all in my TFSA?']) {
    await page.getByRole('button', { name: question }).click();
  }
  await expect(answer(page).getByText('$1,698 less', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(heading(page, 'What if I put it all in my TFSA?')).toBeVisible();
  await expect(answer(page).getByText('$1,698 less', { exact: true })).toBeVisible();
});

test('nothing moves down the page while the slider changes the question', async ({ page }) => {
  await pick(page, 'What if I put a $5,000 bonus in my RRSP?');
  const slider = answer(page).getByRole('slider');
  const top = async () => (await slider.boundingBox())!.y;
  await slider.press('Home');
  const before = await top();
  await slider.press('End');
  expect(await top()).toBe(before);
});

test('the accuracy page has the scores and explains every miss', async ({ page }) => {
  await page.getByRole('link', { name: 'Accuracy' }).click();
  await expect(heading(page, 'How often does Claude read the question right?')).toBeVisible();
  const scores = page.getByRole('list', { name: 'Scores by model' });
  await expect(scores.getByText('145 of 150 right')).toBeVisible();
  await scores.locator('[data-missed]').last().hover();
  await expect(page.getByText('“Will the market go up next year?” Opus 5.5 read it right 1 of 3 times.')).toBeVisible();
  await expect(page.getByText('All 13 misses came from 2 questions.')).toBeVisible();
  const miss = page.getByRole('article', { name: 'How much will I have later?' });
  await expect(miss.getByText('Missed in 9 of 15 tries.')).toBeVisible();
  await expect(miss.locator('dt')).toHaveText(['What happened', 'How it was scored', 'Likely cause', 'What was done']);
  await page.getByRole('link', { name: 'Back to the demo' }).click();
  await expect(heading(page, OPENING)).toBeVisible();
});

test('with reduced motion, a question is not typed out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: TFSA }).click();
  await expect(page.locator('.caret')).toHaveCount(0);
  await expect(answer(page).getByText('$2,127 more', { exact: true })).toBeVisible();
});

for (const [name, size] of [
  ['a phone', { width: 375, height: 812 }],
  ['200% zoom on a small laptop', { width: 640, height: 360 }],
] as const) {
  test(`does not scroll sideways on ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    await pick(page, 'What if I put a $5,000 bonus in my RRSP?');
    await answer(page).getByRole('button', { name: 'Check the numbers' }).click();
    expect(await width()).toBeLessThanOrEqual(size.width);
    await page.goto('/accuracy');
    expect(await width()).toBeLessThanOrEqual(size.width);
  });
}
