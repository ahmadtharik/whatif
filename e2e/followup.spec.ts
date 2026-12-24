import { expect, test, type Locator, type Page } from '@playwright/test';
import { sam } from '../src/snapshot/sam';

// start:test runs the fake model with the replies in src/agent/recorded.ts.
const TFSA = 'What if I put an extra $500 a month into my TFSA?';
const CAR = 'What if I buy a car?';
const CAR_BACK = 'How much would the car cost, and when would you buy it?';

const box = (page: Page) => page.getByRole('textbox', { name: 'Your question' });
const startOver = (page: Page) => page.getByRole('button', { name: 'Start over' });

/** Types a question, presses Enter, and returns its card once it is answered. */
async function ask(page: Page, text: string): Promise<Locator> {
  const before = await page.getByRole('article').count();
  await box(page).fill(text);
  await box(page).press('Enter');
  await expect(page.getByRole('article')).toHaveCount(before + 1);
  return page.getByRole('article').last();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('"And at 4%?" changes the latest answer', async ({ page }) => {
  await ask(page, TFSA);
  await expect(page.getByText(`Following up on: ${TFSA}`)).toBeVisible();
  const card = await ask(page, 'And at 4%?');
  await expect(card.getByText('Extra $500 a month to TFSA, 5 years, 4% return')).toBeVisible();
  await expect(card.getByRole('list', { name: 'Key facts' }).getByRole('listitem')).toHaveText([
    'Total after 5 years: $147,988, $1,347 more than the current plan.',
    'TFSA runs out of room in November 2028 (December 2031 in the current plan).',
    'RRSP runs out of room in June 2030.',
    'Emergency target reached in October 2030 (September 2028 in the current plan).',
  ]);
});

test('a follow-up uses the time span the earlier card shows now', async ({ page }) => {
  const first = await ask(page, TFSA);
  await first.getByLabel('Time span').selectOption({ label: '10 years' });
  const card = await ask(page, 'And at 4%?');
  await expect(card.getByText('Extra $500 a month to TFSA, 10 years, 4% return')).toBeVisible();
  await expect(card.getByLabel('Time span').locator('option:checked')).toHaveText('10 years');
});

test('a follow-up uses the slider value of a prepared answer', async ({ page }) => {
  await page.getByRole('button', { name: 'What if my rent goes up $300?' }).click();
  const slider = page.getByRole('article').last().getByRole('slider');
  await slider.press('ArrowRight');
  await expect(page.getByRole('article').last().getByText('Expenses up $350 a month')).toBeVisible();
  const card = await ask(page, 'And at 4%?');
  await expect(card.getByText('Expenses up $350 a month, 5 years, 4% return')).toBeVisible();
});

test('a reply to a question back is read with the first question', async ({ page }) => {
  await ask(page, CAR);
  await expect(page.getByText(`Replying to: ${CAR_BACK}`)).toBeVisible();
  const card = await ask(page, '$15,000, next January');
  await expect(card.getByText('$15,000 cost in January 2028, 5 years, 6% return')).toBeVisible();
  await expect(card.getByText('Warning: Cash goes below zero in January 2028.')).toBeVisible();
});

test('after a decline or a failure, the next question follows the last card with a result', async ({ page }) => {
  await ask(page, TFSA);
  await ask(page, 'Should I buy Tesla stock?');
  await expect(page.getByText(`Following up on: ${TFSA}`)).toBeVisible();
  const card = await ask(page, 'no, $300');
  await expect(card.getByText('Extra $300 a month to TFSA, 5 years, 6% return')).toBeVisible();

  await page.route('**/api/ask', (route) => route.abort());
  await ask(page, 'Write me a poem about cats');
  await page.unroute('**/api/ask');
  await expect(page.getByText('Following up on: no, $300')).toBeVisible();
  const next = await ask(page, 'And at 4%?');
  await expect(next.getByText('Extra $300 a month to TFSA, 5 years, 4% return')).toBeVisible();
});

test('Start over sends the next question alone, and the one after follows up again', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/ask')) bodies.push(request.postDataJSON());
  });
  await ask(page, TFSA);
  await startOver(page).click();
  await expect(page.getByText('Following up on:')).toHaveCount(0);
  await expect(box(page)).toBeFocused();
  const alone = await ask(page, 'And at 4%?');
  await expect(alone.getByText('No changes, 5 years, 4% return')).toBeVisible();
  expect(bodies[1]).toEqual({ text: 'And at 4%?' });
  await expect(page.getByText('Following up on: And at 4%?')).toBeVisible();
  await ask(page, 'no, $300');
  expect(bodies[2]).toMatchObject({ text: 'no, $300', earlier: { question: 'And at 4%?' } });
});

test('a follow-up sends the earlier query, and no amount from the snapshot', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/ask')) bodies.push(request.postDataJSON());
  });
  await ask(page, TFSA);
  await ask(page, 'And at 4%?');
  expect(bodies).toHaveLength(2);
  expect(Object.keys(bodies[0])).toEqual(['text']);
  expect(Object.keys(bodies[1]).sort()).toEqual(['earlier', 'text']);
  expect(bodies[1].earlier).toMatchObject({ question: TFSA });
  const sent = JSON.stringify(bodies[1]);
  const amounts = [
    sam.monthlyIncome,
    sam.monthlyExpenses,
    sam.emergencyFund,
    sam.emergencyTarget,
    ...Object.values(sam.rooms),
    ...Object.values(sam.balances),
  ];
  for (const amount of amounts) expect(sent).not.toContain(String(amount));
});
