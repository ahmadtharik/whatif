import { expect, test, type Locator, type Page } from '@playwright/test';

// start:test runs the fake model with the replies in src/agent/recorded.ts.
const TFSA = 'What if I put an extra $500 a month into my TFSA?';
const RRSP = 'What if I save $6,000 a year in my RRSP starting in 2 years?';

const box = (page: Page) => page.getByRole('textbox', { name: 'Your question' });
/** The answers given so far, without the example that is open at the start. */
const answers = (page: Page) => page.getByRole('log', { name: 'Answers' }).getByRole('article');
const askButton = (page: Page) => page.getByRole('button', { name: 'Ask', exact: true });

/** Types a question, presses Enter, and returns its card. */
async function ask(page: Page, text: string): Promise<Locator> {
  await box(page).fill(text);
  await box(page).press('Enter');
  const card = page.getByRole('article', { name: text }).last();
  await expect(card).toBeVisible();
  return card;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the box is labelled, with the line about what is sent', async ({ page }) => {
  await expect(box(page)).toHaveAttribute('maxlength', '500');
  await expect(page.getByText('Claude reads your question and explains the answer. The amounts in the plan are not sent.')).toBeVisible();
  await expect(page.getByText('This demo answers prepared questions only.')).toHaveCount(0);
  await expect(page.getByText('To type your own question')).toHaveCount(0);
});

test('a typed answer has the reading, facts, chart and time span, and no slider', async ({ page }) => {
  const card = await ask(page, TFSA);
  await expect(card.getByText('Extra $500 a month to TFSA, 5 years, 6% return')).toBeVisible();
  const facts = card.getByRole('list', { name: 'Key facts' }).getByRole('listitem');
  await expect(facts).toHaveText([
    'Total after 5 years: $157,126, $2,127 more than the current plan.',
    'TFSA runs out of room in November 2028 (December 2031 in the current plan).',
    'RRSP runs out of room in June 2030.',
    'Emergency target reached in October 2030 (September 2028 in the current plan).',
  ]);
  await expect(card.locator('figure')).toBeVisible();
  await expect(card.getByLabel('Time span')).toBeVisible();
  await expect(card.getByRole('slider')).toHaveCount(0);
  await expect(box(page)).toHaveValue('');
  await card.getByRole('button', { name: 'Show table' }).click();
  await expect(card.getByRole('table')).toBeVisible();
});

test('the Ask button sends, and the time span changes a typed answer', async ({ page }) => {
  await box(page).fill(RRSP);
  await askButton(page).click();
  const card = page.getByRole('article', { name: RRSP });
  await expect(card.getByText('Extra $500 a month to RRSP from January 2029, 5 years, 6% return')).toBeVisible();
  await card.getByLabel('Time span').selectOption({ label: '10 years' });
  await expect(card.getByText('Extra $500 a month to RRSP from January 2029, 10 years, 6% return')).toBeVisible();
});

test('an old and a new amount become the change between them', async ({ page }) => {
  const card = await ask(page, 'What if my rent goes from $1,400 to $1,650?');
  await expect(card.getByText('Expenses up $250 a month, 5 years, 6% return')).toBeVisible();
});

test('a question about the emergency target is answered, with nothing changed', async ({ page }) => {
  const card = await ask(page, 'When do I reach my emergency target?');
  await expect(card.getByText('No changes, 5 years, 6% return')).toBeVisible();
  await expect(card.getByText('Emergency target reached in September 2028.')).toBeVisible();
});

test('a question back, each decline and a failure are sentences with no chart', async ({ page }) => {
  const expected: [string, string][] = [
    ['What if I buy a car?', 'How much would the car cost, and when would you buy it?'],
    ['Should I buy Tesla stock?', 'WhatIf compares plans. It does not give advice'],
    ['Write me a poem about cats', 'WhatIf only answers what-if questions about a money plan.'],
    ['How much tax would I save with an RRSP?', 'WhatIf cannot answer that. It leaves out income tax'],
    ['Gibberish please', 'Sorry, that question could not be read. Try wording it another way.'],
  ];
  for (const [question, sentence] of expected) {
    const card = await ask(page, question);
    await expect(card.getByText(sentence)).toBeVisible();
    await expect(card.locator('figure')).toHaveCount(0);
  }
  await expect(answers(page)).toHaveCount(5);
});

test('only spaces are not sent, and text that looks like HTML is shown as typed', async ({ page }) => {
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/ask')) sent++;
  });
  await box(page).fill('   ');
  await box(page).press('Enter');
  await expect(answers(page)).toHaveCount(0);
  expect(sent).toBe(0);

  const card = await ask(page, '<b>hi</b>');
  await expect(card.getByRole('heading')).toHaveText('<b>hi</b>');
  await expect(card.locator('b')).toHaveCount(0);
});

test('while waiting the text stays, Ask is off and the wait is announced', async ({ page }) => {
  await page.route('**/api/ask', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await box(page).fill(TFSA);
  await box(page).press('Enter');
  await expect(askButton(page)).toBeDisabled();
  await expect(box(page)).toHaveValue(TFSA);
  await expect(page.getByRole('region', { name: 'Questions', exact: true }).getByRole('status')).toHaveText('Reading your question...');
  await expect(page.getByRole('article', { name: TFSA })).toBeVisible();
  await expect(askButton(page)).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Questions', exact: true }).getByRole('status')).toHaveText('');
});

test('a failed request keeps the text, and the next try is answered', async ({ page }) => {
  await page.route('**/api/ask', (route) => route.abort());
  const failed = await ask(page, TFSA);
  await expect(failed.getByText('Sorry, something went wrong while answering.')).toBeVisible();
  await expect(box(page)).toHaveValue(TFSA);

  await page.unroute('**/api/ask');
  await box(page).press('Enter');
  await expect(page.getByRole('article', { name: TFSA }).last().getByRole('list', { name: 'Key facts' })).toBeVisible();
  await expect(box(page)).toHaveValue('');
});

test('an error status shows its sentence and keeps the text', async ({ page }) => {
  await page.route('**/api/ask', (route) =>
    route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":"Busy, try again."}' }),
  );
  const card = await ask(page, TFSA);
  await expect(card.getByText('Busy, try again.')).toBeVisible();
  await expect(box(page)).toHaveValue(TFSA);
});

test('works by keyboard at 375 pixels without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // The first link skips the example answer.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(box(page)).toBeFocused();
  await page.keyboard.type(TFSA);
  await page.keyboard.press('Enter');
  const card = page.getByRole('article', { name: TFSA });
  await expect(card.getByRole('list', { name: 'Key facts' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
