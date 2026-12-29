import { jsonOk, withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { getPostVersions } from '@/lib/services/posts';

export const runtime = 'nodejs';

export const GET = withOptionalAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const versions = await getPostVersions(db, params.id, user);
  return jsonOk({ versions });
});
