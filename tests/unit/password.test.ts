import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

describe('password hashing (scrypt)', () => {
  it('băm mật khẩu theo định dạng scrypt$salt$hash và không lưu plaintext', async () => {
    const hash = await hashPassword('User@12345');
    const parts = hash.split('$');
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe('scrypt');
    expect(parts[1]).toMatch(/^[0-9a-f]{32}$/);
    expect(parts[2]).toMatch(/^[0-9a-f]{128}$/);
    expect(hash).not.toContain('User@12345');
  });

  it('xác minh đúng mật khẩu và từ chối mật khẩu sai', async () => {
    const hash = await hashPassword('User@12345');
    expect(await verifyPassword('User@12345', hash)).toBe(true);
    expect(await verifyPassword('user@12345', hash)).toBe(false);
    expect(await verifyPassword('User@123456', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('mỗi lần băm dùng salt ngẫu nhiên khác nhau', async () => {
    const a = await hashPassword('SamePass1');
    const b = await hashPassword('SamePass1');
    expect(a).not.toBe(b);
    expect(await verifyPassword('SamePass1', a)).toBe(true);
    expect(await verifyPassword('SamePass1', b)).toBe(true);
  });

  it('chuẩn hóa Unicode (NFKC) khi băm và xác minh', async () => {
    const composed = 'MậtKhẩu1';
    const decomposed = composed.normalize('NFD');
    expect(decomposed).not.toBe(composed);
    const hash = await hashPassword(composed);
    expect(await verifyPassword(decomposed, hash)).toBe(true);
  });

  it('từ chối chuỗi hash hỏng thay vì ném lỗi', async () => {
    expect(await verifyPassword('User@12345', '')).toBe(false);
    expect(await verifyPassword('User@12345', 'plaintext')).toBe(false);
    expect(await verifyPassword('User@12345', 'bcrypt$abc$def')).toBe(false);
    expect(await verifyPassword('User@12345', 'scrypt$$')).toBe(false);
    expect(await verifyPassword('User@12345', 'scrypt$zz$not-hex')).toBe(false);
  });

  it('chặn mật khẩu quá ngắn hoặc quá dài khi băm', async () => {
    await expect(hashPassword('short')).rejects.toThrow();
    await expect(hashPassword('a'.repeat(129))).rejects.toThrow();
  });
});
