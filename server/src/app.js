import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { loadConfig } from './config.js';
import { createCache } from './lib/cache.js';
import { createDatabase } from './lib/db.js';
import { createLogger } from './lib/logger.js';
import { createMetricsRegistry } from './lib/metrics.js';
import { verifyPassword } from './lib/password.js';
import { ALLOWED_JOB_TYPES, createJobQueue } from './lib/queue.js';
import { createSessionStore } from './lib/sessionStore.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createCompressionMiddleware } from './middleware/compress.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createIdempotencyMiddleware } from './middleware/idempotency.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createRequestContext } from './middleware/requestContext.js';
import { createTimeoutMiddleware } from './middleware/timeout.js';
import { validate } from './middleware/validate.js';
import { createCatalogRepository } from './repositories/catalogRepo.js';
import {
  ALLOWED_INQUIRY_STATUSES,
  createInquiryRepository,
} from './repositories/inquiryRepo.js';
import { createNotificationService } from './services/notificationService.js';
import { createJobHandlers } from './worker.js';

// ---------------------------------------------------------------------------
// Zod Request Schemas
// ---------------------------------------------------------------------------
const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(1024),
});

const servicesQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  category: z.string().trim().max(60).optional().default(''),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  cursor: z.string().max(256).optional(),
  sort: z.enum(['sort_order', 'title', 'category', 'newest']).optional().default('sort_order'),
});

const casesQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  cursor: z.string().max(256).optional(),
  sort: z.enum(['sort_order', 'industry', 'newest']).optional().default('sort_order'),
});

const createInquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  company: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  jobTitle: z.string().trim().max(100).optional().default(''),
  service: z.string().trim().min(2).max(120),
  message: z.string().trim().min(10).max(2000),
});

const inquiriesQuerySchema = z.object({
  status: z.enum(['', ...ALLOWED_INQUIRY_STATUSES]).optional().default(''),
  q: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  cursor: z.string().max(256).optional(),
  sort: z.enum(['created_desc', 'created_asc', 'status', 'company']).optional().default('created_desc'),
});

const idParamSchema = z.object({
  id: z.string().uuid(),
});

