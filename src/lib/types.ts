export type Role = 'user' | 'moderator' | 'admin';
export type PostType = 'theory' | 'problem' | 'exam';
export type Visibility = 'public' | 'group' | 'private';
export type ContentStatus = 'pending' | 'published' | 'hidden' | 'rejected';
export type ExamType = 'midterm' | 'final' | 'quiz' | 'essay' | 'other';
export type StudyStatus = 'todo' | 'doing' | 'done' | 'review';
export type UploadKind = 'pdf' | 'image' | 'document';
export type CommentContext = 'post' | 'question' | 'solution';
export type ReportTargetType = 'post' | 'solution' | 'comment';
export type ReportReason = 'spam' | 'abuse' | 'wrong_answer' | 'copyright' | 'other';
export type NotificationType =
  | 'new_solution'
  | 'new_comment'
  | 'solution_pinned'
  | 'solution_vote'
  | 'report_update'
  | 'system';
export type PostSort = 'newest' | 'popular' | 'votes' | 'difficulty' | 'relevant';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  bio: string;
  reputation: number;
  createdAt: string;
}

export interface UserSummary {
  id: string;
  displayName: string;
  role: Role;
  reputation: number;
}

export interface Subject {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  icon: string;
  sortOrder: number;
  postCount?: number;
  chapterCount?: number;
}

export interface Chapter {
  id: string;
  subjectId: string;
  name: string;
  slug: string;
  description: string;
  position: number;
  postCount?: number;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
}

export interface PostAuthor extends UserSummary {
  email?: string;
}

export interface SubjectRef {
  id: string;
  name: string;
  slug: string;
  color: string;
  icon: string;
}

export interface ChapterRef {
  id: string;
  name: string;
  slug: string;
}

export interface GroupRef {
  id: string;
  name: string;
}

export interface PostSummary {
  id: string;
  title: string;
  excerpt: string;
  type: PostType;
  visibility: Visibility;
  status: ContentStatus;
  examType: ExamType | null;
  difficulty: number;
  semester: number | null;
  schoolYear: string | null;
  isPinned: boolean;
  solutionCount: number;
  viewCount: number;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  author: PostAuthor;
  subject: SubjectRef;
  chapter: ChapterRef | null;
  group: GroupRef | null;
  tags: Tag[];
}

export interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: UploadKind;
  url: string;
}

export interface PostDetail extends PostSummary {
  bodyMd: string;
  attachments: Attachment[];
  versionsCount: number;
  /** Có giá trị khi người xem đã đăng nhập. */
  viewerStudyStatus: StudyStatus | null;
  viewerBookmarked: boolean;
}

export interface VersionEntry {
  version: number;
  title: string;
  bodyMd: string;
  metadata: Record<string, unknown>;
  editorName: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface CommentItem {
  id: string;
  postId: string;
  solutionId: string | null;
  parentId: string | null;
  author: UserSummary;
  contextType: CommentContext;
  questionLabel: string | null;
  bodyMd: string;
  status: ContentStatus;
  isDeleted: boolean;
  voteCount: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  attachments: Attachment[];
  viewerHasVoted: boolean;
  replies: CommentItem[];
}

export interface SolutionItem {
  id: string;
  postId: string;
  author: PostAuthor;
  title: string;
  bodyMd: string;
  status: ContentStatus;
  isPinned: boolean;
  pinnedAt: string | null;
  pinnedByName: string | null;
  voteCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  attachments: Attachment[];
  viewerHasVoted: boolean;
}

export interface CommentCollections {
  general: CommentItem[];
  bySolution: Record<string, CommentItem[]>;
}

export interface CollectionSummary {
  id: string;
  name: string;
  description: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  postCount: number;
  doneCount: number;
  hasPost?: boolean;
  previewTitles?: string[];
}

export interface GroupMember {
  userId: string;
  displayName: string;
  email: string;
  role: 'owner' | 'member';
  joinedAt: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  ownerName: string;
  memberCount: number;
  postCount: number;
  myRole: 'owner' | 'member';
  createdAt: string;
  members?: GroupMember[];
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  message: string;
  postId: string | null;
  solutionId: string | null;
  commentId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  reporterName: string;
  createdAt: string;
  targetTitle: string;
  targetExcerpt: string;
  targetAuthorName: string;
  targetPostId: string | null;
  targetStatus: ContentStatus;
}

export interface ModerationLogItem {
  id: string;
  moderatorName: string;
  action: string;
  targetType: string;
  targetId: string | null;
  note: string;
  createdAt: string;
}

export interface ModerationData {
  pendingPosts: PostSummary[];
  openReports: ReportItem[];
  logs: ModerationLogItem[];
  counts: { pendingPosts: number; openReports: number; logs: number };
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  reputation: number;
  createdAt: string;
  postCount: number;
  solutionCount: number;
}

export interface AdminData {
  subjects: Array<Subject & { chapters: Chapter[] }>;
  users: AdminUser[];
  stats: { users: number; posts: number; solutions: number; pendingPosts: number; openReports: number };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PostFilters {
  q?: string;
  subjectId?: string;
  chapterId?: string;
  tag?: string;
  type?: PostType | 'solutions';
  examType?: ExamType;
  difficulty?: number;
  semester?: number;
  year?: string;
  sort?: PostSort;
  page?: number;
  pageSize?: number;
}

export interface DashboardStats {
  publishedPosts: number;
  solutions: number;
  subjects: number;
  contributors: number;
}

export interface StudyProgress {
  total: number;
  done: number;
  doing: number;
  review: number;
  todo: number;
}

export interface SubjectDetailData {
  subject: Subject;
  chapters: Chapter[];
  stats: { posts: number; solutions: number; contributors: number };
}
