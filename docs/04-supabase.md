# 04 — Supabase project `vo-hoc` (database đã khoá truy cập công khai)

## 1. Thông tin dự án

| Hạng mục | Giá trị |
| --- | --- |
| Tổ chức | `theliem464's Org` |
| Tên dự án | `vo-hoc` |
| Project ref | `otbugelzvowtlprjelrc` |
| Region | `ap-southeast-1` (Singapore) |
| PostgreSQL | 17.12 |
| Dashboard | https://supabase.com/dashboard/project/otbugelzvowtlprjelrc |
| API URL | https://otbugelzvowtlprjelrc.supabase.co |
| App production (Vercel) | https://vo-hoc.vercel.app (project `vo-hoc` / team `acamed1`, nối GitHub `theliem464/hoctap`) |
| Database host (IPv6, direct) | `db.otbugelzvowtlprjelrc.supabase.co:5432` |
| Pooler IPv4 (app dùng) | `aws-1-ap-southeast-1.pooler.supabase.com:6543` (transaction mode) |

> **Không** đặt connection string / mật khẩu / secret vào tài liệu hay git. Chúng chỉ nằm trong `.env.local` (đã gitignore) hoặc biến môi trường của nơi deploy.

## 2. Mô hình bảo mật — "người ngoài không xem được"

Supabase tự động phơi schema `public` qua **Data API (PostgREST)** tại `https://<ref>.supabase.co/rest/v1/...`. Publishable key / anon key được thiết kế để công khai trong client, nên nếu bảng mở cho role `anon`/`authenticated` thì bất kỳ ai cũng đọc được dữ liệu. Vì app Vở Học chỉ kết nối PostgreSQL trực tiếp bằng `pg` Pool (không dùng supabase-js), toàn bộ Data API đã bị khoá:

| Lớp bảo vệ | Chi tiết |
| --- | --- |
| Row Level Security | Bật trên **toàn bộ 24 bảng** trong `public` (22 bảng nghiệp vụ + `schema_migrations` + `file_blobs`), **không có policy nào** → mọi truy vấn của role không có `BYPASSRLS` đều trả 0 dòng. |
| Thu hồi quyền | `REVOKE ALL` trên tất cả bảng / sequence / function và `REVOKE ALL ON SCHEMA public` khỏi `anon` và `authenticated`. |
| Default privileges | `ALTER DEFAULT PRIVILEGES ... REVOKE ALL ... FROM anon, authenticated` → bảng tạo sau này cũng không tự mở. |
| Role backend riêng | `vohoc_app`: `LOGIN`, `BYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`; chỉ được cấp `SELECT/INSERT/UPDATE/DELETE` trên bảng (kể cả `file_blobs`), `USAGE/SELECT` trên sequence, `EXECUTE` trên function; thêm `USAGE ON SCHEMA extensions` + `EXECUTE` trên `extensions.unaccent(regdictionary, text)` và `extensions.unaccent(text)` để gọi được `immutable_unaccent` trong generated column (không có quyền DDL, không phải chủ bảng). |
| Không dùng Data API | App không gọi `/rest/v1`, không nhúng publishable key vào client; `NEXT_PUBLIC_*` của Supabase không được dùng. |

### Kết quả kiểm chứng (29/12/2026)

- `pg_tables` (public): **24 bảng** (22 nghiệp vụ + `schema_migrations` + `file_blobs`), `relrowsecurity = true` trên **24/24**, `pg_policies` trong `public` = **0**; `file_blobs`: `anon`/`authenticated` không có quyền, `vohoc_app` có `SELECT/INSERT`.
- `has_table_privilege('anon', 'public.users', 'SELECT')` = **false**; tương tự với `authenticated` và mọi bảng khác.
- Gọi thật Data API bằng anon JWT (legacy) và publishable key:
  - `GET /rest/v1/users?select=*`, `/posts`, `/sessions`, `/schema_migrations`, `/notifications` → **HTTP 401** `{"code":"42501","message":"permission denied for table ..."}`.
  - `POST /rest/v1/users` → **HTTP 401** `permission denied for table users`.
  - `GET /rest/v1/` (OpenAPI) → **HTTP 401**.
