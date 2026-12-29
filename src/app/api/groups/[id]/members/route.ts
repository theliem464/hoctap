import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { memberAddSchema, uuidSchema } from '@/lib/validation';
import { addGroupMember, removeGroupMember } from '@/lib/services/groups';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, memberAddSchema);
  const db = await getDb();
  const result = await addGroupMember(db, params.id, user, input.email);
  return jsonOk(result, 201);
});

export const DELETE = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const userId = uuidSchema.safeParse(request.nextUrl.searchParams.get('userId') ?? '');
  if (!userId.success) throw err.validation([{ path: 'userId', message: 'Thiếu hoặc sai userId.' }]);
  const db = await getDb();
  const result = await removeGroupMember(db, params.id, user, userId.data);
  return jsonOk(result);
});
