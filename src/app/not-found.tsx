import Link from 'next/link';
import { BookOpen, Compass, Home, Search } from 'lucide-react';
import { buttonClass } from '@/components/ui/styles';

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-20 text-center sm:px-6">
      <div className="notebook-lines relative w-full rounded-3xl border border-line bg-card px-6 py-12 shadow-card sm:px-12">
        <span className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-2 bg-amber/60 shadow-sm" aria-hidden="true" />
        <p className="font-display text-6xl font-bold text-cobalt">404</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink">Trang này chưa có trong vở</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
          Có thể đường dẫn đã thay đổi, bài đăng đã bị ẩn hoặc bạn không có quyền xem nội dung này.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className={buttonClass('primary', 'md')}>
            <Home className="h-4 w-4" />
            Về trang chủ
          </Link>
          <Link href="/posts" className={buttonClass('secondary', 'md')}>
            <Search className="h-4 w-4" />
            Tìm trong thư viện
          </Link>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-ink-muted">
          <Link href="/subjects" className="inline-flex items-center gap-1.5 hover:text-cobalt">
            <BookOpen className="h-3.5 w-3.5" /> Xem môn học
          </Link>
          <Link href="/submit" className="inline-flex items-center gap-1.5 hover:text-cobalt">
            <Compass className="h-3.5 w-3.5" /> Đăng bài mới
          </Link>
        </div>
      </div>
    </div>
  );
}
