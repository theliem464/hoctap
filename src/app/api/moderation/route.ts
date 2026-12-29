import { jsonOk, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { getModerationData } from '@/lib/services/moderation';

export const runtime = 'nodejs';

export const GET = withRole(['moderator', 'admin'], async () => {
  const db = await getDb();
  const data = await getModerationData(db);
  return jsonOk(data);
});
