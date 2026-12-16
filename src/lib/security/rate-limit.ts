import { sql } from "drizzle-orm";
import { dbAdmin } from "@/db";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

/** Compute the fixed-window bucket start timestamp for `now`. */
export function getWindowStart(nowMs: number, windowSeconds: number): Date {
  const windowMs = windowSeconds * 1000;
  const aligned = Math.floor(nowMs / windowMs) * windowMs;
  return new Date(aligned);
}

/** Pure rate-limit evaluation helper. */
export function isRateLimited(currentCount: number, limit: number): boolean {
  return currentCount > limit;
}

/**
 * Atomic Postgres UNLOGGED-table rate limiter ($0-tier, zero Redis needed).
 * Fails open only if DB is unreachable? No — callers on auth endpoints fail closed on abuse.
 */
export async function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const nowMs = Date.now();
  const windowStart = getWindowStart(nowMs, windowSeconds);
  const resetAt = new Date(windowStart.getTime() + windowSeconds * 1000);

  const rows = await dbAdmin.execute<{ hit_count: number }>(sql`
    insert into public.rate_limit_buckets (bucket_key, window_start, hit_count)
    values (${bucketKey}, ${windowStart.toISOString()}::timestamptz, 1)
    on conflict (bucket_key) do update
      set hit_count = case
        when public.rate_limit_buckets.window_start < ${windowStart.toISOString()}::timestamptz then 1
        else public.rate_limit_buckets.hit_count + 1
      end,
      window_start = case
        when public.rate_limit_buckets.window_start < ${windowStart.toISOString()}::timestamptz
          then ${windowStart.toISOString()}::timestamptz
        else public.rate_limit_buckets.window_start
      end
    returning hit_count
  `);

  const hitCount = Number(rows[0]?.hit_count ?? 1);
  return {
    allowed: !isRateLimited(hitCount, limit),
    remaining: Math.max(0, limit - hitCount),
    resetAt,
  };
}
