import pino from 'pino';

export const REDACT_PATHS = [
  'authorization',
  'cookie',
  'password',
  'passwordHash',
  'password_hash',
  'apiKey',
  'secret',
  'x-api-key',
  'SESSION_SECRET',
  'WEBHOOK_API_KEY',
  '*.authorization',
  '*.cookie',
  '*.password',
  '*.passwordHash',
  '*.password_hash',
  '*.apiKey',
  '*.secret',
  '*.x-api-key',
  'headers.authorization',
  'headers.cookie',
  'headers["x-api-key"]',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'body.password',
  'body.apiKey',
  'body.secret',
];

/**
 * Creates a structured JSON Pino logger with strict sensitive-field redaction.
 */
export function createLogger({ level = 'info', service = 'bita-cloud-api', destination } = {}) {
  const options = {
    level,
    base: { service },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label) {
        return { level: label };
      },
    },
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
  };

  return destination ? pino(options, destination) : pino(options);
}