- Role `vohoc_app` kết nối qua pooler IPv4 thành công; app chạy thật với `.env.local`:
  - Trước khi seed: `GET /` → 200 (DB rỗng); `POST /api/auth/register` → 201 (tạo user + collection mặc định + session trong transaction), `GET /api/auth/me` với cookie → đúng user. Đã xoá user test.
  - Sau khi seed demo + `STORAGE_DRIVER=db`: chạy local (`next start`) và **trên Vercel** đều: tìm `dao ham` → 2 kết quả (FTS dùng `immutable_unaccent`); PDF mẫu tải được (200, `application/pdf`, 70.166 bytes, Range → 206 `bytes 0-4/70166`); chuỗi presign → PUT `/api/uploads/db/<id>` → finalize → tạo bài pending kèm tệp → khách 404, chủ bài 200 (bytes khớp 100%), mod 200, Range 206. Đã xoá bài/tệp test và `sessions` sau khi kiểm tra; DB trở về đúng trạng thái seed.
- Supabase Security Advisor: chỉ còn cảnh báo **INFO** `rls_enabled_no_policy` — đây là **chủ ý** (khoá hoàn toàn Data API). Cảnh báo `function_search_path_mutable` đã xử lý: `immutable_unaccent` đặt `SET search_path = ''` và thân hàm schema-qualified (`extensions.unaccent('extensions.unaccent', $1)`).

## 3. Cấu trúc database

- 22 bảng nghiệp vụ từ `db/migrations/0001_init.sql` + `public.schema_migrations` (runner tạo) + `file_blobs` (lưu bytes tệp cho `STORAGE_DRIVER=db`) = **24 bảng**, 35+ index (GIN full-text `posts_search_vector_idx`, filter, unique vote/bookmark/collection-default…).
- Extension `unaccent` nằm ở schema `extensions` (chuẩn Supabase); `public.immutable_unaccent(text)` là wrapper `IMMUTABLE` (`SET search_path = ''`) trỏ tới `extensions.unaccent`.
- `db/migrations/0002_lockdown.sql` chứa phần bật RLS + thu hồi quyền `anon`/`authenticated` (chạy được cả trên PGlite/PostgreSQL thường vì chỉ đụng tới role khi chúng tồn tại); `db/migrations/0003_file_blobs.sql` tạo `file_blobs` + khoá quyền + cấp DML cho `vohoc_app`.
- Migration đã áp dụng trên Supabase (ghi trong `public.schema_migrations`): `0001_init.sql`, `0002_lockdown.sql` (MCP `lockdown_public_api`, kèm grants DML cho `vohoc_app`), `0003_file_blobs.sql` (MCP `file_blobs_storage`). Ngoài ra Supabase-specific: `GRANT USAGE ON SCHEMA extensions TO vohoc_app` + `GRANT EXECUTE ON FUNCTION extensions.unaccent(regdictionary, text), extensions.unaccent(text) TO vohoc_app` (bắt buộc để generated column `search_vector` chạy dưới role này); `GRANT USAGE ON SCHEMA extensions` cần chạy riêng vì event trigger của Supabase chặn `GRANT ... ON ALL FUNCTIONS IN SCHEMA extensions`. `npm run db:migrate` với `.env.local` báo *"schema đã cập nhật, không có migration mới"*.
- **Trạng thái hiện tại (sau khi xoá tài khoản demo — 29/12/2026):** toàn bộ 6 tài khoản demo (`an@vohoc.vn`, `linh@vohoc.vn`, `duc@vohoc.vn`, `ha@vohoc.vn`, `mod@vohoc.vn`, `admin@vohoc.vn`) đã bị xoá khỏi Supabase. Do khoá ngoại `ON DELETE CASCADE`, nội dung của họ cũng bị xoá theo: **0 users, 0 sessions, 0 posts, 0 solutions, 0 comments, 0 votes, 0 groups, 0 notifications, 0 reports, 0 moderation_logs, 0 collections, 0 bookmarks, 0 attachments, 0 file_blobs**. Phần dùng chung còn lại: **4 môn, 14 chương, 15 tag** (và 3 migration). Các tài khoản demo giờ **chỉ tồn tại ở seed PGlite local** (phục vụ dev/test).
- Trên production: người dùng tự đăng ký tại `/register` (tài khoản mới mặc định role `user`); muốn có admin/mod hãy nâng quyền bằng SQL:
  ```sql
  UPDATE public.users SET role = 'admin' WHERE email = 'email-cua-ban';
  ```
- `npm run db:seed:remote` vẫn dùng được cho môi trường staging/demo riêng, nhưng **không chạy trên production thật** vì sẽ tạo lại các tài khoản demo có mật khẩu công khai.

## 4. Kết nối từ app

`.env.local` (không commit) trên máy dev:

