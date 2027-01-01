import crypto from 'node:crypto';
import { withSpan } from '../telemetry.js';

const PREFIX = 'sess:';

/**
 * Stateless opaque-session store backed by Redis (via shared cache adapter)
 * or in-memory TTL store when REDIS_URL is unset.
 * Never embeds JWTs or user objects inside client cookies.
 */
export function createSessionStore({ cache, ttlSeconds = 86400 }) {
  async function createSession(user, customTtlSeconds = ttlSeconds) {
    return withSpan('session.create', { 'session.role': user.role }, async () => {
      const sid = crypto.randomBytes(32).toString('base64url');
      const now = new Date().toISOString();
      const record = {
        userId: user.id,
        email: user.email,
        fullName: user.fullName || user.full_name || user.email,
        role: user.role,
        createdAt: now,
      };
      await cache.set(`${PREFIX}${sid}`, record, customTtlSeconds);
      return { sid, session: record };
    });
  }

  async function getSession(sid) {
    if (typeof sid !== 'string' || sid.length < 16 || sid.length > 256) {
      return null;
    }
    return withSpan('session.get', {}, async () => {
      const record = await cache.get(`${PREFIX}${sid}`);
      return record || null;
    });
  }

  async function deleteSession(sid) {
    if (typeof sid !== 'string' || sid.length === 0) return;
    await withSpan('session.delete', {}, async () => {
      await cache.del(`${PREFIX}${sid}`);
    });
  }

  return {
    createSession,
    getSession,
    deleteSession,
    ttlSeconds,
  };
}
