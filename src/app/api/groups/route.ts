import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { groupCreateSchema } from '@/lib/validation';
import { createGroup, listGroupsForUser } from '@/lib/services/groups';

export const runtime = 'nodejs';

export const GET = withAuth(async (_request, { user }) => {
  const db = await getDb();
  const groups = await listGroupsForUser(db, user.id);
  return jsonOk({ groups });
});

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, groupCreateSchema);
  const db = await getDb();
  const result = await createGroup(db, user, input);
  return jsonOk(result, 201);
});
