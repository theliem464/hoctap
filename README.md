# Vở Học — web app học tập cộng đồng theo môn học

Nền tảng nơi sinh viên **đăng tài liệu / đề bài**, **nộp nhiều lời giải** dưới mỗi đề, **upvote**, **ghim đáp án chuẩn**, **thảo luận theo câu hỏi**, **lưu vào bộ sưu tập**, **theo dõi tiến độ ôn tập** và **kiểm duyệt nội dung** có kiểm soát.

**Bản chạy production:** https://vo-hoc.vercel.app (Vercel) · database Supabase `vo-hoc` đã khoá Data API công khai · **không còn tài khoản demo trên production** (tài khoản demo chỉ tồn tại ở seed local) · xem [`docs/04-supabase.md`](docs/04-supabase.md)

- Giao diện tiếng Việt, phong cách "vở học" (academic notebook), desktop-first + responsive.
- Markdown + LaTeX (KaTeX), xem trước PDF/ảnh/tài liệu ngay trong app.
- Phân quyền `User / Moderator / Admin`; quyền riêng tư `Công khai / Nhóm-Lớp / Riêng tư`.
- Cây phân loại `Môn học → Chương/Chủ đề → Loại nội dung`.
- Tìm kiếm full-text tiếng Việt **không dấu** (`đạo hàm` ≈ `dao ham`), lọc theo học kỳ, năm học, loại đề, độ khó, tag.

> Tài liệu chi tiết: [Kiến trúc, DB & RBAC](docs/01-kien-truc-db-rbac.md) · [API Contract](docs/02-api-contract.md) · [QA Checklist](docs/03-qa-checklist.md) · [Supabase project `vo-hoc`](docs/04-supabase.md)

---

## 1. Công nghệ

| Lớp | Lựa chọn |
| --- | --- |
| Framework | Next.js 16.5.3 (App Router, React 19.3.1, Turbopack) + TypeScript strict |
| Giao diện | Tailwind CSS 4, font Fraunces + Be Vietnam Pro, lucide-react, KaTeX |
| Markdown | `react-markdown` + `remark-gfm` + `remark-math` + `rehype-sanitize` → `rehype-katex` |
| Validation | Zod 4 (schema dùng chung cho API, form và service) |
| Database | **PGlite** (`@electric-sql/pglite`) cho local; **PostgreSQL** (`pg` Pool) qua `DATABASE_URL` cho production |
| Full-text | `unaccent` + `immutable_unaccent()` + generated column `posts.search_vector` + GIN index |
| Auth | Tự triển khai: scrypt password hash, session cookie `HttpOnly` (DB chỉ lưu SHA-256 token), RBAC ở proxy + server guard + API wrapper + service layer |
| Upload | Presigned URL: local HMAC-signed PUT hoặc S3-compatible (AWS SDK v3 presign); kiểm tra allowlist MIME, magic bytes, kích thước, hạn dùng |
| Test | Vitest (unit + integration, PGlite in-memory) và Playwright (E2E Chromium) |

Không có secret nào được hardcode: mọi cấu hình đi qua biến môi trường, xem [`.env.example`](.env.example).

---

## 2. Chạy nhanh trong local

Yêu cầu: **Node.js ≥ 20.9** (đã phát triển và kiểm thử trên Node 26).

```bash
npm install
# Tùy chọn: tạo .env.local từ .env.example (local không bắt buộc, sẽ dùng secret dev mặc định)
npm run db:reset        # tạo DB PGlite .data/pgdata + migrate + seed dữ liệu demo
npm run dev             # http://localhost:3000
```

- Không cần cài PostgreSQL: DB mặc định là PGlite lưu tại `.data/pgdata`, tự migrate khi khởi động và tự seed khi rỗng.
- File upload local nằm ở `storage/uploads/`.
- Nên chạy `npm run db:reset` sau khi thay đổi seed/migration để có dữ liệu sạch.
- **Nếu `.env.local` có `DATABASE_URL`** (ví dụ đang trỏ tới Supabase — xem [`docs/04-supabase.md`](docs/04-supabase.md)): app dùng database đó; `npm run db:migrate` chạy với database đó; `npm run test:e2e` vẫn luôn dùng PGlite riêng; còn `db:reset`/`db:seed` sẽ từ chối chạy. Muốn quay lại PGlite local: xoá/tạm comment dòng `DATABASE_URL` trong `.env.local`. Trên Supabase (production) **đã xoá toàn bộ tài khoản demo cùng nội dung của họ**; chỉ còn cây phân loại dùng chung (4 môn, 14 chương, 15 tag) để người dùng mới đăng ký và đăng bài ngay.

