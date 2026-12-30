/**
 * Lightweight sliding-window rate limiter for server functions.
 * Note: Per-process in-memory state; for multi-instance edge deployments,
 * back this with a persistent store (e.g., Supabase RPC or KV).
 */

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  options: { max: number; windowMs: number; now?: number },
): RateLimitResult {
  const now = options.now ?? Date.now();
  const windowStart = now - options.windowMs;
  const existing = buckets.get(key) ?? [];
  const recent = existing.filter((ts) => ts > windowStart);

  if (recent.length >= options.max) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    buckets.set(key, recent);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(key, recent);
  return {
    allowed: true,
    remaining: Math.max(0, options.max - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitsForTest(): void {
  buckets.clear();
}
