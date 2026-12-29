import { randomUUID } from 'node:crypto';
import type { DbClient } from '../db/types';
import type { NotificationType, Role } from '../types';

export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

export function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return iso(value);
}

export function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parseMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function asRole(value: unknown): Role {
  return value === 'admin' || value === 'moderator' ? value : 'user';
}

export function placeholders(count: number, offset = 1): string {
  return Array.from({ length: count }, (_, i) => `$${offset + i}`).join(', ');
}

export async function createNotification(
  client: DbClient,
  input: {
    userId: string;
    actorId?: string | null;
    type: NotificationType;
    postId?: string | null;
    solutionId?: string | null;
    commentId?: string | null;
    message: string;
  },
): Promise<void> {
  if (input.actorId && input.actorId === input.userId) return;
  await client.query(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, solution_id, comment_id, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      randomUUID(),
      input.userId,
      input.actorId ?? null,
      input.type,
      input.postId ?? null,
      input.solutionId ?? null,
      input.commentId ?? null,
      input.message,
    ],
  );
}

export async function notificationExists(
  client: DbClient,
  input: { userId: string; actorId: string; type: NotificationType; solutionId?: string | null; postId?: string | null },
): Promise<boolean> {
  const rows = await client.query(
    `SELECT 1 AS found FROM notifications
      WHERE user_id = $1 AND actor_id = $2 AND type = $3
        AND solution_id IS NOT DISTINCT FROM $4
        AND post_id IS NOT DISTINCT FROM $5
      LIMIT 1`,
    [input.userId, input.actorId, input.type, input.solutionId ?? null, input.postId ?? null],
  );
  return rows.length > 0;
}

export async function logModeration(
  client: DbClient,
  input: { moderatorId: string; action: string; targetType: string; targetId: string; note?: string },
): Promise<void> {
  await client.query(
    `INSERT INTO moderation_logs (id, moderator_id, action, target_type, target_id, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), input.moderatorId, input.action, input.targetType, input.targetId, input.note ?? ''],
  );
}