```env
DATABASE_URL=postgresql://vohoc_app.<project-ref>:<PASSWORD>@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres
AUTH_SECRET=<64 ký tự hex ngẫu nhiên>
UPLOAD_SIGNING_SECRET=<64 ký tự hex ngẫu nhiên>
```

- Next.js tự nạp `.env.local` cho `npm run dev` / `npm run start`; các script `db:migrate`/`db:seed`/`db:reset` cũng đọc `.env.local` qua `scripts/load-env.ts` (biến đặt sẵn trong shell luôn được ưu tiên).
- `npm run test:e2e` **không** dùng Supabase: `scripts/e2e-server.ts` ép `DATABASE_URL=''` cho server E2E để luôn chạy trên PGlite riêng (`.data/e2e-pgdata`).
- Muốn quay lại PGlite local: xoá/tạm comment dòng `DATABASE_URL` trong `.env.local` (khi đó `npm run db:reset` mới chạy được).
- Khi deploy (Vercel/Docker…): đặt `DATABASE_URL`, `AUTH_SECRET`, `UPLOAD_SIGNING_SECRET` trong biến môi trường của nền tảng; **không** đưa file `.env.local` lên git.

### Vì sao dùng pooler `aws-1-...` và role `vohoc_app`?

- Host direct `db.<ref>.supabase.co` chỉ có bản ghi **IPv6**; nhiều mạng (kể cả máy dev này) không có IPv6. Pooler `aws-1-ap-southeast-1.pooler.supabase.com` (Supavisor) có IPv4/IPv6; port `6543` là transaction mode, phù hợp với `pg` Pool (không dùng prepared statement có tên).
- Username theo chuẩn pooler: `<role>.<project-ref>` → `vohoc_app.otbugelzvowtlprjelrc`.
- Role `postgres` do Supabase quản lý (MCP không có mật khẩu và không được `ALTER ROLE postgres`), nên tạo role backend riêng `vohoc_app` chỉ có quyền DML + `BYPASSRLS`.

### SQL đã chạy trên Supabase (tham khảo, không chứa mật khẩu)

```sql
-- 1) Role backend cho ứng dụng (mật khẩu đặt riêng, không lưu trong repo)
CREATE ROLE vohoc_app LOGIN PASSWORD '<PASSWORD>' BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- 2) Migration: 0001_init.sql (unaccent + 22 bảng + index) và lockdown_public_api (0002 + grants)
--    chạy qua Supabase MCP (apply_migration) bằng role postgres.

-- 3) Quyền DML cho vohoc_app (nằm trong migration lockdown_public_api)
GRANT USAGE ON SCHEMA public TO vohoc_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vohoc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vohoc_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO vohoc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vohoc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO vohoc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO vohoc_app;
```

> Lưu ý: `vohoc_app` **không có quyền DDL** — migration mới phải chạy bằng role `postgres` (Supabase SQL Editor / MCP `apply_migration`) hoặc cấp quyền tương ứng. Sau khi thêm bảng mới, nhớ bật RLS và thu hồi quyền khỏi `anon`/`authenticated` (mẫu ở `db/migrations/0002_lockdown.sql`).

### Đổi mật khẩu `vohoc_app` / xoay vòng

```sql
ALTER ROLE vohoc_app WITH PASSWORD '<PASSWORD_MỚI>';
```

Sau đó cập nhật `DATABASE_URL` trong `.env.local` (và biến môi trường production), khởi động lại app.

## 5. Lưu ý vận hành

- **Không** đặt `SUPABASE_SERVICE_ROLE_KEY` hay `service_role` JWT vào client; nếu lộ, role đó bỏ qua RLS và đọc được toàn bộ dữ liệu.
- Supabase Storage/Realtime/Auth không được dùng: xác thực do app tự triển khai (scrypt + session cookie); trên Vercel tệp upload được lưu trong PostgreSQL (`file_blobs`, `STORAGE_DRIVER=db`), local dùng đĩa, hoặc chuyển sang S3-compatible nếu cần. Nếu sau này muốn lưu file trên Supabase Storage, cần thiết kế thêm bucket private + policy (và service key chỉ ở server).
- Nên bật xoay vòng mật khẩu DB định kỳ và bật MFA cho tài khoản GitHub/Supabase.
- Supabase advisor `rls_enabled_no_policy` (INFO) sẽ luôn xuất hiện với mô hình này — đó là dấu hiệu **tốt** (bảng không mở cho anon/authenticated).
- `STORAGE_DRIVER=db` lưu tệp trong DB → tính vào hạn mức database (Supabase free 500 MB); phù hợp demo/lớp học nhỏ.

