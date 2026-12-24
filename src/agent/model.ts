/** What is sent to a model: the system prompt, the prompt, and the JSON Schema the reply must follow. */
export interface ModelRequest {
  system: string;
  prompt: string;
  schema: object;
}

/** The only way WhatIf talks to a model. `complete` returns the parsed reply, which is not checked yet. */
export interface ModelAdapter {
  name: string;
  complete(request: ModelRequest): Promise<unknown>;
}

/** A recorded reply, or a function of the parsed prompt that returns one. */
export type RecordedReply = unknown | ((prompt: Record<string, unknown>) => unknown);

/**
 * Replays recorded replies, so tests, CI and `start:test` never call a real model.
 * The prompt is JSON, and replies are looked up by its `question`. Throws when nothing is recorded.
 */
export function createFakeModel(replies: Record<string, RecordedReply> = {}): ModelAdapter {
  return {
    name: 'Fake model',
    async complete({ prompt }) {
      const parsed = JSON.parse(prompt) as Record<string, unknown>;
      const question = String(parsed.question);
      if (!Object.hasOwn(replies, question)) throw new Error(`No recorded reply for: ${question}`);
      const reply = replies[question];
      return structuredClone(typeof reply === 'function' ? reply(parsed) : reply);
    },
  };
}
