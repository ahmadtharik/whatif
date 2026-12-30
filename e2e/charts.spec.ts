import { expect, test, type Locator, type Page } from '@playwright/test';

const extraTfsa = 'What if I add $500 a month to my TFSA?';
const allTfsa = 'What if I put it all in my TFSA?';
const car = 'What if I buy a $15,000 car next January?';
const bonus = 'What if I put a $5,000 bonus in my RRSP?';
const tenYears = 'What does my plan look like in 10 years?';

/** Clicks a question and returns its chart. */
async function chartFor(page: Page, question: string, name: string): Promise<Locator> {
  await page.getByRole('button', { name: question }).click();
  const figure = page.getByRole('article', { name: question }).last().getByRole('figure', { name });
  await expect(figure.locator('.recharts-surface')).toBeVisible();
  return figure;
}

/** Moves the mouse across the chart, until the tooltip contains `text`. */
async function hoverUntil(page: Page, figure: Locator, text: string): Promise<Locator> {
  const box = await figure.locator('.recharts-surface').boundingBox();
  if (!box) throw new Error('chart has no box');
  const tooltip = figure.locator('.recharts-tooltip-wrapper');
  const steps = 300;
  for (let i = 0; i <= steps; i++) {
    await page.mouse.move(box.x + (box.width * i) / steps, box.y + box.height / 2);
    if ((await tooltip.textContent())?.includes(text)) {
      await expect(tooltip).toBeVisible();
      return tooltip;
    }
  }
  throw new Error(`no tooltip with ${text}`);
}

/** Each legend entry's text. */
const legend = (figure: Locator) => figure.getByRole('list', { name: 'Legend' }).getByRole('listitem');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('lines: the $500 question shows both plans, dashed and solid, with the table values on hover', async ({
  page,
}) => {
  const figure = await chartFor(page, extraTfsa, 'Total, current plan and changed plan');
  await expect(legend(figure)).toHaveText(['Current plan', 'Changed plan']);
  const curves = figure.locator('.recharts-line-curve');
  await expect(curves).toHaveCount(2);
  await expect(curves.first()).toHaveAttribute('stroke-dasharray', '6 4');
  expect(await curves.last().getAttribute('stroke-dasharray')).toBeNull();
  const ticks = await figure.locator('svg text').allTextContents();
  expect(ticks).toEqual(expect.arrayContaining(['$50K', '$100K', '$150K', '$200K', '2028', '2032']));
  await expect(figure.locator('.recharts-reference-line')).toHaveCount(0);

  const tooltip = await hoverUntil(page, figure, 'January 2032');
  await expect(tooltip).toContainText('Total');
  await expect(tooltip.getByRole('listitem')).toHaveText([/^Current plan: \$[\d,.]+$/, /^Changed plan: \$[\d,.]+$/]);
  await expect(tooltip).toContainText('Current plan: $154,998.97');
  await expect(tooltip).toContainText('Changed plan: $157,125.84');
});

