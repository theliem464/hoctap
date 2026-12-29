import { Bell } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { listNotifications } from '@/lib/services/notifications';
import { NotificationsList } from '@/components/notifications/NotificationsList';

export const metadata = { title: 'Thông báo' };

export default async function NotificationsPage() {
  const user = await requireUser('/notifications');
  const db = await getDb();
  const data = await listNotifications(db, user.id, { limit: 80 });

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-9 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Cập nhật từ cộng đồng</p>
        <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
          <Bell className="h-7 w-7 text-cobalt" /> Thông báo
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Lời giải mới cho bài bạn lưu, bình luận mới, đáp án được ghim, báo cáo được xử lý và thông báo kiểm duyệt đều được
          tổng hợp tại đây.
        </p>
      </div>

      <div className="mt-7">
        <NotificationsList initialNotifications={data.notifications} initialUnread={data.unreadCount} />
      </div>
    </div>
  );
}
