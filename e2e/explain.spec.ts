import { expect, test, type APIRequestContext } from '@playwright/test';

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
