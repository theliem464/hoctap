import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { statusSchema } from '@/lib/validation';
import { setStudyStatus } from '@/lib/services/collections';

export const runtime = 'nodejs';

/** PUT /api/posts/[id]/status — cập nhật trạng thái học cá nhân. */
export const PUT = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, statusSchema);
  const db = await getDb();
  const result = await setStudyStatus(db, params.id, user, input.status);
  return jsonOk(result);
});
