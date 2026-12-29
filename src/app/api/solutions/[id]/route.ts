import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { solutionUpdateSchema } from '@/lib/validation';
import { deleteSolution, updateSolution } from '@/lib/services/solutions';

export const runtime = 'nodejs';

export const PATCH = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, solutionUpdateSchema);
  const db = await getDb();
  const result = await updateSolution(db, params.id, user, input);
  return jsonOk(result);
});

export const DELETE = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await deleteSolution(db, params.id, user);
  return jsonOk(result);
});
