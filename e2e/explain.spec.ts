import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

// start:test runs the fake model with the explanations in src/agent/recorded.ts.
const TFSA = 'What if I put an extra $500 a month into my TFSA?';
const query = { changes: [{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500 }], chart: { type: 'bars' } };

/** Posts an explanation request the way the page will, from the page's own origin. */
const explain = (request: APIRequestContext, baseURL: string, body: unknown, origin = baseURL) =>
  request.post('/api/explain', { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: body });

test('start:test writes a recorded explanation with the numbers filled in', async ({ request, baseURL }) => {
  const response = await explain(request, baseURL!, { question: TFSA, query });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    model: 'Fake model',
    result: {
      kind: 'text',
      text: 'The extra $500 a month is paid from cash and grows at 6% a year in the TFSA. Its room runs out in November 2028 instead of December 2031.',
    },
  });
});

test('a refused explanation is none', async ({ request, baseURL }) => {
  const response = await explain(request, baseURL!, { question: 'What if my rent goes from $1,400 to $1,650?', query });
  expect(response.status()).toBe(200);
  expect((await response.json()).result).toEqual({ kind: 'none' });
});

test('an empty question is refused', async ({ request, baseURL }) => {
  const response = await explain(request, baseURL!, { question: '', query });
  expect(response.status()).toBe(400);
  expect(typeof (await response.json()).error).toBe('string');
});

test('refuses an explanation from another origin', async ({ request, baseURL }) => {
  const response = await explain(request, baseURL!, {}, 'http://evil.com');
  expect(response.status()).toBe(403);
});

test('a typed question still gets its reading', async ({ request, baseURL }) => {
  const response = await request.post('/api/ask', {
    headers: { Origin: baseURL!, 'Content-Type': 'application/json' },
    data: { text: TFSA },
  });
  expect((await response.json()).result.kind).toBe('query');
});

