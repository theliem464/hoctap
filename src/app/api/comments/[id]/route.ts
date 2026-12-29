import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { commentUpdateSchema } from '@/lib/validation';
import { deleteComment, updateComment } from '@/lib/services/comments';

export const runtime = 'nodejs';

export const PATCH = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, commentUpdateSchema);
  const db = await getDb();
  const result = await updateComment(db, params.id, user, input);
  return jsonOk(result);
});

export const DELETE = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await deleteComment(db, params.id, user);
  return jsonOk(result);
});
