import { describe, expect, it } from 'vitest';
import { formatBytes, formatDateTime, initials, makeExcerpt, maskEmail, plural, timeAgo } from '@/lib/format';
import { notificationHref } from '@/lib/notification-link';
import { checkRateLimit, clientIp, resetRateLimits } from '@/lib/rate-limit';
import { slugify } from '@/lib/slug';
import { cn } from '@/lib/cn';
import { buildHref } from '@/lib/url';
import { studyProgressPct } from '@/lib/dashboard-utils';

describe('format helpers', () => {
  it('makeExcerpt loại bỏ cú pháp Markdown/LaTeX và cắt độ dài', () => {
    const md = '# Tiêu đề\n\nNội dung **đậm** và $x^2$ cùng [liên kết](https://x.vn).\n\n```ts\nconst a = 1;\n```';
    const excerpt = makeExcerpt(md, 80);
    expect(excerpt).not.toContain('#');
    expect(excerpt).not.toContain('**');
    expect(excerpt).not.toContain('const a');
    expect(excerpt.length).toBeLessThanOrEqual(80);
    expect(makeExcerpt('Ngắn gọn')).toBe('Ngắn gọn');
    expect(makeExcerpt('a '.repeat(200), 30).length).toBeLessThanOrEqual(30);
  });

  it('maskEmail che phần tên người dùng', () => {
    expect(maskEmail('an@vohoc.vn')).not.toBe('an@vohoc.vn');
    expect(maskEmail('an@vohoc.vn')).toContain('@vohoc.vn');
    expect(maskEmail('khongcoemail')).toBe('khongcoemail');
  });

  it('initials lấy chữ cái đầu của từ đầu và từ cuối', () => {
    expect(initials('Nguyễn Văn An')).toBe('NA');
    expect(initials('Minh')).toBe('MI');
    expect(initials('  Trần   Thị   Bích  ')).toBe('TB');
    expect(initials('')).toBe('?');
  });

  it('plural, formatBytes, timeAgo, formatDateTime', () => {
    expect(plural(1, 'bài')).toBe('1 bài');
    expect(plural(3, 'bài')).toBe('3 bài');
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25.0 MB');
    const now = Date.now();
    expect(timeAgo(new Date(now - 30_000).toISOString())).toBe('vừa xong');
    expect(timeAgo(new Date(now - 5 * 60_000).toISOString())).toBe('5 phút trước');
    expect(timeAgo(new Date(now - 3 * 3600_000).toISOString())).toBe('3 giờ trước');
    expect(timeAgo(new Date(now - 2 * 86400_000).toISOString())).toBe('2 ngày trước');
    expect(timeAgo(new Date(now + 10 * 60_000).toISOString())).toMatch(/^(9|10) phút nữa$/);
    expect(timeAgo(null)).toBe('—');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('2025-09-05T03:00:00.000Z')).toMatch(/05\/09\/2025/);
  });
});

describe('notificationHref', () => {
  it('ưu tiên neo tới lời giải, rồi bình luận, rồi bài đăng', () => {
    expect(notificationHref({ postId: 'p1', solutionId: 's1', commentId: 'c1' })).toBe('/posts/p1#solution-s1');
    expect(notificationHref({ postId: 'p1', solutionId: null, commentId: 'c1' })).toBe('/posts/p1#comment-c1');
    expect(notificationHref({ postId: 'p1', solutionId: null, commentId: null })).toBe('/posts/p1');
    expect(notificationHref({ postId: null, solutionId: null, commentId: null })).toBe('/notifications');
  });
});

describe('rate limiter cửa sổ trượt', () => {
  it('cho phép trong hạn mức và chặn khi vượt', () => {
    resetRateLimits();
    for (let i = 0; i < 3; i += 1) {
      const result = checkRateLimit('test:key', 3, 60_000);
      expect(result.ok).toBe(true);
    }
    const blocked = checkRateLimit('test:key', 3, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    // Key khác không bị ảnh hưởng
    expect(checkRateLimit('test:other', 3, 60_000).ok).toBe(true);
    resetRateLimits();
    expect(checkRateLimit('test:key', 3, 60_000).ok).toBe(true);
  });

  it('clientIp đọc x-forwarded-for / x-real-ip', () => {
    expect(clientIp(new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } }))).toBe('1.2.3.4');
    expect(clientIp(new Request('http://x', { headers: { 'x-real-ip': '9.9.9.9' } }))).toBe('9.9.9.9');
    expect(clientIp(new Request('http://x'))).toBe('local');
  });
});

describe('tiện ích nhỏ', () => {
  it('slugify tiếng Việt', () => {
    expect(slugify('Đạo hàm & Tích phân')).toBe('dao-ham-tich-phan');
    expect(slugify('Giới hạn hàm số (phần 1)')).toBe('gioi-han-ham-so-phan-1');
    expect(slugify('!!!')).toBe('item');
    expect(slugify('a'.repeat(100), 20)).toHaveLength(20);
  });

  it('cn gộp class Tailwind đúng', () => {
    expect(cn('px-2', false && 'hidden', 'px-4')).toBe('px-4');
  });

  it('buildHref bỏ giá trị rỗng và giữ nguyên đường dẫn', () => {
    expect(buildHref('/posts', { q: 'dao ham', page: 2, subjectId: undefined, tag: '' })).toBe('/posts?q=dao+ham&page=2');
    expect(buildHref('/posts', {})).toBe('/posts');
  });

  it('studyProgressPct tính phần trăm hoàn thành an toàn', () => {
    expect(studyProgressPct({ total: 0, done: 0 })).toBe(0);
    expect(studyProgressPct({ total: 4, done: 1 })).toBe(25);
    expect(studyProgressPct({ total: 3, done: 3 })).toBe(100);
  });
});
