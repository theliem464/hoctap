import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { roleUpdateSchema } from '@/lib/validation';
import { updateUserRole } from '@/lib/services/admin';
import type { Role } from '@/lib/types';

export const runtime = 'nodejs';

export const PATCH = withRole<{ id: string }>(['admin'], async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, roleUpdateSchema);
  const db = await getDb();
  const result = await updateUserRole(db, user, params.id, input.role as Role);
  return jsonOk(result);
});
