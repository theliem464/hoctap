# 03 — QA Checklist (PASS/FAIL có bằng chứng)

Ngày kiểm chứng: **29/12/2026** · Môi trường: Windows, Node 26.15.0, Next.js 16.5.3, PGlite in-memory cho test, Playwright Chromium (headless); production: **Vercel** (`https://vo-hoc.vercel.app`) + **Supabase Postgres 17.12** (`otbugelzvowtlprjelrc`).

## 1. Kết quả tự động (tổng hợp)

| Lệnh | Kết quả | Bằng chứng |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | Không lỗi; TypeScript strict, không `any` ngầm trong code ứng dụng |
| `npm test` (Vitest) | **PASS — 210/210 test, 16 file** | 6 file unit + 10 file integration (gồm 8 test gọi thẳng HTTP route handlers + 6 test `STORAGE_DRIVER=db`); ~22s |
| `npm run test:e2e` (Playwright, Chromium) | **PASS — 9/9 kịch bản** | Chạy trên `next start` production + DB seed riêng `.data/e2e-pgdata`; ~30s |
| `npm run build` (Next.js/Turbopack) | **PASS** | Compiled successfully; **không còn cảnh báo** động filesystem (`turbopackIgnore` ở migrate/seed/storage/e2e) |

### 1.1. Chi tiết test tự động

| File | Số test | Nội dung chính |
| --- | ---: | --- |
| `tests/unit/password.test.ts` | 6 | scrypt hash/verify, salt ngẫu nhiên, từ chối hash hỏng/không đúng hex, timing-safe |
| `tests/unit/upload-token.test.ts` | 6 | ký/verify HMAC upload URL, hết hạn, sai secret/payload/định dạng token |
| `tests/unit/rbac.test.ts` | 10 | canViewPost (guest/user/group/mod/private), canEdit/Pin/Delete/Moderate/ManageGroup |
| `tests/unit/validation.test.ts` | 19 | schema auth/post/solution/comment/collection/group/report/upload; `parsePostFilters`; `safeNextPath` chống open redirect |
| `tests/unit/file-types.test.ts` | 12 | allowlist MIME/size, magic bytes (PDF/PNG/JPEG/GIF/WEBP/DOCX/PPTX/TXT), sanitize tên file, storage key chống path traversal |
| `tests/unit/format.test.ts` | 11 | format ngày/số/byte, initials, timeAgo, slugify, rate limit, buildHref, tiến độ học |
| `tests/integration/auth.test.ts` | 7 | đăng ký/đăng nhập/sai mật khẩu, session chỉ lưu hash, hết hạn, logout, trùng email |
| `tests/integration/uploads.test.ts` | 17 | presign allowlist/size, PUT local (token/hạn/content-type/size/magic bytes/tái sử dụng), finalize idempotent/hết hạn/orphan, gắn attachment, xem file theo privacy |
| `tests/integration/posts.test.ts` | 23 | listPosts theo vai trò (guest 9 / an 11 / mod 10), FTS `dao ham`/`ma tran`, bộ lọc, sort, phân trang, `scope=mine`, `collectionId`, `moderation=pending`; getPostDetail privacy; createPost auto-moderation + ngưỡng tin cậy; updatePost/versioning/rejected→pending; quyền xem versions |
| `tests/integration/solutions.test.ts` | 20 | 1–N, sort ghim→vote→mới, viewerHasVoted, nộp lời giải + notify, chặn bài pending/private, vote/tự vote/khử trùng notify, pin + log + notify, chủ bài ghim, versioning, xóa mềm + log/notify, quyền xem versions |
| `tests/integration/comments.test.ts` | 21 | nhóm theo ngữ cảnh post/câu hỏi/lời giải, reply kế thừa, validate `parentId`/`solutionId`/`questionLabel`, notify, vote/tự vote, versioning, xóa mềm (reply lên cấp gốc), mod xóa hộ + log, quyền xem versions |
| `tests/integration/moderation.test.ts` | 15 | dữ liệu kiểm duyệt seed, tạo báo cáo/trùng báo cáo, approve/reject/hide/restore + chuyển trạng thái sai → 409, hide_target đóng **mọi** báo cáo & notify **mọi** reporter, dismiss, log, đếm khớp DB |
| `tests/integration/collections-notifications.test.ts` | 17 | bộ sưu tập mặc định, tạo/sửa/xóa + trùng tên, quyền sở hữu, bookmark idempotent + privacy, trạng thái học + doneCount, thông báo (list/unread/limit/mark ids/all) cô lập theo user |
| `tests/integration/groups-admin.test.ts` | 12 | liệt kê nhóm, tạo/sửa/xóa nhóm + cascade, thêm/xóa thành viên theo email (trim/hoa thường/CANNOT_REMOVE_OWNER), admin stats + đổi vai trò + log `change_role` + CANNOT_DEMOTE_SELF |
| `tests/integration/uploads-db.test.ts` | 6 | **STORAGE_DRIVER=db** (bytes lưu trong bảng `file_blobs`, dùng cho Vercel/serverless): presign URL `/api/uploads/db/<id>` ký HMAC, driver local từ chối, kiểm token/hạn/content-type/size/magic bytes, ghi/đọc blob theo khoảng (Range), finalize idempotent, cleanup phiên hết hạn, gắn vào bài pending, quyền xem file theo privacy (kể cả bài private với mod/admin), đọc lại bytes khớp 100% |
| `tests/integration/api-routes.test.ts` | 8 | **tầng HTTP thật** (NextRequest → route handler → NextResponse, singleton `getDb()` trỏ PGlite tạm): `GET /api/posts` (scope/collectionId/moderation bị bỏ qua), ID sai → 404, login sai/đúng + Set-Cookie `HttpOnly; SameSite=Lax`, `/api/auth/me`, `POST /api/posts` 401/403 Origin/400 JSON/422/201 (an published, duc pending), `/api/moderation` 401/403/200, `PATCH /api/admin/users/[id]` 403/422/200/409 `CANNOT_DEMOTE_SELF`, nộp lời giải + tự vote 403 + vote 200, báo cáo 201/409/404, presign 415/413 → PUT local → finalize → gắn bài pending → `/api/files/[id]` 404/200 + Range 206 |

