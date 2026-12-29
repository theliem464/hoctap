import type { NextRequest } from 'next/server';
import { errorResponse, jsonOk } from '@/lib/auth/api';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { handleDbUpload } from '@/lib/services/uploads';
import { uuidSchema } from '@/lib/validation';

export const runtime = 'nodejs';

/**
 * PUT /api/uploads/db/[id]?token=...&expires=...
 * URL được ký HMAC bởi /api/uploads/presign khi STORAGE_DRIVER=db (serverless/Vercel).
 * Bytes được kiểm tra như driver local rồi lưu vào bảng file_blobs trong PostgreSQL.
 */
export async function PUT(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    if (!uuidSchema.safeParse(id).success) throw err.notFound('Không tìm thấy phiên upload.');
    const sp = request.nextUrl.searchParams;
    const token = sp.get('token') ?? '';
    const expires = Number(sp.get('expires') ?? 'NaN');
    if (!token || !Number.isFinite(expires)) throw err.forbidden('URL upload không hợp lệ.');

    const declaredLength = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > 26 * 1024 * 1024) {
      throw err.tooLarge('FILE_TOO_LARGE', 'Tệp vượt quá dung lượng cho phép.');
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    const db = await getDb();
    const result = await handleDbUpload(db, {
      uploadId: id,
      token,
      expires,
      contentType: request.headers.get('content-type'),
      bytes,
    });
    return jsonOk(result);
  } catch (error) {
    return errorResponse(error);
  }
}
