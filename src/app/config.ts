import { createFakeModel } from '@/agent/model';
import { sam } from '@/snapshot/sam';

/** What the standalone site runs on. M0 has no real model yet. */
export const snapshot = sam;
export const model = createFakeModel();
