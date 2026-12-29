import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { moderationReportSchema } from '@/lib/validation';
import { resolveReport } from '@/lib/services/moderation';

export const runtime = 'nodejs';

export const POST = withRole<{ id: string }>(['moderator', 'admin'], async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, moderationReportSchema);
  const db = await getDb();
  const result = await resolveReport(db, params.id, user, input.action, input.note ?? '');
  return jsonOk(result);
});
