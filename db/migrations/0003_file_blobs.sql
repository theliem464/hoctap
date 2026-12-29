-- ============================================================================
-- Vở Học — Lưu tệp đính kèm trong PostgreSQL (STORAGE_DRIVER=db)
-- Dùng cho môi trường serverless (Vercel…) không có filesystem bền vững:
-- bytes của tệp được lưu trong bảng file_blobs, vẫn phục vụ qua /api/files/[id]
-- với kiểm tra quyền xem bài + hỗ trợ Range 206.
-- ============================================================================

CREATE TABLE file_blobs (
  storage_key text PRIMARY KEY,
  bytes       bytea NOT NULL,
  size_bytes  bigint NOT NULL CHECK (size_bytes >= 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Khoá truy cập công khai giống 0002_lockdown.sql (bảng mới không được tự mở qua Data API)
ALTER TABLE public.file_blobs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.file_blobs FROM %I', r.rolname);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vohoc_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.file_blobs TO vohoc_app';
  END IF;
END $$;
