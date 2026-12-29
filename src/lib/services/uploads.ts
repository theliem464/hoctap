import { randomUUID } from 'node:crypto';
import type { DbClient } from '../db/types';
import type { Attachment, SessionUser, UploadKind } from '../types';
import { err } from '../errors';
import { getFileRule, matchesMagicBytes, sanitizeFileName } from '../file-types';
import {
  buildStorageKey,
  createS3PresignedPut,
  getStorageDriver,
  s3HeadObject,
  statDbBlob,
  statLocalFile,
  writeDbBlob,
  writeLocalFile,
} from '../storage';
import { signUploadPayload, verifyUploadPayload } from '../upload-token';
import { canViewPost, isModerator } from '../auth/rbac';
import { formatBytes } from '../format';
import { iso, isoOrNull, num } from './shared';

const UPLOAD_TTL_SECONDS = 15 * 60;

interface AttachmentRow extends Record<string, unknown> {
  id: string;
  uploaderId?: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number | string;
  kind: UploadKind;
  status?: string;
  targetId?: string | null;
  createdAt?: string | Date;
}

function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: num(row.sizeBytes),
    kind: row.kind,
    url: `/api/files/${row.id}`,
  };
}

/** Lấy attachments đã gắn cho nhiều target (post / solution / comment). */
export async function fetchAttachments(
  db: DbClient,
  targetType: 'post' | 'solution' | 'comment',
  targetIds: string[],
): Promise<Map<string, Attachment[]>> {
  const result = new Map<string, Attachment[]>();
  if (targetIds.length === 0) return result;
  const column = targetType === 'post' ? 'post_id' : targetType === 'solution' ? 'solution_id' : 'comment_id';
  const rows = await db.query<AttachmentRow>(
    `SELECT id, ${column} AS "targetId", file_name AS "fileName", storage_key AS "storageKey",
            mime_type AS "mimeType", size_bytes AS "sizeBytes", kind, created_at AS "createdAt"
       FROM attachments
      WHERE ${column} = ANY($1::uuid[]) AND status = 'attached'
      ORDER BY created_at ASC`,
    [targetIds],
  );
  for (const row of rows) {
    const key = row.targetId;
    if (!key) continue;
    const list = result.get(key) ?? [];
    list.push(mapAttachment(row));
    result.set(key, list);
  }
  return result;
}

export interface PresignInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export async function presignUpload(db: DbClient, user: SessionUser, input: PresignInput) {
  const mimeType = input.mimeType.trim().toLowerCase();
  const rule = getFileRule(mimeType);
  if (!rule) {
    throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Định dạng tệp không được hỗ trợ. Chỉ nhận PDF, ảnh, DOCX, PPTX hoặc TXT.');
  }
  if (input.sizeBytes > rule.maxBytes) {
    throw err.tooLarge('FILE_TOO_LARGE', `Tệp vượt quá giới hạn ${formatBytes(rule.maxBytes)} cho định dạng này.`);
  }
  if (input.sizeBytes <= 0) throw err.validation([{ path: 'sizeBytes', message: 'Tệp rỗng không hợp lệ.' }]);

  const id = randomUUID();
  const fileName = sanitizeFileName(input.fileName);
  const storageKey = buildStorageKey(id, mimeType);
  const expiresAt = new Date(Date.now() + UPLOAD_TTL_SECONDS * 1000);
  const expiresEpoch = Math.floor(expiresAt.getTime() / 1000);

