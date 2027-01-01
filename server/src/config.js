import crypto from 'node:crypto';
import { z } from 'zod';

const DEV_SESSION_SECRET = crypto
  .createHash('sha256')
  .update('bita-cloud-dev-only-session-secret-do-not-use-in-prod')
  .digest('hex');

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('0.0.0.0'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .optional(),

  // External services (optional in dev/test — clean in-memory adapters used when unset)
  DATABASE_URL: z.string().url().optional().or(z.literal('')),
  REDIS_URL: z.string().url().optional().or(z.literal('')),

  // Security & sessions (server-only secrets)
  SESSION_SECRET: z.string().optional(),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .default('bita_sid'),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(60).max(604800).default(86400),
  CORS_ORIGINS: z
    .string()
    .default('https://bitacloudinfotech.com,http://localhost:5173,http://localhost:4173'),
  TRUST_PROXY: z
    .string()
    .default('1')
    .transform((v) => {
      if (v === 'true') return true;
      if (v === 'false' || v === '0') return false;
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 ? n : 1;
    }),

  // Timeouts & reliability
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),
  PG_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(4000),
  HTTP_HEADERS_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(65000),
  HTTP_KEEP_ALIVE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(61000),

  // Caching
  CACHE_DEFAULT_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(120),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  RATE_LIMIT_GENERAL_MAX: z.coerce.number().int().min(1).max(100000).default(120),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).max(10000).default(10),
  RATE_LIMIT_INQUIRY_MAX: z.coerce.number().int().min(1).max(10000).default(10),

  // Outbound webhook & circuit breaker (server-only secret)
  WEBHOOK_URL: z.string().url().optional().or(z.literal('')),
  WEBHOOK_API_KEY: z.string().optional(),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(100).max(15000).default(3000),
  CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().min(1).max(20).default(3),
  CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().min(50).max(300000).default(15000),

  // Queue / worker
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(50).max(30000).default(500),
  JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  JOB_BASE_BACKOFF_MS: z.coerce.number().int().min(10).max(60000).default(250),

  // OpenTelemetry
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional().or(z.literal('')),
  OTEL_SERVICE_NAME: z.string().min(1).default('bita-cloud-api'),

  // Seed credentials (env required in production; dev defaults ONLY when NODE_ENV !== 'production')
  SEED_ADMIN_EMAIL: z.string().email().default('admin@bitacloudinfotech.com'),
  SEED_EDITOR_EMAIL: z.string().email().default('editor@bitacloudinfotech.com'),
  SEED_VIEWER_EMAIL: z.string().email().default('viewer@bitacloudinfotech.com'),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_EDITOR_PASSWORD: z.string().optional(),
  SEED_VIEWER_PASSWORD: z.string().optional(),
});

/**
 * Validates and freezes runtime configuration from environment variables.
 * Never logs or exposes secret values.
 */