const patchInquirySchema = z
  .object({
    status: z.enum(ALLOWED_INQUIRY_STATUSES).optional(),
    internalNotes: z.string().trim().max(2000).optional(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .refine(
    (data) => data.status !== undefined || data.internalNotes !== undefined,
    { message: 'Provide at least one field to update (status or internalNotes)' }
  );

const createJobSchema = z.object({
  type: z.enum(ALLOWED_JOB_TYPES),
  payload: z.record(z.string(), z.unknown()).optional().default({}),
  maxAttempts: z.number().int().min(1).max(10).optional(),
});

const jobsQuerySchema = z.object({
  status: z.enum(['', 'queued', 'processing', 'completed', 'failed', 'dead']).optional().default(''),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

/**
 * Factory creating a fully wired Express app for production or supertest integration tests.
 *
 * Returns the Express `app` instance with `app.locals` exposing:
 * `{ config, logger, db, cache, sessionStore, catalogRepo, inquiryRepo, queue, metrics,
 *    notificationService, breaker, handlers, close }`
 */
export async function createApp(deps = {}) {
  const config = deps.config || loadConfig(process.env, deps.configOverrides || {});
  const logger =
    deps.logger ||
    createLogger({
      level: config.LOG_LEVEL,
      service: config.OTEL_SERVICE_NAME,
      destination: deps.logStream,
    });
  const metrics = deps.metrics || createMetricsRegistry();

  const db =
    deps.db !== undefined
      ? deps.db
      : createDatabase({
          databaseUrl: config.DATABASE_URL,
          statementTimeoutMs: config.PG_STATEMENT_TIMEOUT_MS,
          logger,
        });

  const cache =
    deps.cache ||
    createCache({
      redisUrl: config.REDIS_URL,
      defaultTtlSeconds: config.CACHE_DEFAULT_TTL_SECONDS,
      logger,
    });

  const sessionStore =
    deps.sessionStore ||
    createSessionStore({
      cache,
      ttlSeconds: config.SESSION_TTL_SECONDS,
    });

  const catalogRepo = deps.catalogRepo || createCatalogRepository({ db });
  const inquiryRepo =
    deps.inquiryRepo || (await createInquiryRepository({ db, config }));

  const notificationService =
    deps.notificationService ||
    createNotificationService({
      config,
      logger,
      breaker: deps.breaker || null,
      notifierFn: deps.notifierFn || null,
    });

  const queue =
    deps.queue ||
    createJobQueue({
      cache,
      maxAttempts: config.JOB_MAX_ATTEMPTS,
      baseBackoffMs: config.JOB_BASE_BACKOFF_MS,
      logger,
    });

  const handlers =
    deps.handlers ||
    createJobHandlers({
      notificationService,
      catalogRepo,
      inquiryRepo,
      cache,
      config,
      logger,
    });

  const { attachSession, requireAuth, requireRole } = createAuthMiddleware({
    sessionStore,
    cookieName: config.SESSION_COOKIE_NAME,
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);

  // Request correlation, tracing span, structured log, latency metrics
  app.use(createRequestContext({ logger, metrics }));

  // Per-request timeout guard (504 Gateway Timeout)
  app.use(
    createTimeoutMiddleware({
      timeoutMs: deps.requestTimeoutMs ?? config.REQUEST_TIMEOUT_MS,
    })
  );

  // Brotli + gzip compression
  app.use(
    createCompressionMiddleware({
      minBytes: deps.compressionMinBytes ?? 256,
    })
  );

  // Security headers (strict CSP-compatible API defaults; drop deprecated X-XSS-Protection)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: config.isProd
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
      xXssProtection: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || config.CORS_ORIGINS.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(attachSession);

  // Rate limiters (Redis-backed with memory fallback)
  const rlConfig = deps.rateLimits || {};
  const generalLimiter = createRateLimiter({
    cache,
    bucket: 'general',
    windowMs: rlConfig.windowMs ?? config.RATE_LIMIT_WINDOW_MS,
    max: rlConfig.generalMax ?? config.RATE_LIMIT_GENERAL_MAX,
  });
  const authLimiter = createRateLimiter({
    cache,
    bucket: 'auth',
    windowMs: rlConfig.windowMs ?? config.RATE_LIMIT_WINDOW_MS,
    max: rlConfig.authMax ?? config.RATE_LIMIT_AUTH_MAX,
  });
  const inquiryLimiter = createRateLimiter({
    cache,
    bucket: 'inquiry',
    windowMs: rlConfig.windowMs ?? config.RATE_LIMIT_WINDOW_MS,
    max: rlConfig.inquiryMax ?? config.RATE_LIMIT_INQUIRY_MAX,
  });

  // -------------------------------------------------------------------------
  // Health & Observability (exempt from rate limiting so probes never fail)
  // -------------------------------------------------------------------------
  app.get('/healthz', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: config.OTEL_SERVICE_NAME,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/readyz', async (_req, res) => {
    const [cacheCheck, dbCheck] = await Promise.all([
      cache.ping(),
      db ? db.ping() : Promise.resolve({ ok: true, mode: 'memory' }),
    ]);

    const ready = cacheCheck.ok && dbCheck.ok;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      checks: {
        cache: cacheCheck,
        database: dbCheck,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', async (_req, res) => {
    const queueStats = await queue.getStats();
    const body = metrics.renderPrometheus({
      cacheStats: cache.getStats(),
      breakerStates: [notificationService.getState()],
      queueStats,
    });
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(body);
  });

  // Apply general rate limit to all /api/v1 routes
  app.use('/api/v1', generalLimiter);

  app.get('/api/v1/metrics/summary', async (_req, res) => {
    const queueStats = await queue.getStats();
    const summary = metrics.getSummary({
      cacheStats: cache.getStats(),
      breakerStates: [notificationService.getState()],
      queueStats,
    });
    res.status(200).json(summary);
  });

  // -------------------------------------------------------------------------
  // Auth Routes (Argon2id + opaque HttpOnly; SameSite=Strict session cookies)
  // -------------------------------------------------------------------------
  function setSessionCookie(res, sid) {
    res.cookie(config.SESSION_COOKIE_NAME, sid, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'strict',
      path: '/',
      maxAge: config.SESSION_TTL_SECONDS * 1000,
    });
  }

  function clearSessionCookie(res) {
    res.clearCookie(config.SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: config.isProd,
      sameSite: 'strict',
      path: '/',
    });
  }

  app.post('/api/v1/auth/login', authLimiter, validate(loginSchema, 'body'), async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const user = await inquiryRepo.findUserByEmail(email);

      if (!user || !user.isActive) {
        return res.status(401).json({
          error: 'Invalid email or password',
          requestId: req.id,
        });
      }

      const valid = await verifyPassword(user.passwordHash, password);
      if (!valid) {
        return res.status(401).json({
          error: 'Invalid email or password',
          requestId: req.id,
        });
      }

      const { sid, session } = await sessionStore.createSession(user);
      setSessionCookie(res, sid);

      await inquiryRepo.recordAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.login',
        resourceType: 'session',
        resourceId: user.id,
        reqId: req.id,
        ipAddress: req.ip,
      });

      return res.status(200).json({
        user: {
          id: session.userId,
          email: session.email,
          fullName: session.fullName,
          role: session.role,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/v1/auth/logout', async (req, res, next) => {
    try {
      if (req.sessionId) {
        await sessionStore.deleteSession(req.sessionId);
      }
      if (req.user) {
        await inquiryRepo.recordAuditLog({
          actorId: req.user.id,
          actorEmail: req.user.email,
          action: 'auth.logout',
          resourceType: 'session',
          resourceId: req.user.id,
          reqId: req.id,
          ipAddress: req.ip,
        });
      }
      clearSessionCookie(res);
      return res.status(200).json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/v1/auth/me', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  // -------------------------------------------------------------------------
  // Public Catalog Routes (Cached + Paginated + Batched N+1-free)
  // -------------------------------------------------------------------------
  app.get(
    '/api/v1/services',
    validate(servicesQuerySchema, 'query'),
    async (req, res, next) => {
      try {
        const { q, category, page, limit, cursor, sort } = req.validated_query;
        const cacheKey = `catalog:services:q=${q.toLowerCase()}:cat=${category.toLowerCase()}:p=${page ?? ''}:l=${limit ?? ''}:c=${cursor ?? ''}:s=${sort}`;

        const cached = await cache.get(cacheKey);
        if (cached) {
          res.setHeader('X-Cache', 'HIT');
          return res.status(200).json(cached);
        }

        const result = await catalogRepo.listServices({ q, category, page, limit, sort });
        await cache.set(cacheKey, result, config.CACHE_DEFAULT_TTL_SECONDS);
        res.setHeader('X-Cache', 'MISS');
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  app.get(
    '/api/v1/cases',
    validate(casesQuerySchema, 'query'),
    async (req, res, next) => {
      try {
        const { q, page, limit, cursor, sort } = req.validated_query;
        const cacheKey = `catalog:cases:q=${q.toLowerCase()}:p=${page ?? ''}:l=${limit ?? ''}:c=${cursor ?? ''}:s=${sort}`;

        const cached = await cache.get(cacheKey);
        if (cached) {
          res.setHeader('X-Cache', 'HIT');
          return res.status(200).json(cached);
        }

        const result = await catalogRepo.listCases({ q, page, limit, sort });
        await cache.set(cacheKey, result, config.CACHE_DEFAULT_TTL_SECONDS);
        res.setHeader('X-Cache', 'MISS');
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  // -------------------------------------------------------------------------
  // Inquiry Routes (Public idempotent POST; RBAC-protected management)
  // -------------------------------------------------------------------------
  app.post(
    '/api/v1/inquiries',
    inquiryLimiter,
    validate(createInquirySchema, 'body'),
    createIdempotencyMiddleware({ cache, scope: 'inquiries' }),
    async (req, res, next) => {
      try {
        const inquiry = await inquiryRepo.createInquiry(req.body);

        // Attempt notification dispatch through circuit breaker (never crashes inquiry creation)
        const dispatchResult = await notificationService.sendInquiryNotification(inquiry);
        const updated = await inquiryRepo.updateInquiry(inquiry.id, {
          notificationStatus: dispatchResult?.notificationStatus || 'pending',
        });

        // Enqueue durable notification job for async processing/retry when fallback occurred
        const job = await queue.enqueue('send_inquiry_notification', {
          id: inquiry.id,
          company: inquiry.company,
          service: inquiry.service,
          email: inquiry.email,
        });

        // Invalidate cached inquiry list views
        await cache.delByPrefix('inquiries:');

        await inquiryRepo.recordAuditLog({
          action: 'inquiry.created',
          resourceType: 'inquiry',
          resourceId: inquiry.id,
          metadata: { service: inquiry.service, jobId: job.id },
          reqId: req.id,
          ipAddress: req.ip,
        });

        return res.status(201).json({
          inquiry: updated.inquiry || inquiry,
          job: { id: job.id, status: job.status, type: job.type },
          notification: {
            delivered: Boolean(dispatchResult?.delivered),
            fallback: Boolean(dispatchResult?.fallback),
            breakerState: notificationService.getState().state,
          },
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.get(
    '/api/v1/inquiries',
    requireRole('editor', 'admin'),
    validate(inquiriesQuerySchema, 'query'),
    async (req, res, next) => {
      try {
        const { status, q, page, limit, sort } = req.validated_query;
        const result = await inquiryRepo.listInquiries({ status, q, page, limit, sort });
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  app.patch(
    '/api/v1/inquiries/:id',
    requireRole('editor', 'admin'),
    validate(idParamSchema, 'params'),
    validate(patchInquirySchema, 'body'),
    async (req, res, next) => {
      try {
        const { id } = req.validated_params;
        const { inquiry, conflict, current } = await inquiryRepo.updateInquiry(id, req.body);

        if (conflict) {
          return res.status(409).json({
            error: 'Conflict: inquiry was modified by another request',
            current,
            requestId: req.id,
          });
        }
        if (!inquiry) {
          return res.status(404).json({
            error: 'Inquiry not found',
            requestId: req.id,
          });
        }

        await cache.delByPrefix('inquiries:');
        await inquiryRepo.recordAuditLog({
          actorId: req.user.id,
          actorEmail: req.user.email,
          action: 'inquiry.updated',
          resourceType: 'inquiry',
          resourceId: id,
          metadata: req.body,
          reqId: req.id,
          ipAddress: req.ip,
        });

        return res.status(200).json({ inquiry });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.delete(
    '/api/v1/inquiries/:id',
    requireRole('admin'),
    validate(idParamSchema, 'params'),
    async (req, res, next) => {
      try {
        const { id } = req.validated_params;
        const deleted = await inquiryRepo.deleteInquiry(id);
        if (!deleted) {
          return res.status(404).json({
            error: 'Inquiry not found',
            requestId: req.id,
          });
        }

        await cache.delByPrefix('inquiries:');
        await inquiryRepo.recordAuditLog({
          actorId: req.user.id,
          actorEmail: req.user.email,
          action: 'inquiry.deleted',
          resourceType: 'inquiry',
          resourceId: id,
          reqId: req.id,
          ipAddress: req.ip,
        });

        return res.status(200).json({ ok: true, id });
      } catch (err) {
        return next(err);
      }
    }
  );

  // -------------------------------------------------------------------------
  // Cache Admin Route
  // -------------------------------------------------------------------------
  app.post('/api/v1/cache/flush', requireRole('admin'), async (req, res, next) => {
    try {
      const removed = await cache.flush({ preservePrefixes: ['sess:', 'rl:'] });
      await inquiryRepo.recordAuditLog({
        actorId: req.user.id,
        actorEmail: req.user.email,
        action: 'cache.flush',
        resourceType: 'cache',
        metadata: { removedKeys: removed },
        reqId: req.id,
        ipAddress: req.ip,
      });
      return res.status(200).json({ ok: true, removedKeys: removed });
    } catch (err) {
      return next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Background Job Queue Routes (RBAC: editor/admin; POST idempotent)
  // -------------------------------------------------------------------------
  app.post(
    '/api/v1/jobs',
    requireRole('editor', 'admin'),
    validate(createJobSchema, 'body'),
    createIdempotencyMiddleware({ cache, scope: 'jobs' }),
    async (req, res, next) => {
      try {
        const { type, payload, maxAttempts } = req.body;
        const job = await queue.enqueue(type, payload, { maxAttempts });
        await inquiryRepo.recordAuditLog({
          actorId: req.user.id,
          actorEmail: req.user.email,
          action: 'job.enqueued',
          resourceType: 'job',
          resourceId: job.id,
          metadata: { type },
          reqId: req.id,
          ipAddress: req.ip,
        });
        return res.status(202).json({ job });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.get(
    '/api/v1/jobs',
    requireRole('editor', 'admin'),
    validate(jobsQuerySchema, 'query'),
    async (req, res, next) => {
      try {
        const { status, page, limit } = req.validated_query;
        const [result, stats] = await Promise.all([
          queue.listJobs({ status: status || undefined, page, limit }),
          queue.getStats(),
        ]);
        return res.status(200).json({ ...result, stats });
      } catch (err) {
        return next(err);
      }
    }
  );

  // Optional hook for integration tests to mount extra routes inside middleware chain
  if (typeof deps.onRegisterRoutes === 'function') {
    deps.onRegisterRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProd: config.isProd }));

  async function close() {
    await Promise.allSettled([cache.close(), db?.close?.()]);
  }

  app.locals = {
    ...app.locals,
    config,
    logger,
    db,
    cache,
    sessionStore,
    catalogRepo,
    inquiryRepo,
    queue,
    metrics,
    notificationService,
    breaker: notificationService.breaker,
    handlers,
    close,
  };

  return app;
}
