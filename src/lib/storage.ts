import fs from 'node:fs/promises';
import path from 'node:path';
import { getFileRule } from './file-types';

export type StorageDriver = 'local' | 's3';

export function getStorageDriver(): StorageDriver {
  return process.env.STORAGE_DRIVER?.toLowerCase() === 's3' ? 's3' : 'local';
}

export function getLocalStorageDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.STORAGE_LOCAL_DIR || 'storage/uploads');
}

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/;

export function assertSafeStorageKey(key: string): string {
  if (!SAFE_KEY.test(key) || key.includes('..')) throw new Error('Storage key không hợp lệ.');
  return key;
}

export function localFilePath(key: string): string {
  const dir = getLocalStorageDir();
  const filePath = path.resolve(/*turbopackIgnore: true*/ dir, assertSafeStorageKey(key));
  if (!filePath.startsWith(dir + path.sep) && filePath !== dir) throw new Error('Đường dẫn storage không hợp lệ.');
  return filePath;
}

export function buildStorageKey(uploadId: string, mimeType: string): string {
  const rule = getFileRule(mimeType);
  if (!rule) throw new Error('MIME không được hỗ trợ.');
  return `${uploadId}.${rule.ext}`;
}

export async function writeLocalFile(key: string, bytes: Uint8Array): Promise<void> {
  const filePath = localFilePath(key);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, bytes);
}

export async function statLocalFile(key: string): Promise<{ size: number } | null> {
  try {
    const info = await fs.stat(localFilePath(key));
    return { size: info.size };
  } catch {
    return null;
  }
}

export async function readLocalFile(key: string, start?: number, end?: number): Promise<Uint8Array> {
  const filePath = localFilePath(key);
  const handle = await fs.open(filePath, 'r');
  try {
    const info = await handle.stat();
    const from = start ?? 0;
    const to = end ?? info.size - 1;
    const length = Math.max(0, to - from + 1);
    const buffer = Buffer.alloc(length);
    if (length > 0) await handle.read(buffer, 0, length, from);
    return buffer;
  } finally {
    await handle.close();
  }
}

export async function deleteLocalFile(key: string): Promise<void> {
  try {
    await fs.unlink(localFilePath(key));
  } catch {
    /* file có thể đã bị xoá */
  }
}

// ---------------------------------------------------------------------------
// S3-compatible (AWS S3, Cloudflare R2, MinIO…)
// ---------------------------------------------------------------------------
interface S3Config {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

function s3Config(publicEndpoint = false): S3Config {
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('STORAGE_DRIVER=s3 nhưng thiếu S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY.');
  }
  const endpoint = publicEndpoint
    ? process.env.S3_PUBLIC_ENDPOINT || process.env.S3_ENDPOINT || undefined
    : process.env.S3_ENDPOINT || undefined;
  return {
    endpoint,
    region: process.env.S3_REGION || 'us-east-1',
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? 'true') !== 'false',
  };
}

async function s3Client(publicEndpoint = false) {
  const { S3Client } = await import('@aws-sdk/client-s3');
  const cfg = s3Config(publicEndpoint);
  return new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: cfg.forcePathStyle,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
}

export async function createS3PresignedPut(params: {
  key: string;
  mimeType: string;
  sizeBytes: number;
  expiresIn: number;
}): Promise<string> {
  const { PutObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const cfg = s3Config(true);
  const client = await s3Client(true);
  const command = new PutObjectCommand({
    Bucket: cfg.bucket,
    Key: params.key,
    ContentType: params.mimeType,
    ContentLength: params.sizeBytes,
  });
  return getSignedUrl(client, command, { expiresIn: params.expiresIn });
}

export async function createS3PresignedGet(params: {
  key: string;
  fileName: string;
  mimeType: string;
  expiresIn?: number;
}): Promise<string> {
  const { GetObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const cfg = s3Config(true);
  const client = await s3Client(true);
  const rule = getFileRule(params.mimeType);
  const disposition = `${rule?.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(params.fileName)}`;
  const command = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: params.key,
    ResponseContentDisposition: disposition,
    ResponseContentType: params.mimeType,
  });
  return getSignedUrl(client, command, { expiresIn: params.expiresIn ?? 300 });
}

export async function s3HeadObject(key: string): Promise<{ contentLength: number; contentType: string | null } | null> {
  const { HeadObjectCommand } = await import('@aws-sdk/client-s3');
  const cfg = s3Config();
  const client = await s3Client();
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
    return { contentLength: Number(result.ContentLength ?? 0), contentType: result.ContentType ?? null };
  } catch {
    return null;
  }
}

export async function s3DeleteObject(key: string): Promise<void> {
  try {
    const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
    const cfg = s3Config();
    const client = await s3Client();
    await client.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
  } catch {
    /* bỏ qua lỗi dọn dẹp */
  }
}
