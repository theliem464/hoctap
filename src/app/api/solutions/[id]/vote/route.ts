import { jsonOk, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { toggleSolutionVote } from '@/lib/services/solutions';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await toggleSolutionVote(db, params.id, user);
  return jsonOk(result);
});
