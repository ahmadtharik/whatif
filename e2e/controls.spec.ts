import { expect, test, type Locator, type Page } from '@playwright/test';

const extraTfsa = 'What if I add $500 a month to my TFSA?';
const fourDays = 'What if I go to 4 days a week in July?';
const allTfsa = 'What if I put it all in my TFSA?';
const car = 'What if I buy a $15,000 car next January?';
const returns = 'What if returns are 4%?';

async function ask(page: Page, question: string): Promise<Locator> {
  await page.getByRole('button', { name: question }).click();
  const answer = page.getByRole('article', { name: question }).last();
  await expect(answer.getByRole('list', { name: 'Key facts' })).toBeVisible();
  return answer;
}

const facts = (answer: Locator) => answer.getByRole('list', { name: 'Key facts' }).getByRole('listitem');

/** The slider's written value, next to it. */
const written = (answer: Locator) => answer.locator('output');

async function lastRow(answer: Locator): Promise<string[]> {
  return answer
    .locator('tbody tr')
    .last()
    .evaluate((tr) => Array.from(tr.querySelectorAll('th, td'), (cell) => cell.textContent?.trim() ?? ''));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the slider and the time span change the reading, facts and table together', async ({ page }) => {
  const answer = await ask(page, extraTfsa);
  await answer.getByRole('slider', { name: 'Monthly amount' }).fill('1000');
  await expect(written(answer)).toHaveText('$1,000');
  await answer.getByRole('combobox', { name: 'Time span' }).selectOption({ label: '10 years' });
  await answer.getByRole('button', { name: 'Show table' }).click();

  await expect(answer.getByText('Extra $1,000 a month to TFSA, 10 years, 6% return')).toBeVisible();
  await expect(facts(answer)).toHaveText([
    'Total after 10 years: $299,142, $4,200 more than the current plan.',
    'TFSA runs out of room in May 2028 (December 2031 in the current plan).',
    'RRSP runs out of room in June 2030.',
    'Warning: Cash goes below zero in April 2028.',
    'Emergency target reached in October 2030 (September 2028 in the current plan).',
  ]);
  expect(await lastRow(answer)).toEqual(['January 2037', '$294,941.71', '$299,142.16']);
  await expect(answer.locator('tbody tr')).toHaveCount(121);
});

test('the time span starts at the query period, and the slider keeps its value when it changes', async ({ page }) => {
  const answer = await ask(page, extraTfsa);
  const span = answer.getByRole('combobox', { name: 'Time span' });
  await expect(span.getByRole('option')).toHaveText(['1 year', '5 years', '10 years', '20 years', '30 years']);
  await expect(span).toHaveValue('60');
  await span.selectOption({ label: '1 year' });
  await expect(answer.getByText('Extra $500 a month to TFSA, 1 year, 6% return')).toBeVisible();
  await expect(facts(answer).first()).toHaveText('Total after 1 year: $62,280, $168 more than the current plan.');
  await expect(written(answer)).toHaveText('$500');
  await expect(answer.getByRole('slider', { name: 'Monthly amount' })).toHaveValue('500');
});

test('the time span keeps its value when the slider moves', async ({ page }) => {
  const answer = await ask(page, fourDays);
  await answer.getByRole('combobox', { name: 'Time span' }).selectOption({ label: '30 years' });
  await answer.getByRole('slider', { name: 'Income cut' }).fill('50');
  await expect(answer.getByRole('combobox', { name: 'Time span' })).toHaveValue('360');
  await expect(answer.getByText('Income down 50% from July 2027, 30 years, 6% return')).toBeVisible();
  await expect(facts(answer)).toHaveText([
    'Total after 30 years: -$388,857, $1,674,885 less than the current plan.',
    'TFSA does not run out of room within this period (December 2031 in the current plan).',
    'RRSP does not run out of room within this period (June 2030 in the current plan).',
    'Warning: Cash goes below zero in February 2028.',
    'Emergency target not reached within this period (September 2028 in the current plan).',
  ]);
});

