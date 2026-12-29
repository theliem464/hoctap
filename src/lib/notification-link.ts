import type { NotificationItem } from './types';

/** Đường dẫn đích cho một thông báo (bài đăng + neo tới lời giải/bình luận). */
export function notificationHref(item: Pick<NotificationItem, 'postId' | 'solutionId' | 'commentId'>): string {
  if (!item.postId) return '/notifications';
  if (item.solutionId) return `/posts/${item.postId}#solution-${item.solutionId}`;
  if (item.commentId) return `/posts/${item.postId}#comment-${item.commentId}`;
  return `/posts/${item.postId}`;
}
