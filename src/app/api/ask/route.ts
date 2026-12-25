import { handleAsk } from '@/server/ask';
import { getModel, snapshot } from '../../config';
import { log } from '../../log';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return handleAsk(request, { model: getModel(), snapshot, log });
}
