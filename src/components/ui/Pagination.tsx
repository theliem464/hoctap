import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

function pageNumbers(current: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: Array<number | '…'> = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) result.push('…');
    result.push(p);
    prev = p;
  }
  return result;
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  hrefForPage,
  className,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  hrefForPage: (page: number) => string;
  className?: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <nav aria-label="Phân trang" className={cn('flex flex-col items-center justify-between gap-3 sm:flex-row', className)}>
      <p className="text-xs text-ink-muted">
        Hiển thị <span className="font-semibold text-ink-soft">{from}–{to}</span> trong{' '}
        <span className="font-semibold text-ink-soft">{total}</span> kết quả
      </p>
      {totalPages > 1 ? (
        <div className="flex items-center gap-1">
          {page > 1 ? (
            <Link
              href={hrefForPage(page - 1)}
              aria-label="Trang trước"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line/60 text-ink-muted/40">
              <ChevronLeft className="h-4 w-4" />
            </span>
          )}
          {pageNumbers(page, totalPages).map((item, index) =>
            item === '…' ? (
              <span key={`gap-${index}`} className="px-1.5 text-sm text-ink-muted">
                …
              </span>
            ) : (
              <Link
                key={item}
                href={hrefForPage(item)}
                aria-current={item === page ? 'page' : undefined}
                className={cn(
                  'flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-sm font-semibold transition-colors',
                  item === page
                    ? 'border-cobalt bg-cobalt text-white shadow-[0_8px_18px_-10px_rgba(36,87,214,0.9)]'
                    : 'border-line bg-card text-ink-soft hover:border-cobalt/40 hover:text-cobalt',
                )}
              >
                {item}
              </Link>
            ),
          )}
          {page < totalPages ? (
            <Link
              href={hrefForPage(page + 1)}
              aria-label="Trang sau"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line/60 text-ink-muted/40">
              <ChevronRight className="h-4 w-4" />
            </span>
          )}
        </div>
      ) : null}
    </nav>
  );
}
