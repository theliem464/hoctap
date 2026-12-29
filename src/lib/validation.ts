import { z } from 'zod';
import type { ErrorDetail } from './errors';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, SITE_URL } from './constants';
import type { ExamType, PostFilters, PostSort, PostType } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(UUID_RE, 'ID không hợp lệ.');
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email quá dài.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email không hợp lệ.');

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu phải có dạng #RRGGBB.');

const tagNameSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^#+/, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, 'Tag không được để trống.').max(30, 'Mỗi tag tối đa 30 ký tự.'));

const tagNamesSchema = z
  .array(tagNameSchema)
  .max(8, 'Tối đa 8 tag cho mỗi bài.')
  .default([])
  .transform((arr) => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const tag of arr) {
      const key = tag.toLocaleLowerCase('vi');
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tag);
      }
    }
    return result;
  });

const schoolYearSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, 'Năm học phải có dạng YYYY-YYYY (vd. 2025-2026).')
  .nullable()
  .optional();

export const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, 'Mật khẩu phải có ít nhất 8 ký tự.')
    .max(128, 'Mật khẩu quá dài.')
    .regex(/[A-Za-z]/, 'Mật khẩu cần ít nhất một chữ cái.')
    .regex(/\d/, 'Mật khẩu cần ít nhất một chữ số.'),
  displayName: z.string().trim().min(2, 'Tên hiển thị phải có ít nhất 2 ký tự.').max(60, 'Tên hiển thị tối đa 60 ký tự.'),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.').max(128),
});

export const postCreateSchema = z
  .object({
    title: z.string().trim().min(8, 'Tiêu đề phải có ít nhất 8 ký tự.').max(220, 'Tiêu đề tối đa 220 ký tự.'),
    bodyMd: z.string().trim().min(1, 'Nội dung không được để trống.').max(60000, 'Nội dung tối đa 60.000 ký tự.'),
    subjectId: uuidSchema,
    chapterId: uuidSchema.nullable().optional().default(null),
    type: z.enum(['theory', 'problem', 'exam']),
    visibility: z.enum(['public', 'group', 'private']).default('public'),
    groupId: uuidSchema.nullable().optional().default(null),
    examType: z.enum(['midterm', 'final', 'quiz', 'essay', 'other']).nullable().optional().default(null),
    difficulty: z.coerce.number().int('Độ khó phải là số nguyên.').min(1).max(5).default(2),
    semester: z.coerce.number().int().min(1).max(3).nullable().optional().default(null),
    schoolYear: schoolYearSchema.default(null),
    tagNames: tagNamesSchema,
    attachmentIds: z.array(uuidSchema).max(8, 'Tối đa 8 tệp đính kèm.').default([]),
  })
  .superRefine((value, ctx) => {
    if (value.visibility === 'group' && !value.groupId) {
      ctx.addIssue({ code: 'custom', path: ['groupId'], message: 'Vui lòng chọn nhóm/lớp cho bài đăng.' });
    }
  });

export const postUpdateSchema = z.object({
  title: z.string().trim().min(8, 'Tiêu đề phải có ít nhất 8 ký tự.').max(220).optional(),
  bodyMd: z.string().trim().min(1, 'Nội dung không được để trống.').max(60000).optional(),
  subjectId: uuidSchema.optional(),
  chapterId: uuidSchema.nullable().optional(),
  type: z.enum(['theory', 'problem', 'exam']).optional(),
  visibility: z.enum(['public', 'group', 'private']).optional(),
  groupId: uuidSchema.nullable().optional(),
  examType: z.enum(['midterm', 'final', 'quiz', 'essay', 'other']).nullable().optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
  semester: z.coerce.number().int().min(1).max(3).nullable().optional(),
  schoolYear: schoolYearSchema,
  tagNames: z.array(tagNameSchema).max(8, 'Tối đa 8 tag cho mỗi bài.').optional(),
  attachmentIds: z.array(uuidSchema).max(8, 'Tối đa 8 tệp đính kèm.').optional(),
  editNote: z.string().trim().max(300).optional(),
});

export const solutionCreateSchema = z.object({
  title: z.string().trim().max(180, 'Tiêu đề lời giải tối đa 180 ký tự.').optional().default(''),
  bodyMd: z.string().trim().min(1, 'Nội dung lời giải không được để trống.').max(60000, 'Lời giải tối đa 60.000 ký tự.'),
  attachmentIds: z.array(uuidSchema).max(6, 'Tối đa 6 tệp đính kèm cho mỗi lời giải.').default([]),
});

