# 01 — Kiến trúc, Cơ sở dữ liệu & Phân quyền

## 1. Tổng quan kiến trúc

```
Trình duyệt (React 19 / Next.js App Router / Tailwind CSS 4)
   │  Server Components: đọc dữ liệu trực tiếp qua service layer (SSR, không lộ SQL)
   │  Client Components: form, vote, upload, bookmark → gọi REST API (fetch)
   ▼
Next.js 16 Route Handlers  (/api/*)
   │  withAuth / withRole  → xác thực session + RBAC + kiểm tra Origin (CSRF)
   │  Zod validation       → lỗi chuẩn hóa { error: { code, message, details } }
   ▼
Service layer (src/lib/services/*)  — toàn bộ business rule, transaction, notification
   ├── PostgreSQL (DATABASE_URL)   hoặc   PGlite (mặc định local, .data/pgdata)
   └── Storage: local HMAC presigned URL  hoặc  S3-compatible presigned PUT/GET
```

**Quyết định thiết kế**

| Vấn đề | Lựa chọn | Lý do |
| --- | --- | --- |
| Runtime local | PGlite (`@electric-sql/pglite`) — PostgreSQL 19 biên dịch WASM | Chạy ngay không cần Docker/PostgreSQL; cùng dialect, cùng migration SQL. |
| Production | `DATABASE_URL` + `pg` Pool; `npm run db:migrate` | Schema, index, FTS, transaction giống hệt local. |
| Auth | Session cookie `HttpOnly; SameSite=Lax` + bảng `sessions` (lưu SHA-256 của token) | Không phụ thuộc dịch vụ ngoài; đổi role có hiệu lực ngay. Mật khẩu băm bằng `scrypt`. |
| Storage | Local (mặc định) hoặc S3/R2/MinIO | API upload thống nhất: `presign → PUT → finalize`. |
| Mutations | REST Route Handlers; Server Components chỉ đọc | Tách rõ read/write, dễ test, dễ thay client. |
| Full-text search | `tsvector` generated column + GIN + `unaccent` | Tìm tiếng Việt **không dấu**, xếp hạng theo tiêu đề/nội dung. |
| Rich text | Markdown + `remark-math`/`rehype-katex`; sanitize trước khi render KaTeX | Hỗ trợ LaTeX, chặn XSS/HTML độc hại. |

> **Lưu ý production:** PGlite chỉ phù hợp local/demo (một tiến trình, lưu file). Khi deploy dùng `DATABASE_URL` trỏ PostgreSQL thật và `STORAGE_DRIVER=s3`.

## 2. Sơ đồ thư mục

```
hoctap/
├─ db/migrations/0001_init.sql        # Schema PostgreSQL + index + FTS
├─ docs/                              # Tài liệu kiến trúc, API, QA
├─ seed-assets/                       # PDF + PNG mẫu cho seed
├─ scripts/                           # migrate / seed / reset (tsx)
├─ storage/uploads/                   # File local (không nằm trong public/)
├─ src/
│  ├─ proxy.ts                        # Chặn sớm route riêng tư khi chưa có cookie + security headers
│  ├─ app/
│  │  ├─ layout.tsx, page.tsx         # Shell + trang chủ khám phá
│  │  ├─ login/, register/
│  │  ├─ subjects/[id]/               # Không gian môn học + cây chương + bộ lọc
│  │  ├─ posts/[id]/, posts/[id]/edit # Chi tiết đề bài + lời giải + bình luận
│  │  ├─ submit/                      # Đăng đề/lý thuyết/đề thi
│  │  ├─ collections/, groups/        # Bộ sưu tập ôn tập, nhóm/lớp
│  │  ├─ moderation/, admin/          # Kiểm duyệt, quản trị
│  │  ├─ notifications/
│  │  └─ api/…                        # Route Handlers (xem docs/02)
│  ├─ components/                     # UI theo module: layout, posts, solutions, comments, markdown…
│  └─ lib/
│     ├─ db/                          # adapter, migrate, seed
│     ├─ auth/                        # password, session, rbac, guards
│     ├─ services/                    # posts, solutions, comments, moderation, admin, groups, uploads…
│     ├─ storage.ts, upload-token.ts, file-types.ts
│     ├─ validation.ts (Zod), errors.ts, constants.ts, types.ts
└─ tests/                             # unit + integration (Vitest), e2e (Playwright)
```

