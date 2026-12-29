import { jsonOk, withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { getCommentVersions } from '@/lib/services/comments';

export const runtime = 'nodejs';

export const GET = withOptionalAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const versions = await getCommentVersions(db, params.id, user);
  return jsonOk({ versions });
});
