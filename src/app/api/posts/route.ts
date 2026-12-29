import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth, withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { parsePostFilters, postCreateSchema, uuidSchema } from '@/lib/validation';
import { createPost, listPosts } from '@/lib/services/posts';
import { getCollectionForUser } from '@/lib/services/collections';

export const runtime = 'nodejs';

export const GET = withOptionalAuth(async (request: NextRequest, { user }) => {
  const sp = request.nextUrl.searchParams;
  const filters = parsePostFilters(sp);
  const db = await getDb();

  const scope = sp.get('scope');
  if (scope === 'mine') {
    if (!user) throw err.unauthenticated();
    const result = await listPosts(db, { ...filters, mine: true }, user);
    return jsonOk(result);
  }

  const collectionIdRaw = sp.get('collectionId');
  if (collectionIdRaw) {
    if (!user) throw err.unauthenticated();
    const collectionId = uuidSchema.parse(collectionIdRaw);
    await getCollectionForUser(db, collectionId, user.id);
    const result = await listPosts(db, { ...filters, collectionId }, user);
    return jsonOk(result);
  }

  const result = await listPosts(db, filters, user);
  return jsonOk(result);
});

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, postCreateSchema);
  const db = await getDb();
  const result = await createPost(db, user, input);
  return jsonOk(result, 201);
});