  await db.query(
    `INSERT INTO attachments (id, uploader_id, file_name, storage_key, mime_type, size_bytes, kind, status, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
    [id, user.id, fileName, storageKey, mimeType, input.sizeBytes, rule.kind, expiresAt.toISOString()],
  );

  let uploadUrl: string;
  const driver = getStorageDriver();
  if (driver === 's3') {
    uploadUrl = await createS3PresignedPut({ key: storageKey, mimeType, sizeBytes: input.sizeBytes, expiresIn: UPLOAD_TTL_SECONDS });
  } else {
    const token = signUploadPayload({ uploadId: id, userId: user.id, mimeType, sizeBytes: input.sizeBytes, expires: expiresEpoch });
    // local: ghi ra đĩa; db: ghi vào PostgreSQL (serverless/Vercel) — cùng cơ chế HMAC token.
    uploadUrl = `/api/uploads/${driver === 'db' ? 'db' : 'local'}/${id}?expires=${expiresEpoch}&token=${token}`;
  }

  return {
    uploadId: id,
    uploadUrl,
    method: 'PUT' as const,
    headers: { 'Content-Type': mimeType },
    fileName,
    expiresAt: expiresAt.toISOString(),
    maxSizeBytes: rule.maxBytes,
  };
}

export interface InlineUploadParams {
  uploadId: string;
  token: string;
  expires: number;
  contentType: string | null;
  bytes: Uint8Array;
  nowSeconds?: number;
}

/**
 * Xử lý PUT file cho các driver "inline" (local / db): URL đã được ký HMAC, server nhận bytes,
 * kiểm tra token + hạn + Content-Type + kích thước + magic bytes rồi mới ghi vào kho lưu trữ.
 */
async function handleInlineUpload(
  db: DbClient,
  driver: 'local' | 'db',
  params: InlineUploadParams,
): Promise<{ ok: true; uploadId: string }> {
  if (getStorageDriver() !== driver) throw err.notFound();
  const rows = await db.query<AttachmentRow>(
    `SELECT id, uploader_id AS "uploaderId", file_name AS "fileName", storage_key AS "storageKey",
            mime_type AS "mimeType", size_bytes AS "sizeBytes", kind, status, expires_at AS "expiresAt"
       FROM attachments WHERE id = $1`,
    [params.uploadId],
  );
  const row = rows[0];
  if (!row || !row.uploaderId) throw err.notFound('Không tìm thấy phiên upload.');
  if (row.status !== 'pending') throw err.conflict('UPLOAD_NOT_READY', 'Phiên upload đã được sử dụng hoặc không còn hợp lệ.');

  const expires = Number.isFinite(params.expires) ? params.expires : -1;
  const verdict = verifyUploadPayload(
    { uploadId: row.id, userId: row.uploaderId, mimeType: row.mimeType, sizeBytes: num(row.sizeBytes), expires },
    params.token,
    params.nowSeconds ?? Math.floor(Date.now() / 1000),
  );
  if (!verdict.ok) {
    if (verdict.reason === 'expired') throw err.gone('UPLOAD_EXPIRED', 'Phiên upload đã hết hạn. Vui lòng chọn lại tệp.');
    throw err.forbidden('Chữ ký upload không hợp lệ.');
  }

  const rule = getFileRule(row.mimeType);
  if (!rule) throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Định dạng tệp không được hỗ trợ.');
  const headerMime = (params.contentType ?? '').split(';')[0]!.trim().toLowerCase();
  if (headerMime && headerMime !== row.mimeType) {
    throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Content-Type không khớp với khai báo ban đầu.');
  }
  if (params.bytes.length > rule.maxBytes) throw err.tooLarge('FILE_TOO_LARGE', 'Tệp vượt quá dung lượng cho phép.');
  if (params.bytes.length !== num(row.sizeBytes)) {
    throw err.badRequest('Kích thước tệp không khớp với thông tin đã khai báo.');
  }
  if (!matchesMagicBytes(row.mimeType, params.bytes)) {
    throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Nội dung tệp không khớp với định dạng đã khai báo.');
  }

  if (driver === 'db') await writeDbBlob(db, row.storageKey, params.bytes);
  else await writeLocalFile(row.storageKey, params.bytes);
  await db.query(`UPDATE attachments SET status = 'ready', expires_at = NULL WHERE id = $1 AND status = 'pending'`, [row.id]);
  return { ok: true, uploadId: row.id };
}

/** PUT file cho driver local (filesystem). */
export async function handleLocalUpload(db: DbClient, params: InlineUploadParams): Promise<{ ok: true; uploadId: string }> {
  return handleInlineUpload(db, 'local', params);
}

/** PUT file cho driver db (lưu bytes trong bảng file_blobs — dùng cho Vercel/serverless). */
export async function handleDbUpload(db: DbClient, params: InlineUploadParams): Promise<{ ok: true; uploadId: string }> {
  return handleInlineUpload(db, 'db', params);
}

/** Xác nhận upload sau khi client PUT thành công (local hoặc S3) và trả metadata attachment. */
export async function finalizeUpload(db: DbClient, uploadId: string, user: SessionUser) {
  const rows = await db.query<AttachmentRow & { expiresAt?: string | Date | null }>(
    `SELECT id, uploader_id AS "uploaderId", file_name AS "fileName", storage_key AS "storageKey",
            mime_type AS "mimeType", size_bytes AS "sizeBytes", kind, status, expires_at AS "expiresAt"
       FROM attachments WHERE id = $1`,
    [uploadId],
  );
  const row = rows[0];
  if (!row || row.uploaderId !== user.id) throw err.notFound('Không tìm thấy phiên upload.');
  if (row.status === 'ready') return { attachment: mapAttachment(row) };
  if (row.status !== 'pending') throw err.conflict('UPLOAD_NOT_READY', 'Phiên upload không còn ở trạng thái chờ.');

  const expiresAt = row.expiresAt ? new Date(isoOrNull(row.expiresAt) ?? 0).getTime() : 0;
  if (expiresAt && expiresAt < Date.now()) throw err.gone('UPLOAD_EXPIRED', 'Phiên upload đã hết hạn. Vui lòng chọn lại tệp.');

  const rule = getFileRule(row.mimeType);
  if (!rule) throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Định dạng tệp không được hỗ trợ.');

  const driver = getStorageDriver();
  if (driver === 's3') {
    const head = await s3HeadObject(row.storageKey);
    if (!head) throw err.conflict('UPLOAD_NOT_READY', 'Chưa nhận được tệp trên storage. Vui lòng thử tải lên lại.');
    if (head.contentLength !== num(row.sizeBytes) || head.contentLength > rule.maxBytes) {
      throw err.badRequest('Kích thước tệp trên storage không khớp với khai báo.');
    }
    const headMime = (head.contentType ?? '').split(';')[0]!.trim().toLowerCase();
    if (headMime && headMime !== row.mimeType) {
      throw err.unsupported('UNSUPPORTED_MEDIA_TYPE', 'Content-Type trên storage không khớp với khai báo.');
    }
  } else if (driver === 'db') {
    const stat = await statDbBlob(db, row.storageKey);
    if (!stat) throw err.conflict('UPLOAD_NOT_READY', 'Chưa nhận được tệp. Vui lòng thử tải lên lại.');
    if (stat.size !== num(row.sizeBytes)) throw err.badRequest('Kích thước tệp không khớp với khai báo.');
  } else {
    const stat = await statLocalFile(row.storageKey);
    if (!stat) throw err.conflict('UPLOAD_NOT_READY', 'Chưa nhận được tệp. Vui lòng thử tải lên lại.');
    if (stat.size !== num(row.sizeBytes)) throw err.badRequest('Kích thước tệp không khớp với khai báo.');
  }

  await db.query(`UPDATE attachments SET status = 'ready', expires_at = NULL WHERE id = $1 AND status = 'pending'`, [row.id]);
  return { attachment: mapAttachment(row) };
}

/** Gắn các upload vừa finalize vào nội dung mới tạo. Chạy trong transaction. */
export async function attachUploads(
  tx: DbClient,
  params: {
    ids: string[];
    userId: string;
    targetType: 'post' | 'solution' | 'comment';
    targetId: string;
    max: number;
  },
): Promise<void> {
  const ids = [...new Set(params.ids)];
  if (ids.length === 0) return;
  if (ids.length > params.max) {
    throw err.validation([{ path: 'attachmentIds', message: `Tối đa ${params.max} tệp đính kèm.` }]);
  }
  const rows = await tx.query<{ id: string }>(
    `SELECT id FROM attachments
      WHERE id = ANY($1::uuid[]) AND uploader_id = $2 AND status = 'ready'
        AND post_id IS NULL AND solution_id IS NULL AND comment_id IS NULL`,
    [ids, params.userId],
  );
  if (rows.length !== ids.length) {
    throw err.validation([
      { path: 'attachmentIds', message: 'Một hoặc nhiều tệp đính kèm không hợp lệ, chưa tải lên xong hoặc đã được sử dụng.' },
    ]);
  }
  const column = params.targetType === 'post' ? 'post_id' : params.targetType === 'solution' ? 'solution_id' : 'comment_id';
  for (const id of ids) {
    await tx.query(`UPDATE attachments SET status = 'attached', ${column} = $2 WHERE id = $1 AND status = 'ready'`, [
      id,
      params.targetId,
    ]);
  }
}

/**
 * Đồng bộ danh sách attachment khi PATCH: giữ file cũ còn trong danh sách, gắn file mới,
 * đánh dấu orphan file bị bỏ.
 */
export async function syncAttachments(
  tx: DbClient,
  params: {
    targetType: 'post' | 'solution' | 'comment';
    targetId: string;
    userId: string;
    finalIds: string[];
    max: number;
  },
): Promise<void> {
  const finalIds = [...new Set(params.finalIds)];
  if (finalIds.length > params.max) {
    throw err.validation([{ path: 'attachmentIds', message: `Tối đa ${params.max} tệp đính kèm.` }]);
  }
  const column = params.targetType === 'post' ? 'post_id' : params.targetType === 'solution' ? 'solution_id' : 'comment_id';
  const existing = await tx.query<{ id: string }>(
    `SELECT id FROM attachments WHERE ${column} = $1 AND status = 'attached'`,
    [params.targetId],
  );
  const existingIds = new Set(existing.map((r) => r.id));
  const finalSet = new Set(finalIds);

  for (const id of existingIds) {
    if (!finalSet.has(id)) {
      await tx.query(`UPDATE attachments SET status = 'orphan', ${column} = NULL WHERE id = $1`, [id]);
    }
  }
  const toAttach = finalIds.filter((id) => !existingIds.has(id));
  if (toAttach.length > 0) {
    await attachUploads(tx, {
      ids: toAttach,
      userId: params.userId,
      targetType: params.targetType,
      targetId: params.targetId,
      max: params.max,
    });
  }
}

export interface FileAccess {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  inline: boolean;
  kind: UploadKind;
}

/** Kiểm tra quyền xem file và trả metadata để stream/redirect. */
export async function getFileForViewer(
  db: DbClient,
  attachmentId: string,
  viewer: SessionUser | null,
): Promise<FileAccess | null> {
  const rows = await db.query<
    Record<string, unknown> & {
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number | string;
      storageKey: string;
      attachedPostId: string | null;
      solutionId: string | null;
      solutionStatus: string | null;
      solutionAuthorId: string | null;
      commentId: string | null;
      commentStatus: string | null;
      commentAuthorId: string | null;
      commentDeleted: boolean | null;
      postId: string;
      postAuthorId: string;
      postVisibility: 'public' | 'group' | 'private';
      postStatus: 'pending' | 'published' | 'hidden' | 'rejected';
      postGroupId: string | null;
    }
  >(
    `SELECT a.id, a.file_name AS "fileName", a.mime_type AS "mimeType", a.size_bytes AS "sizeBytes",
            a.storage_key AS "storageKey", a.post_id AS "attachedPostId", a.solution_id AS "solutionId",
            a.comment_id AS "commentId", s.status AS "solutionStatus", s.author_id AS "solutionAuthorId",
            cm.status AS "commentStatus", cm.author_id AS "commentAuthorId", cm.is_deleted AS "commentDeleted",
            p.id AS "postId", p.author_id AS "postAuthorId", p.visibility AS "postVisibility",
            p.status AS "postStatus", p.group_id AS "postGroupId"
       FROM attachments a
       LEFT JOIN solutions s ON s.id = a.solution_id
       LEFT JOIN comments cm ON cm.id = a.comment_id
       JOIN posts p ON p.id = COALESCE(a.post_id, s.post_id, cm.post_id)
      WHERE a.id = $1 AND a.status = 'attached'`,
    [attachmentId],
  );
  const row = rows[0];
  if (!row) return null;

  let isMember = false;
  if (viewer && row.postGroupId) {
    const memberRows = await db.query(
      'SELECT 1 AS ok FROM group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1',
      [row.postGroupId, viewer.id],
    );
    isMember = memberRows.length > 0;
  }
  const postVisible = canViewPost(
    { author_id: row.postAuthorId, visibility: row.postVisibility, group_id: row.postGroupId, status: row.postStatus },
    viewer,
    isMember,
  );
  if (!postVisible) return null;

  // File thuộc lời giải/bình luận đã bị ẩn/xóa: chỉ moderator hoặc chính tác giả xem được.
  if (row.solutionId && row.solutionStatus !== 'published') {
    if (!viewer || (viewer.id !== row.solutionAuthorId && !isModerator(viewer))) return null;
  }
  if (row.commentId && (row.commentStatus !== 'published' || row.commentDeleted)) {
    if (!viewer || (viewer.id !== row.commentAuthorId && !isModerator(viewer))) return null;
  }

  const rule = getFileRule(row.mimeType);
  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: num(row.sizeBytes),
    storageKey: row.storageKey,
    inline: rule?.inline ?? false,
    kind: (rule?.kind ?? 'document') as UploadKind,
  };
}

export async function cleanupExpiredUploads(db: DbClient): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `UPDATE attachments SET status = 'orphan'
      WHERE status IN ('pending', 'ready') AND expires_at IS NOT NULL AND expires_at < now()
      RETURNING id`,
  );
  return rows.length;
}
