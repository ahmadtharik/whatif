/** What is sent to a model: the system prompt, the prompt, and the JSON Schema the reply must follow. */
export interface ModelRequest {
  system: string;
  prompt: string;
  schema: object;
}

/**
 * Why a model gave no reply. `unavailable`: it was not reached. `timeout`: it took too long.
 * `unusable`: it was reached, but its reply could not be read.
 */
export type ModelErrorKind = 'unavailable' | 'timeout' | 'unusable';

export class ModelError extends Error {
  readonly kind: ModelErrorKind;

  constructor(kind: ModelErrorKind, message: string) {
    super(message);
    this.name = 'ModelError';
    this.kind = kind;
  }
}

/** The only way WhatIf talks to a model. `complete` returns the parsed reply, which is not checked yet. */
export interface ModelAdapter {
  name: string;
  complete(request: ModelRequest): Promise<unknown>;
  /** The exact model version that gave the last reply, when known. */
  version?(): string | undefined;
}

/** A recorded reply, or a function of the parsed prompt that returns one. */
export type RecordedReply = unknown | ((prompt: Record<string, unknown>) => unknown);

/**
 * Replays recorded replies, so tests, CI and `start:test` never call a real model.
 * The prompt is JSON, and replies are looked up by its `question`. A prompt with `facts` asks for an
 * explanation, which has the same question as its reading, so it is looked up in `explanations` instead.
 * Throws when nothing is recorded.
 */
export function createFakeModel(
  replies: Record<string, RecordedReply> = {},
  explanations: Record<string, RecordedReply> = {},
): ModelAdapter {
  return {
    name: 'Fake model',
    async complete({ prompt }) {
      const parsed = JSON.parse(prompt) as Record<string, unknown>;
      const question = String(parsed.question);
      const isExplanation = Object.hasOwn(parsed, 'facts');
      const recorded = isExplanation ? explanations : replies;
      if (!Object.hasOwn(recorded, question)) {
        throw new Error(`No recorded ${isExplanation ? 'explanation' : 'reply'} for: ${question}`);
      }
      const reply = recorded[question];
      return structuredClone(typeof reply === 'function' ? reply(parsed) : reply);
    },
  };
}
