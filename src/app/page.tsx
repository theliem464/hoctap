import Link from 'next/link';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Flame,
  GraduationCap,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Tags,
  Users,
} from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getHomeData } from '@/lib/services/dashboard';
import { studyProgressPct } from '@/lib/dashboard-utils';
import { STUDY_STATUSES, STUDY_STATUS_LABELS } from '@/lib/constants';
import { buttonClass, cardClass } from '@/components/ui/styles';
import { Avatar } from '@/components/ui/Avatar';
import { PostCard, PostCompactCard, StatPill } from '@/components/PostCard';
import { SubjectIcon } from '@/components/SubjectIcon';
import { PostTypeBadge } from '@/components/PostBadges';
import { EmptyState } from '@/components/ui/EmptyState';
import { timeAgo } from '@/lib/format';

export default async function HomePage() {
  const user = await getCurrentUser();
  const db = await getDb();
  const data = await getHomeData(db, user);
  const pct = data.progress ? studyProgressPct(data.progress) : 0;

  return (
    <div>
      {/* ------------------------------------------------------------------ */}
      {/* Hero                                                                */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="paper-grid absolute inset-0 opacity-60" />
        <div
          aria-hidden="true"
          className="absolute -right-32 -top-40 h-[440px] w-[440px] rounded-full bg-cobalt-soft blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-36 left-1/4 h-[320px] w-[320px] rounded-full bg-amber-soft blur-3xl"
        />

        <div className="relative mx-auto grid w-full max-w-7xl gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-[1.3fr_1fr] lg:items-center lg:gap-14 lg:px-8 lg:pb-20 lg:pt-16">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cobalt/20 bg-cobalt-soft px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-cobalt">
              <Sparkles className="h-3.5 w-3.5" />
              Vở học cộng đồng theo môn học
            </span>
            <h1 className="text-balance mt-5 font-display text-[2.35rem] font-semibold leading-[1.08] text-ink sm:text-5xl lg:text-[3.4rem]">
              Mỗi đề bài một cơ hội,
              <br />
              <span className="relative inline-block text-cobalt">
                mỗi lời giải một bước tiến.
                <svg
                  aria-hidden="true"
                  viewBox="0 0 320 14"
                  className="absolute -bottom-2 left-0 h-3 w-full text-amber"
                  preserveAspectRatio="none"
                >
                  <path d="M4 9 C 70 2, 150 12, 316 5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-[15px] leading-relaxed text-ink-soft sm:text-base">
              Lưu tài liệu và đề thi theo môn học, nộp nhiều cách giải cho cùng một đề, bình chọn đáp án chuẩn và thảo luận
              theo từng câu hỏi — tất cả được sắp xếp như một cuốn vở ôn tập thông minh.
            </p>

            <form action="/posts" className="mt-7 flex max-w-xl items-center gap-2 rounded-2xl border border-line-strong bg-card p-1.5 shadow-card">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper text-ink-muted">
                <Search className="h-[18px] w-[18px]" />
              </span>
              <input
                type="search"
                name="q"
                placeholder="Tìm đề thi, lời giải, chủ đề… (vd. đạo hàm, tích phân)"
                aria-label="Tìm kiếm bài đăng"
                className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink outline-none placeholder:text-ink-muted/80"
              />
              <button type="submit" className={buttonClass('primary', 'md', 'shrink-0')}>
                Tìm kiếm
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="font-semibold text-ink-soft">Phổ biến:</span>
              {data.tags.slice(0, 5).map((tag) => (
                <Link
                  key={tag.id}
                  href={`/posts?tag=${encodeURIComponent(tag.slug)}`}
                  className="rounded-full border border-line bg-card px-2.5 py-1 font-medium text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt"
                >
                  #{tag.name}
                </Link>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/posts" className={buttonClass('ink', 'lg')}>
                Khám phá thư viện
                <ArrowRight className="h-4 w-4" />
              </Link>
              {user ? (
                <Link href="/submit" className={buttonClass('secondary', 'lg')}>
                  <Plus className="h-4 w-4" />
                  Đăng tài liệu / đề bài
                </Link>
              ) : (
                <Link href="/register" className={buttonClass('secondary', 'lg')}>
                  <GraduationCap className="h-4 w-4" />
                  Tạo tài khoản miễn phí
                </Link>
              )}
            </div>
          </div>

          {/* Thẻ "vở học" bên phải */}
          <div className="animate-rise relative [animation-delay:120ms]">
            <div className="tape relative rounded-3xl border border-line bg-card p-6 shadow-lift sm:p-7">
              {user && data.progress ? (
                <>
                  <div className="flex items-center gap-3">
                    <Avatar name={user.displayName} size="lg" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Vở học của</p>
                      <p className="truncate font-display text-xl font-semibold text-ink">{user.displayName}</p>
                    </div>
                  </div>

                  <div className="mt-6 rounded-2xl border border-line bg-paper/60 p-4">
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-xs font-semibold text-ink-soft">Tiến độ ôn tập</p>
                        <p className="mt-0.5 font-display text-3xl font-semibold text-ink">
                          {data.progress.done}
                          <span className="text-lg text-ink-muted">/{data.progress.total}</span>
                        </p>
                      </div>
                      <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">{pct}% đã xong</span>
                    </div>
                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-paper-deep">
                      <div className="h-full rounded-full bg-gradient-to-r from-cobalt to-sage transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-2">
                      {STUDY_STATUSES.map((status) => (
                        <div key={status} className="flex items-center justify-between rounded-lg bg-card px-2.5 py-1.5 text-xs">
                          <dt className="font-medium text-ink-soft">{STUDY_STATUS_LABELS[status]}</dt>
                          <dd className="font-bold text-ink">{data.progress![status]}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Link
                      href="/collections"
                      className="group rounded-2xl border border-line bg-card p-3.5 transition-colors hover:border-cobalt/40 hover:bg-cobalt-soft/40"
                    >
                      <BookMarked className="h-4 w-4 text-cobalt" />
                      <p className="mt-2 font-display text-2xl font-semibold leading-none text-ink">{data.myBookmarkCount}</p>
                      <p className="mt-1 text-xs font-medium text-ink-muted group-hover:text-ink-soft">bài đã lưu ôn tập</p>
                    </Link>
                    <Link
                      href="/posts?scope=mine"
                      className="group rounded-2xl border border-line bg-card p-3.5 transition-colors hover:border-coral/40 hover:bg-coral-soft/40"
                    >
                      <BookOpen className="h-4 w-4 text-coral" />
                      <p className="mt-2 font-display text-2xl font-semibold leading-none text-ink">{data.myPosts.length}</p>
                      <p className="mt-1 text-xs font-medium text-ink-muted group-hover:text-ink-soft">bài bạn đã đăng</p>
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-2.5 py-1 text-[11px] font-bold text-[#9a5313]">
                      <Flame className="h-3.5 w-3.5" /> Cộng đồng đang học
                    </span>
                    <div className="flex -space-x-2">
                      {data.popularPosts.slice(0, 4).map((post) => (
                        <Avatar key={post.id} name={post.author.displayName} size="sm" />
                      ))}
                    </div>
                  </div>
                  <p className="mt-4 font-display text-2xl font-semibold leading-snug text-ink">
                    Một đề bài — nhiều lời giải, cùng nhau chọn ra đáp án chuẩn.
                  </p>
                  <ul className="mt-5 space-y-3 text-sm text-ink-soft">
                    {[
                      'Đăng đề thi, tài liệu PDF/ảnh có xem trước ngay trong app',
                      'Nộp nhiều lời giải, upvote và ghim “Đáp án chuẩn”',
                      'Hỏi đáp theo từng câu, theo dõi tiến độ Chưa làm → Đã xong',
                      'Nhóm học riêng tư cho lớp của bạn, bộ sưu tập ôn thi cá nhân',
                    ].map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
                        {line}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-6 flex flex-wrap gap-2.5">
                    <Link href="/register" className={buttonClass('primary', 'md')}>
                      Bắt đầu học ngay
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link href="/login" className={buttonClass('secondary', 'md')}>
                      Đăng nhập bằng tài khoản demo
                    </Link>
                  </div>
                </>
              )}
            </div>
            <div
              aria-hidden="true"
              className="absolute -bottom-5 -right-4 hidden rotate-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-card sm:block"
            >
              <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                <MessageSquare className="h-4 w-4 text-cobalt" />
                {data.stats.solutions} lời giải đã được chia sẻ
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Thống kê */}
        <section aria-label="Thống kê cộng đồng" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Bài đăng công khai', value: data.stats.publishedPosts, icon: BookOpen, tone: 'text-cobalt bg-cobalt-soft' },
            { label: 'Lời giải & đáp án', value: data.stats.solutions, icon: MessageSquare, tone: 'text-sage bg-sage-soft' },
            { label: 'Môn học', value: data.stats.subjects, icon: GraduationCap, tone: 'text-coral bg-coral-soft' },
            { label: 'Thành viên đóng góp', value: data.stats.contributors, icon: Users, tone: 'text-plum bg-plum-soft' },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-3.5 rounded-2xl border border-line bg-card px-4 py-4 shadow-card">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                <item.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="font-display text-2xl font-semibold leading-none text-ink">{item.value}</p>
                <p className="mt-1 text-xs font-medium text-ink-muted">{item.label}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Môn học */}
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Cây phân loại</p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-ink">Học theo môn</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Chọn môn học để đi sâu vào từng chương và chủ đề.</p>
            </div>
            <Link href="/subjects" className={buttonClass('ghost', 'sm')}>
              Xem tất cả môn học
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.subjects.map((subject) => (
              <Link
                key={subject.id}
                href={`/subjects/${subject.slug}`}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-cobalt/30 hover:shadow-lift"
              >
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: subject.color }} />
                <div className="flex items-start justify-between gap-3">
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-2xl"
                    style={{ background: `${subject.color}18`, color: subject.color }}
                  >
                    <SubjectIcon icon={subject.icon} className="h-6 w-6" />
                  </span>
                  <span className="rounded-full bg-paper px-2.5 py-1 text-[11px] font-semibold text-ink-soft">
                    {subject.chapterCount ?? 0} chương
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold leading-snug text-ink group-hover:text-cobalt">{subject.name}</h3>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-soft">{subject.description}</p>
                <div className="mt-4 flex items-center justify-between border-t border-line/80 pt-3.5 text-xs font-semibold">
                  <span className="text-ink-muted">{subject.postCount ?? 0} bài đăng</span>
                  <span className="inline-flex items-center gap-1 text-cobalt">
                    Vào học <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Bài mới */}
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Vừa cập nhật</p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-ink">Bài đăng mới</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Đề bài, tài liệu lý thuyết và đề thi thử mới nhất từ cộng đồng.</p>
            </div>
            <Link href="/posts?sort=newest" className={buttonClass('ghost', 'sm')}>
              Xem tất cả bài đăng
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {data.latestPosts.length === 0 ? (
            <EmptyState
              className="mt-6"
              icon={BookOpen}
              title="Chưa có bài đăng nào"
              description="Hãy là người đầu tiên chia sẻ tài liệu hoặc đề bài cho cộng đồng."
              action={
                <Link href="/submit" className={buttonClass('primary', 'md')}>
                  <Plus className="h-4 w-4" /> Đăng bài đầu tiên
                </Link>
              }
            />
          ) : (
            <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {data.latestPosts.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          )}
        </section>

        {/* Hai cột: Bài của tôi / nổi bật + sidebar */}
        <section className="mt-14 grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-12">
            {user ? (
              <div>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-sage">Góc học tập</p>
                    <h2 className="mt-1 font-display text-2xl font-semibold text-ink">Bài của tôi</h2>
                  </div>
                  <Link href="/posts?scope=mine" className={buttonClass('ghost', 'sm')}>
                    Quản lý bài của tôi <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
                {data.myPosts.length === 0 ? (
                  <EmptyState
                    className="mt-4"
                    icon={BookMarked}
                    title="Bạn chưa đăng bài nào"
                    description="Chia sẻ đề ôn tập hoặc ghi chú của bạn để bắt đầu xây dựng vở học cá nhân."
                    action={
                      <Link href="/submit" className={buttonClass('primary', 'sm')}>
                        <Plus className="h-4 w-4" /> Đăng bài mới
                      </Link>
                    }
                  />
                ) : (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {data.myPosts.slice(0, 4).map((post) => (
                      <PostCard key={post.id} post={post} showStatus />
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber">
                    <Flame className="mr-1 inline h-3.5 w-3.5" />
                    Được xem nhiều
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-ink">Đề &amp; lời giải nổi bật</h2>
                </div>
              </div>
              {data.popularPosts.length === 0 ? (
                <p className="mt-4 text-sm text-ink-muted">Chưa có dữ liệu.</p>
              ) : (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {data.popularPosts.slice(0, 4).map((post) => (
                    <PostCard key={post.id} post={post} />
                  ))}
                </div>
              )}
            </div>
          </div>

          <aside className="space-y-6">
            <div className={cardClass + ' p-5'}>
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Tags className="h-4 w-4 text-coral" /> Tag phổ biến
              </h3>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {data.tags.map((tag) => (
                  <Link
                    key={tag.id}
                    href={`/posts?tag=${encodeURIComponent(tag.slug)}`}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-paper/60 px-2.5 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-cobalt/40 hover:bg-cobalt-soft hover:text-cobalt"
                  >
                    #{tag.name}
                    <span className="text-[10px] text-ink-muted">{tag.postCount}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className={cardClass + ' p-5'}>
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <BookOpen className="h-4 w-4 text-cobalt" /> Thư viện đề ôn tập
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                Lọc theo môn, chương, loại đề, học kỳ, năm học, độ khó và từ khóa.
              </p>
              <div className="mt-4 space-y-2">
                <Link
                  href="/posts?type=exam&examType=midterm"
                  className="flex items-center justify-between rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-coral/40 hover:text-coral"
                >
                  Đề giữa kỳ <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/posts?type=exam&examType=final"
                  className="flex items-center justify-between rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-coral/40 hover:text-coral"
                >
                  Đề cuối kỳ <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/posts?type=exam&examType=quiz"
                  className="flex items-center justify-between rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt"
                >
                  Trắc nghiệm <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/posts?type=solutions"
                  className="flex items-center justify-between rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-sage/40 hover:text-sage"
                >
                  Bài đã có lời giải <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {!user ? (
              <div className="relative overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-card">
                <div aria-hidden="true" className="paper-grid absolute inset-0 opacity-[0.14]" />
                <div className="relative">
                  <h3 className="font-display text-lg font-semibold">Tham gia Vở Học</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-white/75">
                    Đăng bài, nộp lời giải, lưu bộ sưu tập và theo dõi tiến độ học tập của riêng bạn.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Link href="/register" className={buttonClass('coral', 'sm')}>
                      Đăng ký
                    </Link>
                    <Link href="/login" className="inline-flex h-8 items-center rounded-lg border border-white/25 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/10">
                      Đăng nhập
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div className={cardClass + ' p-5'}>
                <h3 className="font-display text-lg font-semibold text-ink">Danh sách ôn tập</h3>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <StatPill label="Đã xong" value={String(data.progress?.done ?? 0)} />
                  <StatPill label="Đang làm" value={String(data.progress?.doing ?? 0)} />
                  <StatPill label="Cần xem lại" value={String(data.progress?.review ?? 0)} />
                  <StatPill label="Chưa làm" value={String(data.progress?.todo ?? 0)} />
                </div>
                <Link href="/collections" className={buttonClass('soft', 'sm', 'mt-4 w-full')}>
                  <BookMarked className="h-4 w-4" /> Mở bộ sưu tập
                </Link>
              </div>
            )}
          </aside>
        </section>
      </div>
    </div>
  );
}
