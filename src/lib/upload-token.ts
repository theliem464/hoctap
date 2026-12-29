import { createHmac, timingSafeEqual } from 'node:crypto';

export interface UploadSignaturePayload {
  uploadId: string;
  userId: string;
  mimeType: string;
  sizeBytes: number;
  expires: number; // epoch seconds
}

function signingSecret(): string {
  const secret = process.env.UPLOAD_SIGNING_SECRET || process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Thiếu UPLOAD_SIGNING_SECRET hoặc AUTH_SECRET cho upload URL.');
  }
  return 'vohoc-local-dev-only-secret';
}

export function signUploadPayload(payload: UploadSignaturePayload, secret = signingSecret()): string {
  const data = `${payload.uploadId}.${payload.userId}.${payload.mimeType}.${payload.sizeBytes}.${payload.expires}`;
  return createHmac('sha256', secret).update(data).digest('hex');
}

export function verifyUploadPayload(
  payload: UploadSignaturePayload,
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { ok: true } | { ok: false; reason: 'expired' | 'invalid' } {
  if (!Number.isFinite(payload.expires) || payload.expires < nowSeconds) return { ok: false, reason: 'expired' };
  if (!/^[0-9a-f]{64}$/i.test(token)) return { ok: false, reason: 'invalid' };
  const expected = Buffer.from(signUploadPayload(payload), 'hex');
  const actual = Buffer.from(token, 'hex');
  if (expected.length !== actual.length) return { ok: false, reason: 'invalid' };
  return timingSafeEqual(expected, actual) ? { ok: true } : { ok: false, reason: 'invalid' };
}
