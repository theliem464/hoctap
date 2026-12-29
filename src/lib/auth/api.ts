import { NextResponse, type NextRequest } from 'next/server';
import type { ZodType } from 'zod';
import { AppError, err, isAppError } from '../errors';
import { zodDetails } from '../validation';
import { getDb } from '../db';
import type { Role, SessionUser } from '../types';
import { isModerator } from './rbac';
import { getUserBySessionToken, SESSION_COOKIE } from './session';

type RouteParams = Record<string, string>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mọi route động đều dùng [id] là UUID — chặn ID sai định dạng trước khi chạm DB (tránh lỗi 500). */
function assertRouteParams(params: RouteParams): void {
  if (params.id !== undefined && !UUID_RE.test(params.id)) throw err.notFound();
}

interface NextRouteContext<P extends RouteParams = RouteParams> {
  params?: Promise<P>;
}

interface AuthedContext<P extends RouteParams> {
  user: SessionUser;
  params: P;
}

interface OptionalContext<P extends RouteParams> {
  user: SessionUser | null;
  params: P;
}

export function errorResponse(error: unknown): NextResponse {
  if (isAppError(error)) {
    const body: { error: { code: string; message: string; details?: unknown } } = {
      error: { code: error.code, message: error.message },
    };
    if (error.details) body.error.details = error.details;
    return NextResponse.json(body, { status: error.status });
  }
  console.error('[api] unexpected error:', error);
  const fallback = err.internal();
  return NextResponse.json(
    { error: { code: fallback.code, message: fallback.message } },
    { status: fallback.status },
  );
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Kiểm tra Origin cho request ghi (CSRF defense-in-depth; cookie cũng đã SameSite=Lax). */
export function assertSameOrigin(request: NextRequest): void {
  if (!MUTATING_METHODS.has(request.method)) return;
  const origin = request.headers.get('origin');
  if (!origin) return; // curl / server-to-server / test client
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw err.forbidden('Origin không hợp lệ.');
  }
  const allowed = new Set<string>([request.nextUrl.host]);
  try {
    if (process.env.NEXT_PUBLIC_APP_URL) allowed.add(new URL(process.env.NEXT_PUBLIC_APP_URL).host);
  } catch {
    /* ignore env lỗi */
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost) allowed.add(forwardedHost.split(',')[0]!.trim());
  if (!allowed.has(originHost)) {
    throw err.forbidden('Yêu cầu bị chặn do khác origin.');
  }
}

export async function readJson<T>(request: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw err.badRequest('Body phải là JSON hợp lệ.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw err.validation(zodDetails(parsed.error));
  return parsed.data;
}

export async function authenticateRequest(request: NextRequest): Promise<SessionUser | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  return getUserBySessionToken(db, token);
}

/** Wrapper cho route handler yêu cầu đăng nhập. */
export function withAuth<P extends RouteParams = RouteParams>(
  handler: (request: NextRequest, ctx: AuthedContext<P>) => Promise<NextResponse> | NextResponse,
) {
  return async (request: NextRequest, routeCtx?: NextRouteContext<P>): Promise<NextResponse> => {
    try {
      assertSameOrigin(request);
      const user = await authenticateRequest(request);
      if (!user) throw err.unauthenticated();
      const params = ((await routeCtx?.params) ?? {}) as P;
      assertRouteParams(params);
      return await handler(request, { user, params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Wrapper cho route cho phép khách hoặc user đã đăng nhập. */
export function withOptionalAuth<P extends RouteParams = RouteParams>(
  handler: (request: NextRequest, ctx: OptionalContext<P>) => Promise<NextResponse> | NextResponse,
) {
  return async (request: NextRequest, routeCtx?: NextRouteContext<P>): Promise<NextResponse> => {
    try {
      assertSameOrigin(request);
      const user = await authenticateRequest(request);
      const params = ((await routeCtx?.params) ?? {}) as P;
      assertRouteParams(params);
      return await handler(request, { user, params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Wrapper cho route chỉ dành cho moderator/admin. */
export function withRole<P extends RouteParams = RouteParams>(
  roles: Role[],
  handler: (request: NextRequest, ctx: AuthedContext<P>) => Promise<NextResponse> | NextResponse,
) {
  return async (request: NextRequest, routeCtx?: NextRouteContext<P>): Promise<NextResponse> => {
    try {
      assertSameOrigin(request);
      const user = await authenticateRequest(request);
      if (!user) throw err.unauthenticated();
      const allowed = roles.some((role) =>
        role === 'admin' ? user.role === 'admin' : role === 'moderator' ? isModerator(user) : user.role === role,
      );
      if (!allowed) throw err.forbidden();
      const params = ((await routeCtx?.params) ?? {}) as P;
      assertRouteParams(params);
      return await handler(request, { user, params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export { AppError };
