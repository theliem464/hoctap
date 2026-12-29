'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { buttonClass } from '@/components/ui/styles';

export interface NavItem {
  href: string;
  label: string;
}

function useIsActive() {
  const pathname = usePathname();
  return (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const isActive = useIsActive();
  return (
    <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 lg:flex">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
            isActive(item.href) ? 'bg-cobalt-soft text-cobalt' : 'text-ink-soft hover:bg-ink/[0.04] hover:text-ink',
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** Menu hamburger cho màn hình nhỏ; desktop-first nhưng vẫn dùng được trên mobile. */
export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const isActive = useIsActive();
  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Đóng menu' : 'Mở menu'}
        aria-expanded={open}
        className={buttonClass('ghost', 'icon')}
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open ? (
        <div className="animate-pop absolute inset-x-0 top-full z-50 border-b border-line bg-card px-4 py-3 shadow-pop">
          <nav aria-label="Điều hướng di động" className="grid grid-cols-2 gap-1.5">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  'rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
                  isActive(item.href) ? 'bg-cobalt-soft text-cobalt' : 'text-ink-soft hover:bg-ink/5',
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      ) : null}
    </div>
  );
}
