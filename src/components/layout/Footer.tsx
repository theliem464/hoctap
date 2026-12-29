import Link from 'next/link';
import { BookOpen } from 'lucide-react';

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-20 border-t border-line bg-card/60">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="font-display text-xl font-bold text-ink">Vở Học</span>
          </div>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">
            Vở học cộng đồng theo môn học: nơi mỗi đề bài, lời giải và câu hỏi được lưu lại có tổ chức để cùng nhau tiến bộ.
          </p>
          <p className="mt-4 text-xs text-ink-muted">Học cùng nhau, tiến bộ mỗi ngày.</p>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Khám phá</p>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li><Link href="/posts" className="transition-colors hover:text-cobalt">Thư viện đề & lời giải</Link></li>
            <li><Link href="/subjects" className="transition-colors hover:text-cobalt">Môn học</Link></li>
            <li><Link href="/posts?type=exam" className="transition-colors hover:text-cobalt">Đề thi thử</Link></li>
            <li><Link href="/posts?type=solutions" className="transition-colors hover:text-cobalt">Bài có lời giải</Link></li>
          </ul>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Của tôi</p>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li><Link href="/submit" className="transition-colors hover:text-cobalt">Đăng tài liệu / đề bài</Link></li>
            <li><Link href="/collections" className="transition-colors hover:text-cobalt">Bộ sưu tập ôn tập</Link></li>
            <li><Link href="/groups" className="transition-colors hover:text-cobalt">Nhóm / lớp học</Link></li>
            <li><Link href="/notifications" className="transition-colors hover:text-cobalt">Thông báo</Link></li>
          </ul>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Cộng đồng</p>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li><Link href="/moderation" className="transition-colors hover:text-cobalt">Kiểm duyệt nội dung</Link></li>
            <li><Link href="/login" className="transition-colors hover:text-cobalt">Đăng nhập</Link></li>
            <li><Link href="/register" className="transition-colors hover:text-cobalt">Tạo tài khoản</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line/80">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-ink-muted sm:flex-row sm:px-6 lg:px-8">
          <p>© {year} Vở Học — dự án học tập cộng đồng.</p>
          <p>Next.js · PostgreSQL/PGlite · Markdown + KaTeX</p>
        </div>
      </div>
    </footer>
  );
}
