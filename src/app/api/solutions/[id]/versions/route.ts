import { jsonOk, withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { getSolutionVersions } from '@/lib/services/solutions';

export const runtime = 'nodejs';

export const GET = withOptionalAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const versions = await getSolutionVersions(db, params.id, user);
  return jsonOk({ versions });
});
