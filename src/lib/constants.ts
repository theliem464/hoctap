import type {
  ContentStatus,
  ExamType,
  PostType,
  ReportReason,
  Role,
  StudyStatus,
  Visibility,
} from './types';

export const APP_NAME = 'Vở Học';
export const APP_TAGLINE = 'Học cùng nhau, tiến bộ mỗi ngày.';

export const POST_TYPES: PostType[] = ['theory', 'problem', 'exam'];
export const EXAM_TYPES: ExamType[] = ['midterm', 'final', 'quiz', 'essay', 'other'];
export const STUDY_STATUSES: StudyStatus[] = ['todo', 'doing', 'done', 'review'];
export const VISIBILITIES: Visibility[] = ['public', 'group', 'private'];
export const ROLES: Role[] = ['user', 'moderator', 'admin'];

export const POST_TYPE_LABELS: Record<PostType, string> = {
  theory: 'Lý thuyết',
  problem: 'Đề bài',
  exam: 'Đề thi thử',
};

export const POST_TYPE_DESCRIPTIONS: Record<PostType, string> = {
  theory: 'Tóm tắt lý thuyết, công thức, phương pháp giải.',
  problem: 'Bài tập tự luyện, đề ôn tập theo chủ đề.',
  exam: 'Đề kiểm tra giữa kỳ, cuối kỳ có cấu trúc.',
};

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  midterm: 'Giữa kỳ',
  final: 'Cuối kỳ',
  quiz: 'Trắc nghiệm',
  essay: 'Tự luận',
  other: 'Khác',
};

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Nhập môn',
  2: 'Cơ bản',
  3: 'Trung bình',
  4: 'Khó',
  5: 'Thử thách',
};

export const SEMESTER_LABELS: Record<number, string> = {
  1: 'Học kỳ 1',
  2: 'Học kỳ 2',
  3: 'Học kỳ hè',
};

export const STUDY_STATUS_LABELS: Record<StudyStatus, string> = {
  todo: 'Chưa làm',
  doing: 'Đang làm',
  done: 'Đã xong',
  review: 'Cần xem lại',
};

export const STUDY_STATUS_HINTS: Record<StudyStatus, string> = {
  todo: 'Đã lưu vào kế hoạch, chưa bắt đầu.',
  doing: 'Đang giải hoặc đang đọc dở.',
  done: 'Đã hoàn thành và nắm chắc.',
  review: 'Cần xem lại trước khi thi.',
};

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: 'Công khai',
  group: 'Nhóm / Lớp',
  private: 'Riêng tư',
};

export const VISIBILITY_DESCRIPTIONS: Record<Visibility, string> = {
  public: 'Mọi người trên Vở Học đều xem được.',
  group: 'Chỉ thành viên nhóm được chọn mới xem được.',
  private: 'Chỉ mình bạn xem được, kể cả moderator.',
};

export const CONTENT_STATUS_LABELS: Record<ContentStatus, string> = {
  pending: 'Chờ duyệt',
  published: 'Đã đăng',
  hidden: 'Đã ẩn',
  rejected: 'Bị từ chối',
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam / quảng cáo',
  abuse: 'Xúc phạm / quấy rối',
  wrong_answer: 'Lời giải sai / gây nhầm lẫn',
  copyright: 'Vi phạm bản quyền',
  other: 'Lý do khác',
};

export const ROLE_LABELS: Record<Role, string> = {
  user: 'Học viên',
  moderator: 'Moderator',
  admin: 'Admin',
};

export const SUBJECT_ICON_OPTIONS = [
  { value: 'integral', label: 'Tích phân ∫' },
  { value: 'matrix', label: 'Ma trận ▦' },
  { value: 'atom', label: 'Vật lý ⚛' },
  { value: 'binary', label: 'Thuật toán ⌘' },
  { value: 'book', label: 'Sách' },
  { value: 'flask', label: 'Thí nghiệm' },
  { value: 'globe', label: 'Ngôn ngữ' },
  { value: 'sigma', label: 'Sigma Σ' },
];

export const SUBJECT_COLOR_OPTIONS = [
  '#2457d6',
  '#0f8a7a',
  '#d9480f',
  '#6d3fc0',
  '#b4235a',
  '#8a6a12',
  '#1f7a3d',
  '#334155',
];

export const COLLECTION_COLOR_OPTIONS = ['#2457d6', '#e76f51', '#0f8a7a', '#6d3fc0', '#b4235a', '#8a6a12'];

/** Ngưỡng số bài đã published để user thường được tự động publish bài mới. */
export const TRUSTED_PUBLISHED_THRESHOLD = 2;

export const MAX_ATTACHMENTS = { post: 8, solution: 6, comment: 3 } as const;
export const MAX_PAGE_SIZE = 24;
export const DEFAULT_PAGE_SIZE = 8;
export const ALLOWED_SCHOOL_YEARS = ['2023-2024', '2024-2025', '2025-2026', '2026-2027', '2027-2028'];
export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
