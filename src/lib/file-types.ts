import type { UploadKind } from './types';

export interface FileTypeRule {
  mimeType: string;
  ext: string;
  kind: UploadKind;
  maxBytes: number;
  inline: boolean;
}

const MB = 1024 * 1024;

export const FILE_TYPE_RULES: FileTypeRule[] = [
  { mimeType: 'application/pdf', ext: 'pdf', kind: 'pdf', maxBytes: 25 * MB, inline: true },
  { mimeType: 'image/png', ext: 'png', kind: 'image', maxBytes: 8 * MB, inline: true },
  { mimeType: 'image/jpeg', ext: 'jpg', kind: 'image', maxBytes: 8 * MB, inline: true },
  { mimeType: 'image/webp', ext: 'webp', kind: 'image', maxBytes: 8 * MB, inline: true },
  { mimeType: 'image/gif', ext: 'gif', kind: 'image', maxBytes: 8 * MB, inline: true },
  {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: 'docx',
    kind: 'document',
    maxBytes: 15 * MB,
    inline: false,
  },
  {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: 'pptx',
    kind: 'document',
    maxBytes: 15 * MB,
    inline: false,
  },
  { mimeType: 'text/plain', ext: 'txt', kind: 'document', maxBytes: 2 * MB, inline: false },
];

const RULE_BY_MIME = new Map(FILE_TYPE_RULES.map((rule) => [rule.mimeType, rule]));

export function getFileRule(mimeType: string): FileTypeRule | null {
  return RULE_BY_MIME.get(mimeType.trim().toLowerCase()) ?? null;
}

export function allowedMimeTypes(): string[] {
  return FILE_TYPE_RULES.map((rule) => rule.mimeType);
}

export function acceptAttribute(): string {
  return FILE_TYPE_RULES.map((rule) => `.${rule.ext}`).join(',');
}

/** Đoán MIME từ phần mở rộng (trình duyệt đôi khi để trống file.type). */
export function guessMimeType(fileName: string): string | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const rule = FILE_TYPE_RULES.find((r) => r.ext === ext || (r.ext === 'jpg' && ext === 'jpeg'));
  return rule?.mimeType ?? null;
}

export function fmtLimit(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/** Loại bỏ đường dẫn, ký tự điều khiển; giữ tên hiển thị thân thiện. */
export function sanitizeFileName(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? 'file';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'file';
  if (cleaned.length <= 180) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  if (dot > 0 && cleaned.length - dot <= 12) {
    return `${cleaned.slice(0, 180 - (cleaned.length - dot))}${cleaned.slice(dot)}`;
  }
  return cleaned.slice(0, 180);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.slice(start, end));
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((b, i) => bytes[offset + i] === b);
}

/** Kiểm tra magic bytes để chặn file giả mạo Content-Type. */
export function matchesMagicBytes(mimeType: string, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case 'application/pdf':
      return ascii(bytes, 0, 5) === '%PDF-';
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/gif': {
      const head = ascii(bytes, 0, 6);
      return head === 'GIF87a' || head === 'GIF89a';
    }
    case 'image/webp':
      return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case 'text/plain': {
      if (bytes.length === 0) return false;
      // Văn bản thuần: không có byte NUL, giải mã UTF-8 hợp lệ.
      const sample = bytes.length > 64 * 1024 ? bytes.slice(0, 64 * 1024) : bytes;
      if (sample.includes(0)) return false;
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(sample);
        return true;
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}