## 2. Checklist theo yêu cầu

Ký hiệu: **PASS** = có test tự động và/hoặc kiểm chứng thủ công; **N/A** = không áp dụng.

### 2.1. Kiến trúc & dữ liệu

| # | Hạng mục | Kết quả | Bằng chứng |
| --- | --- | :---: | --- |
| 1 | Next.js App Router + React + TS strict + Tailwind | PASS | `npm run build`, `npm run typecheck`; `src/app` |
| 2 | Schema đủ bảng bắt buộc: `subjects, chapters, posts, solutions, post_versions, tags, bookmarks, user_post_status, comments, votes, notifications` | PASS | `db/migrations/0001_init.sql` (23 bảng, gồm cả `solutions_versions`, `comment_versions`, `reports`, `moderation_logs`, `groups`…) |
| 3 | Index tìm kiếm/lọc | PASS | 35 index: GIN `posts_search_vector_idx`, `posts_filter_idx`, `solutions_post_rank_idx`, `notifications_user_unread_idx`, unique vote/bookmark/collection-default… |
| 4 | FTS tiếng Việt không dấu | PASS | `immutable_unaccent` + generated `search_vector`; test `'dao ham'` khớp "Đạo hàm", `'ma tran'` khớp tag "ma trận" |
| 5 | Cây `Môn → Chương → Loại nội dung` | PASS | `src/app/subjects/[id]`, seed 4 môn + chương; `listSubjectsWithChapters` |
| 6 | Quan hệ 1–N đề → nhiều lời giải | PASS | `tests/integration/solutions.test.ts` (3 lời giải p1; thêm lời giải thứ 4) |
| 7 | Versioning khi sửa | PASS | `post_versions`, `solution_versions`, `comment_versions`; test chỉ tăng version khi nội dung đổi |
| 8 | Trạng thái học cá nhân | PASS | `user_post_status` + `PUT /api/posts/[id]/status`; test upsert + `doneCount` |

