import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { chapterUpdateSchema } from '@/lib/validation';
import { deleteChapter, updateChapter } from '@/lib/services/subjects';

export const runtime = 'nodejs';

export const PATCH = withRole<{ id: string }>(['admin'], async (request: NextRequest, { params }) => {
  const input = await readJson(request, chapterUpdateSchema);
  const db = await getDb();
  const result = await updateChapter(db, params.id, input);
  return jsonOk(result);
});

export const DELETE = withRole<{ id: string }>(["admin"], async (_request, { params }) => {
  const db = await getDb();
  const result = await deleteChapter(db, params.id);
  return jsonOk(result);
});
