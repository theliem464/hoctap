import Link from 'next/link';
import { FileText, Globe2, Image as ImageIcon, Lock, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { listSubjectsWithChapters } from '@/lib/services/subjects';
import { listMyGroupOptions } from '@/lib/services/groups';
import { TRUSTED_PUBLISHED_THRESHOLD } from '@/lib/constants';
import { buttonClass } from '@/components/ui/styles';
import { EmptyState } from '@/components/ui/EmptyState';
import { PostForm } from '@/components/posts/PostForm';
import { num } from '@/lib/services/shared';

export const metadata = { title: 'Đăng bài mới' };

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser('/submit');
  const sp = await searchParams;
  const rawSubject = Array.isArray(sp.subject) ? sp.subject[0] : sp.subject;

  const db = await getDb();
  const [subjects, groups, countRows] = await Promise.all([
    listSubjectsWithChapters(db),
    listMyGroupOptions(db, user.id),
    db.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM posts WHERE author_id = $1 AND status = 'published'`,
      [user.id],
    ),
  ]);
  const publishedCount = num(countRows[0]?.count);
  const willAutoPublish = user.role !== 'user' || publishedCount >= TRUSTED_PUBLISHED_THRESHOLD;
  const defaultSubjectId = subjects.find((s) => s.id === rawSubject)?.id;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Đóng góp cho cộng đồng</p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-ink sm:text-4xl">Đăng tài liệu / đề bài</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Chia sẻ đề thi, bài tập, tóm tắt lý thuyết hoặc tài liệu ôn tập. Tệp PDF/ảnh đính kèm sẽ được xem trước ngay trong ứng dụng.
          </p>
        </div>
        <Link href="/posts?scope=mine" className={buttonClass('secondary', 'md')}>
          Bài của tôi
        </Link>
      </div>

      {subjects.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={FileText}
          title="Chưa có môn học nào để đăng bài"
          description="Quản trị viên cần tạo môn học và chương trước. Vui lòng quay lại sau hoặc liên hệ quản trị viên."
          action={
            <Link href="/" className={buttonClass('primary', 'md')}>
              Về trang chủ
            </Link>
          }
        />
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <PostForm
              mode="create"
              subjects={subjects}
              groups={groups}
              defaultSubjectId={defaultSubjectId}
              willAutoPublish={willAutoPublish}
              cancelHref="/"
            />
          </div>

          <aside className="order-first space-y-5 lg:order-none lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Sparkles className="h-4 w-4 text-amber" /> Mẹo đăng bài hay
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-soft">
                <li>• Tiêu đề ghi rõ môn, kỳ thi và năm học, ví dụ “Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026”.</li>
                <li>• Chọn đúng môn và chương để bài dễ được tìm thấy khi lọc.</li>
                <li>• Gõ công thức bằng LaTeX trong cặp <code className="rounded bg-paper px-1">$…$</code> (cùng dòng) hoặc <code className="rounded bg-paper px-1">$$…$$</code> (riêng dòng).</li>
                <li>• Đính kèm ảnh chụp đề hoặc PDF gốc để mọi người đối chiếu.</li>
                <li>• Thêm 3–5 tag như <em>đạo hàm</em>, <em>giới hạn</em>, <em>đề giữa kỳ</em>.</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-sage" /> Ai xem được bài của bạn?
              </h2>
              <ul className="mt-3 space-y-3 text-sm text-ink-soft">
                <li className="flex items-start gap-2.5">
                  <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-cobalt" />
                  <span>
                    <strong className="text-ink">Công khai:</strong> mọi người đều xem được. Tài khoản mới cần moderator duyệt trước.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
                  <span>
                    <strong className="text-ink">Nhóm / Lớp:</strong> chỉ thành viên nhóm được chọn xem được.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                  <span>
                    <strong className="text-ink">Riêng tư:</strong> chỉ mình bạn xem được (kể cả moderator) và không cần duyệt.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-dashed border-line-strong bg-paper/60 p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                <ImageIcon className="h-4 w-4 text-coral" /> Tệp được hỗ trợ
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                PDF ≤ 25MB · PNG/JPG/WEBP/GIF ≤ 8MB · DOCX/PPTX ≤ 15MB · TXT ≤ 2MB. Hệ thống kiểm tra cả định dạng thật của tệp (magic bytes) để bảo đảm an toàn.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
