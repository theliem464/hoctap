import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { presignSchema } from '@/lib/validation';
import { presignUpload } from '@/lib/services/uploads';

export const runtime = 'nodejs';

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, presignSchema);
  const db = await getDb();
  const result = await presignUpload(db, user, input);
  return jsonOk(result, 201);
});
