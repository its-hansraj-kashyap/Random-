import Redis from 'ioredis';
import { withSpan } from '../telemetry.js';

/**
 * Creates a Redis-backed cache (when REDIS_URL is configured) or a clean
 * in-memory TTL fallback adapter sharing the exact same interface.
 */
export function createCache({ redisUrl = '', defaultTtlSeconds = 120, logger, client } = {}) {
  const memory = new Map(); // key -> { value: string, expiresAt: number }
  const stats = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    errors: 0,
  };

  let redis = client || null;
  let ownsRedis = false;

  if (!redis && redisUrl) {
    redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      connectTimeout: 3000,
    });
    ownsRedis = true;
    redis.on('error', (err) => {
      stats.errors += 1;
      logger?.warn({ err: err.message }, 'Redis cache error');
    });
  }

  function pruneExpired(now = Date.now()) {
    for (const [k, entry] of memory.entries()) {
      if (entry.expiresAt <= now) {
        memory.delete(k);
      }
    }
  }

  const mode = redis ? 'redis' : 'memory';

  async function ensureConnected() {
    if (redis && redis.status === 'wait') {
      await redis.connect();
    }
  }

  async function get(key) {
    return withSpan('cache.get', { 'cache.mode': mode, 'cache.key': key }, async () => {
      try {
        if (redis) {
          await ensureConnected();
          const raw = await redis.get(key);
          if (raw === null) {
            stats.misses += 1;
            return null;
          }
          stats.hits += 1;
          return JSON.parse(raw);
        }

        const entry = memory.get(key);
        if (!entry || entry.expiresAt <= Date.now()) {
          if (entry) memory.delete(key);
          stats.misses += 1;
          return null;
        }
        stats.hits += 1;
        return JSON.parse(entry.value);
      } catch (err) {
        stats.errors += 1;
        stats.misses += 1;
        logger?.warn({ err: err.message, key }, 'Cache get failed');
        return null;
      }
    });
  }

  async function set(key, value, ttlSeconds = defaultTtlSeconds) {
    return withSpan('cache.set', { 'cache.mode': mode, 'cache.key': key }, async () => {
      const ttl = Math.max(1, Math.trunc(ttlSeconds));
      const serialized = JSON.stringify(value);
      try {
        if (redis) {
          await ensureConnected();
          await redis.set(key, serialized, 'EX', ttl);
        } else {
          if (memory.size > 5000) pruneExpired();
          memory.set(key, {
            value: serialized,
            expiresAt: Date.now() + ttl * 1000,
          });
        }
        stats.sets += 1;
      } catch (err) {
        stats.errors += 1;
        logger?.warn({ err: err.message, key }, 'Cache set failed');
      }
    });
  }

  /**
   * Atomically sets a key only if it does not already exist (NX).
   * Returns true if acquired, false if key already exists.
   */
  async function setIfAbsent(key, value, ttlSeconds = defaultTtlSeconds) {
    const ttl = Math.max(1, Math.trunc(ttlSeconds));
    const serialized = JSON.stringify(value);
    if (redis) {
      await ensureConnected();
      const res = await redis.set(key, serialized, 'EX', ttl, 'NX');
      return res === 'OK';
    }
    const existing = memory.get(key);
    if (existing && existing.expiresAt > Date.now()) {
      return false;
    }
    memory.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttl * 1000,
    });
    return true;
  }

  async function del(key) {
    return withSpan('cache.del', { 'cache.mode': mode, 'cache.key': key }, async () => {
      try {
        if (redis) {
          await ensureConnected();
          await redis.del(key);
        } else {
          memory.delete(key);
        }
        stats.deletes += 1;
      } catch (err) {
        stats.errors += 1;
        logger?.warn({ err: err.message, key }, 'Cache del failed');
      }
    });
  }

  async function delByPrefix(prefix) {
    return withSpan('cache.delByPrefix', { 'cache.mode': mode, 'cache.prefix': prefix }, async () => {
      let removed = 0;
      try {
        if (redis) {
          await ensureConnected();
          let cursor = '0';
          do {
            const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
            cursor = nextCursor;
            if (keys.length > 0) {
              removed += await redis.del(...keys);
            }
          } while (cursor !== '0');
        } else {
          for (const k of memory.keys()) {
            if (k.startsWith(prefix)) {
              memory.delete(k);
              removed += 1;
            }
          }
        }
        stats.deletes += removed;
      } catch (err) {
        stats.errors += 1;
        logger?.warn({ err: err.message, prefix }, 'Cache delByPrefix failed');
      }
      return removed;
    });
  }

  async function flush({ preservePrefixes = ['sess:', 'rl:'] } = {}) {
    return withSpan('cache.flush', { 'cache.mode': mode }, async () => {
      let removed = 0;
      if (redis) {
        await ensureConnected();
        let cursor = '0';
        do {
          const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', '*', 'COUNT', 200);
          cursor = nextCursor;
          const toDelete = keys.filter(
            (k) => !preservePrefixes.some((p) => k.startsWith(p))
          );
          if (toDelete.length > 0) {
            removed += await redis.del(...toDelete);
          }
        } while (cursor !== '0');
      } else {
        for (const k of Array.from(memory.keys())) {
          if (!preservePrefixes.some((p) => k.startsWith(p))) {
            memory.delete(k);
            removed += 1;
          }
        }
      }
      stats.deletes += removed;
      return removed;
    });
  }

  async function ping() {
    if (!redis) return { ok: true, mode: 'memory' };
    try {
      await ensureConnected();
      const res = await redis.ping();
      return { ok: res === 'PONG', mode: 'redis' };
    } catch (err) {
      return { ok: false, mode: 'redis', error: err.message };
    }
  }

  function getStats() {
    const totalLookups = stats.hits + stats.misses;
    return {
      mode,
      hits: stats.hits,
      misses: stats.misses,
      sets: stats.sets,
      deletes: stats.deletes,
      errors: stats.errors,
      hitRate: totalLookups === 0 ? 0 : Number((stats.hits / totalLookups).toFixed(4)),
    };
  }

  function getRedisClient() {
    return redis;
  }

  async function close() {
    if (redis && ownsRedis) {
      try {
        await redis.quit();
      } catch {
        redis.disconnect();
      }
    }
  }

  return {
    mode,
    get,
    set,
    setIfAbsent,
    del,
    delByPrefix,
    flush,
    ping,
    getStats,
    getRedisClient,
    close,
  };
}
