import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { bookmarkSchema, uuidSchema, zodDetails } from '@/lib/validation';
import { addBookmark, removeBookmark } from '@/lib/services/collections';

export const runtime = 'nodejs';

export const POST = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, bookmarkSchema);
  const db = await getDb();
  const result = await addBookmark(db, user, input);
  return jsonOk(result, 201);
});

export const DELETE = withAuth(async (request: NextRequest, { user }) => {
  const sp = request.nextUrl.searchParams;
  const postId = uuidSchema.safeParse(sp.get('postId') ?? '');
  const collectionId = uuidSchema.safeParse(sp.get('collectionId') ?? '');
  const details = [];
  if (!postId.success) details.push({ path: 'postId', message: 'Thiếu hoặc sai postId.' });
  if (!collectionId.success) details.push({ path: 'collectionId', message: 'Thiếu hoặc sai collectionId.' });
  if (!postId.success || !collectionId.success) throw err.validation(details);
  const db = await getDb();
  const result = await removeBookmark(db, user, { postId: postId.data, collectionId: collectionId.data });
  return jsonOk(result);
});
