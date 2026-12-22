/** The only way WhatIf talks to a model. */
export interface ModelAdapter {
  name: string;
  complete(prompt: string): Promise<string>;
}

/** Replays recorded answers, so tests, CI and `start:test` never call a real model. */
export function createFakeModel(answers: Record<string, string> = {}): ModelAdapter {
  return {
    name: 'fake',
    async complete(prompt) {
      if (!Object.hasOwn(answers, prompt)) throw new Error(`No recorded answer for: ${prompt}`);
      return answers[prompt];
    },
  };
}
