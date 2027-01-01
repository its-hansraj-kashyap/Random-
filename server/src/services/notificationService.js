import { createCircuitBreaker } from '../lib/circuitBreaker.js';

/**
 * Outbound webhook / notification dispatcher wrapped in a real
 * CLOSED -> OPEN -> HALF_OPEN circuit breaker with graceful fallback.
 */
export function createNotificationService({
  config,
  logger,
  breaker = null,
  notifierFn = null,
} = {}) {
  const circuitBreaker =
    breaker ||
    createCircuitBreaker({
      name: 'inquiry_webhook',
      failureThreshold: config?.CIRCUIT_BREAKER_THRESHOLD ?? 3,
      cooldownMs: config?.CIRCUIT_BREAKER_COOLDOWN_MS ?? 15000,
      logger,
      fallback: (err, ctx) => {
        logger?.warn(
          { err: err.message, breaker: ctx.breaker, state: ctx.state, shortCircuited: ctx.shortCircuited },
          'Notification webhook failed; serving graceful fallback'
        );
        return {
          delivered: false,
          fallback: true,
          notificationStatus: 'fallback',
          reason: ctx.shortCircuited ? 'circuit_open' : 'upstream_error',
          error: err.message,
        };
      },
    });

  async function dispatchRaw(inquiry) {
    if (typeof notifierFn === 'function') {
      return notifierFn(inquiry);
    }

    if (!config?.WEBHOOK_URL) {
      logger?.info(
        { inquiryId: inquiry.id, service: inquiry.service },
        'Notification queued locally (WEBHOOK_URL not configured)'
      );
      return {
        delivered: true,
        fallback: false,
        notificationStatus: 'sent',
        mode: 'local_log',
      };
    }

    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': 'bita-cloud-api/1.0',
    };
    if (config.WEBHOOK_API_KEY) {
      headers['X-API-Key'] = config.WEBHOOK_API_KEY;
    }

    const res = await fetch(config.WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event: 'inquiry.created',
        inquiry: {
          id: inquiry.id,
          company: inquiry.company,
          service: inquiry.service,
          status: inquiry.status,
          createdAt: inquiry.createdAt,
        },
      }),
      signal: AbortSignal.timeout(config.WEBHOOK_TIMEOUT_MS || 3000),
    });

    if (!res.ok) {
      throw new Error(`Webhook responded with HTTP ${res.status}`);
    }

    return {
      delivered: true,
      fallback: false,
      notificationStatus: 'sent',
      mode: 'webhook',
      statusCode: res.status,
    };
  }

  async function sendInquiryNotification(inquiry) {
    return circuitBreaker.execute(() => dispatchRaw(inquiry), {
      inquiryId: inquiry?.id,
    });
  }

  return {
    breaker: circuitBreaker,
    sendInquiryNotification,
    getState: () => circuitBreaker.getState(),
  };
}
