import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withRole } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { chapterCreateSchema } from '@/lib/validation';
import { createChapter } from '@/lib/services/subjects';

export const runtime = 'nodejs';

export const POST = withRole(['admin'], async (request: NextRequest) => {
  const input = await readJson(request, chapterCreateSchema);
  const db = await getDb();
  const result = await createChapter(db, input);
  return jsonOk(result, 201);
});
