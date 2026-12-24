import { getModel, snapshot } from '../../config';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok', model: getModel()?.name ?? 'none', snapshotAsOf: snapshot.asOf });
}
