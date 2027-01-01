import { pathToFileURL } from 'node:url';
import { getPublicConfigSummary, loadConfig } from './config.js';
import { createCache } from './lib/cache.js';
import { createDatabase } from './lib/db.js';
import { createLogger } from './lib/logger.js';
import { createJobQueue } from './lib/queue.js';
import { createCatalogRepository } from './repositories/catalogRepo.js';
import { createInquiryRepository } from './repositories/inquiryRepo.js';
import { createNotificationService } from './services/notificationService.js';
import { initTelemetry, shutdownTelemetry } from './telemetry.js';

/**
 * Shared job handlers used by both the standalone worker process and tests.
 */
export function createJobHandlers({
  notificationService,
  catalogRepo,
  inquiryRepo,
  cache,
  config,
  logger,
}) {
  return {
    async send_inquiry_notification(payload) {
      const result = await notificationService.sendInquiryNotification(payload);
      if (payload?.id && inquiryRepo && result?.notificationStatus) {
        await inquiryRepo.updateInquiry(payload.id, {
          notificationStatus: result.notificationStatus,
        });
      }
      return result;
    },

    async generate_audit_report(payload = {}) {
      const totalInquiries = inquiryRepo ? await inquiryRepo.countInquiries() : 0;
      const report = {
        generatedAt: new Date().toISOString(),
        scope: payload.scope || 'summary',
        totalInquiries,
        cacheStats: cache?.getStats?.() || null,
        breakerState: notificationService?.getState?.() || null,
      };
      logger?.info({ scope: report.scope, totalInquiries }, 'Audit report generated');
      return report;
    },

    async warm_catalog_cache() {
      const [services, cases] = await Promise.all([
        catalogRepo.listServices({ page: 1, limit: 50 }),
        catalogRepo.listCases({ page: 1, limit: 50 }),
      ]);
      const ttl = config?.CACHE_DEFAULT_TTL_SECONDS || 120;
      await Promise.all([
        cache.set('catalog:services:q=:cat=:p=1:l=10:s=sort_order', {
          ...services,
          items: services.items.slice(0, 10),
        }, ttl),
        cache.set('catalog:cases:q=:p=1:l=10:s=sort_order', {
          ...cases,
          items: cases.items.slice(0, 10),
        }, ttl),
      ]);
      return {
        warmedServices: services.items.length,
        warmedCases: cases.items.length,
      };
    },
  };
}

export async function startWorker() {
  const config = loadConfig();
  const logger = createLogger({ level: config.LOG_LEVEL, service: 'bita-cloud-worker' });
  await initTelemetry(config, logger);

  const db = createDatabase({
    databaseUrl: config.DATABASE_URL,
    statementTimeoutMs: config.PG_STATEMENT_TIMEOUT_MS,
    logger,
  });
  const cache = createCache({
    redisUrl: config.REDIS_URL,
    defaultTtlSeconds: config.CACHE_DEFAULT_TTL_SECONDS,
    logger,
  });
  const catalogRepo = createCatalogRepository({ db });
  const inquiryRepo = await createInquiryRepository({ db, config });
  const notificationService = createNotificationService({ config, logger });
  const queue = createJobQueue({
    cache,
    maxAttempts: config.JOB_MAX_ATTEMPTS,
    baseBackoffMs: config.JOB_BASE_BACKOFF_MS,
    logger,
  });
  const handlers = createJobHandlers({
    notificationService,
    catalogRepo,
    inquiryRepo,
    cache,
    config,
    logger,
  });

  logger.info(getPublicConfigSummary(config), 'Worker started');

  let stopping = false;
  let timer = null;

  async function tick() {
    if (stopping) return;
    try {
      const processed = await queue.processNext(handlers);
      const delay = processed ? 25 : config.WORKER_POLL_INTERVAL_MS;
      timer = setTimeout(tick, delay);
    } catch (err) {
      logger.error({ err: err.message }, 'Worker poll loop error');
      timer = setTimeout(tick, config.WORKER_POLL_INTERVAL_MS);
    }
  }

  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Worker shutting down gracefully');
    if (timer) clearTimeout(timer);
    await Promise.allSettled([cache.close(), db?.close?.(), shutdownTelemetry()]);
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  tick();
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  startWorker().catch((err) => {
    console.error('Worker failed to start:', err);
    process.exit(1);
  });
}
