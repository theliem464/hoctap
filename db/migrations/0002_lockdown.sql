-- ============================================================================
-- Vở Học — Khoá truy cập công khai (Supabase Data API / PostgREST)
--
-- App chỉ truy cập DB qua kết nối PostgreSQL trực tiếp (DATABASE_URL) bằng role
-- sở hữu bảng. Mọi bảng trong schema `public` đều bật Row Level Security và
-- KHÔNG có policy nào cho `anon` / `authenticated`; đồng thời thu hồi toàn bộ
-- quyền của các role công khai để người ngoài (dù có publishable/anon key)
-- không thể đọc/ghi qua Data API (/rest/v1/...).
--
-- An toàn trên PGlite/PostgreSQL thường (không có role anon/authenticated):
-- các lệnh liên quan role chỉ chạy khi role tồn tại.
-- ============================================================================

-- 1) Bật RLS cho toàn bộ bảng hiện có trong schema public
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;

-- 2) Thu hồi mọi quyền của anon / authenticated (role công khai của Supabase) và
--    đổi default privileges để bảng/sequence/function tạo sau này cũng không tự mở.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r.rolname);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r.rolname);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r.rolname);
    EXECUTE format('REVOKE ALL ON SCHEMA public FROM %I', r.rolname);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r.rolname);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r.rolname);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r.rolname);
  END LOOP;
END $$;

-- 3) Bảng `schema_migrations` (do runner tạo) cũng không được lộ qua Data API
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'schema_migrations') THEN
    EXECUTE 'ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
