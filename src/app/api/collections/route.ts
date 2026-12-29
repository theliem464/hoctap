import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { collectionCreateSchema, uuidSchema } from '@/lib/validation';
import { createCollection, listCollections } from '@/lib/services/collections';

export const runtime = 'nodejs';

export const GET = withAuth(async (request: NextRequest, { user }) => {
  const postIdRaw = request.nextUrl.searchParams.get('postId');
  let postId: string | null = null;
  if (postIdRaw) {
    const parsed = uuidSchema.safeParse(postIdRaw);
    if (parsed.success) postId = parsed.data;
  }
  const db = await getDb();
  const collections = await listCollections(db, user.id, postId);
  return jsonOk({ collections });
});

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, collectionCreateSchema);
  const db = await getDb();
  const result = await createCollection(db, user.id, input);
  return jsonOk(result, 201);
});
