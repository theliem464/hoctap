import { describe, expect, it } from 'vitest';
import {
  canDeleteContent,
  canEditPost,
  canEditSolution,
  canManageGroup,
  canManageSubject,
  canModerate,
  canPinSolution,
  canViewNotification,
  canViewPost,
  isAdmin,
  isModerator,
  type PostAccessShape,
  type Viewer,
} from '@/lib/auth/rbac';

const author: Viewer = { id: 'author', role: 'user' };
const other: Viewer = { id: 'other', role: 'user' };
const moderator: Viewer = { id: 'mod', role: 'moderator' };
const admin: Viewer = { id: 'admin', role: 'admin' };

function post(overrides: Partial<PostAccessShape> = {}): PostAccessShape {
  return {
    author_id: 'author',
    visibility: 'public',
    group_id: null,
    status: 'published',
    ...overrides,
  };
}

describe('canViewPost — ma trận trạng thái × quyền riêng tư × vai trò', () => {
  it('bài công khai đã published: mọi người xem được', () => {
    const p = post();
    expect(canViewPost(p, null, false)).toBe(true);
    expect(canViewPost(p, undefined, false)).toBe(true);
    expect(canViewPost(p, other, false)).toBe(true);
    expect(canViewPost(p, author, false)).toBe(true);
    expect(canViewPost(p, moderator, false)).toBe(true);
    expect(canViewPost(p, admin, false)).toBe(true);
  });

  it('bài công khai pending/hidden/rejected: chỉ tác giả và mod/admin thấy', () => {
    for (const status of ['pending', 'hidden', 'rejected'] as const) {
      const p = post({ status });
      expect(canViewPost(p, null, false)).toBe(false);
      expect(canViewPost(p, other, false)).toBe(false);
      expect(canViewPost(p, author, false)).toBe(true);
      expect(canViewPost(p, moderator, false)).toBe(true);
      expect(canViewPost(p, admin, false)).toBe(true);
    }
  });

  it('bài riêng tư (private): chỉ tác giả xem được — kể cả moderator/admin cũng không', () => {
    for (const status of ['published', 'pending', 'hidden', 'rejected'] as const) {
      const p = post({ visibility: 'private', status });
      expect(canViewPost(p, author, false)).toBe(true);
      expect(canViewPost(p, null, false)).toBe(false);
      expect(canViewPost(p, other, false)).toBe(false);
      expect(canViewPost(p, moderator, false)).toBe(false);
      expect(canViewPost(p, admin, false)).toBe(false);
      // Kể cả khi cờ isGroupMember bị truyền nhầm là true cũng không được xem.
      expect(canViewPost(p, moderator, true)).toBe(false);
    }
  });

  it('bài nhóm (group) đã published: thành viên nhóm xem được, người ngoài thì không', () => {
    const p = post({ visibility: 'group', group_id: 'g1' });
    expect(canViewPost(p, null, true)).toBe(false); // khách không có khái niệm thành viên
    expect(canViewPost(p, other, false)).toBe(false);
    expect(canViewPost(p, other, true)).toBe(true);
    expect(canViewPost(p, author, false)).toBe(true);
    expect(canViewPost(p, moderator, false)).toBe(true);
    expect(canViewPost(p, admin, false)).toBe(true);
  });

  it('bài nhóm chưa published: thành viên thường không thấy, mod/admin vẫn thấy để kiểm duyệt', () => {
    const p = post({ visibility: 'group', group_id: 'g1', status: 'pending' });
    expect(canViewPost(p, other, true)).toBe(false);
    expect(canViewPost(p, author, true)).toBe(true);
    expect(canViewPost(p, moderator, false)).toBe(true);
  });
});

describe('các hàm phân quyền thao tác', () => {
  it('isModerator / isAdmin', () => {
    expect(isModerator(null)).toBe(false);
    expect(isModerator(other)).toBe(false);
    expect(isModerator(moderator)).toBe(true);
    expect(isModerator(admin)).toBe(true);
    expect(isAdmin(moderator)).toBe(false);
    expect(isAdmin(admin)).toBe(true);
  });

  it('canEditPost / canEditSolution: chỉ tác giả (mod không sửa hộ nội dung)', () => {
    expect(canEditPost({ author_id: 'author' }, author)).toBe(true);
    expect(canEditPost({ author_id: 'author' }, moderator)).toBe(false);
    expect(canEditPost({ author_id: 'author' }, admin)).toBe(false);
    expect(canEditPost({ author_id: 'author' }, null)).toBe(false);
    expect(canEditSolution({ author_id: 'author' }, author)).toBe(true);
    expect(canEditSolution({ author_id: 'author' }, other)).toBe(false);
    expect(canEditSolution({ author_id: 'author' }, moderator)).toBe(false);
  });

  it('canPinSolution: chủ bài hoặc moderator/admin', () => {
    expect(canPinSolution({ author_id: 'author' }, author)).toBe(true);
    expect(canPinSolution({ author_id: 'author' }, moderator)).toBe(true);
    expect(canPinSolution({ author_id: 'author' }, admin)).toBe(true);
    expect(canPinSolution({ author_id: 'author' }, other)).toBe(false);
    expect(canPinSolution({ author_id: 'author' }, null)).toBe(false);
  });

  it('canDeleteContent: tác giả hoặc moderator/admin', () => {
    expect(canDeleteContent('author', author)).toBe(true);
    expect(canDeleteContent('author', moderator)).toBe(true);
    expect(canDeleteContent('author', admin)).toBe(true);
    expect(canDeleteContent('author', other)).toBe(false);
    expect(canDeleteContent('author', null)).toBe(false);
  });

  it('canModerate / canManageSubject / canManageGroup / canViewNotification', () => {
    expect(canModerate(moderator)).toBe(true);
    expect(canModerate(admin)).toBe(true);
    expect(canModerate(other)).toBe(false);
    expect(canManageSubject(admin)).toBe(true);
    expect(canManageSubject(moderator)).toBe(false);
    expect(canManageGroup({ owner_id: 'author' }, author)).toBe(true);
    expect(canManageGroup({ owner_id: 'author' }, moderator)).toBe(false);
    expect(canManageGroup({ owner_id: 'author' }, null)).toBe(false);
    expect(canViewNotification({ user_id: 'author' }, author)).toBe(true);
    expect(canViewNotification({ user_id: 'author' }, other)).toBe(false);
  });
});
