import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { safeNextPath } from '@/lib/validation';
import { AuthShell } from '@/components/auth/AuthShell';
import { RegisterForm } from '@/components/auth/RegisterForm';

export const metadata = { title: 'Đăng ký' };

export default async function RegisterPage({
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
    <AuthShell
      title="Tạo tài khoản Vở Học"
      subtitle="Chỉ mất chưa đến một phút để bắt đầu lưu đề, nộp lời giải và theo dõi tiến độ."
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