### Tài khoản demo (chỉ có ở seed local)

| Vai trò | Email | Mật khẩu | Ghi chú |
| --- | --- | --- | --- |
| Học viên (đủ tin cậy, K65) | `an@vohoc.vn` | `User@12345` | 3 bài đăng, 5 lời giải, 3 bộ sưu tập, 2 thông báo chưa đọc |
| Học viên | `linh@vohoc.vn` | `User@12345` | K65, sở hữu nhóm "Ôn thi Giải tích 1 – HK1" |
| Học viên (chưa đủ tin cậy) | `duc@vohoc.vn` | `User@12345` | K65; bài công khai mới vào hàng chờ duyệt |
| Học viên (chưa đủ tin cậy) | `ha@vohoc.vn` | `User@12345` | Chưa thuộc nhóm K65; có 1 bài chờ duyệt & 1 báo cáo |
| Moderator | `mod@vohoc.vn` | `Mod@12345` | Duyệt bài, xử lý báo cáo, ghim đáp án |
| Admin | `admin@vohoc.vn` | `Admin@12345` | Quản trị vai trò, môn học/chương |

- Các tài khoản trên **chỉ được seed vào PGlite local** (`npm run db:reset` / `npm test`). Bản production (Vercel + Supabase) **không có** các tài khoản này.
- Trang `/login` không còn nút điền nhanh tài khoản demo (đã bỏ khỏi UI và bundle client để không phát tán mật khẩu demo); khi phát triển local hãy dùng bảng tài khoản ở trên.
- Trên production: đăng ký tài khoản mới tại `/register`, sau đó nâng quyền bằng SQL (Supabase SQL Editor / MCP):
  ```sql
  UPDATE public.users SET role = 'admin' WHERE email = 'email-cua-ban';
  -- hoặc role = 'moderator'
  ```

---

## 3. Scripts