test.describe('the panel', () => {
  const TFSA_TEXT =
    'The extra $500 a month is paid from cash and grows at 6% a year in the TFSA. Its room runs out in November 2028 instead of December 2031.';
  const AT_4_TEXT = 'The TFSA and RRSP grow at 4% a year, so you end with $1,347 more than the current plan.';
  const WRITTEN_BY = 'Written by Fake model. The numbers come from the calculator.';
  const box = (page: Page) => page.getByRole('textbox', { name: 'Your question' });
  const askButton = (page: Page) => page.getByRole('button', { name: 'Ask', exact: true });

  /** Types a question, presses Enter, and returns its card once its answer is in. */
  async function ask(page: Page, text: string): Promise<Locator> {
    await box(page).fill(text);
    await box(page).press('Enter');
    const card = page.getByRole('article', { name: text }).last();
    await expect(card).toBeVisible();
    return card;
  }

  /** Delays each reply from /api/explain, and records when each request starts and ends. */
  async function delayExplain(page: Page, ms = 2000) {
    const times: { start: number; end: number }[] = [];
    await page.route('**/api/explain', async (route) => {
      const time = { start: Date.now(), end: 0 };
      times.push(time);
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.fulfill({ response });
      time.end = Date.now();
    });
    return times;
  }

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('a typed answer gets its explanation above the chart', async ({ page }) => {
    const card = await ask(page, TFSA);
    const text = card.getByText(TFSA_TEXT);
    await expect(text).toBeVisible();
    await expect(card.getByText(WRITTEN_BY)).toBeVisible();
    const textBox = await text.boundingBox();
    const chartBox = await card.locator('figure').boundingBox();
    expect(textBox!.y).toBeLessThan(chartBox!.y);
  });

  test('the chart, key facts and Ask button are there while it is written', async ({ page }) => {
    await delayExplain(page);
    const card = await ask(page, TFSA);
    await expect(card.getByText('Writing an explanation...')).toBeVisible();
    await expect(card.locator('figure')).toBeVisible();
    await expect(card.getByRole('list', { name: 'Key facts' }).getByRole('listitem')).toHaveCount(4);
    await expect(askButton(page)).toBeEnabled();
    await expect(card.getByText('Writing an explanation...')).toBeVisible();
    await expect(card.getByText(TFSA_TEXT)).toBeVisible();
  });

  test('two answers in quick succession each get theirs, one request after the other', async ({ page }) => {
    const times = await delayExplain(page);
    const first = await ask(page, TFSA);
    await expect(first.locator('figure')).toBeVisible();
    const second = await ask(page, 'And at 4%?');
    await expect(first.getByText(TFSA_TEXT)).toBeVisible({ timeout: 10_000 });
    await expect(second.getByText(AT_4_TEXT)).toBeVisible({ timeout: 10_000 });
    expect(times).toHaveLength(2);
    expect(times[1].start).toBeGreaterThanOrEqual(times[0].end);
  });

  test('a refused explanation says there is none', async ({ page }) => {
    const card = await ask(page, 'What if my rent goes from $1,400 to $1,650?');
    await expect(card.getByText('Expenses up $250 a month, 5 years, 6% return')).toBeVisible();
    await expect(card.locator('figure')).toBeVisible();
    await expect(card.getByText('No explanation this time.')).toBeVisible();
  });

  test('a failed request leaves the rest of the answer and the text box as they were', async ({ page }) => {
    await page.route('**/api/explain', (route) => route.abort());
    const card = await ask(page, TFSA);
    await expect(card.getByText('No explanation this time.')).toBeVisible();
    await expect(card.locator('figure')).toBeVisible();
    await expect(card.getByRole('list', { name: 'Key facts' }).getByRole('listitem')).toHaveCount(4);
    await expect(box(page)).toHaveValue('');
    await expect(askButton(page)).toBeEnabled();
  });

  test('a decline and a question back send nothing and say nothing about it', async ({ page }) => {
    let sent = 0;
    page.on('request', (request) => {
      if (request.url().includes('/api/explain')) sent++;
    });
    const declined = await ask(page, 'Should I buy Tesla stock?');
    await expect(declined.getByText('Working it out...')).toHaveCount(0);
    const back = await ask(page, 'What if I buy a car?');
    await expect(back.getByText('How much would the car cost')).toBeVisible();
    await page.waitForTimeout(500);
    expect(sent).toBe(0);
    await expect(declined).not.toContainText(/explanation/i);
    await expect(back).not.toContainText(/explanation/i);
  });

  test('changing the time span removes the explanation, and a late reply is thrown away', async ({ page }) => {
    await delayExplain(page);
    const card = await ask(page, TFSA);
    await expect(card.getByText('Writing an explanation...')).toBeVisible();
    await card.getByLabel('Time span').selectOption({ label: '10 years' });
    await page.waitForTimeout(3000);
    await expect(card).not.toContainText(/explanation/i);
    await expect(card).not.toContainText(TFSA_TEXT);
  });

  test.describe('the Explain button', () => {
    const CAR = 'What if I buy a $15,000 car next January?';
    const carText = (amount: string) =>
      `The car is paid from cash, which goes below zero in January 2028, so you end with ${amount} less than the current plan.`;
    const TFSA_TEMPLATE =
      'The extra $500 a month is paid from cash and grows at {return} a year in the TFSA. Its room runs out in {tfsaFull} instead of {tfsaFullCurrent}.';
    const explainButton = (card: Locator) => card.getByRole('button', { name: 'Explain', exact: true });
    const lastRow = (card: Locator) => card.getByRole('region', { name: 'How this was worked out' }).locator('dl > div').last();

    async function choose(page: Page, question: string): Promise<Locator> {
      await page.getByRole('button', { name: question }).click();
      const card = page.getByRole('article', { name: question }).last();
      await expect(card.locator('figure')).toBeVisible();
      return card;
    }

    test('a prepared answer has the button and sends nothing until it is clicked', async ({ page }) => {
      let sent = 0;
      page.on('request', (request) => {
        if (request.url().includes('/api/explain')) sent++;
      });
      const card = await choose(page, CAR);
      await expect(explainButton(card)).toBeVisible();
      await page.waitForTimeout(500);
      expect(sent).toBe(0);
    });

    test('clicking it writes the explanation, and the button goes', async ({ page }) => {
      const card = await choose(page, CAR);
      await explainButton(card).click();
      await expect(card.getByText(carText('$15,000'))).toBeVisible();
      await expect(card.getByText(WRITTEN_BY)).toBeVisible();
      await expect(explainButton(card)).toHaveCount(0);
    });

    test('moving the slider removes it, and the next one is for the new amount', async ({ page }) => {
      const card = await choose(page, CAR);
      await explainButton(card).click();
      await expect(card.getByText(carText('$15,000'))).toBeVisible();
      await card.getByRole('slider').press('ArrowRight');
      await expect(card.getByText(carText('$15,000'))).toHaveCount(0);
      await explainButton(card).click();
      await expect(card.getByText(carText('$16,000'))).toBeVisible();
    });

    test('a typed answer can be explained again after the time span changes', async ({ page }) => {
      const card = await ask(page, TFSA);
      await expect(card.getByText(TFSA_TEXT)).toBeVisible();
      await card.getByLabel('Time span').selectOption({ label: '10 years' });
      await expect(card.getByText(TFSA_TEXT)).toHaveCount(0);
      await explainButton(card).click();
      await expect(card.getByText(TFSA_TEXT)).toBeVisible();
    });

    test('stays when there is no explanation this time', async ({ page }) => {
      const card = await ask(page, 'What if my rent goes from $1,400 to $1,650?');
      await expect(card.getByText('No explanation this time.')).toBeVisible();
      await expect(explainButton(card)).toBeVisible();
    });

    test('a reply for the old settings is thrown away', async ({ page }) => {
      await delayExplain(page);
      const card = await choose(page, CAR);
      await explainButton(card).click();
      await expect(card.getByText('Writing an explanation...')).toBeVisible();
      await card.getByRole('slider').press('ArrowRight');
      await page.waitForTimeout(3000);
      await expect(card).not.toContainText(/explanation/i);
      await expect(explainButton(card)).toBeVisible();
    });

    test('a reply for the old settings is thrown away even if they are changed back', async ({ page }) => {
      await delayExplain(page);
      const card = await choose(page, CAR);
      await explainButton(card).click();
      await card.getByRole('slider').press('ArrowRight');
      await card.getByRole('slider').press('ArrowLeft');
      await page.waitForTimeout(3000);
      await expect(card).not.toContainText(/explanation/i);
      await expect(explainButton(card)).toBeVisible();
    });

    test('How this was worked out ends with the explanation as written', async ({ page }) => {
      const card = await ask(page, TFSA);
      await expect(card.getByText(TFSA_TEXT)).toBeVisible();
      await card.getByRole('button', { name: 'How this was worked out' }).click();
      await expect(lastRow(card).locator('dt')).toHaveText('Explanation as written');
      await expect(lastRow(card).locator('dd')).toHaveText(TFSA_TEMPLATE);
    });

    test('the row is there only while an explanation is shown', async ({ page }) => {
      const card = await choose(page, CAR);
      await card.getByRole('button', { name: 'How this was worked out' }).click();
      await expect(card.getByText('Explanation as written')).toHaveCount(0);
      await explainButton(card).click();
      await expect(card.getByText(carText('$15,000'))).toBeVisible();
      await expect(lastRow(card).locator('dt')).toHaveText('Explanation as written');
    });

    test('by keyboard, focus stays in the card', async ({ page }) => {
      await page.getByRole('button', { name: CAR }).focus();
      await page.keyboard.press('Enter');
      const card = page.getByRole('article', { name: CAR });
      await expect(explainButton(card)).toBeVisible();
      for (let tabs = 0; tabs < 30; tabs++) {
        await page.keyboard.press('Tab');
        if (await explainButton(card).evaluate((button) => button === document.activeElement)) break;
      }
      await expect(explainButton(card)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(card.getByText(carText('$15,000'))).toBeVisible();
      expect(await card.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    });
  });

  test('fits a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const card = await ask(page, TFSA);
    await expect(card.getByText(TFSA_TEXT)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