## 3. ERD

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ group_members : joins
  groups ||--o{ group_members : contains
  groups ||--o{ posts : scopes
  users ||--o{ groups : owns
  subjects ||--o{ chapters : has
  subjects ||--o{ posts : categorizes
  chapters ||--o{ posts : groups
  users ||--o{ posts : authors
  posts ||--o{ post_versions : history
  posts ||--o{ solutions : "1-N"
  posts ||--o{ post_tags : tagged
  tags ||--o{ post_tags : labels
  solutions ||--o{ solution_versions : history
  posts ||--o{ comments : discusses
  solutions ||--o{ comments : discusses
  comments ||--o{ comments : replies
  comments ||--o{ comment_versions : history
  posts ||--o{ attachments : has
  solutions ||--o{ attachments : has
  comments ||--o{ attachments : has
  users ||--o{ votes : casts
  solutions ||--o{ votes : receives
  comments ||--o{ votes : receives
  users ||--o{ collections : owns
  collections ||--o{ bookmarks : contains
  posts ||--o{ bookmarks : saved_in
  users ||--o{ bookmarks : creates
  users ||--o{ user_post_status : tracks
  posts ||--o{ user_post_status : tracked_by
  users ||--o{ notifications : receives
  posts ||--o{ notifications : about
  users ||--o{ reports : submits
  reports }o--|| posts : "target (hoặc solution/comment)"
```

### 3.1. Các bảng chính

| Bảng | Vai trò | Cột/constraint đáng chú ý |
| --- | --- | --- |
| `users` | Tài khoản | `role ∈ {user, moderator, admin}`, unique index `lower(email)`, `reputation`. |
| `sessions` | Phiên đăng nhập | PK = `sha256(token)`, `expires_at`; token gốc chỉ nằm trong cookie. |
| `groups`, `group_members` | Nhóm/lớp cho visibility `group` | Thành viên + chủ nhóm; unique `(group_id, user_id)`. |
| `subjects`, `chapters` | Cây môn học → chương/chủ đề | `chapters` unique `(subject_id, slug)`, thứ tự `position`. |
| `posts` | Đề bài / lý thuyết / đề thi thử | `type`, `visibility ∈ {public,group,private}`, `status ∈ {pending,published,hidden,rejected}`, metadata đề (`exam_type`, `difficulty 1–5`, `semester`, `school_year`), `solution_count`, `view_count`, `is_pinned`, `search_vector`. Check: `visibility='group' ⇔ group_id NOT NULL`. |
| `post_versions` | Lịch sử phiên bản bài đăng | unique `(post_id, version)`; lưu `title`, `body_md`, `metadata` (ghi chú chỉnh sửa), `editor_id`. |
| `solutions` | Bài làm/lời giải (1-N dưới `posts`) | `is_pinned`, `pinned_by`, `pinned_at`, `vote_count`, `comment_count`, `status`. |
| `solution_versions` | Lịch sử phiên bản lời giải | unique `(solution_id, version)`. |
| `comments` | Bình luận theo ngữ cảnh | `context_type ∈ {post, question, solution}`, `question_label` (vd. "Câu 2b"), `solution_id`, `parent_id`, `is_deleted`, `status`. Composite FK `(solution_id, post_id)` bảo đảm lời giải thuộc đúng bài. |
| `comment_versions` | Lịch sử chỉnh sửa bình luận | unique `(comment_id, version)`. |
| `tags`, `post_tags` | Nhãn & quan hệ N-N | `slug` unique; PK `(post_id, tag_id)` + index ngược. |
| `attachments` | File đính kèm & upload tạm | `status ∈ {pending, ready, attached, orphan}`, `kind ∈ {pdf,image,document}`, `storage_key` unique, `expires_at`; check tối đa một chủ sở hữu (`post_id`/`solution_id`/`comment_id`). |
| `votes` | Upvote lời giải/bình luận | Check đúng một target; unique partial `(user_id, solution_id)` và `(user_id, comment_id)`. |
| `collections`, `bookmarks` | Bộ sưu tập ôn tập cá nhân | Mỗi user có tối đa một collection mặc định (unique partial). Unique `(collection_id, post_id)`. |
| `user_post_status` | Tiến độ cá nhân trên từng bài | PK `(user_id, post_id)`, `status ∈ {todo,doing,done,review}`. |
| `notifications` | Thông báo trong app | `type`, `post_id`, `solution_id`, `comment_id`, `message`, `read_at`. |
| `reports` | Báo cáo vi phạm | `target_type ∈ {post,solution,comment}`, `reason`, `status ∈ {open,resolved,dismissed}`; check đúng một target. |
| `moderation_logs` | Nhật ký kiểm duyệt | `action`, `target_type`, `target_id`, `note`, `moderator_id`. |

### 3.2. Chiến lược index

- **Feed & lọc:** `posts(status, type, exam_type, difficulty, semester, school_year)`, `posts(subject_id, status, created_at DESC)`, `posts(chapter_id)`, `posts(author_id, created_at DESC)`.
- **Tìm kiếm:** GIN trên `posts.search_vector`; sinh tự động từ `title` (trọng số A) + `body_md` (B), chuẩn hóa bằng `immutable_unaccent()`.
- **Lời giải:** `solutions(post_id, status, is_pinned DESC, vote_count DESC, created_at DESC)` — phục vụ sort "ghim → vote → mới".
- **Bình luận:** `comments(post_id, created_at)`, `comments(solution_id, created_at)`, `comments(parent_id)`.
- **Bookmark/collection:** `bookmarks(user_id, created_at DESC)`, `bookmarks(post_id)`, `bookmarks(collection_id, post_id)` unique.
- **Thông báo:** `notifications(user_id, read_at, created_at DESC)` cho badge chưa đọc.
- **Kiểm duyệt:** `reports(status, created_at DESC)`, `posts(status, created_at DESC)`.
- **Vote:** unique partial index chống upvote trùng; index theo target để đếm.

### 3.3. Tìm kiếm tiếng Việt

```sql
search_vector = setweight(to_tsvector('simple', immutable_unaccent(title)), 'A')
             || setweight(to_tsvector('simple', immutable_unaccent(body_md)), 'B')
-- Truy vấn:
search_vector @@ websearch_to_tsquery('simple', immutable_unaccent($q))
```

`unaccent` gốc là `STABLE` nên không dùng trực tiếp trong generated column; migration tạo wrapper `immutable_unaccent` (pattern chuẩn PostgreSQL). PGlite nạp extension qua `@electric-sql/pglite/contrib/unaccent`; PostgreSQL thật cần gói contrib (`CREATE EXTENSION unaccent`).

## 4. Chính sách phân quyền (RBAC)

### 4.1. Ma trận quyền

| Hành động | Khách | User | Chủ bài | Chủ lời giải/bình luận | Moderator | Admin |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Xem bài công khai đã duyệt, tìm kiếm | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xem bài `group` | ❌ | Chỉ thành viên nhóm | ✅ | Chỉ thành viên | ✅ (kiểm duyệt) | ✅ (kiểm duyệt) |
| Xem bài `private` | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Xem bài `pending`/`hidden`/`rejected` | ❌ | Chỉ của mình | ✅ | — | ✅ | ✅ |
| Đăng bài, nộp lời giải, bình luận, vote, bookmark, đặt trạng thái | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Sửa bài | ❌ | ❌ | ✅ | — | ❌ | ❌ |
| Sửa/xóa mềm lời giải, bình luận | ❌ | ❌ | — | ✅ | ✅ (ẩn/xóa) | ✅ |
| Ghim / bỏ ghim đáp án chuẩn | ❌ | ❌ | ✅ | — | ✅ | ✅ |
| Báo cáo nội dung | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Duyệt / từ chối bài, ẩn nội dung bị báo cáo | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| Quản lý môn/chương | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Đổi vai trò tài khoản | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (không tự hạ cấp) |
| Tạo nhóm, thêm/xóa thành viên | ❌ | ✅ (nhóm mình sở hữu) | — | — | ✅ (nhóm mình sở hữu) | ✅ (nhóm mình sở hữu) |

### 4.2. Quy tắc kiểm duyệt tự động

- Bài mới của `user`: **tự động `published`** nếu tài khoản đã có ≥ **2** bài `published` (không tính `hidden`/`rejected`); ngược lại `pending` để moderator duyệt.
- `moderator`/`admin`: bài mới luôn `published`.
- Lời giải & bình luận: mặc định `published`; bị ẩn khi moderator xử lý báo cáo hoặc chủ nội dung xóa mềm.
- Tài khoản demo `an@vohoc.vn` và `linh@vohoc.vn` đã đủ ngưỡng tin cậy; `duc@vohoc.vn`, `ha@vohoc.vn` chưa đủ (bài mới sẽ vào hàng chờ duyệt).

### 4.3. Thực thi

1. **`src/proxy.ts`** (Next.js 16 proxy, thay cho middleware): chặn sớm các route cá nhân khi không có cookie session (`/submit`, `/collections`, `/groups`, `/notifications`, `/moderation`, `/admin`, `/posts/*/edit`) → redirect `/login?next=…`. Đây chỉ là lớp UX, **không phải lớp bảo mật**.
2. **Server Components:** `requireUser()`, `requireRole(['moderator','admin'])`; kiểm tra quyền xem bài qua service (trả `notFound()` nếu không được xem để tránh dò ID).
3. **API Route Handlers:** `withAuth(handler)` / `withRole(roles, handler)` xác thực session từ cookie, kiểm tra `Origin` (CSRF) cho mutation, trả lỗi chuẩn hóa.
4. **Service layer:** luôn kiểm tra lại quyền theo tài nguyên (chủ bài, thành viên nhóm, chủ lời giải…) trước khi ghi; đây là lớp bảo vệ cuối cùng, kể cả khi gọi trực tiếp trong test.
5. **Upload:** URL local được ký HMAC-SHA256 (`uploadId.userId.exp.mime.size`) + hạn 15 phút; file chỉ được phục vụ khi đã `attached` và người xem có quyền xem bài chứa nó.

### 4.4. Versioning

- Tạo bài → `post_versions` v1. Sửa tiêu đề/nội dung/metadata → tăng version, ghi `editor_id`, `metadata.note` tùy chọn.
- Tương tự cho `solution_versions` và `comment_versions`; UI có modal "Lịch sử phiên bản" gọi API tương ứng.
- Xóa bình luận là xóa mềm (`is_deleted=true`) để giữ mạch hội thoại; lời giải bị ẩn bởi moderator chuyển `status='hidden'` và giảm `posts.solution_count`.

### 4.5. Thông báo

| Sự kiện | Người nhận | Loại |
| --- | --- | --- |
| Có lời giải mới | Tác giả bài + tất cả user đã bookmark bài (trừ người nộp) | `new_solution` |
| Bình luận mới | Tác giả lời giải/bài + tác giả bình luận cha (trừ người gửi) | `new_comment` |
| Đáp án được ghim | Tác giả lời giải (trừ người ghim) | `solution_pinned` |
| Upvote lời giải | Tác giả lời giải (trừ người vote) | `solution_vote` |
| Bài được duyệt / nội dung bị ẩn | Tác giả nội dung | `system` / `report_update` |

Thông báo được tạo trong cùng transaction với hành động phát sinh và khử trùng theo `(user_id, type, actor_id, target)`.
