import { describe, expect, it } from 'vitest';
import {
  bookmarkSchema,
  chapterCreateSchema,
  collectionCreateSchema,
  commentCreateSchema,
  loginSchema,
  notifyReadSchema,
  parsePostFilters,
  postCreateSchema,
  presignSchema,
  registerSchema,
  reportSchema,
  safeNextPath,
  uuidSchema,
  zodDetails,
} from '@/lib/validation';

const UUID = '3f1c2f7e-5a9b-4c3d-9e11-2b3c4d5e6f70';
const UUID2 = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

describe('uuid & tài khoản', () => {
  it('uuidSchema chấp nhận UUID hợp lệ và từ chối chuỗi khác', () => {
    expect(uuidSchema.safeParse(UUID).success).toBe(true);
    expect(uuidSchema.safeParse(UUID.toUpperCase()).success).toBe(true);
    expect(uuidSchema.safeParse('abc').success).toBe(false);
    expect(uuidSchema.safeParse(`${UUID}x`).success).toBe(false);
    expect(uuidSchema.safeParse('').success).toBe(false);
  });

  it('registerSchema chuẩn hóa email và kiểm tra mật khẩu', () => {
    const ok = registerSchema.safeParse({ email: '  New.User@Example.COM ', password: 'Abcd1234', displayName: '  Minh Anh ' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.email).toBe('new.user@example.com');
      expect(ok.data.displayName).toBe('Minh Anh');
    }
    expect(registerSchema.safeParse({ email: 'not-an-email', password: 'Abcd1234', displayName: 'Minh' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@b.co', password: 'short1', displayName: 'Minh' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@b.co', password: 'abcdefgh', displayName: 'Minh' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@b.co', password: '12345678', displayName: 'Minh' }).success).toBe(false);
    expect(registerSchema.safeParse({ email: 'a@b.co', password: 'Abcd1234', displayName: 'A' }).success).toBe(false);
  });

  it('loginSchema chuẩn hóa email, yêu cầu mật khẩu', () => {
    const ok = loginSchema.safeParse({ email: 'AN@vohoc.vn', password: 'x' });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.email).toBe('an@vohoc.vn');
    expect(loginSchema.safeParse({ email: 'an@vohoc.vn', password: '' }).success).toBe(false);
  });
});

describe('postCreateSchema', () => {
  const base = {
    title: 'Đề ôn tập giới hạn hàm số',
    bodyMd: 'Nội dung bài đăng',
    subjectId: UUID,
    type: 'problem',
  };

  it('áp dụng giá trị mặc định hợp lý', () => {
    const parsed = postCreateSchema.parse(base);
    expect(parsed.visibility).toBe('public');
    expect(parsed.groupId).toBeNull();
    expect(parsed.chapterId).toBeNull();
    expect(parsed.examType).toBeNull();
    expect(parsed.difficulty).toBe(2);
    expect(parsed.semester).toBeNull();
    expect(parsed.schoolYear).toBeNull();
    expect(parsed.tagNames).toEqual([]);
    expect(parsed.attachmentIds).toEqual([]);
  });

  it('chuẩn hóa tag: bỏ dấu #, gộp khoảng trắng, khử trùng không phân biệt hoa thường', () => {
    const parsed = postCreateSchema.parse({
      ...base,
      tagNames: ['#Giới  hạn', 'giới hạn', ' GIỚI HẠN ', 'Đạo hàm', '#Dao ham'],
    });
    expect(parsed.tagNames).toEqual(['Giới hạn', 'Đạo hàm', 'Dao ham']);
  });

  it('chặn quá 8 tag và tag quá dài', () => {
    const nine = Array.from({ length: 9 }, (_, i) => `tag-${i}`);
    expect(postCreateSchema.safeParse({ ...base, tagNames: nine }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, tagNames: ['x'.repeat(31)] }).success).toBe(false);
  });

  it('bài nhóm bắt buộc phải có groupId', () => {
    const missing = postCreateSchema.safeParse({ ...base, visibility: 'group' });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      const details = zodDetails(missing.error);
      expect(details.some((d) => d.path === 'groupId')).toBe(true);
    }
    expect(postCreateSchema.safeParse({ ...base, visibility: 'group', groupId: UUID2 }).success).toBe(true);
    expect(postCreateSchema.safeParse({ ...base, visibility: 'private', groupId: null }).success).toBe(true);
  });

  it('kiểm tra tiêu đề, nội dung, độ khó, học kỳ, năm học, loại đề', () => {
    expect(postCreateSchema.safeParse({ ...base, title: 'Ngắn' }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, bodyMd: '   ' }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, difficulty: 0 }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, difficulty: 6 }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, difficulty: '4' }).success).toBe(true);
    expect(postCreateSchema.safeParse({ ...base, semester: 4 }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, schoolYear: '2025' }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, schoolYear: '2025-2026' }).success).toBe(true);
    expect(postCreateSchema.safeParse({ ...base, type: 'exam', examType: 'midterm' }).success).toBe(true);
    expect(postCreateSchema.safeParse({ ...base, examType: 'midterm' }).success).toBe(true);
    expect(postCreateSchema.safeParse({ ...base, examType: 'oral' }).success).toBe(false);
    expect(postCreateSchema.safeParse({ ...base, subjectId: 'not-uuid' }).success).toBe(false);
  });
});

