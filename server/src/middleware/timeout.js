/**
 * Configurable per-request timeout middleware returning HTTP 504 Gateway Timeout
 * before upstream proxies hang indefinitely.
 */
export function createTimeoutMiddleware({ timeoutMs = 5000 } = {}) {
  return function requestTimeout(req, res, next) {
    if (timeoutMs <= 0) return next();

    req.timedOut = false;
    const timer = setTimeout(() => {
      if (res.headersSent || res.writableEnded) return;
      req.timedOut = true;
      req.log?.warn({ timeoutMs, path: req.originalUrl }, 'Request timed out');
      res.status(504).json({
        error: 'Gateway Timeout',
        timeoutMs,
        requestId: req.id,
      });
    }, timeoutMs);

    // Do not keep Node event loop alive solely for a pending timer
    timer.unref?.();

    const clear = () => clearTimeout(timer);
    res.on('finish', clear);
    res.on('close', clear);

    next();
  };
}
