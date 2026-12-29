import { jsonOk, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { toggleCommentVote } from '@/lib/services/comments';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await toggleCommentVote(db, params.id, user);
  return jsonOk(result);
});
