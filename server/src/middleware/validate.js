/**
 * Zod request validation middleware for body, query, and route params.
 */
export function validate(schema, source = 'body') {
  return function validateMiddleware(req, res, next) {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return res.status(400).json({
        error: 'Validation failed',
        details,
        requestId: req.id,
      });
    }
    req[`validated_${source}`] = parsed.data;
    if (source === 'body') {
      req.body = parsed.data;
    }
    return next();
  };
}