export const solutionUpdateSchema = z.object({
  title: z.string().trim().max(180).optional(),
  bodyMd: z.string().trim().min(1, 'Nội dung lời giải không được để trống.').max(60000).optional(),
  attachmentIds: z.array(uuidSchema).max(6, 'Tối đa 6 tệp đính kèm cho mỗi lời giải.').optional(),
  editNote: z.string().trim().max(300).optional(),
});

export const commentCreateSchema = z
  .object({
    bodyMd: z.string().trim().min(1, 'Bình luận không được để trống.').max(12000, 'Bình luận tối đa 12.000 ký tự.'),
    solutionId: uuidSchema.nullable().optional().default(null),
    contextType: z.enum(['post', 'question', 'solution']).optional(),
    questionLabel: z.string().trim().max(40, 'Nhãn câu hỏi tối đa 40 ký tự.').nullable().optional().default(null),
    parentId: uuidSchema.nullable().optional().default(null),
    attachmentIds: z.array(uuidSchema).max(3, 'Tối đa 3 tệp đính kèm cho mỗi bình luận.').default([]),
  })
  .superRefine((value, ctx) => {
    if (!value.solutionId && value.contextType === 'question' && !value.questionLabel) {
      ctx.addIssue({ code: 'custom', path: ['questionLabel'], message: 'Vui lòng nhập câu hỏi đang thảo luận (vd. Câu 2b).' });
    }
  });

export const commentUpdateSchema = z.object({
  bodyMd: z.string().trim().min(1, 'Bình luận không được để trống.').max(12000),
  editNote: z.string().trim().max(300).optional(),
});

export const pinSchema = z.object({ pinned: z.boolean() });
export const statusSchema = z.object({ status: z.enum(['todo', 'doing', 'done', 'review']) });

export const collectionCreateSchema = z.object({
  name: z.string().trim().min(1, 'Tên bộ sưu tập không được để trống.').max(80, 'Tên tối đa 80 ký tự.'),
  description: z.string().trim().max(300, 'Mô tả tối đa 300 ký tự.').optional().default(''),
  color: hexColorSchema.optional().default('#2457d6'),
});

export const collectionUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  color: hexColorSchema.optional(),
});

export const bookmarkSchema = z.object({ postId: uuidSchema, collectionId: uuidSchema });

export const reportSchema = z.object({
  targetType: z.enum(['post', 'solution', 'comment']),
  targetId: uuidSchema,
  reason: z.enum(['spam', 'abuse', 'wrong_answer', 'copyright', 'other']),
  details: z.string().trim().max(1000, 'Chi tiết tối đa 1.000 ký tự.').optional().default(''),
});

export const presignSchema = z.object({
  fileName: z.string().trim().min(1, 'Thiếu tên tệp.').max(255),
  mimeType: z.string().trim().min(1).max(160),
  sizeBytes: z.coerce.number().int('Kích thước tệp không hợp lệ.').positive('Tệp rỗng không hợp lệ.').max(100 * 1024 * 1024),
});

export const notifyReadSchema = z
  .object({
    all: z.boolean().optional(),
    ids: z.array(uuidSchema).max(100).optional(),
  })
  .refine((v) => v.all === true || (Array.isArray(v.ids) && v.ids.length > 0), {
    message: 'Cần truyền all=true hoặc danh sách ids.',
  });

export const moderationPostSchema = z.object({
  action: z.enum(['approve', 'reject', 'hide', 'restore']),
  note: z.string().trim().max(500).optional().default(''),
});

export const moderationReportSchema = z.object({
  action: z.enum(['hide_target', 'dismiss']),
  note: z.string().trim().max(500).optional().default(''),
});

export const roleUpdateSchema = z.object({ role: z.enum(['user', 'moderator', 'admin']) });

export const groupCreateSchema = z.object({
  name: z.string().trim().min(3, 'Tên nhóm phải có ít nhất 3 ký tự.').max(100, 'Tên nhóm tối đa 100 ký tự.'),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.').optional().default(''),
});
export const groupUpdateSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  description: z.string().trim().max(500).optional(),
});
export const memberAddSchema = z.object({ email: emailSchema });

