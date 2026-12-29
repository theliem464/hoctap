import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { groupUpdateSchema } from '@/lib/validation';
import { deleteGroup, updateGroup } from '@/lib/services/groups';

export const runtime = 'nodejs';

export const PATCH = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, groupUpdateSchema);
  const db = await getDb();
  const result = await updateGroup(db, params.id, user, input);
  return jsonOk(result);
});

export const DELETE = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await deleteGroup(db, params.id, user);
  return jsonOk(result);
});