### 2.2. Phân quyền & riêng tư

| # | Hạng mục | Kết quả | Bằng chứng |
| --- | --- | :---: | --- |
| 9 | Vai trò User/Moderator/Admin; RBAC middleware + server guard + API wrapper + service | PASS | `src/proxy.ts`, `src/lib/auth/api.ts` (`withAuth/withRole/withOptionalAuth`, kiểm tra Origin), `src/lib/auth/session.ts` (`requireUser/requireRole`), services |
| 10 | `private` chỉ chủ bài — mod/admin cũng không | PASS | `posts.test.ts` (p11: guest/linh/mod/admin null); uploads/files/comments/versions cùng quy tắc |
| 11 | `group` chỉ thành viên + mod/admin | PASS | p10: guest/ha null; an/linh/duc/mod thấy; bài nhóm mới của an |
| 12 | `pending/hidden/rejected` chỉ tác giả + mod/admin | PASS | p12/p13; `moderatePost`; guest không thấy trong list/search |
| 13 | Chủ bài/mod ghim đáp án chuẩn; nhiều đáp án ghim | PASS | `solutions.test.ts` (pin s2 bởi mod, s10 bởi chủ bài; 403 với người khác) |
| 14 | Chống tự vote | PASS | `403 SELF_VOTE_NOT_ALLOWED` cho solution & comment |
| 15 | Chống trùng báo cáo đang mở | PASS | `409 ALREADY_REPORTED`; báo cáo lại sau dismiss/resolve được phép |
| 16 | Không tự hạ quyền admin / không xóa owner nhóm | PASS | `409 CANNOT_DEMOTE_SELF`, `403 CANNOT_REMOVE_OWNER` |

### 2.3. API & luồng upload

