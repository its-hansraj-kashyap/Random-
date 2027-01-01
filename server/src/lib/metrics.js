export const DEFAULT_BUCKETS_SECONDS = Object.freeze([
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
]);

const MAX_RECENT_SAMPLES = 2000;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return Number(sorted[Math.min(sorted.length - 1, Math.max(0, idx))].toFixed(3));
}

function escapeLabel(val) {
  return String(val).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function stateToNumeric(state) {
  if (state === 'CLOSED') return 0;
  if (state === 'HALF_OPEN') return 1;
  if (state === 'OPEN') return 2;
  return -1;
}

/**
 * Lightweight Prometheus-compatible metrics registry tracking request duration
 * histogram buckets, error rates, and p50/p95/p99 latency summaries.
 */
export function createMetricsRegistry({ buckets = DEFAULT_BUCKETS_SECONDS } = {}) {
  const startedAt = Date.now();
  const routeCounters = new Map(); // `${method}|${route}|${status}` -> count
  const histogramCounts = new Array(buckets.length + 1).fill(0); // +Inf at end
  let durationSumSeconds = 0;
  let totalRequests = 0;
  let totalErrors5xx = 0;
  let totalErrors4xx = 0;
  const recentMs = [];

  function recordRequest({ method, route, statusCode, durationMs }) {
    const safeMethod = String(method || 'UNKNOWN').toUpperCase();
    const safeRoute = String(route || 'unmatched');
    const safeStatus = Number(statusCode) || 0;
    const safeMs = Math.max(0, Number(durationMs) || 0);
    const seconds = safeMs / 1000;

    totalRequests += 1;
    if (safeStatus >= 500) totalErrors5xx += 1;
    else if (safeStatus >= 400) totalErrors4xx += 1;

    const key = `${safeMethod}|${safeRoute}|${safeStatus}`;
    routeCounters.set(key, (routeCounters.get(key) || 0) + 1);

    durationSumSeconds += seconds;
    for (let i = 0; i < buckets.length; i += 1) {
      if (seconds <= buckets[i]) {
        histogramCounts[i] += 1;
      }
    }
    histogramCounts[buckets.length] += 1; // +Inf

    recentMs.push(safeMs);
    if (recentMs.length > MAX_RECENT_SAMPLES) {
      recentMs.shift();
    }
  }

  function getSummary({ cacheStats = null, breakerStates = [], queueStats = null } = {}) {
    const sorted = [...recentMs].sort((a, b) => a - b);
    const errorRate5xx =
      totalRequests === 0 ? 0 : Number((totalErrors5xx / totalRequests).toFixed(4));
    const errorRateAll =
      totalRequests === 0
        ? 0
        : Number(((totalErrors5xx + totalErrors4xx) / totalRequests).toFixed(4));

    return {
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      totalRequests,
      totalErrors4xx,
      totalErrors5xx,
      errorRate: errorRate5xx,
      errorRateAll,
      latencyMs: {
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        samples: sorted.length,
      },
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      cacheHitRate: cacheStats ? cacheStats.hitRate : 0,
      cache: cacheStats,
      circuitBreakers: breakerStates,
      queue: queueStats,
    };
  }

  function renderPrometheus({ cacheStats = null, breakerStates = [], queueStats = null } = {}) {
    const lines = [
      '# HELP http_requests_total Total number of HTTP requests processed.',
      '# TYPE http_requests_total counter',
    ];

    for (const [key, count] of routeCounters.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${count}`
      );
    }

    lines.push(
      '# HELP http_errors_total Total number of HTTP 5xx server errors.',
      '# TYPE http_errors_total counter',
      `http_errors_total ${totalErrors5xx}`,
      '# HELP http_request_duration_seconds HTTP request duration histogram in seconds.',
      '# TYPE http_request_duration_seconds histogram'
    );

    for (let i = 0; i < buckets.length; i += 1) {
      lines.push(
        `http_request_duration_seconds_bucket{le="${buckets[i]}"} ${histogramCounts[i]}`
      );
    }
    lines.push(
      `http_request_duration_seconds_bucket{le="+Inf"} ${histogramCounts[buckets.length]}`,
      `http_request_duration_seconds_sum ${durationSumSeconds.toFixed(6)}`,
      `http_request_duration_seconds_count ${totalRequests}`
    );

    if (cacheStats) {
      lines.push(
        '# HELP cache_hits_total Total cache hits.',
        '# TYPE cache_hits_total counter',
        `cache_hits_total ${cacheStats.hits}`,
        '# HELP cache_misses_total Total cache misses.',
        '# TYPE cache_misses_total counter',
        `cache_misses_total ${cacheStats.misses}`,
        '# HELP cache_hit_ratio Cache hit ratio (0 to 1).',
        '# TYPE cache_hit_ratio gauge',
        `cache_hit_ratio ${cacheStats.hitRate}`
      );
    }

    if (Array.isArray(breakerStates) && breakerStates.length > 0) {
      lines.push(
        '# HELP circuit_breaker_state Circuit breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN).',
        '# TYPE circuit_breaker_state gauge'
      );
      for (const b of breakerStates) {
        lines.push(
          `circuit_breaker_state{name="${escapeLabel(b.name)}"} ${stateToNumeric(b.state)}`
        );
      }
    }

    if (queueStats) {
      lines.push(
        '# HELP job_queue_depth Number of queued background jobs.',
        '# TYPE job_queue_depth gauge',
        `job_queue_depth{status="queued"} ${queueStats.queued ?? 0}`,
        `job_queue_depth{status="dead"} ${queueStats.dead ?? 0}`
      );
    }

    lines.push(
      '# HELP process_uptime_seconds Process uptime in seconds.',
      '# TYPE process_uptime_seconds gauge',
      `process_uptime_seconds ${Math.round((Date.now() - startedAt) / 1000)}`,
      ''
    );

    return lines.join('\n');
  }

  return {
    buckets,
    recordRequest,
    getSummary,
    renderPrometheus,
  };
}
