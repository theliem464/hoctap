import { beforeAll, describe, expect, it } from 'vitest';
import { signUploadPayload, verifyUploadPayload, type UploadSignaturePayload } from '@/lib/upload-token';

const SECRET = 'test-upload-signing-secret-0123456789abcdef';

const base: UploadSignaturePayload = {
  uploadId: '8f1c2f7e-5a9b-4c3d-9e11-2b3c4d5e6f70',
  userId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  mimeType: 'image/png',
  sizeBytes: 1234,
  expires: 2_000_000_000,
};

beforeAll(() => {
  process.env.UPLOAD_SIGNING_SECRET = SECRET;
});

describe('upload-token (HMAC-SHA256)', () => {
  it('ký và xác minh thành công payload hợp lệ', () => {
    const token = signUploadPayload(base);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyUploadPayload(base, token, 1_999_999_000)).toEqual({ ok: true });
  });

  it('chữ ký ổn định với cùng payload và secret', () => {
    expect(signUploadPayload(base)).toBe(signUploadPayload({ ...base }));
    expect(signUploadPayload(base, 'another-secret-0123456789')).not.toBe(signUploadPayload(base));
  });

  it('từ chối khi URL đã hết hạn (expires < now)', () => {
    const token = signUploadPayload(base);
    expect(verifyUploadPayload(base, token, base.expires + 1)).toEqual({ ok: false, reason: 'expired' });
    // Đúng thời điểm hết hạn vẫn còn hiệu lực (chỉ hết khi expires < now).
    expect(verifyUploadPayload(base, token, base.expires)).toEqual({ ok: true });
  });

  it('từ chối khi bất kỳ trường payload nào bị sửa (đổi size, mime, user, uploadId, expires)', () => {
    const token = signUploadPayload(base);
    const tampered: UploadSignaturePayload[] = [
      { ...base, sizeBytes: base.sizeBytes + 1 },
      { ...base, mimeType: 'application/pdf' },
      { ...base, userId: '00000000-0000-4000-8000-000000000000' },
      { ...base, uploadId: '00000000-0000-4000-8000-000000000000' },
      { ...base, expires: base.expires + 60 },
    ];
    for (const payload of tampered) {
      expect(verifyUploadPayload(payload, token, 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
    }
  });

  it('từ chối token sai định dạng hoặc bị đổi ký tự', () => {
    const token = signUploadPayload(base);
    expect(verifyUploadPayload(base, '', 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
    expect(verifyUploadPayload(base, 'not-a-hex-token', 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
    expect(verifyUploadPayload(base, 'a'.repeat(64), 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
    const flipped = (token[0] === '0' ? '1' : '0') + token.slice(1);
    expect(verifyUploadPayload(base, flipped, 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('token ký bằng secret khác bị từ chối', () => {
    const token = signUploadPayload(base, 'other-secret-0123456789abcdef');
    expect(verifyUploadPayload(base, token, 1_999_999_000)).toEqual({ ok: false, reason: 'invalid' });
  });
});
