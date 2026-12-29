import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { subjectUpdateSchema } from '@/lib/validation';
import { deleteSubject, findSubject, updateSubject } from '@/lib/services/subjects';
import { err } from '@/lib/errors';

export const runtime = 'nodejs';

export const PATCH = withRole<{ id: string }>(['admin'], async (request: NextRequest, { params }) => {
  const input = await readJson(request, subjectUpdateSchema);
  const db = await getDb();
  const result = await updateSubject(db, params.id, input);
  return jsonOk(result);
});

export const DELETE = withRole<{ id: string }>(['admin'], async (_request, { params }) => {
  const db = await getDb();
  const existing = await findSubject(db, params.id);
  if (!existing) throw err.notFound('Không tìm thấy môn học.');
  const result = await deleteSubject(db, existing.id);
  return jsonOk(result);
});