| # | Hạng mục | Kết quả | Bằng chứng |
| --- | --- | :---: | --- |
| 17 | API route handlers + service layer tách biệt; Zod validation | PASS | `src/app/api/**/route.ts`, `src/lib/services/*`, `src/lib/validation.ts`; `api-routes.test.ts` gọi thẳng 13 route handler thật |
| 18 | Presigned URL + PUT + finalize + gắn `attachmentIds` | PASS | `uploads.test.ts` 17 test; local HMAC; S3 presign qua AWS SDK v3 |
| 19 | Kiểm tra MIME allowlist + size + magic bytes + hạn dùng | PASS | `file-types.test.ts`, `uploads.test.ts` (415/413/410/400) |
| 20 | Xem file trong app, không lộ storage path, Range cho PDF, S3 redirect | PASS | `GET /api/files/[id]`; test `getFileForViewer` theo privacy |
| 21 | API danh sách thống nhất `{ items,total,page,pageSize,totalPages }` | PASS | `posts.test.ts` phân trang; `parsePostFilters` max 24 |
| 22 | Lỗi chuẩn hóa `{ error: { code, message, details? } }` | PASS | `src/lib/errors.ts`; `api-routes.test.ts` kiểm tra body lỗi 400/401/403/404/409/413/415/422; test `expectAppError` mã + status ở service |
| 23 | Route params sai định dạng → 404 (không 500) | PASS | `assertRouteParams` trong `api.ts`; `api-routes.test.ts`: `GET /api/posts/khong-phai-uuid`, `POST /api/solutions/khong-hop-le/vote`, `GET /api/files/khong-hop-le` → 404 `NOT_FOUND`; trang `/posts/khong-hop-le` hiển thị UI 404 (HTTP 200 do Next streaming — xem hạn chế #1) |
| 23b | Chặn CSRF bằng kiểm tra Origin cho mutation | PASS | `api-routes.test.ts`: `POST /api/posts` với `Origin: https://evil.example` → 403 `FORBIDDEN`; Origin cùng host → 201 |

### 2.4. UI & trang bắt buộc

| # | Trang | Kết quả | Bằng chứng |
| --- | --- | :---: | --- |
| 24 | `/` | PASS | E2E "trang chủ, tìm kiếm…"; hero, stats, môn học, bài mới, tiến độ |
| 25 | `/subjects`, `/subjects/[id]` | PASS | E2E điều hướng môn Giải tích 1; chương/lọc |
| 26 | `/posts`, `/posts/[id]` | PASS | E2E tìm `dao ham` → mở p1; lời giải/bình luận/tệp đính kèm; KaTeX render |
| 27 | `/submit` | PASS | E2E tạo bài mới đủ tin cậy → published ngay; form đầy đủ (môn/chương/loại/visibility/tag/upload) |
| 28 | `/collections` | PASS | E2E lưu bookmark + đổi trạng thái "Đã xong"; bộ sưu tập hiển thị bài mới |
| 29 | `/moderation` | PASS | E2E duyệt p13, ẩn lời giải s13 qua báo cáo, xem lịch sử; tab đếm đúng |
| 30 | `/admin` | PASS | E2E admin vào trang, thấy danh sách user/môn học; service test đổi role + log |
| 31 | `/groups` | PASS | E2E trang nhóm; test tạo/sửa/xóa nhóm, thành viên, cascade |
| 32 | `/notifications` | PASS | E2E thông báo vote/bình luận + đánh dấu tất cả đã đọc; test list/lọc/limit |
| 33 | `/login`, `/register`, `/posts/[id]/edit` | PASS | E2E đăng ký + đăng nhập + sửa bài; guard `?next=`; version mới khi sửa được kiểm trong `posts.test.ts` |
| 34 | Loading / empty / error rõ ràng | PASS | `src/app/loading.tsx`, `error.tsx`, `not-found.tsx`, `EmptyState` dùng ở mọi danh sách; E2E gặp empty state "Chưa có lời giải nào" |
| 35 | Desktop-first + responsive | PASS thủ công | Layout `max-w-7xl`, grid breakpoints; nav mobile; Playwright viewport desktop |

### 2.5. Bảo mật & vận hành

| # | Hạng mục | Kết quả | Bằng chứng |
| --- | --- | :---: | --- |
| 36 | Không hardcode secret; `.env.example` + hướng dẫn | PASS | `.env.example`, README mục 4; secret chỉ đọc từ env (có fallback dev-only rõ ràng) |
| 37 | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` ở production; DB chỉ lưu SHA-256 token | PASS | `session.ts`; `auth.test.ts` kiểm tra hash/expiry |
| 38 | Rate limit login/register | PASS | `rate-limit.ts` + unit test |
| 39 | Security headers | PASS thủ công | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (curl headers) |
| 40 | PGlite local tự migrate/seed; PostgreSQL production qua `DATABASE_URL` | PASS | `scripts/{migrate,seed,reset}.ts` chạy thật; README mục 2, 5 |
| 41 | Chạy local không cần PostgreSQL | PASS | `npm run db:reset` + `npm run dev`; seed 6 user, 13 bài |
| 42 | Scripts `db:migrate`/`db:seed`/`db:reset` tồn tại và chạy đúng | PASS | Log: migrate áp 1 file; seed bỏ qua lần 2; reset xóa + seed lại |

### 2.6. Kiểm chứng thủ công bổ sung

| Hạng mục | Kết quả | Ghi chú |
| --- | :---: | --- |
| Các trang công khai trả 200; khu vực cần đăng nhập (guest) trả 307 → `/login?next=` | PASS | `curl` với `/`, `/subjects`, `/posts`, `/submit`, `/collections`, `/moderation`, `/admin`… |
| Vai trò sai bị đưa về `/` (user → `/moderation`, `/admin`; mod → `/admin`) | PASS | Kiểm bằng Chromium trong E2E (redirect dạng meta-refresh của Next streaming) |
| Đăng nhập `an` → `/submit`, `/collections`, `/groups`, `/notifications` trả 200; `/moderation`/`/admin` hiển thị chuyển hướng về `/` | PASS | `curl` + E2E |
| Upload thật (multipart) qua UI? | N/A | UI dùng presigned PUT `fetch` tới `/api/uploads/local/[id]`; luồng server được test integration đầy đủ |

### 2.7. Kiểm chứng production — Vercel + Supabase (https://vo-hoc.vercel.app)

| Hạng mục | Kết quả | Bằng chứng |
| --- | :---: | --- |
| Deploy Vercel (Next.js 16.5.3, production) | PASS | `vercel deploy --prod` thành công; production URL `https://vo-hoc.vercel.app`; repo GitHub đã nối để auto-deploy |
| Database Supabase (Postgres 17.12, pooler IPv4, role `vohoc_app`) | PASS | Dữ liệu demo đọc được từ Vercel (4 môn, 13 bài, 15 lời giải); ghi thử (bài + tệp) thành công rồi đã dọn sạch |
| Người ngoài không xem được DB | PASS | 24/24 bảng bật RLS, 0 policy; `anon`/`authenticated` bị REVOKE toàn bộ; gọi `/rest/v1/users`, `/posts`, `/file_blobs` bằng anon JWT / publishable key → **401 `42501 permission denied`** |
| Full-text không dấu trên Supabase | PASS | `GET https://vo-hoc.vercel.app/api/posts?q=dao%20ham` → `total = 2` |
| Upload bền vững trên serverless (`STORAGE_DRIVER=db`) | PASS | presign 201 → PUT `/api/uploads/db/<id>` 200 → finalize 200 → tạo bài pending 201 (Vercel); tệp PDF mẫu: 200 `application/pdf` 70.166 bytes, Range 206; tệp mới: khách 404, chủ bài 200 (bytes khớp), mod 200, Range 206 |
| Cookie đăng nhập production | PASS | `HttpOnly; Secure; SameSite=Lax` trên HTTPS của Vercel |
| Không rò secret qua repo | PASS | `git grep` các secret (DB password, AUTH_SECRET, UPLOAD_SIGNING_SECRET) trong file tracked → không có; `.env.local`, `.vercel/` đã gitignore; biến Vercel lưu dạng Secret |

## 3. Hạn chế đã biết (không chặn MVP)

1. **Redirect sau streaming**: các trang guard dùng `redirect()` trong Server Component nên khi React đã flush loading UI, Next trả `200` + meta-refresh 1s thay vì `307`. Trải nghiệm vẫn đúng (trình duyệt tự chuyển), nhưng client HTTP thuần sẽ thấy 200. Nếu cần 307 sớm, có thể bổ sung kiểm tra role ở proxy (cần truy vấn session — hiện proxy chỉ kiểm tra cookie để giữ edge nhẹ).
2. **Rate limit in-memory**: phù hợp single-instance; trên Vercel mỗi function instance có bộ đếm riêng — production nên bổ sung rate limit ở reverse proxy/WAF.
3. **Tài khoản demo**: đã xoá khỏi production (Supabase) cùng toàn bộ nội dung của họ — chỉ còn cây môn học/chương/tag; tài khoản demo chỉ tồn tại ở seed PGlite local cho dev/test. Khối/nút "Tài khoản demo" ở `/login` và `src/lib/demo.ts` đã được xoá khỏi UI + bundle client (không còn mật khẩu demo trong JS gửi xuống trình duyệt). `npm run db:seed:remote` chỉ dùng cho staging/demo riêng, không chạy trên production thật.
4. **PGlite single-process**: không chạy đồng thời dev server và script DB trên cùng `.data/pgdata`.
5. **E2E cần build trước**: `npm run test:e2e` đã gộp `next build`; Playwright cần Chromium (`npx playwright install chromium`).
6. **Tệp lưu trong DB (`STORAGE_DRIVER=db`)**: tính vào hạn mức database Supabase (free 500 MB); nếu cần tải nhiều tệp lớn hãy chuyển sang `STORAGE_DRIVER=s3`.
7. **Migration production**: app không tự chạy migration với PostgreSQL; migration mới phải chạy bằng role `postgres` (MCP/SQL Editor) vì `vohoc_app` không có quyền DDL.

## 4. Cách chạy lại toàn bộ kiểm chứng

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Kỳ vọng: typecheck sạch; **210/210** unit+integration PASS; **9/9** E2E PASS; build thành công không cảnh báo.
