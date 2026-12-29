import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { safeNextPath } from '@/lib/validation';
import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';

export const metadata = { title: 'Đăng nhập' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const next = safeNextPath(rawNext, '/');
  const user = await getCurrentUser();
  if (user) redirect(next);

  return (
    <AuthShell title="Chào mừng trở lại!" subtitle="Đăng nhập để tiếp tục hành trình ôn tập của bạn trên Vở Học.">
      <LoginForm next={next} />
    </AuthShell>
  );
}
