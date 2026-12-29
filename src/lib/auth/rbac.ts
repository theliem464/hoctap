import type { ContentStatus, Role, Visibility } from '../types';

export interface Viewer {
  id: string;
  role: Role;
}

export interface PostAccessShape {
  author_id: string;
  visibility: Visibility;
  group_id: string | null;
  status: ContentStatus;
}

export function isModerator(viewer: Pick<Viewer, 'role'> | null | undefined): boolean {
  return viewer?.role === 'moderator' || viewer?.role === 'admin';
}

export function isAdmin(viewer: Pick<Viewer, 'role'> | null | undefined): boolean {
  return viewer?.role === 'admin';
}

/**
 * Quyền xem một bài đăng.
 * - Khách: chỉ bài công khai đã published.
 * - Chủ bài: luôn xem được (kể cả pending/hidden/rejected/private).
 * - Mod/Admin: xem được mọi bài không riêng tư (kể cả pending, group) để kiểm duyệt.
 *   Bài riêng tư (private) chỉ chủ bài xem được.
 * - User khác: bài published + public, hoặc group nếu là thành viên nhóm.
 */
export function canViewPost(
  post: PostAccessShape,
  viewer: Viewer | null | undefined,
  isGroupMember: boolean,
): boolean {
  if (!viewer) return post.status === 'published' && post.visibility === 'public';
  if (post.author_id === viewer.id) return true;
  if (post.visibility === 'private') return false;
  if (isModerator(viewer)) return true;
  if (post.status !== 'published') return false;
  if (post.visibility === 'public') return true;
  if (post.visibility === 'group') return isGroupMember;
  return false;
}

export function canEditPost(post: { author_id: string }, viewer: Viewer | null | undefined): boolean {
  return !!viewer && post.author_id === viewer.id;
}

export function canPinSolution(
  post: { author_id: string },
  viewer: Viewer | null | undefined,
): boolean {
  if (!viewer) return false;
  return viewer.id === post.author_id || isModerator(viewer);
}

export function canEditSolution(solution: { author_id: string }, viewer: Viewer | null | undefined): boolean {
  return !!viewer && solution.author_id === viewer.id;
}

export function canDeleteContent(authorId: string, viewer: Viewer | null | undefined): boolean {
  if (!viewer) return false;
  return viewer.id === authorId || isModerator(viewer);
}

export function canModerate(viewer: Viewer | null | undefined): boolean {
  return isModerator(viewer);
}

export function canManageSubject(viewer: Viewer | null | undefined): boolean {
  return isAdmin(viewer);
}

export function canManageGroup(group: { owner_id: string }, viewer: Viewer | null | undefined): boolean {
  return !!viewer && group.owner_id === viewer.id;
}

export function canViewNotification(notification: { user_id: string }, viewer: Viewer): boolean {
  return notification.user_id === viewer.id;
}
