import Link from 'next/link';
import { Users } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { listGroupsForUser } from '@/lib/services/groups';
import { buttonClass } from '@/components/ui/styles';
import { GroupsView } from '@/components/groups/GroupsView';

export const metadata = { title: 'Nhóm học' };

export default async function GroupsPage() {
  const user = await requireUser('/groups');
  const db = await getDb();
  const groups = await listGroupsForUser(db, user.id);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-plum">Học cùng lớp, học cùng nhóm</p>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
            <Users className="h-7 w-7 text-plum" /> Nhóm học của tôi
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Tạo nhóm riêng cho lớp của bạn để chia sẻ đề thi, tài liệu nội bộ. Bài đăng ở quyền xem “Nhóm / Lớp” chỉ thành
            viên trong nhóm mới đọc được — kể cả khi tìm kiếm công khai cũng không thấy.
          </p>
        </div>
        <Link href="/posts" className={buttonClass('secondary', 'md')}>
          Về thư viện chung
        </Link>
      </div>

      <GroupsView initialGroups={groups} currentUserId={user.id} />
    </div>
  );
}
