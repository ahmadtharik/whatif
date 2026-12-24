import path from 'node:path';
import { handleAsk, type LogEntry } from '@/server/ask';
import { appendLog } from '@/server/log';
import { getModel, snapshot } from '../../config';

export const dynamic = 'force-dynamic';

const LOG_FILE = path.join(process.cwd(), 'logs', 'model.jsonl');

/**
 * Prints what the model itself said when it failed, such as Claude Code not being installed, so the person
 * running the server knows what to do. The visitor only sees the `failed` sentence. Then writes the log line.
 */
async function log(entry: LogEntry): Promise<void> {
  for (const attempt of entry.attempts) {
    if (attempt.reply === undefined) console.error(`[whatif] ${entry.model}: ${attempt.errors.join(' ')}`);
  }
  await appendLog(LOG_FILE, entry);
}

export function POST(request: Request) {
  return handleAsk(request, { model: getModel(), snapshot, log });
}
