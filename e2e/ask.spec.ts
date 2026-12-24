import { expect, test, type APIRequestContext } from '@playwright/test';

/** Posts a typed question the way the page will, from the page's own origin. */
const ask = (request: APIRequestContext, baseURL: string, text: string, origin = baseURL) =>
  request.post('/api/ask', { headers: { Origin: origin, 'Content-Type': 'application/json' }, data: { text } });

test('start:test reads typed questions with the fake model', async ({ request, baseURL }) => {
  const health = await (await request.get('/api/health')).json();
  expect(health.model).toBe('Fake model');

  const response = await ask(request, baseURL!, 'What if I put an extra $500 a month into my TFSA?');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.model).toBe('Fake model');
  expect(body.result.kind).toBe('query');
  expect(body.result.input.changes).toEqual([{ kind: 'extraContribution', account: 'TFSA', monthlyAmount: 500, from: 1 }]);

  const failed = await (await ask(request, baseURL!, 'Gibberish please')).json();
  expect(failed.result.kind).toBe('failed');
  expect(JSON.stringify(failed)).not.toContain('No recorded reply');
});

test('refuses a question from another origin', async ({ request, baseURL }) => {
  const response = await ask(request, baseURL!, 'What if I put an extra $500 a month into my TFSA?', 'http://evil.com');
  expect(response.status()).toBe(403);
});
