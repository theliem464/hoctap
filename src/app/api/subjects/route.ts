import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withOptionalAuth, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { subjectCreateSchema } from '@/lib/validation';
import { createSubject, listSubjects } from '@/lib/services/subjects';

export const runtime = 'nodejs';

export const GET = withOptionalAuth(async () => {
  const db = await getDb();
  const subjects = await listSubjects(db);
  return jsonOk({ subjects });
});

export const POST = withRole(['admin'], async (request: NextRequest, { user }) => {
  const input = await readJson(request, subjectCreateSchema);
  const db = await getDb();
  const result = await createSubject(db, user, input);
  return jsonOk(result, 201);
});
