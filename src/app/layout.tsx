import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/fraunces';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/latin-500.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-500.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import 'katex/dist/katex.min.css';
import './globals.css';
import { TopNav } from '@/components/layout/TopNav';
import { Footer } from '@/components/layout/Footer';
import { SITE_URL } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Vở Học — Học cùng nhau, tiến bộ mỗi ngày',
    template: '%s · Vở Học',
  },
  description:
    'Vở Học là thư viện học tập cộng đồng theo môn học: đăng tài liệu và đề bài, nộp nhiều lời giải, upvote, ghim đáp án chuẩn, thảo luận và ôn tập có tổ chức.',
  applicationName: 'Vở Học',
  keywords: ['học tập', 'đề thi', 'lời giải', 'giải tích', 'đại số', 'vật lý', 'cấu trúc dữ liệu', 'ôn thi'],
};

export const viewport: Viewport = {
  themeColor: '#f6f1e6',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen flex-col bg-paper text-ink antialiased">
        <a
          href="#noi-dung-chinh"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Bỏ qua điều hướng
        </a>
        <TopNav />
        <main id="noi-dung-chinh" className="flex-1">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
