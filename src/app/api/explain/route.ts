import { handleExplain } from '@/server/explain';
import { getModel, snapshot } from '../../config';
import { log } from '../../log';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return handleExplain(request, { model: getModel(), snapshot, log });
}