| Lệnh | Mô tả |
| --- | --- |
| `npm run dev` | Chạy dev server (Next.js 16, Turbopack) tại `http://localhost:3000` |
| `npm run build` / `npm run start` | Build và chạy bản production |
| `npm run typecheck` | `tsc --noEmit` (TypeScript strict) |
| `npm test` | Unit + integration tests (Vitest, PGlite in-memory cho từng file) |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:e2e` | `next build` + Playwright smoke test (tự khởi động server với DB seed riêng `.data/e2e-pgdata`) |
| `npm run db:migrate` | Chạy migration chưa áp dụng (PGlite local hoặc PostgreSQL khi có `DATABASE_URL`) |
| `npm run db:seed` | Seed dữ liệu demo vào PGlite local (bỏ qua nếu DB đã có user) |
| `npm run db:reset` | Xóa `.data/pgdata`, migrate + seed lại (từ chối chạy nếu có `DATABASE_URL`) |

> Lần đầu chạy Playwright cần cài trình duyệt: `npx playwright install chromium`.

---

## 4. Biến môi trường

Sao chép `.env.example` → `.env.local` khi cần. Các biến chính:

| Biến | Mặc định | Ghi chú |
| --- | --- | --- |
| `AUTH_SECRET` | — | Bắt buộc khi chạy thật; tạo bằng `openssl rand -hex 32`. Dùng cho upload signing nếu thiếu biến dưới |
| `UPLOAD_SIGNING_SECRET` | dẫn xuất từ `AUTH_SECRET` | Secret ký URL upload local |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | URL công khai của app |
| `DATABASE_URL` | — | Đặt → dùng PostgreSQL thật; bỏ trống → PGlite tại `.data/pgdata` |
| `PGLITE_DATA_DIR` | `.data/pgdata` | Thư mục dữ liệu PGlite |
| `STORAGE_DRIVER` | `local` | `local` (đĩa), `s3` (S3-compatible) hoặc `db` (bytes trong PostgreSQL — dùng cho Vercel/serverless) |
| `STORAGE_LOCAL_DIR` | `storage/uploads` | Thư mục lưu file khi `local` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `S3_PUBLIC_ENDPOINT` | — | Chỉ cần khi `STORAGE_DRIVER=s3` (AWS S3, R2, MinIO…) |
| `SEED_ON_EMPTY` | `true` | `false` để tắt tự seed khi PGlite rỗng |

---

## 5. Triển khai production (PostgreSQL / Supabase + S3 / Vercel)

1. **Database**: tạo PostgreSQL ≥ 14 (cần extension `unaccent`), đặt `DATABASE_URL=postgresql://...` (trong `.env.local` hoặc biến môi trường), rồi chạy:
   ```bash
   npm run db:migrate
   ```
   Với PostgreSQL thật, app **không tự chạy migration lúc khởi động** (chỉ PGlite local/test tự migrate) — luôn chạy `npm run db:migrate` (hoặc MCP/SQL Editor với Supabase) trước khi start. `npm run db:seed:remote` tạo dữ liệu + tài khoản demo trên PostgreSQL (chỉ dùng cho môi trường staging/demo riêng; **không chạy trên production thật** vì sẽ tạo lại các tài khoản demo có mật khẩu công khai). Với production: đăng ký tài khoản đầu tiên qua `/register` rồi nâng role admin bằng SQL: `UPDATE public.users SET role = 'admin' WHERE email = '...';`.

   **Supabase**: dự án `vo-hoc` đã được tạo sẵn (ref `otbugelzvowtlprjelrc`, region `ap-southeast-1`) với schema đầy đủ và **đã khoá truy cập công khai**: RLS bật trên mọi bảng, không có policy cho `anon`/`authenticated`, thu hồi toàn bộ quyền của họ — gọi Data API bằng publishable/anon key trả `401 permission denied`. App kết nối Postgres trực tiếp qua pooler IPv4 bằng role backend riêng `vohoc_app` (chỉ DML + `BYPASSRLS`). Chi tiết, mô hình bảo mật và cách xoay mật khẩu: [`docs/04-supabase.md`](docs/04-supabase.md). Migration `0002_lockdown.sql` nằm trong `db/migrations/` để bất kỳ PostgreSQL nào khác cũng có thể áp dụng cùng cơ chế khoá.
2. **Storage** — chọn 1 trong 3 driver qua `STORAGE_DRIVER`:
   - `local` (mặc định): đĩa cục bộ `storage/uploads` — chỉ dùng khi máy chủ có đĩa bền vững.
   - `s3`: bucket S3-compatible private; app ký URL PUT ngắn hạn để upload và redirect 302 tới presigned GET khi xem file.
   - `db`: lưu bytes trong PostgreSQL (bảng `file_blobs`, migration `0003_file_blobs.sql`) — **dùng cho Vercel/serverless** vì filesystem ở đó tạm thời và không chia sẻ giữa các function instance. Vẫn là quy trình presign → PUT (`/api/uploads/db/[id]` ký HMAC, kiểm MIME/size/magic bytes) → finalize → gắn `attachmentIds`; xem file qua `/api/files/[id]` có kiểm tra quyền + Range 206.
3. **Secret**: bắt buộc đặt `AUTH_SECRET` / `UPLOAD_SIGNING_SECRET` (≥ 32 ký tự ngẫu nhiên), `NEXT_PUBLIC_APP_URL` đúng domain HTTPS. Cookie session tự bật `Secure` ở production.
4. **Build & chạy**:
   ```bash
   npm ci
   npm run build
   npm run start
   ```
5. **Vercel** (xem thêm [`docs/04-supabase.md`](docs/04-supabase.md) mục Vercel):
   - Import repo GitHub `theliem464/hoctap` (hoặc `npx vercel link && npx vercel deploy --prod`) — framework Next.js, build `npm run build`, Node ≥ 20.9.
   - Biến môi trường Production: `DATABASE_URL` (Supabase pooler + role `vohoc_app`), `AUTH_SECRET`, `UPLOAD_SIGNING_SECRET`, `STORAGE_DRIVER=db`, `NEXT_PUBLIC_APP_URL=https://<domain-vercel>`.
   - Không đặt `PGLITE_DATA_DIR` / `SEED_ON_EMPTY` trên Vercel. Không đưa `.env.local` lên repo.
