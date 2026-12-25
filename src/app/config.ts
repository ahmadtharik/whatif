import { createClaudeModel } from '@/agent/claude';
import { createFakeModel, type ModelAdapter } from '@/agent/model';
import { recordedExplanations, recordedReplies } from '@/agent/recorded';
import { sam } from '@/snapshot/sam';

/** What the standalone site runs on. */
export const snapshot = sam;

/**
 * The model for typed questions, from `WHATIF_MODEL`. Read on each call, so it is set when the server runs,
 * not when the site is built. `claude` uses Claude Code with `WHATIF_CLAUDE_MODEL` or Sonnet, `fake` replays
 * the recorded replies, and anything else, including not set, gives `null`: typed questions are off.
 */
export function getModel(env: NodeJS.ProcessEnv = process.env): ModelAdapter | null {
  switch (env.WHATIF_MODEL) {
    case 'claude':
      return createClaudeModel({ model: env.WHATIF_CLAUDE_MODEL || 'sonnet' });
    case 'fake':
      return createFakeModel(recordedReplies, recordedExplanations);
    default:
      return null;
  }
}
