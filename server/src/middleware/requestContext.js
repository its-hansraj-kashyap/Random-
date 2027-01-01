import crypto from 'node:crypto';
import { SpanStatusCode } from '@opentelemetry/api';
import { getTracer } from '../telemetry.js';

const SAFE_REQ_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

/**
 * Attaches X-Request-ID correlation, structured req.log child logger,
 * OpenTelemetry request span, and p50/p95/p99 latency metric recording.
 */
export function createRequestContext({ logger, metrics }) {
  return function requestContext(req, res, next) {
    const incomingId = req.get('x-request-id');
    const reqId =
      incomingId && SAFE_REQ_ID_RE.test(incomingId)
        ? incomingId
        : crypto.randomUUID();

    req.id = reqId;
    req.log = logger.child({ reqId });
    res.setHeader('X-Request-ID', reqId);

    const startNs = process.hrtime.bigint();
    const tracer = getTracer();
    const span = tracer.startSpan(`HTTP ${req.method} ${req.path}`, {
      attributes: {
        'http.method': req.method,
        'http.target': req.originalUrl || req.url,
        'http.request_id': reqId,
      },
    });

    let recorded = false;
    function finalize(event) {
      if (recorded) return;
      recorded = true;

      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      const routePath = req.route?.path
        ? `${req.baseUrl || ''}${req.route.path}`
        : req.path || 'unmatched';
      const statusCode = res.statusCode || 500;

      metrics?.recordRequest({
        method: req.method,
        route: routePath,
        statusCode,
        durationMs,
      });

      span.setAttribute('http.status_code', statusCode);
      span.setAttribute('http.route', routePath);
      if (statusCode >= 500) {
        span.setStatus({ code: SpanStatusCode.ERROR });
      } else {
        span.setStatus({ code: SpanStatusCode.OK });
      }
      span.end();

      req.log.info(
        {
          event,
          method: req.method,
          path: routePath,
          statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          ip: req.ip,
        },
        'HTTP request completed'
      );
    }

    res.on('finish', () => finalize('finish'));
    res.on('close', () => finalize('close'));

    next();
  };
}
