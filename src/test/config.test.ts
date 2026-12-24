import { afterEach, describe, expect, it, vi } from 'vitest';
import { getModel } from '@/app/config';

afterEach(() => vi.unstubAllEnvs());

describe('getModel', () => {
  it('gives no model when WHATIF_MODEL is not set', () => {
    vi.stubEnv('WHATIF_MODEL', undefined);
    expect(getModel()).toBeNull();
  });

  it.each(['', 'Claude', 'FAKE', 'openai'])('gives no model for %j', (value) => {
    vi.stubEnv('WHATIF_MODEL', value);
    expect(getModel()).toBeNull();
  });

  it('gives the fake model with recorded replies for fake', async () => {
    vi.stubEnv('WHATIF_MODEL', 'fake');
    const model = getModel();
    expect(model?.name).toBe('Fake model');
    const prompt = JSON.stringify({ question: 'Should I buy Tesla stock?' });
    await expect(model?.complete({ system: '', prompt, schema: {} })).resolves.toEqual({ reply: 'decline', decline: 'advice' });
  });

  it('gives Claude with Sonnet for claude, without starting it', () => {
    vi.stubEnv('WHATIF_MODEL', 'claude');
    vi.stubEnv('WHATIF_CLAUDE_MODEL', undefined);
    expect(getModel()?.name).toBe('Claude (sonnet)');
  });

  it('gives Claude with WHATIF_CLAUDE_MODEL when it is set', () => {
    vi.stubEnv('WHATIF_MODEL', 'claude');
    vi.stubEnv('WHATIF_CLAUDE_MODEL', 'opus');
    expect(getModel()?.name).toBe('Claude (opus)');
  });

  it('reads the setting on each call', () => {
    vi.stubEnv('WHATIF_MODEL', 'fake');
    expect(getModel()?.name).toBe('Fake model');
    vi.stubEnv('WHATIF_MODEL', undefined);
    expect(getModel()).toBeNull();
  });
});
