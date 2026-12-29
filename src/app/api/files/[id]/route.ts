import { NextResponse, type NextRequest } from 'next/server';
import { withOptionalAuth } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { getFileForViewer } from '@/lib/services/uploads';
import {
  createS3PresignedGet,
  getStorageDriver,
  readDbBlob,
  readLocalFile,
  statDbBlob,
  statLocalFile,
} from '@/lib/storage';

export const runtime = 'nodejs';

function asciiFallback(name: string): string {
  return name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'file';
}

function contentDisposition(inline: boolean, fileName: string): string {
  return `${inline ? 'inline' : 'attachment'}; filename="${asciiFallback(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const GET = withOptionalAuth<{ id: string }>(async (request: NextRequest, { user, params }) => {
  const db = await getDb();
  const file = await getFileForViewer(db, params.id, user);
  if (!file) throw err.notFound('Không tìm thấy tệp hoặc bạn không có quyền xem.');

  if (getStorageDriver() === 's3') {
    const url = await createS3PresignedGet({
      key: file.storageKey,
      fileName: file.fileName,
      mimeType: file.mimeType,
      expiresIn: 300,
    });
    return NextResponse.redirect(url, 302);
  }

  // local: đọc từ đĩa; db: đọc từ bảng file_blobs (Vercel/serverless không có đĩa bền vững).
  const driver = getStorageDriver();
  const readRange = (start: number, end: number): Promise<Uint8Array> =>
    driver === 'db' ? readDbBlob(db, file.storageKey, start, end) : readLocalFile(file.storageKey, start, end);
  const stat = driver === 'db' ? await statDbBlob(db, file.storageKey) : await statLocalFile(file.storageKey);
  if (!stat) throw err.notFound('Tệp không còn tồn tại trên máy chủ.');
  const size = stat.size;
  const baseHeaders: Record<string, string> = {
    'Content-Type': file.mimeType,
    'Content-Disposition': contentDisposition(file.inline, file.fileName),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=600',
    'X-Content-Type-Options': 'nosniff',
  };

  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) {
    const bytes = await readRange(0, size - 1);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: { ...baseHeaders, 'Content-Length': String(size) },
    });
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  let start: number;
  let end: number;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const bytes = await readRange(start, end);
  return new NextResponse(Buffer.from(bytes), {
    status: 206,
    headers: {
      ...baseHeaders,
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`,
    },
  });
});
