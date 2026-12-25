import path from 'node:path';
import { appendLog } from '@/server/log';
import type { LogEntry } from '@/server/request';

/**
 * Makes the log both routes use. It prints what the model itself said when it failed, such as Claude Code
 * not being installed, so the person running the server knows what to do. The visitor only sees the
 * `failed` or `none` result. Then it appends the entry to `file`.
 */
export function createLog(file: string): (entry: LogEntry) => Promise<void> {
  return async (entry) => {
    for (const attempt of entry.attempts) {
      if (attempt.reply === undefined) console.error(`[whatif] ${entry.model}: ${attempt.errors.join(' ')}`);
    }
    await appendLog(file, entry);
  };
}

/** The log for `/api/ask` and `/api/explain`: `logs/model.jsonl`. */
export const log = createLog(path.join(process.cwd(), 'logs', 'model.jsonl'));
