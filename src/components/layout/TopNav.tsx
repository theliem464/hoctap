import Link from 'next/link';
import { BookOpen, Plus } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getUnreadCount } from '@/lib/services/notifications';
import { buttonClass } from '@/components/ui/styles';
import { MobileNav, NavLinks, type NavItem } from './NavLinks';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';

export async function TopNav() {
  const user = await getCurrentUser();
  let unread = 0;
  if (user) {
    try {
      const db = await getDb();
      unread = await getUnreadCount(db, user.id);
    } catch {
      unread = 0;
    }
  }

  const items: NavItem[] = [
    { href: '/', label: 'Trang chủ' },
    { href: '/posts', label: 'Thư viện' },
    { href: '/subjects', label: 'Môn học' },
    { href: '/collections', label: 'Bộ sưu tập' },
    { href: '/groups', label: 'Nhóm học' },
  ];
  if (user && (user.role === 'moderator' || user.role === 'admin')) {
    items.push({ href: '/moderation', label: 'Kiểm duyệt' });
  }
  if (user?.role === 'admin') {
    items.push({ href: '/admin', label: 'Quản trị' });
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line/80 bg-paper/88 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Vở Học – Trang chủ">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-white shadow-[0_10px_20px_-10px_rgba(20,33,61,0.8)]">
            <BookOpen className="h-5 w-5" />
            <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-paper bg-amber" />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[22px] font-bold tracking-tight text-ink">Vở Học</span>
            <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted sm:block">
              Học cùng nhau mỗi ngày
            </span>
          </span>
        </Link>

        <div className="ml-2 flex flex-1 items-center justify-center xl:ml-6 xl:justify-start">
          <NavLinks items={items} />
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {user ? (
            <>
              <Link href="/submit" className={buttonClass('primary', 'sm', 'hidden sm:inline-flex')}>
                <Plus className="h-4 w-4" />
                Đăng bài
              </Link>
              <Link href="/submit" aria-label="Đăng bài" className={buttonClass('primary', 'iconSm', 'sm:hidden')}>
                <Plus className="h-4 w-4" />
              </Link>
              <NotificationBell initialUnread={unread} />
              <UserMenu user={user} />
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClass('ghost', 'sm')}>
                Đăng nhập
              </Link>
              <Link href="/register" className={buttonClass('ink', 'sm')}>
                Đăng ký
              </Link>
            </>
          )}
          <MobileNav items={items} />
        </div>
      </div>
    </header>
  );
}
