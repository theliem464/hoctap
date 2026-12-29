import { jsonOk, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { finalizeUpload } from '@/lib/services/uploads';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await finalizeUpload(db, params.id, user);
  return jsonOk(result);
});
