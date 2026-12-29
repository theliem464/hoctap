import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  Eye,
  FileText,
  History,
  Info,
  Layers,
  MessageCircle,
  MessageSquare,
  Pencil,
  Tag as TagIcon,
  User as UserIcon,
} from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/session';
import { isModerator } from '@/lib/auth/rbac';
import { getDb } from '@/lib/db';
import { getPostDetail } from '@/lib/services/posts';
import { listSolutions } from '@/lib/services/solutions';
import { listCommentsByPost } from '@/lib/services/comments';
import { listCollections } from '@/lib/services/collections';
import { uuidSchema } from '@/lib/validation';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, timeAgo } from '@/lib/format';
import {
  DIFFICULTY_LABELS,
  EXAM_TYPE_LABELS,
  POST_TYPE_LABELS,
  SEMESTER_LABELS,
  STUDY_STATUS_LABELS,
  VISIBILITY_LABELS,
} from '@/lib/constants';
import { Alert } from '@/components/ui/Alert';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/styles';
import { Markdown } from '@/components/Markdown';
import { SubjectIcon } from '@/components/SubjectIcon';
import {
  DifficultyDots,
  ExamTypeBadge,
  PostPinnedBadge,
  PostTypeBadge,
  RoleBadge,
  StatusBadge,
  VisibilityBadge,
} from '@/components/PostBadges';
import { AttachmentList } from '@/components/upload/AttachmentList';
import { PostInteractions } from '@/components/PostInteractions';
import { SolutionSection } from '@/components/solutions/SolutionSection';
import { PostComments } from '@/components/comments/PostComments';
import { ReportButton } from '@/components/ReportButton';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return { title: 'Không tìm thấy bài đăng' };
  const db = await getDb();
  const post = await getPostDetail(db, id, null);
  if (!post) return { title: 'Không tìm thấy bài đăng' };
  return { title: post.title, description: post.excerpt };
}

function InfoRow({ icon: Icon, label, children }: { icon: typeof Info; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{label}</dt>
        <dd className="mt-0.5 text-sm font-medium text-ink">{children}</dd>
      </div>
    </div>
  );
}

