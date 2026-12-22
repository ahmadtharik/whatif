import { expect, it } from 'vitest';
import { createFakeModel } from '@/agent/model';

it('replays a recorded answer and fails on anything else', async () => {
  const model = createFakeModel({ hello: 'recorded' });
  await expect(model.complete('hello')).resolves.toBe('recorded');
  await expect(model.complete('something new')).rejects.toThrow('No recorded answer');
});
