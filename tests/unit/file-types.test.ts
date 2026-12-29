import { describe, expect, it } from 'vitest';
import {
  FILE_TYPE_RULES,
  acceptAttribute,
  allowedMimeTypes,
  fmtLimit,
  getFileRule,
  guessMimeType,
  matchesMagicBytes,
  sanitizeFileName,
} from '@/lib/file-types';
import { assertSafeStorageKey, buildStorageKey, localFilePath } from '@/lib/storage';

const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n...');
const JPG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF_BYTES = new TextEncoder().encode('GIF89a......');
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const ZIP_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

describe('file-types: allowlist MIME', () => {
  it('chỉ cho phép PDF, ảnh, DOCX, PPTX, TXT với giới hạn dung lượng rõ ràng', () => {
    expect(allowedMimeTypes()).toEqual([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      DOCX,
      PPTX,
      'text/plain',
    ]);
    const pdf = getFileRule('application/pdf');
    expect(pdf).toMatchObject({ kind: 'pdf', ext: 'pdf', inline: true, maxBytes: 25 * 1024 * 1024 });
    const png = getFileRule(' Image/PNG ');
    expect(png).toMatchObject({ kind: 'image', ext: 'png', inline: true, maxBytes: 8 * 1024 * 1024 });
    expect(getFileRule(DOCX)).toMatchObject({ kind: 'document', inline: false, maxBytes: 15 * 1024 * 1024 });
    expect(getFileRule('text/plain')).toMatchObject({ kind: 'document', ext: 'txt', inline: false });
  });

  it('từ chối định dạng không nằm trong allowlist', () => {
    for (const mime of ['text/html', 'application/javascript', 'image/svg+xml', 'application/x-msdownload', 'application/zip', '']) {
      expect(getFileRule(mime)).toBeNull();
    }
    expect(FILE_TYPE_RULES.every((r) => r.maxBytes > 0)).toBe(true);
  });

  it('đoán MIME từ phần mở rộng và tạo accept attribute', () => {
    expect(guessMimeType('de-thi.PDF')).toBe('application/pdf');
    expect(guessMimeType('anh.jpeg')).toBe('image/jpeg');
    expect(guessMimeType('anh.jpg')).toBe('image/jpeg');
    expect(guessMimeType('bai.docx')).toBe(DOCX);
    expect(guessMimeType('bai.pptx')).toBe(PPTX);
    expect(guessMimeType('ghi-chu.txt')).toBe('text/plain');
    expect(guessMimeType('virus.exe')).toBeNull();
    expect(guessMimeType('noext')).toBeNull();
    expect(acceptAttribute()).toBe('.pdf,.png,.jpg,.webp,.gif,.docx,.pptx,.txt');
    expect(fmtLimit(25 * 1024 * 1024)).toBe('25 MB');
    expect(fmtLimit(2048)).toBe('2 KB');
  });
});

describe('matchesMagicBytes: chặn file giả mạo Content-Type', () => {
  it('nhận đúng chữ ký của từng định dạng', () => {
    expect(matchesMagicBytes('application/pdf', PDF_BYTES)).toBe(true);
    expect(matchesMagicBytes('image/png', PNG_HEAD)).toBe(true);
    expect(matchesMagicBytes('image/jpeg', JPG_BYTES)).toBe(true);
    expect(matchesMagicBytes('image/gif', GIF_BYTES)).toBe(true);
    expect(matchesMagicBytes('image/webp', WEBP_BYTES)).toBe(true);
    expect(matchesMagicBytes(DOCX, ZIP_BYTES)).toBe(true);
    expect(matchesMagicBytes(PPTX, ZIP_BYTES)).toBe(true);
    expect(matchesMagicBytes('text/plain', new TextEncoder().encode('Đề bài tập giới hạn'))).toBe(true);
  });

  it('từ chối khi nội dung không khớp MIME khai báo', () => {
    expect(matchesMagicBytes('image/png', PDF_BYTES)).toBe(false);
    expect(matchesMagicBytes('application/pdf', PNG_HEAD)).toBe(false);
    expect(matchesMagicBytes('image/jpeg', PNG_HEAD)).toBe(false);
    expect(matchesMagicBytes('image/gif', new TextEncoder().encode('GIF00a......'))).toBe(false);
    expect(matchesMagicBytes('image/webp', new TextEncoder().encode('RIFF....WAVE'))).toBe(false);
    expect(matchesMagicBytes(DOCX, PDF_BYTES)).toBe(false);
    expect(matchesMagicBytes('application/pdf', new TextEncoder().encode('MZ fake exe'))).toBe(false);
    expect(matchesMagicBytes('image/png', new Uint8Array())).toBe(false);
  });

  it('text/plain từ chối byte NUL, UTF-8 không hợp lệ và nội dung rỗng', () => {
    expect(matchesMagicBytes('text/plain', new Uint8Array())).toBe(false);
    expect(matchesMagicBytes('text/plain', new Uint8Array([0x41, 0x00, 0x42]))).toBe(false);
    expect(matchesMagicBytes('text/plain', new Uint8Array([0xff, 0xfe, 0xfd]))).toBe(false);
  });

  it('MIME lạ luôn trả false', () => {
    expect(matchesMagicBytes('text/html', PDF_BYTES)).toBe(false);
    expect(matchesMagicBytes('image/svg+xml', new TextEncoder().encode('<svg></svg>'))).toBe(false);
  });
});

describe('sanitizeFileName & storage key', () => {
  it('loại bỏ đường dẫn, ký tự điều khiển và ký tự cấm', () => {
    expect(sanitizeFileName('C:\\Users\\me\\Đề thi.pdf')).toBe('Đề thi.pdf');
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('a<b>c:d"e|f?g*h\u0000.txt')).toBe('abcdefgh.txt');
    expect(sanitizeFileName('nhieu    khoang   trang.png')).toBe('nhieu khoang trang.png');
    expect(sanitizeFileName('   ')).toBe('file');
    expect(sanitizeFileName('')).toBe('file');
  });

  it('cắt tên quá dài nhưng giữ phần mở rộng', () => {
    const long = `${'a'.repeat(250)}.pdf`;
    const clean = sanitizeFileName(long);
    expect(clean.length).toBeLessThanOrEqual(180);
    expect(clean.endsWith('.pdf')).toBe(true);
    const longNoExt = 'b'.repeat(250);
    expect(sanitizeFileName(longNoExt)).toHaveLength(180);
  });

  it('assertSafeStorageKey chặn path traversal và ký tự lạ', () => {
    expect(assertSafeStorageKey('abc-123_upload.pdf')).toBe('abc-123_upload.pdf');
    for (const bad of ['../secret', 'a/b', 'a\\b', '..', '', '.hidden', 'key with space', 'k'.repeat(200)]) {
      expect(() => assertSafeStorageKey(bad)).toThrow();
    }
  });

  it('buildStorageKey dùng đuôi theo rule MIME', () => {
    expect(buildStorageKey('upload-1', 'image/png')).toBe('upload-1.png');
    expect(buildStorageKey('upload-2', 'image/jpeg')).toBe('upload-2.jpg');
    expect(() => buildStorageKey('upload-3', 'text/html')).toThrow();
  });

  it('localFilePath luôn nằm trong thư mục storage', () => {
    process.env.STORAGE_LOCAL_DIR = 'storage/unit-test-uploads';
    const filePath = localFilePath('abc.pdf');
    expect(filePath.startsWith(localFilePath('x').replace(/x$/, ''))).toBe(true);
    expect(() => localFilePath('../outside.pdf')).toThrow();
  });
});