6. **Lưu ý vận hành**:
   - Rate limit đăng nhập/đăng ký là in-memory (phù hợp 1 instance); production nên đặt thêm rate limit ở reverse proxy/WAF.
   - PGlite chỉ dùng cho local/test (một tiến trình truy cập `.data/pgdata`).
   - Seed tự động chỉ chạy với PGlite khi DB rỗng.
   - `STORAGE_DRIVER=db` lưu tệp trong DB: với Supabase free tier, dung lượng tệp tính vào hạn mức database (500 MB) — phù hợp demo/lớp học nhỏ; nếu cần tải nhiều tệp lớn hãy chuyển sang `s3`.

---

## 6. Cấu trúc thư mục

```
db/migrations/          0001_init.sql — schema + index + FTS (nguồn chân lý DB)
                        0002_lockdown.sql — bật RLS + thu hồi quyền anon/authenticated (khoá Data API Supabase)
                        0003_file_blobs.sql — bảng file_blobs cho STORAGE_DRIVER=db (Vercel/serverless)
scripts/                migrate.ts, seed.ts, seed-remote.ts, reset.ts, e2e-server.ts, load-env.ts
seed-assets/            PDF/PNG mẫu cho seed
docs/                   01 kiến trúc · 02 API contract · 03 QA checklist · 04 Supabase (bảo mật DB)
src/
  proxy.ts              Chặn nhanh khu vực cần đăng nhập + security headers
  app/                  Trang (App Router): /, /posts, /posts/[id], /posts/[id]/edit, /submit,
                        /subjects, /subjects/[id], /collections, /groups, /moderation,
                        /admin, /notifications, /login, /register + API route handlers
  components/           UI theo module: posts, solutions, comments, moderation, admin,
                        collections, groups, notifications, upload, auth, layout, ui
  lib/
    auth/               password (scrypt), session, rbac, api (withAuth/withRole/withOptionalAuth)
    db/                 adapter PGlite/Postgres, migrate, seed, types
    services/           posts, solutions, comments, moderation, collections, notifications,
                        groups, admin, subjects, uploads, users, dashboard, shared
    validation.ts       Zod schema + parsePostFilters
    upload-token.ts     HMAC ký presigned URL local
    file-types.ts       Allowlist MIME, magic bytes, sanitize tên file
    format.ts, slug.ts, url.ts, rate-limit.ts, notification-link.ts, constants.ts, errors.ts
tests/
  unit/                 password, upload-token, rbac, validation, file-types, format
  integration/          auth, uploads, uploads-db (STORAGE_DRIVER=db), posts, solutions, comments,
                        moderation, collections-notifications, groups-admin (service + PGlite in-memory),
                        api-routes (gọi thẳng HTTP route handlers: 401/403/404/409/413/415/422, Origin, cookie)
  e2e/smoke.spec.ts     Playwright: khách, đăng ký/đăng nhập, đăng bài, lời giải, vote,
                        bình luận, bộ sưu tập, thông báo, kiểm duyệt, phân quyền trang
```

### Các trang chính

| Route | Mô tả |
| --- | --- |
| `/` | Trang chủ: hero, tìm kiếm nhanh, thống kê, môn học nổi bật, bài mới, tiến độ ôn tập của tôi |
| `/posts` | Thư viện đề & lời giải: full-text, bộ lọc (môn, chương, loại, độ khó, học kỳ, năm, tag), sắp xếp, phân trang |
| `/subjects`, `/subjects/[id]` | Cây môn học → chương/chủ đề; chi tiết môn kèm thống kê và bài đăng theo chương |
| `/posts/[id]`, `/posts/[id]/edit` | Chi tiết đề (Markdown/KaTeX, tệp đính kèm, lời giải, bình luận, báo cáo) và sửa bài (versioning) |
| `/submit` | Đăng tài liệu/đề bài: upload presigned, xem trước, tag, visibility, nhóm |
| `/collections` | Bộ sưu tập, bookmark, trạng thái học `Chưa làm / Đang làm / Đã xong / Cần xem lại` |
| `/groups` | Nhóm/lớp: tạo nhóm, quản lý thành viên theo email, bài nhóm |
| `/moderation` | Hàng chờ duyệt, báo cáo đang mở, lịch sử kiểm duyệt (mod/admin) |
| `/admin` | Thống kê, phân quyền người dùng, quản lý môn học/chương (admin) |
| `/notifications` | Thông báo: lời giải mới, bình luận, upvote, đáp án được ghim, kết quả báo cáo, hệ thống |
| `/login`, `/register` | Xác thực (kèm `?next=` an toàn) |

