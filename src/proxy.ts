import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'vohoc_session';

/**
 * Các khu vực cần đăng nhập (kiểm tra nhanh sự hiện diện của cookie ở edge/proxy).
 * Việc xác thực session thật + phân quyền vai trò luôn được kiểm tra lại ở server
 * (layout/page guard, service layer, API withAuth/withRole).
 */
const PROTECTED_PREFIXES = ['/submit', '/collections', '/groups', '/notifications', '/moderation', '/admin'];

function needsAuth(pathname: string): boolean {
  if (PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true;
  return /^\/posts\/[^/]+\/edit\/?$/.test(pathname);
}

export default function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;

  if (needsAuth(pathname) && !request.cookies.get(SESSION_COOKIE)?.value) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)'],
};
