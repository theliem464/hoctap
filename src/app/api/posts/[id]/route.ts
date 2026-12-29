import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth, withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { postUpdateSchema } from '@/lib/validation';
import { getPostDetail, updatePost } from '@/lib/services/posts';

export const runtime = 'nodejs';

export const GET = withOptionalAuth<{ id: string }>(async (_request, { user, params }) => {
  const db = await getDb();
  const post = await getPostDetail(db, params.id, user);
  if (!post) throw err.notFound();
  return jsonOk({ post });
});

export const PATCH = withAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const input = await readJson(request, postUpdateSchema);
  const db = await getDb();
  const result = await updatePost(db, params.id, user, input);
  const post = await getPostDetail(db, result.id, user);
  return jsonOk({ post: post ?? { id: result.id, status: result.status } });
});
