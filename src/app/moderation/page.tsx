import { ShieldCheck } from 'lucide-react';
import { requireRole } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getModerationData } from '@/lib/services/moderation';
import { ROLE_LABELS } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import { ModerationView } from '@/components/moderation/ModerationView';

export const metadata = { title: 'Kiểm duyệt' };

export default async function ModerationPage() {
  const user = await requireRole(['moderator', 'admin'], '/moderation');
  const db = await getDb();
  const data = await getModerationData(db);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-9 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Trung tâm kiểm duyệt</p>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
            <ShieldCheck className="h-7 w-7 text-cobalt" /> Kiểm duyệt nội dung
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Duyệt bài mới từ tài khoản chưa đủ tin cậy, xem xét báo cáo từ cộng đồng và theo dõi lịch sử xử lý. Mọi thao tác đều
            được ghi log và gửi thông báo tới các bên liên quan.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-card px-3.5 py-2.5 text-sm shadow-sm">
          <span className="font-medium text-ink-soft">Xin chào,</span>
          <strong className="text-ink">{user.displayName}</strong>
          <Badge tone={user.role === 'admin' ? 'ink' : 'cobalt'} size="sm">
            {ROLE_LABELS[user.role]}
          </Badge>
        </div>
      </div>

      <ModerationView
        initialData={data}
        viewer={{ id: user.id, displayName: user.displayName, role: user.role }}
      />
    </div>
  );
}
