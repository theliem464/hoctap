-- ============================================================================
-- Vở Học — Schema khởi tạo (PostgreSQL 15+)
-- Chạy tự động bởi runner (src/lib/db) hoặc `npm run db:migrate`.
-- Lưu ý: cần extension contrib `unaccent` (có sẵn trong PostgreSQL chính thức
-- và được PGlite nạp sẵn qua @electric-sql/pglite/contrib/unaccent).
-- ============================================================================

-- Extension unaccent: Supabase cài trong schema `extensions`; PGlite/PostgreSQL thường cài trong `public`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'unaccent') THEN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
      CREATE EXTENSION unaccent WITH SCHEMA extensions;
    ELSE
      CREATE EXTENSION unaccent;
    END IF;
  END IF;
END $$;

-- unaccent() gốc là STABLE nên không dùng trực tiếp trong generated column / index.
-- Wrapper IMMUTABLE dưới đây là pattern chuẩn của PostgreSQL cho full-text search.
-- Thân hàm được sinh theo schema thực tế của extension (public hoặc extensions).
DO $$
DECLARE
  ext_schema text;
BEGIN
  SELECT n.nspname INTO ext_schema
    FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'unaccent';
  EXECUTE format(
    'CREATE OR REPLACE FUNCTION public.immutable_unaccent(text) RETURNS text ' ||
    'LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT SET search_path = '''' AS $fn$ SELECT %I.unaccent(%L, $1) $fn$',
    ext_schema, ext_schema || '.unaccent'
  );
END $$;

-- ---------------------------------------------------------------------------
-- ENUMS
-- ---------------------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('user', 'moderator', 'admin');
CREATE TYPE post_type AS ENUM ('theory', 'problem', 'exam');
CREATE TYPE visibility AS ENUM ('public', 'group', 'private');
CREATE TYPE content_status AS ENUM ('pending', 'published', 'hidden', 'rejected');
CREATE TYPE exam_type AS ENUM ('midterm', 'final', 'quiz', 'essay', 'other');
CREATE TYPE upload_status AS ENUM ('pending', 'ready', 'attached', 'orphan');
CREATE TYPE study_status AS ENUM ('todo', 'doing', 'done', 'review');
CREATE TYPE comment_context AS ENUM ('post', 'question', 'solution');
CREATE TYPE notification_type AS ENUM (
  'new_solution', 'new_comment', 'solution_pinned', 'solution_vote', 'report_update', 'system'
);
CREATE TYPE report_target AS ENUM ('post', 'solution', 'comment');
CREATE TYPE report_status AS ENUM ('open', 'resolved', 'dismissed');

-- ---------------------------------------------------------------------------
-- USERS & SESSIONS
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id            uuid PRIMARY KEY,
  email         text NOT NULL,
  password_hash text NOT NULL,
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 60),
  bio           text NOT NULL DEFAULT '',
  role          user_role NOT NULL DEFAULT 'user',
  reputation    integer NOT NULL DEFAULT 0 CHECK (reputation >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_uidx ON users (lower(email));

CREATE TABLE sessions (
  id         text PRIMARY KEY,              -- sha256(token), không lưu token gốc
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- ---------------------------------------------------------------------------
-- GROUPS / CLASSES (cho visibility = 'group')
-- ---------------------------------------------------------------------------
CREATE TABLE groups (
  id          uuid PRIMARY KEY,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 100),
  slug        text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE group_members (
  group_id  uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON group_members (user_id);

-- ---------------------------------------------------------------------------
-- SUBJECTS & CHAPTERS
-- ---------------------------------------------------------------------------
CREATE TABLE subjects (
  id          uuid PRIMARY KEY,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  slug        text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  color       text NOT NULL DEFAULT '#2457d6',
  icon        text NOT NULL DEFAULT 'book',
  sort_order  integer NOT NULL DEFAULT 0,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subjects_sort_idx ON subjects (sort_order, name);

CREATE TABLE chapters (
  id          uuid PRIMARY KEY,
  subject_id  uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 140),
  slug        text NOT NULL,
  description text NOT NULL DEFAULT '',
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject_id, slug)
);
CREATE INDEX chapters_subject_position_idx ON chapters (subject_id, position);

-- ---------------------------------------------------------------------------
-- POSTS (Đề bài / Lý thuyết / Đề thi thử) + VERSIONING
-- ---------------------------------------------------------------------------
CREATE TABLE posts (
  id            uuid PRIMARY KEY,
  author_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id    uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  chapter_id    uuid REFERENCES chapters(id) ON DELETE SET NULL,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 8 AND 220),
  body_md       text NOT NULL CHECK (char_length(body_md) BETWEEN 1 AND 60000),
  type          post_type NOT NULL DEFAULT 'problem',
  visibility    visibility NOT NULL DEFAULT 'public',
  group_id      uuid REFERENCES groups(id) ON DELETE CASCADE,
  status        content_status NOT NULL DEFAULT 'pending',
  exam_type     exam_type,
  difficulty    smallint NOT NULL DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 5),
  semester      smallint CHECK (semester BETWEEN 1 AND 3),
  school_year   text CHECK (school_year IS NULL OR school_year ~ '^\d{4}-\d{4}$'),
  is_pinned     boolean NOT NULL DEFAULT false,
  solution_count integer NOT NULL DEFAULT 0 CHECK (solution_count >= 0),
  view_count    integer NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', immutable_unaccent(coalesce(title, ''))), 'A') ||
    setweight(to_tsvector('simple', immutable_unaccent(coalesce(body_md, ''))), 'B')
  ) STORED,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz,
  CONSTRAINT posts_group_visibility_chk CHECK (
    (visibility = 'group' AND group_id IS NOT NULL) OR
    (visibility <> 'group' AND group_id IS NULL)
  )
);
CREATE INDEX posts_subject_status_created_idx ON posts (subject_id, status, created_at DESC);
CREATE INDEX posts_chapter_idx ON posts (chapter_id);
CREATE INDEX posts_author_idx ON posts (author_id, created_at DESC);
CREATE INDEX posts_status_created_idx ON posts (status, created_at DESC);
CREATE INDEX posts_group_idx ON posts (group_id) WHERE group_id IS NOT NULL;
CREATE INDEX posts_search_vector_idx ON posts USING GIN (search_vector);
CREATE INDEX posts_filter_idx ON posts (status, type, exam_type, difficulty, semester, school_year);

CREATE TABLE post_versions (
  id         uuid PRIMARY KEY,
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  version    integer NOT NULL CHECK (version >= 1),
  title      text NOT NULL,
  body_md    text NOT NULL,
  metadata   jsonb NOT NULL DEFAULT '{}'::jsonb,
  editor_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, version)
);

-- ---------------------------------------------------------------------------
-- SOLUTIONS (Bài làm / Lời giải) — 1 đề bài : N lời giải
-- ---------------------------------------------------------------------------
CREATE TABLE solutions (
  id            uuid PRIMARY KEY,
  post_id       uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         text NOT NULL DEFAULT '' CHECK (char_length(title) <= 180),
  body_md       text NOT NULL CHECK (char_length(body_md) BETWEEN 1 AND 60000),
  status        content_status NOT NULL DEFAULT 'published',
  is_pinned     boolean NOT NULL DEFAULT false,
  pinned_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  pinned_at     timestamptz,
  vote_count    integer NOT NULL DEFAULT 0,
  comment_count integer NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, post_id)
);
CREATE INDEX solutions_post_rank_idx ON solutions (post_id, status, is_pinned DESC, vote_count DESC, created_at DESC);
CREATE INDEX solutions_author_idx ON solutions (author_id, created_at DESC);

CREATE TABLE solution_versions (
  id          uuid PRIMARY KEY,
  solution_id uuid NOT NULL REFERENCES solutions(id) ON DELETE CASCADE,
  version     integer NOT NULL CHECK (version >= 1),
  title       text NOT NULL DEFAULT '',
  body_md     text NOT NULL,
  editor_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (solution_id, version)
);

-- ---------------------------------------------------------------------------
-- COMMENTS (theo bài / theo câu hỏi / theo lời giải) + VERSIONING
-- ---------------------------------------------------------------------------
CREATE TABLE comments (
  id             uuid PRIMARY KEY,
  post_id        uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  solution_id    uuid,
  author_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id      uuid REFERENCES comments(id) ON DELETE CASCADE,
  context_type   comment_context NOT NULL DEFAULT 'post',
  question_label text CHECK (question_label IS NULL OR char_length(question_label) <= 40),
  body_md        text NOT NULL CHECK (char_length(body_md) BETWEEN 1 AND 12000),
  status         content_status NOT NULL DEFAULT 'published',
  is_deleted     boolean NOT NULL DEFAULT false,
  vote_count     integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comments_solution_fk FOREIGN KEY (solution_id, post_id)
    REFERENCES solutions(id, post_id) ON DELETE CASCADE,
  CONSTRAINT comments_context_chk CHECK (
    (context_type = 'solution' AND solution_id IS NOT NULL) OR
    (context_type IN ('post', 'question') AND solution_id IS NULL)
  ),
  CONSTRAINT comments_question_label_chk CHECK (
    context_type <> 'question' OR (question_label IS NOT NULL AND char_length(trim(question_label)) > 0)
  )
);
CREATE INDEX comments_post_idx ON comments (post_id, created_at);
CREATE INDEX comments_solution_idx ON comments (solution_id, created_at) WHERE solution_id IS NOT NULL;
CREATE INDEX comments_parent_idx ON comments (parent_id);
CREATE INDEX comments_author_idx ON comments (author_id, created_at DESC);

CREATE TABLE comment_versions (
  id         uuid PRIMARY KEY,
  comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  version    integer NOT NULL CHECK (version >= 1),
  body_md    text NOT NULL,
  editor_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, version)
);

-- ---------------------------------------------------------------------------
-- TAGS
-- ---------------------------------------------------------------------------
CREATE TABLE tags (
  id         uuid PRIMARY KEY,
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  slug       text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE post_tags (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_id  uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);
CREATE INDEX post_tags_tag_idx ON post_tags (tag_id, post_id);

-- ---------------------------------------------------------------------------
-- ATTACHMENTS (upload tạm -> gắn vào post / solution / comment)
-- ---------------------------------------------------------------------------
CREATE TABLE attachments (
  id          uuid PRIMARY KEY,
  uploader_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id     uuid REFERENCES posts(id) ON DELETE CASCADE,
  solution_id uuid REFERENCES solutions(id) ON DELETE CASCADE,
  comment_id  uuid REFERENCES comments(id) ON DELETE CASCADE,
  file_name   text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  storage_key text NOT NULL UNIQUE,
  mime_type   text NOT NULL,
  size_bytes  bigint NOT NULL CHECK (size_bytes > 0),
  kind        text NOT NULL CHECK (kind IN ('pdf', 'image', 'document')),
  status      upload_status NOT NULL DEFAULT 'pending',
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attachments_single_owner_chk CHECK (
    num_nonnulls(post_id, solution_id, comment_id) <= 1
  ),
  CONSTRAINT attachments_attached_target_chk CHECK (
    status <> 'attached' OR num_nonnulls(post_id, solution_id, comment_id) = 1
  )
);
CREATE INDEX attachments_post_idx ON attachments (post_id) WHERE post_id IS NOT NULL;
CREATE INDEX attachments_solution_idx ON attachments (solution_id) WHERE solution_id IS NOT NULL;
CREATE INDEX attachments_comment_idx ON attachments (comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX attachments_uploader_status_idx ON attachments (uploader_id, status);

-- ---------------------------------------------------------------------------
-- VOTES (upvote lời giải & bình luận)
-- ---------------------------------------------------------------------------
CREATE TABLE votes (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  solution_id uuid REFERENCES solutions(id) ON DELETE CASCADE,
  comment_id  uuid REFERENCES comments(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT votes_single_target_chk CHECK (num_nonnulls(solution_id, comment_id) = 1)
);
CREATE UNIQUE INDEX votes_user_solution_uidx ON votes (user_id, solution_id) WHERE solution_id IS NOT NULL;
CREATE UNIQUE INDEX votes_user_comment_uidx ON votes (user_id, comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX votes_solution_idx ON votes (solution_id) WHERE solution_id IS NOT NULL;
CREATE INDEX votes_comment_idx ON votes (comment_id) WHERE comment_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- COLLECTIONS & BOOKMARKS (bộ sưu tập ôn tập cá nhân)
-- ---------------------------------------------------------------------------
CREATE TABLE collections (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  color       text NOT NULL DEFAULT '#2457d6',
  is_default  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE UNIQUE INDEX collections_one_default_uidx ON collections (user_id) WHERE is_default;

CREATE TABLE bookmarks (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id       uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, post_id)
);
CREATE INDEX bookmarks_user_idx ON bookmarks (user_id, created_at DESC);
CREATE INDEX bookmarks_post_idx ON bookmarks (post_id);

-- ---------------------------------------------------------------------------
-- TRẠNG THÁI HỌC CÁ NHÂN
-- ---------------------------------------------------------------------------
CREATE TABLE user_post_status (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  status     study_status NOT NULL DEFAULT 'todo',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX user_post_status_post_idx ON user_post_status (post_id);

-- ---------------------------------------------------------------------------
-- NOTIFICATIONS
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  type        notification_type NOT NULL,
  post_id     uuid REFERENCES posts(id) ON DELETE CASCADE,
  solution_id uuid REFERENCES solutions(id) ON DELETE CASCADE,
  comment_id  uuid REFERENCES comments(id) ON DELETE CASCADE,
  message     text NOT NULL,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_unread_idx ON notifications (user_id, read_at, created_at DESC);

-- ---------------------------------------------------------------------------
-- REPORTS & MODERATION LOGS
-- ---------------------------------------------------------------------------
CREATE TABLE reports (
  id              uuid PRIMARY KEY,
  reporter_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type     report_target NOT NULL,
  post_id         uuid REFERENCES posts(id) ON DELETE CASCADE,
  solution_id     uuid REFERENCES solutions(id) ON DELETE CASCADE,
  comment_id      uuid REFERENCES comments(id) ON DELETE CASCADE,
  reason          text NOT NULL CHECK (reason IN ('spam', 'abuse', 'wrong_answer', 'copyright', 'other')),
  details         text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status          report_status NOT NULL DEFAULT 'open',
  resolved_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  resolution_note text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  CONSTRAINT reports_single_target_chk CHECK (
    (target_type = 'post' AND post_id IS NOT NULL AND solution_id IS NULL AND comment_id IS NULL) OR
    (target_type = 'solution' AND solution_id IS NOT NULL AND post_id IS NULL AND comment_id IS NULL) OR
    (target_type = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL AND solution_id IS NULL)
  )
);
CREATE INDEX reports_status_created_idx ON reports (status, created_at DESC);

CREATE TABLE moderation_logs (
  id           uuid PRIMARY KEY,
  moderator_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action       text NOT NULL,
  target_type  text NOT NULL,
  target_id    uuid,
  note         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_logs_created_idx ON moderation_logs (created_at DESC);
