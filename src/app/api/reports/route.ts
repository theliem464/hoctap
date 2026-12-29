import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { reportSchema } from '@/lib/validation';
import { createReport } from '@/lib/services/moderation';

export const runtime = 'nodejs';

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, reportSchema);
  const db = await getDb();
  const result = await createReport(db, user, input);
  return jsonOk(result, 201);
});
