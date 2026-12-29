export interface DemoAccount {
  email: string;
  password: string;
  role: 'user' | 'moderator' | 'admin';
  name: string;
  label: string;
}

/** Tài khoản demo chỉ được seed trên PGlite local. Không dùng cho production. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: 'an@vohoc.vn', password: 'User@12345', role: 'user', name: 'Nguyễn Văn An', label: 'Học viên' },
  { email: 'mod@vohoc.vn', password: 'Mod@12345', role: 'moderator', name: 'Minh Anh', label: 'Moderator' },
  { email: 'admin@vohoc.vn', password: 'Admin@12345', role: 'admin', name: 'Quản trị viên', label: 'Admin' },
  { email: 'duc@vohoc.vn', password: 'User@12345', role: 'user', name: 'Lê Minh Đức', label: 'Học viên mới' },
];
