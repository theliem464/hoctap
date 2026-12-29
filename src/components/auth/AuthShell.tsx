import Link from 'next/link';
import type { ReactNode } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';

export function AuthShell({
  title,
  subtitle,
  children,
  aside,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-start lg:gap-14 lg:py-16">
      <div className="relative overflow-hidden rounded-3xl bg-ink p-8 text-white shadow-lift sm:p-10">
        <div aria-hidden="true" className="paper-grid absolute inset-0 opacity-[0.16]" />
        <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cobalt/40 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-coral/30 blur-3xl" />
        <div className="relative">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="font-display text-2xl font-bold">Vở Học</span>
          </Link>
          <h2 className="text-balance mt-8 font-display text-3xl font-semibold leading-tight sm:text-4xl">
            Học có tổ chức, tiến bộ mỗi ngày.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-white/75">
            Nơi lưu đề thi, lời giải và câu hỏi theo môn học — cùng nhau xây dựng một cuốn vở ôn tập sống động.
          </p>
          <ul className="mt-7 space-y-3 text-sm text-white/85">
            {[
              'Đăng tài liệu, đề bài kèm PDF/ảnh xem trước ngay trong app',
              'Nộp nhiều lời giải, upvote và ghim đáp án chuẩn',
              'Lưu bộ sưu tập ôn thi và theo dõi tiến độ từng bài',
              'Nhóm học riêng cho lớp, kiểm duyệt minh bạch',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="min-w-0">
        <div className="rounded-3xl border border-line bg-card p-6 shadow-card sm:p-8">
          <h1 className="font-display text-3xl font-semibold text-ink">{title}</h1>
          <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
        {aside}
      </div>
    </div>
  );
}