## 6. Vercel — app production

| Hạng mục | Giá trị |
| --- | --- |
| Production URL | **https://vo-hoc.vercel.app** |
| Vercel project | `vo-hoc` (team `acamed` / `acamed1`, plan hobby) |
| GitHub | Repo `theliem464/hoctap` đã nối — push lên `main` sẽ tự động deploy production |
| Framework | Next.js 16.5.3 (Turbopack), Node 22.x trên Vercel |

Biến môi trường **Production** (đặt bằng `vercel env add ... production`, các giá trị nhạy cảm để dạng Secret — không nằm trong repo):

| Biến | Giá trị / ghi chú |
| --- | --- |
| `DATABASE_URL` | Connection string Supabase pooler IPv4 + role `vohoc_app` (như mục 4) |
| `AUTH_SECRET`, `UPLOAD_SIGNING_SECRET` | 2 secret 32-byte hex ngẫu nhiên (giống `.env.local`) |
| `STORAGE_DRIVER` | `db` — bắt buộc trên Vercel vì filesystem serverless tạm thời; tệp lưu ở `file_blobs` |
| `NEXT_PUBLIC_APP_URL` | `https://vo-hoc.vercel.app` |

Không đặt `PGLITE_DATA_DIR`, `SEED_ON_EMPTY`, `STORAGE_LOCAL_DIR` trên Vercel. `DATABASE_URL` là secret chỉ có ở server (không có tiền tố `NEXT_PUBLIC_`).

### Kiểm chứng trên bản production (https://vo-hoc.vercel.app)

- (Trước khi xoá tài khoản demo) `GET /` → 200, hiển thị đúng dữ liệu demo từ Supabase; `GET /subjects/giai-tich-1` → 200.
- `GET /api/posts?q=dao ham` → `total = 2`, bài đầu là "Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026" (full-text chạy trên Postgres 17 của Supabase).
- Tệp PDF mẫu (lưu trong `file_blobs`): khách tải được — 200 `application/pdf` 70.166 bytes, `Range: bytes=0-4` → 206 `bytes 0-4/70166` (`%PDF-`).
- Đăng nhập `duc@vohoc.vn` → cookie `HttpOnly; Secure; SameSite=Lax`.
- Chuỗi upload thật qua Vercel: `POST /api/uploads/presign` (201, URL `/api/uploads/db/<id>`) → `PUT` (200) → `finalize` (200) → `POST /api/posts` kèm `attachmentIds` (201, `pending`) → `GET /api/files/<id>`: khách **404**, chủ bài **200** (142.103 bytes khớp 100%), `Range` → **206**, mod **200**. Trang `/posts/<id>` hiển thị tên tệp đính kèm.
- Dữ liệu test (bài, tệp, `sessions`) đã được xoá sau kiểm chứng; DB trở về đúng seed (6 users / 4 subjects / 13 posts / 2 file_blobs).

### Lưu ý khi vận hành Vercel

- Runtime production **không tự chạy migration** với PostgreSQL (`createDb` chỉ auto-migrate cho PGlite); migration mới phải chạy qua MCP/SQL Editor (role `postgres`) rồi mới deploy.
- Push lên GitHub `main` (hoặc `vercel deploy --prod`) sẽ tạo deployment mới; biến môi trường Production đã cấu hình sẵn.
- Nếu đổi mật khẩu `vohoc_app`, cập nhật lại `DATABASE_URL` trên Vercel (`vercel env add DATABASE_URL production --force ...`) và redeploy.
- **Không còn tài khoản demo trên production:** đăng nhập bằng `admin@vohoc.vn` / `Admin@12345`, `mod@vohoc.vn` / `Mod@12345`, `an@vohoc.vn`… trên bản Vercel trả `401 INVALID_CREDENTIALS`; nút/khối "Tài khoản demo" ở `/login` và `src/lib/demo.ts` đã được xoá khỏi UI + bundle client (không còn mật khẩu demo trong JS gửi xuống trình duyệt). Người dùng thật đăng ký qua `/register` rồi được nâng role bằng SQL như mục 3.
- Rate limit đăng nhập/đăng ký là in-memory theo từng function instance trên Vercel (có thể bị nhân lên theo số instance) — với nhu cầu chống lạm dụng cao cần lớp rate limit ngoài (WAF/Upstash…).
