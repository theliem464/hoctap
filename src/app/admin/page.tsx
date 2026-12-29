import { ShieldCheck } from 'lucide-react';
import { requireRole } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getAdminData } from '@/lib/services/admin';
import { AdminView } from '@/components/admin/AdminView';

export const metadata = { title: 'Quản trị' };

export default async function AdminPage() {
  const user = await requireRole(['admin'], '/admin');
  const db = await getDb();
  const data = await getAdminData(db);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Khu vực quản trị</p>
        <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
          <ShieldCheck className="h-7 w-7 text-coral" /> Quản trị hệ thống
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Phân quyền người dùng (Học viên / Moderator / Admin) và quản lý cây phân loại môn học – chương. Chỉ tài khoản Admin
          mới truy cập được trang này; mọi thay đổi vai trò đều được ghi vào lịch sử kiểm duyệt.
        </p>
      </div>

      <AdminView initialData={data} currentUserId={user.id} />
    </div>
  );
}
