import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { commentCreateSchema } from '@/lib/validation';
import { createComment } from '@/lib/services/comments';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, commentCreateSchema);
  const db = await getDb();
  const result = await createComment(db, params.id, user, input);
  return jsonOk(result, 201);
});
