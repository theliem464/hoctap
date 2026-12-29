import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { collectionUpdateSchema } from '@/lib/validation';
import { deleteCollection, updateCollection } from '@/lib/services/collections';

export const runtime = 'nodejs';

export const PATCH = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, collectionUpdateSchema);
  const db = await getDb();
  const result = await updateCollection(db, params.id, user, input);
  return jsonOk(result);
});

export const DELETE = withAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const result = await deleteCollection(db, params.id, user);
  return jsonOk(result);
});