export function loadConfig(env = process.env, overrides = {}) {
  const merged = { ...env, ...overrides };
  const parsed = rawEnvSchema.safeParse(merged);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'env'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid server configuration: ${issues}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === 'production';

  if (isProd) {
    if (!data.SESSION_SECRET || data.SESSION_SECRET.length < 32) {
      throw new Error(
        'Invalid server configuration: SESSION_SECRET must be at least 32 characters in production'
      );
    }
  }

  const sessionSecret =
    data.SESSION_SECRET && data.SESSION_SECRET.length >= 32
      ? data.SESSION_SECRET
      : isProd
        ? (() => {
            throw new Error('SESSION_SECRET missing in production');
          })()
        : DEV_SESSION_SECRET;

  const seedAdminPassword =
    data.SEED_ADMIN_PASSWORD || (!isProd ? 'Admin!Dev2027' : undefined);
  const seedEditorPassword =
    data.SEED_EDITOR_PASSWORD || (!isProd ? 'Editor!Dev2027' : undefined);
  const seedViewerPassword =
    data.SEED_VIEWER_PASSWORD || (!isProd ? 'Viewer!Dev2027' : undefined);

  const corsOrigins = data.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return Object.freeze({
    NODE_ENV: data.NODE_ENV,
    isProd,
    PORT: data.PORT,
    HOST: data.HOST,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
    DATABASE_URL: data.DATABASE_URL || '',
    REDIS_URL: data.REDIS_URL || '',
    SESSION_SECRET: sessionSecret,
    SESSION_COOKIE_NAME: data.SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS: data.SESSION_TTL_SECONDS,
    CORS_ORIGINS: Object.freeze(corsOrigins),
    TRUST_PROXY: data.TRUST_PROXY,
    REQUEST_TIMEOUT_MS: data.REQUEST_TIMEOUT_MS,
    PG_STATEMENT_TIMEOUT_MS: data.PG_STATEMENT_TIMEOUT_MS,
    HTTP_HEADERS_TIMEOUT_MS: data.HTTP_HEADERS_TIMEOUT_MS,
    HTTP_KEEP_ALIVE_TIMEOUT_MS: data.HTTP_KEEP_ALIVE_TIMEOUT_MS,
    CACHE_DEFAULT_TTL_SECONDS: data.CACHE_DEFAULT_TTL_SECONDS,
    RATE_LIMIT_WINDOW_MS: data.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_GENERAL_MAX: data.RATE_LIMIT_GENERAL_MAX,
    RATE_LIMIT_AUTH_MAX: data.RATE_LIMIT_AUTH_MAX,
    RATE_LIMIT_INQUIRY_MAX: data.RATE_LIMIT_INQUIRY_MAX,
    WEBHOOK_URL: data.WEBHOOK_URL || '',
    WEBHOOK_API_KEY: data.WEBHOOK_API_KEY || '',
    WEBHOOK_TIMEOUT_MS: data.WEBHOOK_TIMEOUT_MS,
    CIRCUIT_BREAKER_THRESHOLD: data.CIRCUIT_BREAKER_THRESHOLD,
    CIRCUIT_BREAKER_COOLDOWN_MS: data.CIRCUIT_BREAKER_COOLDOWN_MS,
    WORKER_POLL_INTERVAL_MS: data.WORKER_POLL_INTERVAL_MS,
    JOB_MAX_ATTEMPTS: data.JOB_MAX_ATTEMPTS,
    JOB_BASE_BACKOFF_MS: data.JOB_BASE_BACKOFF_MS,
    OTEL_EXPORTER_OTLP_ENDPOINT: data.OTEL_EXPORTER_OTLP_ENDPOINT || '',
    OTEL_SERVICE_NAME: data.OTEL_SERVICE_NAME,
    SEED_ADMIN_EMAIL: data.SEED_ADMIN_EMAIL,
    SEED_EDITOR_EMAIL: data.SEED_EDITOR_EMAIL,
    SEED_VIEWER_EMAIL: data.SEED_VIEWER_EMAIL,
    SEED_ADMIN_PASSWORD: seedAdminPassword,
    SEED_EDITOR_PASSWORD: seedEditorPassword,
    SEED_VIEWER_PASSWORD: seedViewerPassword,
  });
}

/**
 * Safe non-secret summary suitable for diagnostics/logs.
 */
export function getPublicConfigSummary(config) {
  return {
    env: config.NODE_ENV,
    port: config.PORT,
    storageMode: config.DATABASE_URL ? 'postgres' : 'memory',
    cacheMode: config.REDIS_URL ? 'redis' : 'memory',
    otelEnabled: Boolean(config.OTEL_EXPORTER_OTLP_ENDPOINT),
    webhookConfigured: Boolean(config.WEBHOOK_URL),
    requestTimeoutMs: config.REQUEST_TIMEOUT_MS,
    cacheDefaultTtlSeconds: config.CACHE_DEFAULT_TTL_SECONDS,
  };
}
