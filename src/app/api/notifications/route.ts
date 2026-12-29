import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { notifyReadSchema } from '@/lib/validation';
import { listNotifications, markNotificationsRead } from '@/lib/services/notifications';

export const runtime = 'nodejs';

export const GET = withAuth(async (request: NextRequest, { user }) => {
  const unread = request.nextUrl.searchParams.get('unread');
  const db = await getDb();
  const result = await listNotifications(db, user.id, { unreadOnly: unread === '1' || unread === 'true' });
  return jsonOk(result);
});

export const PATCH = withAuth(async (request: NextRequest, { user }) => {
  const input = await readJson(request, notifyReadSchema);
  const db = await getDb();
  const result = await markNotificationsRead(db, user.id, input);
  return jsonOk(result);
});