describe('commentCreateSchema & các schema khác', () => {
  it('bình luận theo câu hỏi cần questionLabel khi không gắn lời giải', () => {
    const questionNoLabel = commentCreateSchema.safeParse({ bodyMd: 'Câu này làm sao?', contextType: 'question' });
    expect(questionNoLabel.success).toBe(false);
    if (!questionNoLabel.success) {
      expect(zodDetails(questionNoLabel.error).some((d) => d.path === 'questionLabel')).toBe(true);
    }
    expect(
      commentCreateSchema.safeParse({ bodyMd: 'Câu này làm sao?', contextType: 'question', questionLabel: 'Câu 2b' }).success,
    ).toBe(true);
    expect(
      commentCreateSchema.safeParse({ bodyMd: 'Hay quá', contextType: 'question', solutionId: UUID }).success,
    ).toBe(true);
    const parsed = commentCreateSchema.parse({ bodyMd: 'Bình luận chung' });
    expect(parsed.solutionId).toBeNull();
    expect(parsed.parentId).toBeNull();
    expect(parsed.questionLabel).toBeNull();
    expect(parsed.attachmentIds).toEqual([]);
  });

  it('presignSchema: từ chối size 0, âm, quá 100MB, file thiếu tên', () => {
    expect(presignSchema.safeParse({ fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1000 }).success).toBe(true);
    expect(presignSchema.safeParse({ fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 0 }).success).toBe(false);
    expect(presignSchema.safeParse({ fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: -5 }).success).toBe(false);
    expect(
      presignSchema.safeParse({ fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 101 * 1024 * 1024 }).success,
    ).toBe(false);
    expect(presignSchema.safeParse({ fileName: '  ', mimeType: 'application/pdf', sizeBytes: 10 }).success).toBe(false);
  });

  it('notifyReadSchema cần all=true hoặc danh sách ids', () => {
    expect(notifyReadSchema.safeParse({ all: true }).success).toBe(true);
    expect(notifyReadSchema.safeParse({ ids: [UUID] }).success).toBe(true);
    expect(notifyReadSchema.safeParse({}).success).toBe(false);
    expect(notifyReadSchema.safeParse({ all: false }).success).toBe(false);
    expect(notifyReadSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(notifyReadSchema.safeParse({ ids: ['bad'] }).success).toBe(false);
  });

  it('bookmarkSchema, reportSchema, collectionCreateSchema, chapterCreateSchema', () => {
    expect(bookmarkSchema.safeParse({ postId: UUID, collectionId: UUID2 }).success).toBe(true);
    expect(bookmarkSchema.safeParse({ postId: 'x', collectionId: UUID2 }).success).toBe(false);
    expect(reportSchema.safeParse({ targetType: 'solution', targetId: UUID, reason: 'wrong_answer' }).success).toBe(true);
    expect(reportSchema.safeParse({ targetType: 'solution', targetId: UUID, reason: 'unknown' }).success).toBe(false);
    expect(reportSchema.safeParse({ targetType: 'solution', targetId: UUID, reason: 'spam', details: 'x'.repeat(1001) }).success).toBe(false);
    const col = collectionCreateSchema.parse({ name: '  Ôn thi  ' });
    expect(col.name).toBe('Ôn thi');
    expect(col.color).toBe('#2457d6');
    expect(collectionCreateSchema.safeParse({ name: 'A', color: 'red' }).success).toBe(false);
    expect(collectionCreateSchema.safeParse({ name: '' }).success).toBe(false);
    expect(chapterCreateSchema.safeParse({ subjectId: UUID, name: 'Chương 1' }).success).toBe(true);
    expect(chapterCreateSchema.safeParse({ subjectId: 'x', name: 'Chương 1' }).success).toBe(false);
  });
});

describe('parsePostFilters', () => {
  it('giá trị mặc định khi không có query', () => {
    expect(parsePostFilters({})).toEqual({ page: 1, pageSize: 8 });
    expect(parsePostFilters(new URLSearchParams())).toEqual({ page: 1, pageSize: 8 });
  });

  it('đọc đầy đủ bộ lọc hợp lệ', () => {
    const sp = new URLSearchParams({
      q: '  dao ham  ',
      subjectId: UUID,
      chapterId: UUID2,
      tag: 'Dao-Ham',
      type: 'exam',
      examType: 'final',
      difficulty: '4',
      semester: '1',
      year: '2025-2026',
      sort: 'popular',
      page: '3',
      pageSize: '12',
    });
    expect(parsePostFilters(sp)).toEqual({
      q: 'dao ham',
      subjectId: UUID,
      chapterId: UUID2,
      tag: 'dao-ham',
      type: 'exam',
      examType: 'final',
      difficulty: 4,
      semester: 1,
      year: '2025-2026',
      sort: 'popular',
      page: 3,
      pageSize: 12,
    });
  });

  it('bỏ qua giá trị lạ thay vì làm lỗi cả trang', () => {
    const filters = parsePostFilters({
      subjectId: 'not-uuid',
      chapterId: 'abc',
      type: 'invalid',
      examType: 'oral',
      difficulty: '9',
      semester: '0',
      year: '2025',
      sort: 'random',
      page: '-1',
      pageSize: 'abc',
      q: '   ',
    });
    expect(filters).toEqual({ page: 1, pageSize: 8 });
  });

  it('hỗ trợ type=solutions và kẹp pageSize tối đa 24', () => {
    const filters = parsePostFilters({ type: 'solutions', pageSize: '500', page: '2', q: 'x'.repeat(200) });
    expect(filters.type).toBe('solutions');
    expect(filters.pageSize).toBe(24);
    expect(filters.page).toBe(2);
    expect(filters.q).toHaveLength(120);
  });

  it('nhận record có giá trị mảng (Next.js searchParams)', () => {
    const filters = parsePostFilters({ q: ['giới hạn', 'khác'], difficulty: ['3', '4'], type: ['theory', 'exam'] });
    expect(filters.q).toBe('giới hạn');
    expect(filters.difficulty).toBe(3);
    expect(filters.type).toBe('theory');
  });
});

describe('safeNextPath (chống open redirect)', () => {
  it('chấp nhận đường dẫn nội bộ', () => {
    expect(safeNextPath('/posts/123?tab=loi-giai')).toBe('/posts/123?tab=loi-giai');
    expect(safeNextPath('/')).toBe('/');
  });

  it('từ chối URL tuyệt đối, protocol-relative và backslash', () => {
    expect(safeNextPath('https://evil.example/steal')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('javascript:alert(1)')).toBe('/');
    expect(safeNextPath(null, '/login')).toBe('/login');
    expect(safeNextPath('', '/login')).toBe('/login');
  });
});
