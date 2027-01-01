import crypto from 'node:crypto';

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const DEFAULT_TTL_SECONDS = 86400; // 24 hours
const PENDING_TTL_SECONDS = 60;

function computePayloadHash(body) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(body ?? {}))
    .digest('hex');
}

/**
 * Idempotency-Key middleware for mutating endpoints (POST /inquiries, POST /jobs).
 * - Caches response status + JSON body for 24h in Redis/cache store.
 * - Replays identical retries with header `Idempotent-Replayed: true`.
 * - Rejects concurrent in-flight duplicates or payload mismatches with 409 Conflict.
 */
export function createIdempotencyMiddleware({
  cache,
  scope = 'default',
  ttlSeconds = DEFAULT_TTL_SECONDS,
} = {}) {
  return async function idempotency(req, res, next) {
    const rawKey = req.get('idempotency-key');
    if (!rawKey) {
      return next();
    }

    const key = rawKey.trim();
    if (!IDEMPOTENCY_KEY_RE.test(key)) {
      return res.status(400).json({
        error: 'Invalid Idempotency-Key header (must be 1..128 chars of [a-zA-Z0-9._:-])',
        requestId: req.id,
      });
    }

    const storeKey = `idem:${scope}:${key}`;
    const payloadHash = computePayloadHash(req.body);

    const existing = await cache.get(storeKey);
    if (existing) {
      if (existing.status === 'pending') {
        return res.status(409).json({
          error: 'A request with this Idempotency-Key is already in progress',
          requestId: req.id,
        });
      }
      if (existing.payloadHash !== payloadHash) {
        return res.status(409).json({
          error: 'Idempotency-Key was already used with a different request payload',
          requestId: req.id,
        });
      }
      res.setHeader('Idempotent-Replayed', 'true');
      return res.status(existing.statusCode).json(existing.body);
    }

    const acquired = await cache.setIfAbsent(
      storeKey,
      { status: 'pending', payloadHash, createdAt: Date.now() },
      PENDING_TTL_SECONDS
    );
    if (!acquired) {
      return res.status(409).json({
        error: 'A request with this Idempotency-Key is already in progress',
        requestId: req.id,
      });
    }

    const originalJson = res.json.bind(res);
    let finalized = false;

    res.json = (body) => {
      if (!finalized) {
        finalized = true;
        const statusCode = res.statusCode || 200;
        if (statusCode >= 200 && statusCode < 500 && !req.timedOut) {
          cache
            .set(
              storeKey,
              { status: 'completed', payloadHash, statusCode, body },
              ttlSeconds
            )
            .catch(() => {});
        } else {
          // Release lock on 5xx so clients can safely retry
          cache.del(storeKey).catch(() => {});
        }
      }
      return originalJson(body);
    };

    res.on('close', () => {
      if (!finalized && !res.writableEnded) {
        finalized = true;
        cache.del(storeKey).catch(() => {});
      }
    });

    return next();
  };
}
