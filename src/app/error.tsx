'use client';

import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { buttonClass } from '@/components/ui/styles';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-20 text-center sm:px-6">
      <div className="relative rounded-3xl border border-line bg-card px-6 py-10 shadow-card sm:px-12">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-coral-soft text-coral">
          <AlertTriangle className="h-8 w-8" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold text-ink">Ôi, có lỗi xảy ra rồi!</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Trang này chưa hiển thị được. Bạn thử tải lại xem sao — nếu vẫn lỗi, hãy quay về trang chủ và thử lại sau nhé.
        </p>
        {error.digest ? (
          <p className="mt-3 text-xs text-ink-muted">
            Mã lỗi: <code className="rounded bg-paper-deep px-1.5 py-0.5">{error.digest}</code>
          </p>
        ) : null}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={reset} className={buttonClass('primary', 'md')}>
            <RotateCcw className="h-4 w-4" />
            Thử lại
          </button>
          <Link href="/" className={buttonClass('secondary', 'md')}>
            <Home className="h-4 w-4" />
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
