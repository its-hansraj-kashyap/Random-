import http from 'node:http';
import { createApp } from './app.js';
import { getPublicConfigSummary, loadConfig } from './config.js';
import { createLogger } from './lib/logger.js';
import { initTelemetry, shutdownTelemetry } from './telemetry.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger({ level: config.LOG_LEVEL, service: config.OTEL_SERVICE_NAME });

  await initTelemetry(config, logger);

  const app = await createApp({ config, logger });
  const server = http.createServer(app);

  // Explicit HTTP server timeouts matching proxy keepalive/timeout budget
  server.requestTimeout = config.REQUEST_TIMEOUT_MS + 2000;
  server.keepAliveTimeout = config.HTTP_KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = config.HTTP_HEADERS_TIMEOUT_MS;

  server.listen(config.PORT, config.HOST, () => {
    logger.info(
      { ...getPublicConfigSummary(config), host: config.HOST },
      'BITA Cloud API server listening'
    );
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'API server shutting down gracefully');

    server.close(async () => {
      await Promise.allSettled([app.locals.close(), shutdownTelemetry()]);
      logger.info('API server stopped cleanly');
      process.exit(0);
    });

    setTimeout(() => {
      logger.warn('Forced shutdown after drain timeout');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('API server failed to start:', err);
  process.exit(1);
});
