import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback) as (password: string, salt: string, keylen: number) => Promise<Buffer>;

const KEY_LENGTH = 64;
const SALT_BYTES = 16;

/**
 * Băm mật khẩu bằng scrypt (Node built-in, không cần native module).
 * Định dạng lưu: scrypt$<salt hex>$<derived key hex>
 */
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 8) throw new Error('Mật khẩu phải có ít nhất 8 ký tự.');
  if (password.length > 128) throw new Error('Mật khẩu quá dài.');
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derived = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  // Bắt buộc đúng định dạng hex và độ dài khóa: tránh trường hợp hex rỗng/cụt làm Buffer rỗng và luôn khớp.
  if (!salt || !expectedHex || expectedHex.length !== KEY_LENGTH * 2 || !/^[0-9a-f]+$/i.test(expectedHex)) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    if (expected.length !== KEY_LENGTH) return false;
    const actual = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