export default async function PostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const user = await getCurrentUser();
  const db = await getDb();
  const viewer = user ? { id: user.id, role: user.role } : null;
  const post = await getPostDetail(db, id, viewer);
  if (!post) notFound();

  const [solutions, comments, collections] = await Promise.all([
    listSolutions(db, id, user ? { id: user.id } : null),
    listCommentsByPost(db, id, user ? { id: user.id } : null),
    user ? listCollections(db, user.id, id) : Promise.resolve([]),
  ]);

  const postAuthorId = post.author.id;
  const canEdit = Boolean(user && (user.id === postAuthorId || isModerator(user)));
  const loginHref = `/login?next=${encodeURIComponent(`/posts/${post.id}`)}`;
  const threadViewer = user ? { id: user.id, role: user.role, displayName: user.displayName } : null;
  const commentTotal = Object.values(comments.bySolution).reduce((sum, list) => sum + list.length, 0) + comments.general.length;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
        <Link href="/" className="transition-colors hover:text-cobalt">
          Trang chủ
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/subjects" className="transition-colors hover:text-cobalt">
          Môn học
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={`/subjects/${post.subject.slug}`} className="inline-flex items-center gap-1 font-medium text-ink-soft transition-colors hover:text-cobalt">
          <SubjectIcon icon={post.subject.icon} className="h-3.5 w-3.5" />
          {post.subject.name}
        </Link>
        {post.chapter ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/subjects/${post.subject.slug}?chapterId=${post.chapter.id}`}
              className="line-clamp-1 max-w-[220px] transition-colors hover:text-cobalt"
            >
              {post.chapter.name}
            </Link>
          </>
        ) : null}
      </nav>

      {/* Cảnh báo trạng thái */}
      <div className="mt-4 space-y-2.5">
        {post.status === 'pending' ? (
          <Alert tone="warning" title="Bài đăng đang chờ kiểm duyệt">
            Bài của bạn chưa hiển thị công khai với mọi người cho đến khi moderator duyệt. Bạn vẫn xem trước được nội dung này; lời giải và bình luận sẽ mở sau khi bài được duyệt.
          </Alert>
        ) : null}
        {post.status === 'hidden' ? (
          <Alert tone="error" title="Bài đăng đã bị ẩn">
            Nội dung này đã bị moderator ẩn khỏi cộng đồng. Chỉ tác giả và đội ngũ kiểm duyệt có thể xem.
          </Alert>
        ) : null}
        {post.status === 'rejected' ? (
          <Alert tone="error" title="Bài đăng bị từ chối">
            Bài đăng này chưa được duyệt. Bạn có thể chỉnh sửa nội dung (bài sẽ được gửi duyệt lại nếu là bài công khai) hoặc liên hệ moderator để biết thêm chi tiết.
          </Alert>
        ) : null}
        {post.visibility === 'private' ? (
          <Alert tone="info" title="Bài đăng riêng tư">
            Chỉ mình bạn mới xem được bài này — kể cả moderator. Bài riêng tư không cần kiểm duyệt.
          </Alert>
        ) : null}
        {post.visibility === 'group' && post.group ? (
          <Alert tone="info">
            Bài đăng trong nhóm <strong>{post.group.name}</strong> — chỉ thành viên của nhóm mới xem được.
          </Alert>
        ) : null}
      </div>

      {/* Tiêu đề & meta */}
      <header className="mt-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <PostTypeBadge type={post.type} size="md" />
          <ExamTypeBadge examType={post.examType} />
          {post.status !== 'published' ? <StatusBadge status={post.status} /> : null}
          {post.visibility !== 'public' ? <VisibilityBadge visibility={post.visibility} /> : null}
          {post.isPinned ? <PostPinnedBadge /> : null}
        </div>

        <h1 className="text-balance mt-4 max-w-4xl font-display text-3xl font-semibold leading-tight text-ink sm:text-4xl">
          {post.title}
        </h1>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2.5">
            <Avatar name={post.author.displayName} size="md" />
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                {post.author.displayName}
                <RoleBadge role={post.author.role} size="xs" />
              </p>
              <p className="text-xs text-ink-muted" title={formatDateTime(post.publishedAt ?? post.createdAt)} suppressHydrationWarning>
                Đăng {timeAgo(post.publishedAt ?? post.createdAt)}
                {post.updatedAt !== post.createdAt ? ' · đã cập nhật' : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-ink-muted" /> {post.viewCount} lượt xem
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-cobalt" /> {post.solutionCount} lời giải
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4 text-sage" /> {commentTotal} bình luận
            </span>
            <DifficultyDots value={post.difficulty} showLabel />
          </div>
        </div>

        {post.tags.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {post.tags.map((tag) => (
              <Link
                key={tag.id}
                href={`/posts?tag=${encodeURIComponent(tag.slug)}`}
                className="rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt"
              >
                #{tag.name}
              </Link>
            ))}
          </div>
        ) : null}

        {/* Hành động chính */}
        <div className="mt-6 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-card/70 p-4">
          <PostInteractions
            postId={post.id}
            viewerId={user?.id ?? null}
            initialStatus={post.viewerStudyStatus}
            initialCollections={collections}
            loginHref={loginHref}
          />
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <Link href={`/posts/${post.id}/edit`} className={buttonClass('ink', 'sm')}>
                <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa bài
              </Link>
            ) : null}
            {user && user.id !== postAuthorId ? <ReportButton targetType="post" targetId={post.id} /> : null}
          </div>
        </div>
      </header>

      {/* Nội dung + sidebar */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-10">
          {/* Nội dung bài */}
          <article id="noi-dung" className="scroll-mt-24 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-7">
            <Markdown content={post.bodyMd} />
          </article>

          {/* Tệp đính kèm */}
          {post.attachments.length > 0 ? (
            <section id="tep-dinh-kem" className="scroll-mt-24 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                <FileText className="h-5 w-5 text-coral" /> Tài liệu đính kèm
              </h2>
              <p className="mt-1 text-sm text-ink-soft">Xem trước PDF, ảnh ngay trong ứng dụng hoặc tải xuống để làm offline.</p>
              <AttachmentList attachments={post.attachments} className="mt-4" />
            </section>
          ) : null}

          {/* Lời giải */}
          <SolutionSection
            postId={post.id}
            postStatus={post.status}
            postAuthorId={postAuthorId}
            viewer={threadViewer}
            initialSolutions={solutions}
            initialCommentsBySolution={comments.bySolution}
            loginHref={loginHref}
          />

          {/* Bình luận */}
          <PostComments
            postId={post.id}
            viewer={threadViewer}
            postAuthorId={postAuthorId}
            collections={comments}
            loginHref={loginHref}
          />
        </div>

        {/* Sidebar */}
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-semibold text-ink">Thông tin bài đăng</h2>
            <dl className="mt-2 divide-y divide-line/70">
              <InfoRow icon={Layers} label="Môn học">
                <Link href={`/subjects/${post.subject.slug}`} className="inline-flex items-center gap-1.5 text-cobalt hover:underline">
                  <SubjectIcon icon={post.subject.icon} className="h-4 w-4" />
                  {post.subject.name}
                </Link>
              </InfoRow>
              {post.chapter ? (
                <InfoRow icon={Layers} label="Chương / chủ đề">
                  <Link href={`/subjects/${post.subject.slug}?chapterId=${post.chapter.id}`} className="text-cobalt hover:underline">
                    {post.chapter.name}
                  </Link>
                </InfoRow>
              ) : null}
              <InfoRow icon={FileText} label="Loại nội dung">
                {POST_TYPE_LABELS[post.type]}
                {post.examType ? ` · ${EXAM_TYPE_LABELS[post.examType]}` : ''}
              </InfoRow>
              {post.semester || post.schoolYear ? (
                <InfoRow icon={CalendarDays} label="Học kỳ / Năm học">
                  {[post.semester ? SEMESTER_LABELS[post.semester] : null, post.schoolYear ? post.schoolYear.replace('-', '–') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </InfoRow>
              ) : null}
              <InfoRow icon={Info} label="Độ khó">
                {post.difficulty}/5 · {DIFFICULTY_LABELS[post.difficulty] ?? ''}
              </InfoRow>
              <InfoRow icon={Eye} label="Chế độ xem">
                {VISIBILITY_LABELS[post.visibility]}
                {post.group ? ` · ${post.group.name}` : ''}
              </InfoRow>
              {post.viewerStudyStatus ? (
                <InfoRow icon={UserIcon} label="Tiến độ của bạn">
                  {STUDY_STATUS_LABELS[post.viewerStudyStatus]}
                </InfoRow>
              ) : null}
              <InfoRow icon={History} label="Lịch sử & phiên bản">
                <span>
                  {post.versionsCount > 1 ? `v${post.versionsCount} · đã chỉnh sửa ${post.versionsCount - 1} lần` : 'Phiên bản đầu tiên'}
                </span>
                <span className="mt-0.5 block text-xs font-normal text-ink-muted">Cập nhật {formatDate(post.updatedAt)}</span>
              </InfoRow>
            </dl>

            {post.tags.length > 0 ? (
              <div className="mt-3 border-t border-line/80 pt-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                  <TagIcon className="h-3.5 w-3.5" /> Tag
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {post.tags.map((tag) => (
                    <Link
                      key={tag.id}
                      href={`/posts?tag=${encodeURIComponent(tag.slug)}`}
                      className="rounded-md bg-paper-deep/70 px-2 py-0.5 text-[11px] font-medium text-ink-soft hover:text-cobalt"
                    >
                      #{tag.name}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-semibold text-ink">Tác giả</h2>
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={post.author.displayName} size="lg" />
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  {post.author.displayName}
                  <RoleBadge role={post.author.role} size="xs" />
                </p>
                <p className="text-xs text-ink-muted">{post.author.reputation} điểm uy tín</p>
              </div>
            </div>
          </div>

          <nav aria-label="Mục lục bài đăng" className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-semibold text-ink">Trong bài này</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>
                <a href="#noi-dung" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-ink-soft transition-colors hover:bg-paper hover:text-cobalt">
                  <FileText className="h-4 w-4" /> Nội dung đề bài
                </a>
              </li>
              {post.attachments.length > 0 ? (
                <li>
                  <a href="#tep-dinh-kem" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-ink-soft transition-colors hover:bg-paper hover:text-cobalt">
                    <FileText className="h-4 w-4" /> Tài liệu đính kèm ({post.attachments.length})
                  </a>
                </li>
              ) : null}
              <li>
                <a href="#loi-giai" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-ink-soft transition-colors hover:bg-paper hover:text-cobalt">
                  <MessageSquare className="h-4 w-4" /> Lời giải ({solutions.length})
                </a>
              </li>
              <li>
                <a href="#binh-luan" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-ink-soft transition-colors hover:bg-paper hover:text-cobalt">
                  <MessageCircle className="h-4 w-4" /> Hỏi đáp &amp; bình luận
                </a>
              </li>
            </ul>
          </nav>

          <Link href={`/subjects/${post.subject.slug}`} className={cn(buttonClass('secondary', 'md'), 'w-full')}>
            <ArrowLeft className="h-4 w-4" /> Xem thêm bài trong {post.subject.name}
          </Link>
        </aside>
      </div>
    </div>
  );
}
