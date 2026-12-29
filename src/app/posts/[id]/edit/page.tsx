import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, History } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { isModerator } from '@/lib/auth/rbac';
import { getDb } from '@/lib/db';
import { getPostDetail } from '@/lib/services/posts';
import { listSubjectsWithChapters } from '@/lib/services/subjects';
import { listMyGroupOptions } from '@/lib/services/groups';
import { uuidSchema } from '@/lib/validation';
import { Alert } from '@/components/ui/Alert';
import { PostForm, type PostFormInitial } from '@/components/posts/PostForm';
import { StatusBadge } from '@/components/PostBadges';

export const metadata = { title: 'Chỉnh sửa bài đăng' };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const user = await requireUser(`/posts/${id}/edit`);
  const db = await getDb();
  const post = await getPostDetail(db, id, user);
  if (!post) notFound();
  if (post.author.id !== user.id && !isModerator(user)) notFound();

  const [subjects, groups] = await Promise.all([listSubjectsWithChapters(db), listMyGroupOptions(db, user.id)]);

  // Nếu bài thuộc nhóm mà người sửa (mod) không phải thành viên, vẫn cho giữ nguyên nhóm hiện tại.
  const groupOptions = [...groups];
  if (post.group && !groupOptions.some((g) => g.id === post.group!.id)) {
    groupOptions.push({ id: post.group.id, name: post.group.name, myRole: 'member' });
  }

  const initial: PostFormInitial = {
    title: post.title,
    bodyMd: post.bodyMd,
    subjectId: post.subject.id,
    chapterId: post.chapter?.id ?? null,
    type: post.type,
    visibility: post.visibility,
    groupId: post.group?.id ?? null,
    examType: post.examType,
    difficulty: post.difficulty,
    semester: post.semester,
    schoolYear: post.schoolYear,
    tagNames: post.tags.map((tag) => tag.name),
    attachments: post.attachments,
    status: post.status,
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-9 sm:px-6 lg:px-8">
      <Link href={`/posts/${post.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft transition-colors hover:text-cobalt">
        <ArrowLeft className="h-4 w-4" /> Quay lại bài đăng
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Chỉnh sửa nội dung</p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold leading-tight text-ink">Sửa bài đăng</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <StatusBadge status={post.status} />
            <span className="inline-flex items-center gap-1.5">
              <History className="h-4 w-4" /> Phiên bản hiện tại: v{post.versionsCount}
            </span>
          </p>
        </div>
      </div>

      <Alert tone="info" className="mt-5">
        Mỗi lần lưu thay đổi nội dung hoặc thông tin bài đăng, hệ thống tạo một phiên bản mới trong lịch sử — bạn có thể xem lại nội dung cũ bất cứ lúc nào.
      </Alert>

      <div className="mt-6">
        <PostForm
          mode="edit"
          postId={post.id}
          subjects={subjects}
          groups={groupOptions}
          initial={initial}
          cancelHref={`/posts/${post.id}`}
        />
      </div>
    </div>
  );
}
