import { jsonOk, withOptionalAuth } from '@/lib/auth/api';

export const runtime = 'nodejs';

export const GET = withOptionalAuth(async (_request, { user }) => {
  return jsonOk({ user });
});
