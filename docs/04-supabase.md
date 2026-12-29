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
| Database host (IPv6, direct) | `db.otbugelzvowtlprjelrc.supabase.co:5432` |
| Pooler IPv4 (app dùng) | `aws-1-ap-southeast-1.pooler.supabase.com:6543` (transaction mode) |

> **Không** đặt connection string / mật khẩu / secret vào tài liệu hay git. Chúng chỉ nằm trong `.env.local` (đã gitignore) hoặc biến môi trường của nơi deploy.

## 2. Mô hình bảo mật — "người ngoài không xem được"

Supabase tự động phơi schema `public` qua **Data API (PostgREST)** tại `https://<ref>.supabase.co/rest/v1/...`. Publishable key / anon key được thiết kế để công khai trong client, nên nếu bảng mở cho role `anon`/`authenticated` thì bất kỳ ai cũng đọc được dữ liệu. Vì app Vở Học chỉ kết nối PostgreSQL trực tiếp bằng `pg` Pool (không dùng supabase-js), toàn bộ Data API đã bị khoá:

| Lớp bảo vệ | Chi tiết |
| --- | --- |
| Row Level Security | Bật trên **toàn bộ 23 bảng** trong `public` (22 bảng nghiệp vụ + `schema_migrations`), **không có policy nào** → mọi truy vấn của role không có `BYPASSRLS` đều trả 0 dòng. |
| Thu hồi quyền | `REVOKE ALL` trên tất cả bảng / sequence / function và `REVOKE ALL ON SCHEMA public` khỏi `anon` và `authenticated`. |
| Default privileges | `ALTER DEFAULT PRIVILEGES ... REVOKE ALL ... FROM anon, authenticated` → bảng tạo sau này cũng không tự mở. |
| Role backend riêng | `vohoc_app`: `LOGIN`, `BYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`; chỉ được cấp `SELECT/INSERT/UPDATE/DELETE` trên bảng, `USAGE/SELECT` trên sequence, `EXECUTE` trên function (không có quyền DDL, không phải chủ bảng). |
| Không dùng Data API | App không gọi `/rest/v1`, không nhúng publishable key vào client; `NEXT_PUBLIC_*` của Supabase không được dùng. |

### Kết quả kiểm chứng (29/12/2026)

- `pg_tables` (public): **23 bảng**, `relrowsecurity = true` trên **23/23**, `pg_policies` trong `public` = **0**.
- `has_table_privilege('anon', 'public.users', 'SELECT')` = **false**; tương tự với `authenticated` và mọi bảng khác.
- Gọi thật Data API bằng anon JWT (legacy) và publishable key:
  - `GET /rest/v1/users?select=*`, `/posts`, `/sessions`, `/schema_migrations`, `/notifications` → **HTTP 401** `{"code":"42501","message":"permission denied for table ..."}`.
  - `POST /rest/v1/users` → **HTTP 401** `permission denied for table users`.
  - `GET /rest/v1/` (OpenAPI) → **HTTP 401**.
- Role `vohoc_app` kết nối qua pooler IPv4 thành công; app chạy thật với `.env.local`:
  - `GET /` → 200 (DB rỗng), `GET /api/posts` → `{"items":[],"total":0,...}`.
  - `POST /api/auth/register` → 201 (tạo user + collection mặc định + session trong transaction), `GET /api/auth/me` với cookie → đúng user. Đã xoá user test sau khi kiểm tra (DB trở lại rỗng).
- Supabase Security Advisor: chỉ còn cảnh báo **INFO** `rls_enabled_no_policy` (23 bảng) — đây là **chủ ý** (khoá hoàn toàn Data API). Cảnh báo `function_search_path_mutable` đã xử lý: `immutable_unaccent` đặt `SET search_path = ''` và thân hàm schema-qualified (`extensions.unaccent('extensions.unaccent', $1)`).

## 3. Cấu trúc database

- 22 bảng nghiệp vụ từ `db/migrations/0001_init.sql` + `public.schema_migrations` (runner tạo) = 23 bảng.
- 35 index (GIN full-text `posts_search_vector_idx`, filter, unique vote/bookmark/collection-default…).
- Extension `unaccent` nằm ở schema `extensions` (chuẩn Supabase); `public.immutable_unaccent(text)` là wrapper `IMMUTABLE` trỏ tới `extensions.unaccent`.
- `db/migrations/0002_lockdown.sql` chứa phần bật RLS + thu hồi quyền (chạy được cả trên PGlite/PostgreSQL thường vì chỉ đụng tới role `anon`/`authenticated` khi chúng tồn tại).
- Migration đã áp dụng trên Supabase (ghi trong `public.schema_migrations`): `0001_init.sql`, `0002_lockdown.sql`. `npm run db:migrate` với `.env.local` báo *"schema đã cập nhật, không có migration mới"*.
- Database hiện **rỗng dữ liệu** (không seed demo). Muốn có dữ liệu demo: đăng ký tài khoản qua `/register` rồi nâng quyền bằng SQL:
  ```sql
  UPDATE public.users SET role = 'admin' WHERE email = 'ban@example.com';
  ```
  (hoặc chạy seed PGlite ở local như mục 2 của README).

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
- Supabase Storage/Realtime/Auth không được dùng: xác thực do app tự triển khai (scrypt + session cookie), file upload dùng `STORAGE_DRIVER=local` hoặc S3-compatible riêng. Nếu sau này muốn lưu file trên Supabase Storage, cần thiết kế thêm bucket private + policy.
- Nên bật xoay vòng mật khẩu DB định kỳ và bật MFA cho tài khoản GitHub/Supabase.
- Supabase advisor `rls_enabled_no_policy` (INFO) sẽ luôn xuất hiện với mô hình này — đó là dấu hiệu **tốt** (bảng không mở cho anon/authenticated).
