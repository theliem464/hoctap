type Buckets = Map<string, number[]>;

const globalStore = globalThis as typeof globalThis & { __vohocRateBuckets?: Buckets };
const buckets: Buckets = (globalStore.__vohocRateBuckets ??= new Map());

/**
 * Rate limiter cửa sổ trượt đơn giản, lưu trong bộ nhớ tiến trình.
 * Đủ cho local/single-instance; production nên bổ sung giới hạn ở reverse proxy/WAF.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { ok: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const hits = (buckets.get(key) ?? []).filter((t) => t > cutoff);
  if (hits.length >= limit) {
    const oldest = hits[0] ?? now;
    buckets.set(key, hits);
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)), remaining: 0 };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => t <= cutoff)) buckets.delete(k);
    }
  }
  return { ok: true, retryAfterSeconds: 0, remaining: limit - hits.length };
}

export function resetRateLimits(): void {
  buckets.clear();
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return request.headers.get('x-real-ip') ?? 'local';
}