test('a percent slider is written as a percent, and that is its spoken value', async ({ page }) => {
  const answer = await ask(page, allTfsa);
  const slider = answer.getByRole('slider', { name: 'TFSA share' });
  await expect(slider).toHaveAttribute('aria-valuetext', '100%');
  await slider.fill('0');
  await expect(written(answer)).toHaveText('0%');
  await expect(slider).toHaveAttribute('aria-valuetext', '0%');
  await expect(answer.getByText('Split 100% cash, 5 years, 6% return')).toBeVisible();
  await expect(facts(answer).first()).toHaveText('Total after 5 years: $142,223, $12,776 less than the current plan.');
});

test('the slider moves with the arrow keys', async ({ page }) => {
  const answer = await ask(page, returns);
  const slider = answer.getByRole('slider', { name: 'Return' });
  await slider.focus();
  for (let press = 0; press < 7; press++) await page.keyboard.press('ArrowRight');
  await expect(written(answer)).toHaveText('7.5%');
  await expect(answer.getByText('No changes, 5 years, 7.5% return')).toBeVisible();
  await expect(facts(answer).first()).toHaveText('Total after 5 years: $161,728, $6,729 more than the current plan.');
});

test('changing one answer does not change another', async ({ page }) => {
  const carAnswer = await ask(page, car);
  const extraAnswer = await ask(page, extraTfsa);
  await carAnswer.getByRole('slider', { name: 'Price' }).fill('5000');
  await expect(carAnswer.getByText('$5,000 cost in January 2028, 5 years, 6% return')).toBeVisible();
  await expect(facts(carAnswer).filter({ hasText: 'Warning:' })).toHaveCount(0);
  await expect(extraAnswer.getByText('Extra $500 a month to TFSA, 5 years, 6% return')).toBeVisible();
  await expect(written(extraAnswer)).toHaveText('$500');
});

/** Presses Tab until the focused element matches, and checks the focus is visible each time. */
async function tabTo(page: Page, target: Locator) {
  for (let press = 0; press < 40; press++) {
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const focused = document.activeElement;
      return focused && focused !== document.body ? getComputedStyle(focused).outlineStyle : 'none';
    });
    expect(outline).not.toBe('none');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('could not reach the control with Tab');
}

test('a full visit works by keyboard alone', async ({ page }) => {
  await tabTo(page, page.getByRole('button', { name: car }));
  await page.keyboard.press('Enter');
  const answer = page.getByRole('article', { name: car });
  await expect(answer.getByRole('list', { name: 'Key facts' })).toBeVisible();

  await tabTo(page, answer.getByRole('combobox', { name: 'Time span' }));
  await page.keyboard.press('ArrowDown');
  await expect(answer.getByText('$15,000 cost in January 2028, 10 years, 6% return')).toBeVisible();

  await tabTo(page, answer.getByRole('slider', { name: 'Price' }));
  await page.keyboard.press('ArrowLeft');
  await expect(written(answer)).toHaveText('$14,000');
  await expect(answer.getByText('$14,000 cost in January 2028, 10 years, 6% return')).toBeVisible();

  await tabTo(page, answer.getByRole('button', { name: 'Show table' }));
  await page.keyboard.press('Space');
  await expect(answer.locator('tbody tr')).toHaveCount(121);
});

test('at 375 pixels both controls work, with no request, no error and no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  const answer = await ask(page, car);
  await answer.getByRole('combobox', { name: 'Time span' }).selectOption({ label: '20 years' });
  await answer.getByRole('slider', { name: 'Price' }).fill('30000');
  await expect(answer.getByText('$30,000 cost in January 2028, 20 years, 6% return')).toBeVisible();
  await answer.getByRole('button', { name: 'Show table' }).click();
  await expect(answer.getByRole('table')).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
