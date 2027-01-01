/**
 * Redis-backed fixed-window rate limiter with clean in-memory fallback.
 * Emits standard RateLimit-* headers and Retry-After on HTTP 429.
 */
export function createRateLimiter({
  cache = null,
  bucket = 'general',
  windowMs = 60000,
  max = 120,
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
} = {}) {
  const memoryBuckets = new Map(); // key -> { count, resetAt }
  const redis = cache?.getRedisClient?.() || null;
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  function pruneExpired(now) {
    if (memoryBuckets.size < 5000) return;
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
  }

  async function increment(key) {
    const now = Date.now();
    if (redis) {
      if (redis.status === 'wait') {
        await redis.connect();
      }
      const redisKey = `rl:${bucket}:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.pexpire(redisKey, windowMs);
      }
      const pttl = await redis.pttl(redisKey);
      const resetAt = now + (pttl > 0 ? pttl : windowMs);
      return { count, resetAt };
    }

    pruneExpired(now);
    const fullKey = `${bucket}:${key}`;
    let entry = memoryBuckets.get(fullKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      memoryBuckets.set(fullKey, entry);
    }
    entry.count += 1;
    return { count: entry.count, resetAt: entry.resetAt };
  }

  return async function rateLimit(req, res, next) {
    try {
      const clientKey = String(keyGenerator(req) || 'unknown');
      const { count, resetAt } = await increment(clientKey);
      const remaining = Math.max(0, max - count);
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));

      res.setHeader('RateLimit-Limit', String(max));
      res.setHeader('RateLimit-Remaining', String(remaining));
      res.setHeader('RateLimit-Reset', String(retryAfterSeconds));

      if (count > max) {
        res.setHeader('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many requests',
          bucket,
          retryAfterSeconds,
          requestId: req.id,
        });
      }

      return next();
    } catch (err) {
      // Fail open on transient limiter backend errors so API stays available
      req.log?.warn({ err: err.message, bucket }, 'Rate limiter backend error; failing open');
      return next();
    }
  };
}
