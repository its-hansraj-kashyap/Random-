export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'Not Found',
    path: req.originalUrl,
    requestId: req.id,
  });
}

export function createErrorHandler({ isProd = false } = {}) {
  // eslint-disable-next-line no-unused-vars
  return function errorHandler(err, req, res, _next) {
    if (res.headersSent) {
      return;
    }

    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Malformed JSON body',
        requestId: req.id,
      });
    }

    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'Request payload too large',
        requestId: req.id,
      });
    }

    const status =
      Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
          ? err.status
          : 500;

    req.log?.error({ err: err?.message, status }, 'Unhandled request error');

    res.status(status).json({
      error: status >= 500 && isProd ? 'Internal Server Error' : err?.message || 'Error',
      requestId: req.id,
    });
  };
}