export const subjectCreateSchema = z.object({
  name: z.string().trim().min(2, 'Tên môn phải có ít nhất 2 ký tự.').max(120, 'Tên môn tối đa 120 ký tự.'),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.').optional().default(''),
  color: hexColorSchema.optional().default('#2457d6'),
  icon: z.string().trim().max(30).optional().default('book'),
});
export const subjectUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  color: hexColorSchema.optional(),
  icon: z.string().trim().max(30).optional(),
});
export const chapterCreateSchema = z.object({
  subjectId: uuidSchema,
  name: z.string().trim().min(2, 'Tên chương phải có ít nhất 2 ký tự.').max(140, 'Tên chương tối đa 140 ký tự.'),
  description: z.string().trim().max(500).optional().default(''),
  position: z.coerce.number().int().min(0).max(999).optional(),
});
export const chapterUpdateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(500).optional(),
  position: z.coerce.number().int().min(0).max(999).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PostCreateInput = z.infer<typeof postCreateSchema>;
export type PostUpdateInput = z.infer<typeof postUpdateSchema>;
export type SolutionCreateInput = z.infer<typeof solutionCreateSchema>;
export type SolutionUpdateInput = z.infer<typeof solutionUpdateSchema>;
export type CommentCreateInput = z.infer<typeof commentCreateSchema>;
export type CommentUpdateInput = z.infer<typeof commentUpdateSchema>;
export type CollectionCreateInput = z.infer<typeof collectionCreateSchema>;
export type CollectionUpdateInput = z.infer<typeof collectionUpdateSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
export type PresignInput = z.infer<typeof presignSchema>;
export type GroupCreateInput = z.infer<typeof groupCreateSchema>;
export type GroupUpdateInput = z.infer<typeof groupUpdateSchema>;
export type SubjectCreateInput = z.infer<typeof subjectCreateSchema>;
export type SubjectUpdateInput = z.infer<typeof subjectUpdateSchema>;
export type ChapterCreateInput = z.infer<typeof chapterCreateSchema>;
export type ChapterUpdateInput = z.infer<typeof chapterUpdateSchema>;

export function zodDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || '_',
    message: issue.message,
  }));
}

// ---------------------------------------------------------------------------
// Query filters (tolerant: giá trị lạ bị bỏ qua thay vì làm lỗi cả trang)
// ---------------------------------------------------------------------------
const POST_TYPES = new Set(['theory', 'problem', 'exam', 'solutions']);
const EXAM_TYPES = new Set(['midterm', 'final', 'quiz', 'essay', 'other']);
const SORTS = new Set(['newest', 'popular', 'votes', 'difficulty', 'relevant']);

export function parsePostFilters(input: URLSearchParams | Record<string, string | string[] | undefined>): PostFilters {
  const get = (key: string): string | undefined => {
    if (input instanceof URLSearchParams) return input.get(key) ?? undefined;
    const value = input[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const str = (key: string): string | undefined => {
    const value = get(key)?.trim();
    return value ? value : undefined;
  };
  const int = (key: string): number | undefined => {
    const raw = str(key);
    if (!raw || !/^\d+$/.test(raw)) return undefined;
    return Number(raw);
  };

  const q = str('q');
  const typeRaw = str('type');
  const examRaw = str('examType');
  const sortRaw = str('sort');
  const difficulty = int('difficulty');
  const semester = int('semester');
  const page = int('page');
  const pageSize = int('pageSize');

  const filters: PostFilters = {};
  if (q) filters.q = q.slice(0, 120);
  const subjectId = str('subjectId');
  if (subjectId && UUID_RE.test(subjectId)) filters.subjectId = subjectId;
  const chapterId = str('chapterId');
  if (chapterId && UUID_RE.test(chapterId)) filters.chapterId = chapterId;
  const tag = str('tag');
  if (tag) filters.tag = tag.toLowerCase().slice(0, 60);
  if (typeRaw && POST_TYPES.has(typeRaw)) filters.type = typeRaw as PostType | 'solutions';
  if (examRaw && EXAM_TYPES.has(examRaw)) filters.examType = examRaw as ExamType;
  if (difficulty && difficulty >= 1 && difficulty <= 5) filters.difficulty = difficulty;
  if (semester && semester >= 1 && semester <= 3) filters.semester = semester;
  const year = str('year');
  if (year && /^\d{4}-\d{4}$/.test(year)) filters.year = year;
  if (sortRaw && SORTS.has(sortRaw)) filters.sort = sortRaw as PostSort;
  filters.page = page && page >= 1 ? page : 1;
  filters.pageSize = pageSize && pageSize >= 1 ? Math.min(pageSize, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  return filters;
}

/** Đảm bảo URL tuyệt đối an toàn cho redirect nội bộ (chống open redirect). */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

export function absoluteUrl(pathname: string): string {
  try {
    return new URL(pathname, SITE_URL).toString();
  } catch {
    return pathname;
  }
}
