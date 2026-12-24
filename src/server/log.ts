import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

/** Adds `time` to the entry and appends it to `file` as one JSON line, creating the folder if needed. */
export async function appendLog(file: string, entry: object): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`, 'utf8');
}
