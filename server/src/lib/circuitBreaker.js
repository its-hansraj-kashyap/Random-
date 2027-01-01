/**
 * Production CLOSED -> OPEN -> HALF_OPEN circuit breaker state machine
 * for protecting outbound webhook/notification calls and external dependencies.
 */
export function createCircuitBreaker({
  name = 'default',
  failureThreshold = 3,
  cooldownMs = 15000,
  halfOpenMaxProbes = 1,
  fallback = null,
  logger = null,
  now = () => Date.now(),
} = {}) {
  let state = 'CLOSED';
  let failures = 0;
  let successes = 0;
  let halfOpenProbes = 0;
  let openedAt = null;
  let nextAttemptAt = null;
  let lastError = null;
  let totalCalls = 0;
  let totalFailures = 0;
  let totalFallbacks = 0;
  let totalShortCircuits = 0;

  function transition(nextState, reason) {
    if (state === nextState) return;
    const previous = state;
    state = nextState;
    logger?.warn({ breaker: name, from: previous, to: nextState, reason }, 'Circuit breaker state transition');
  }

  function recordSuccess() {
    successes += 1;
    failures = 0;
    halfOpenProbes = 0;
    openedAt = null;
    nextAttemptAt = null;
    lastError = null;
    if (state === 'HALF_OPEN') {
      transition('CLOSED', 'probe succeeded');
    }
  }

  function recordFailure(err) {
    totalFailures += 1;
    failures += 1;
    lastError = err instanceof Error ? err.message : String(err);

    if (state === 'HALF_OPEN' || failures >= failureThreshold) {
      openedAt = now();
      nextAttemptAt = openedAt + cooldownMs;
      halfOpenProbes = 0;
      transition('OPEN', lastError);
    }
  }

  async function invokeFallback(err, fallbackContext) {
    totalFallbacks += 1;
    if (typeof fallback === 'function') {
      return fallback(err, { breaker: name, state, ...fallbackContext });
    }
    return {
      ok: false,
      fallback: true,
      breaker: name,
      state,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  async function execute(fn, fallbackContext = {}) {
    totalCalls += 1;
    const current = now();

    if (state === 'OPEN') {
      if (nextAttemptAt !== null && current >= nextAttemptAt) {
        transition('HALF_OPEN', 'cooldown elapsed');
        halfOpenProbes = 0;
      } else {
        totalShortCircuits += 1;
        const err = new Error(`Circuit breaker "${name}" is OPEN`);
        return invokeFallback(err, { shortCircuited: true, ...fallbackContext });
      }
    }

    if (state === 'HALF_OPEN') {
      if (halfOpenProbes >= halfOpenMaxProbes) {
        totalShortCircuits += 1;
        const err = new Error(`Circuit breaker "${name}" HALF_OPEN probe limit reached`);
        return invokeFallback(err, { shortCircuited: true, ...fallbackContext });
      }
      halfOpenProbes += 1;
    }

    try {
      const result = await fn();
      recordSuccess();
      return result;
    } catch (err) {
      recordFailure(err);
      return invokeFallback(err, { shortCircuited: false, ...fallbackContext });
    }
  }

  function getState() {
    return {
      name,
      state,
      failures,
      successes,
      failureThreshold,
      cooldownMs,
      totalCalls,
      totalFailures,
      totalFallbacks,
      totalShortCircuits,
      openedAt: openedAt ? new Date(openedAt).toISOString() : null,
      nextAttemptAt: nextAttemptAt ? new Date(nextAttemptAt).toISOString() : null,
      lastError,
    };
  }

  function reset() {
    state = 'CLOSED';
    failures = 0;
    halfOpenProbes = 0;
    openedAt = null;
    nextAttemptAt = null;
    lastError = null;
  }

  return {
    name,
    execute,
    getState,
    reset,
  };
}