test('lines: focusing the chart and pressing the right arrow shows a month and both plans', async ({ page }) => {
  const figure = await chartFor(page, extraTfsa, 'Total, current plan and changed plan');
  const surface = figure.locator('.recharts-surface');
  for (let i = 0; i < 30; i++) {
    if (await surface.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(surface).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const tooltip = figure.locator('.recharts-tooltip-wrapper');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText(/(January|February|March) 2027/);
  await expect(tooltip).toContainText(/Current plan: \$[\d,]+\.\d\d/);
  await expect(tooltip).toContainText(/Changed plan: \$[\d,]+\.\d\d/);
});

test('lines: the car question draws a zero line, and cash below it in January 2028', async ({ page }) => {
  const figure = await chartFor(page, car, 'Cash, current plan and changed plan');
  await expect(legend(figure)).toHaveText(['Current plan', 'Changed plan']);
  await expect(figure.locator('.recharts-reference-line')).toHaveCount(1);
  const tooltip = await hoverUntil(page, figure, 'January 2028');
  await expect(tooltip).toContainText('Current plan: $13,800.00');
  await expect(tooltip).toContainText('Changed plan: -$1,200.00');
});

test('dollar axes use round steps, below zero too', async ({ page }) => {
  const figure = await chartFor(page, car, 'Cash, current plan and changed plan');
  await expect(figure.locator('.recharts-yAxis-tick-labels text')).toHaveText(['-$10K', '$0', '$10K', '$20K', '$30K', '$40K']);
});

test('stacked: the 10-year question stacks TFSA, RRSP and Cash, with the last month on hover', async ({ page }) => {
  const figure = await chartFor(page, tenYears, 'TFSA, RRSP and Cash by month');
  await expect(legend(figure)).toHaveText(['TFSA', 'RRSP', 'Cash']);
  await expect(figure.locator('.recharts-area')).toHaveCount(3);
  const tooltip = await hoverUntil(page, figure, 'January 2037');
  await expect(tooltip).toContainText('TFSA: $162,313.78');
  await expect(tooltip).toContainText('RRSP: $49,927.92');
  await expect(tooltip).toContainText('Cash: $82,700.00');
});

test('bars: the bonus question has one bar for each account, a mark for the current plan and the gap in words', async ({
  page,
}) => {
  await page.getByRole('button', { name: bonus }).click();
  const figure = page
    .getByRole('article', { name: bonus })
    .getByRole('figure', { name: 'Balances in January 2032, current plan and changed plan' });
  await expect(legend(figure)).toHaveText(['Changed plan', 'Current plan']);
  await expect(figure.getByRole('list', { name: 'Accounts' }).getByRole('listitem')).toHaveText([
    'TFSA$87,784 No change',
    'RRSP$38,078 $1,063 more',
    'Cash$35,200 $5,000 more',
    'Total$161,062 $6,063 more',
  ]);
  const right = async (part: string) => {
    const box = await figure.locator(part).boundingBox();
    return box!.x + box!.width;
  };
  // The mark is at the end of the bar with no change, and inside the bar that grew.
  expect(Math.abs((await right('[data-mark=TFSA]')) - (await right('[data-bar=TFSA]')))).toBeLessThan(3);
  expect((await right('[data-bar=cash]')) - (await right('[data-mark=cash]'))).toBeGreaterThan(5);
});

test('room: the all-in-TFSA question shows the room left in October 2028', async ({ page }) => {
  const figure = await chartFor(page, allTfsa, 'TFSA room left, current plan and changed plan');
  await expect(legend(figure)).toHaveText(['Current plan', 'Changed plan']);
  await expect(figure.locator('.recharts-line-curve').first()).toHaveAttribute('stroke-dasharray', '6 4');
  // The changed plan sits at exactly $0.00 from October 2028: zero is not below zero, so no zero line.
  await expect(figure.locator('.recharts-reference-line')).toHaveCount(0);
  const tooltip = await hoverUntil(page, figure, 'October 2028');
  await expect(tooltip).toContainText('TFSA room left');
  await expect(tooltip).toContainText('Current plan: $11,200.00');
  await expect(tooltip).toContainText('Changed plan: $0.00');
});

for (const [question, shape] of [
  [car, '.recharts-line-curve'],
  [tenYears, '.recharts-area-curve'],
  [bonus, '[data-bar]'],
] as const) {
  test(`the chart shows the new amounts at once after a change: ${question}`, async ({ page }) => {
    await page.getByRole('button', { name: question }).click();
    const answer = page.getByRole('article', { name: question });
    const shapes = () => answer.locator(shape).evaluateAll((paths) => paths.map((path) => path.getAttribute('d') ?? path.getAttribute('style')));
    await expect(answer.locator(shape).first()).toBeVisible();
    const before = await shapes();
    await answer.getByRole('slider').press('End');
    const atOnce = await shapes();
    await page.waitForTimeout(2000);
    expect(atOnce).not.toEqual(before);
    expect(await shapes()).toEqual(atOnce);
  });
}

test('with reduced motion at 375 pixels, the chart is drawn at once and fits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  const figure = await chartFor(page, extraTfsa, 'Total, current plan and changed plan');
  const first = await figure.screenshot();
  await page.waitForTimeout(1000);
  const second = await figure.screenshot();
  expect(first.equals(second)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
