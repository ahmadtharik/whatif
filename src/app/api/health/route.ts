import { model, snapshot } from '../../config';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok', model: model.name, snapshotAsOf: snapshot.asOf });
}
