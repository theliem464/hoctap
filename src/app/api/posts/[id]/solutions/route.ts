import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { solutionCreateSchema } from '@/lib/validation';
import { createSolution } from '@/lib/services/solutions';

export const runtime = 'nodejs';

export const POST = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, solutionCreateSchema);
  const db = await getDb();
  const result = await createSolution(db, params.id, user, input);
  return jsonOk(result, 201);
});