---

## 7. Kiểm thử

```bash
npm run typecheck
npm test            # 210 test: unit + integration (gồm 8 test HTTP route handler + 6 test STORAGE_DRIVER=db)
npm run test:e2e    # 9 kịch bản Chromium trên bản build production + DB seed riêng
```

- **Unit** (`tests/unit`): scrypt hash/verify, HMAC upload token, RBAC thuần, Zod schema, allowlist MIME/magic bytes/sanitize, format helpers.
- **Integration** (`tests/integration`): gọi trực tiếp service layer trên PGlite in-memory (`createDb({ memory: true, seed: true })`), mỗi file một DB riêng, seed dựng lại từ đầu. Bao phủ auth/session, upload (presign → PUT → finalize → attach → xem theo quyền), posts (privacy, FTS không dấu, auto-moderation, versioning), solutions (vote, pin, version, xóa mềm), comments (ngữ cảnh câu hỏi/lời giải, reply, vote, xóa mềm), moderation (approve/reject/hide/restore, xử lý báo cáo, log, thông báo), collections/notifications, groups/admin. Riêng `api-routes.test.ts` gọi thẳng các HTTP route handler thật (`NextRequest` → `NextResponse`) với singleton `getDb()` trỏ PGlite tạm để kiểm tra mã trạng thái, cookie, Origin, `assertRouteParams` và luồng upload qua API.
- **E2E** (`tests/e2e/smoke.spec.ts`): Chromium thật đi qua các luồng chính (xem chi tiết trong [QA Checklist](docs/03-qa-checklist.md)).

Kết quả kiểm thử gần nhất và bằng chứng: xem [`docs/03-qa-checklist.md`](docs/03-qa-checklist.md).

---

## 8. Ghi chú thiết kế quan trọng

- **Auto-moderation**: user thường đăng bài `public`/`group` → `pending` cho tới khi có **≥ 2 bài đã published (không tính private)**; `private` luôn `published` nhưng chỉ chủ bài xem; mod/admin luôn `published`. Bài `rejected` được tác giả sửa → quay lại `pending`.
- **Riêng tư tuyệt đối**: bài `private` chỉ chủ bài xem được — mod/admin cũng không (kể cả lịch sử version, file, bình luận).
- **Quan hệ 1–N**: một đề có nhiều lời giải; ghim được nhiều "Đáp án chuẩn" (sắp `is_pinned DESC, vote_count DESC, created_at DESC`); mỗi lời giải/bình luận lưu lịch sử phiên bản.
- **Xóa mềm**: lời giải `hidden`, bình luận `is_deleted`; reply của bình luận cha bị xóa vẫn hiển thị (đưa lên cấp gốc).
- **Chống lạm dụng**: cấm tự upvote (`403 SELF_VOTE_NOT_ALLOWED`), chống trùng báo cáo đang mở (`409 ALREADY_REPORTED`), rate limit đăng nhập/đăng ký, kiểm tra `Origin` cho mutation, cookie `HttpOnly` + hash session trong DB.
- **Upload an toàn**: chỉ nhận PDF/PNG/JPEG/WEBP/GIF/DOCX/PPTX/TXT theo allowlist; kiểm tra magic bytes, kích thước khai báo, HMAC + hạn dùng cho URL local; không lộ đường dẫn storage (file phục vụ qua `/api/files/[id]` có kiểm tra quyền xem bài).
- **Thông báo khử trùng**: `new_solution` gửi tác giả bài + người bookmark bài; `solution_vote`, `solution_pinned`, `new_comment`, `report_update`, `system` đều tránh tự thông báo cho chính người thao tác và tránh nhân đôi khi toggle lặp lại.
