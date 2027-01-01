import { SpanStatusCode, trace } from '@opentelemetry/api';

let sdkInstance = null;
let initialized = false;
let otelActive = false;

/**
 * Initializes OpenTelemetry SDK when OTEL_EXPORTER_OTLP_ENDPOINT is configured.
 * Falls back cleanly to @opentelemetry/api no-op tracer otherwise.
 */
export async function initTelemetry(config, logger) {
  if (initialized) {
    return { active: otelActive };
  }
  initialized = true;

  if (!config?.OTEL_EXPORTER_OTLP_ENDPOINT) {
    otelActive = false;
    return { active: false };
  }

  try {
    const [{ NodeSDK }, { OTLPTraceExporter }, { resourceFromAttributes }, { ATTR_SERVICE_NAME }] =
      await Promise.all([
        import('@opentelemetry/sdk-node'),
        import('@opentelemetry/exporter-trace-otlp-http'),
        import('@opentelemetry/resources'),
        import('@opentelemetry/semantic-conventions'),
      ]);

    const exporter = new OTLPTraceExporter({
      url: `${config.OTEL_EXPORTER_OTLP_ENDPOINT.replace(/\/$/, '')}/v1/traces`,
    });

    const sdk = new NodeSDK({
      resource: resourceFromAttributes({
        [ATTR_SERVICE_NAME]: config.OTEL_SERVICE_NAME || 'bita-cloud-api',
      }),
      traceExporter: exporter,
    });

    await sdk.start();
    sdkInstance = sdk;
    otelActive = true;
    logger?.info({ endpoint: config.OTEL_EXPORTER_OTLP_ENDPOINT }, 'OpenTelemetry SDK started');
    return { active: true };
  } catch (err) {
    otelActive = false;
    logger?.warn({ err: err.message }, 'OpenTelemetry SDK failed to start; falling back to no-op tracer');
    return { active: false };
  }
}

export function getTracer(name = 'bita-cloud-api') {
  return trace.getTracer(name);
}

/**
 * Runs an async or sync function inside an OpenTelemetry span.
 */
export async function withSpan(spanName, attributes = {}, fn) {
  const tracer = getTracer();
  return tracer.startActiveSpan(spanName, { attributes }, async (span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err) {
      span.recordException(err);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      span.end();
    }
  });
}

export async function shutdownTelemetry() {
  if (sdkInstance) {
    try {
      await sdkInstance.shutdown();
    } finally {
      sdkInstance = null;
      otelActive = false;
      initialized = false;
    }
  }
}
