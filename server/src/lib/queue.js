import crypto from 'node:crypto';
import { withSpan } from '../telemetry.js';
import { buildPaginatedResponse, parsePagination } from './pagination.js';

export const ALLOWED_JOB_TYPES = Object.freeze([
  'send_inquiry_notification',
  'generate_audit_report',
  'warm_catalog_cache',
]);

const PENDING_LIST = 'queue:pending';
const DELAYED_ZSET = 'queue:delayed';
const DLQ_LIST = 'queue:dlq';
const JOB_INDEX_LIST = 'queue:index';
const JOB_KEY_PREFIX = 'queue:job:';

/**
 * Job queue supporting Redis lists/sorted-sets (when REDIS_URL is set via cache client)
 * with a clean in-memory adapter for standalone/test runs.
 * Features exponential backoff retries and a dead-letter queue (DLQ).
 */
export function createJobQueue({
  cache = null,
  maxAttempts = 3,
  baseBackoffMs = 250,
  logger = null,
  now = () => Date.now(),
} = {}) {
  const redis = cache?.getRedisClient?.() || null;
  const mode = redis ? 'redis' : 'memory';

  // Memory fallback state
  const memJobs = new Map();
  const memOrder = []; // newest first
  const memPending = [];
  const memDelayed = []; // { id, runAt }
  const memDlq = [];

  async function ensureRedis() {
    if (redis && redis.status === 'wait') {
      await redis.connect();
    }
  }

  async function saveJob(job) {
    if (redis) {
      await ensureRedis();
      await redis.set(`${JOB_KEY_PREFIX}${job.id}`, JSON.stringify(job), 'EX', 604800); // 7 days
    } else {
      memJobs.set(job.id, { ...job });
    }
  }

  async function loadJob(id) {
    if (redis) {
      await ensureRedis();
      const raw = await redis.get(`${JOB_KEY_PREFIX}${id}`);
      return raw ? JSON.parse(raw) : null;
    }
    const job = memJobs.get(id);
    return job ? { ...job } : null;
  }

  async function enqueue(type, payload = {}, options = {}) {
    if (!ALLOWED_JOB_TYPES.includes(type)) {
      throw new Error(`Unsupported job type: ${type}`);
    }

    return withSpan('queue.enqueue', { 'queue.mode': mode, 'queue.type': type }, async () => {
      const id = crypto.randomUUID();
      const timestamp = new Date(now()).toISOString();
      const job = {
        id,
        type,
        payload,
        status: 'queued',
        attempts: 0,
        maxAttempts: Math.max(1, Math.min(10, Number(options.maxAttempts) || maxAttempts)),
        nextRunAt: timestamp,
        lastError: null,
        result: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      await saveJob(job);

      if (redis) {
        await ensureRedis();
        await redis.lpush(JOB_INDEX_LIST, id);
        await redis.ltrim(JOB_INDEX_LIST, 0, 999);
        await redis.rpush(PENDING_LIST, id);
      } else {
        memOrder.unshift(id);
        if (memOrder.length > 1000) memOrder.pop();
        memPending.push(id);
      }

      logger?.info({ jobId: id, type, mode }, 'Job enqueued');
      return job;
    });
  }

  async function promoteDelayed() {
    const current = now();
    if (redis) {
      await ensureRedis();
      const ready = await redis.zrangebyscore(DELAYED_ZSET, 0, current, 'LIMIT', 0, 50);
      for (const id of ready) {
        const removed = await redis.zrem(DELAYED_ZSET, id);
        if (removed > 0) {
          await redis.rpush(PENDING_LIST, id);
        }
      }
    } else {
      for (let i = memDelayed.length - 1; i >= 0; i -= 1) {
        if (memDelayed[i].runAt <= current) {
          const [item] = memDelayed.splice(i, 1);
          memPending.push(item.id);
        }
      }
    }
  }

  async function popNextId() {
    await promoteDelayed();
    if (redis) {
      await ensureRedis();
      return redis.lpop(PENDING_LIST);
    }
    return memPending.shift() || null;
  }

  /**
   * Processes a single queued job if available.
   * Returns the updated job record, or null when the queue is empty.
   */
  async function processNext(handlers = {}) {
    const id = await popNextId();
    if (!id) return null;

    const job = await loadJob(id);
    if (!job) return null;

    return withSpan(
      'queue.process',
      { 'queue.mode': mode, 'queue.type': job.type, 'queue.jobId': job.id },
      async () => {
        job.status = 'processing';
        job.attempts += 1;
        job.updatedAt = new Date(now()).toISOString();
        await saveJob(job);

        const handler = handlers[job.type];
        try {
          if (typeof handler !== 'function') {
            throw new Error(`No handler registered for job type: ${job.type}`);
          }
          const result = await handler(job.payload, job);
          job.status = 'completed';
          job.result = result ?? { ok: true };
          job.lastError = null;
          job.updatedAt = new Date(now()).toISOString();
          await saveJob(job);
          logger?.info({ jobId: job.id, type: job.type, attempts: job.attempts }, 'Job completed');
          return job;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          job.lastError = errMsg;
          job.updatedAt = new Date(now()).toISOString();

          if (job.attempts >= job.maxAttempts) {
            job.status = 'dead';
            await saveJob(job);
            if (redis) {
              await redis.rpush(DLQ_LIST, job.id);
            } else {
              memDlq.push(job.id);
            }
            logger?.error(
              { jobId: job.id, type: job.type, attempts: job.attempts, err: errMsg },
              'Job moved to dead-letter queue'
            );
          } else {
            const delayMs = baseBackoffMs * Math.pow(2, job.attempts - 1);
            const runAt = now() + delayMs;
            job.status = 'queued';
            job.nextRunAt = new Date(runAt).toISOString();
            await saveJob(job);
            if (redis) {
              await redis.zadd(DELAYED_ZSET, runAt, job.id);
            } else {
              memDelayed.push({ id: job.id, runAt });
            }
            logger?.warn(
              { jobId: job.id, type: job.type, attempts: job.attempts, delayMs, err: errMsg },
              'Job scheduled for retry with exponential backoff'
            );
          }
          return job;
        }
      }
    );
  }

  async function listJobs({ status, page, limit } = {}) {
    const paging = parsePagination({ page, limit });
    let ids = [];
    if (redis) {
      await ensureRedis();
      ids = await redis.lrange(JOB_INDEX_LIST, 0, 999);
    } else {
      ids = [...memOrder];
    }

    const loaded = (await Promise.all(ids.map((id) => loadJob(id)))).filter(Boolean);
    const filtered = status ? loaded.filter((j) => j.status === status) : loaded;
    const total = filtered.length;
    const items = filtered.slice(paging.offset, paging.offset + paging.limit);
    return buildPaginatedResponse(items, total, paging);
  }

  async function getDlq() {
    if (redis) {
      await ensureRedis();
      const ids = await redis.lrange(DLQ_LIST, 0, 100);
      return (await Promise.all(ids.map((id) => loadJob(id)))).filter(Boolean);
    }
    return memDlq.map((id) => memJobs.get(id)).filter(Boolean);
  }

  async function getStats() {
    if (redis) {
      await ensureRedis();
      const [queued, delayed, dead] = await Promise.all([
        redis.llen(PENDING_LIST),
        redis.zcard(DELAYED_ZSET),
        redis.llen(DLQ_LIST),
      ]);
      return { mode, queued, delayed, dead };
    }
    return {
      mode,
      queued: memPending.length,
      delayed: memDelayed.length,
      dead: memDlq.length,
    };
  }

  return {
    mode,
    enqueue,
    getJob: loadJob,
    processNext,
    promoteDelayed,
    listJobs,
    getDlq,
    getStats,
  };
}
