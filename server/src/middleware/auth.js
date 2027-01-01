/**
 * Session resolution and Role-Based Access Control (RBAC) middleware.
 * Supported roles: viewer, editor, admin.
 */
export function createAuthMiddleware({ sessionStore, cookieName = 'bita_sid' }) {
  async function attachSession(req, _res, next) {
    try {
      const sid = req.cookies?.[cookieName];
      if (!sid) {
        req.user = null;
        req.sessionId = null;
        return next();
      }
      const session = await sessionStore.getSession(sid);
      if (!session) {
        req.user = null;
        req.sessionId = null;
        return next();
      }
      req.user = {
        id: session.userId,
        email: session.email,
        fullName: session.fullName,
        role: session.role,
      };
      req.sessionId = sid;
      return next();
    } catch (err) {
      req.log?.warn({ err: err.message }, 'Failed to resolve session');
      req.user = null;
      req.sessionId = null;
      return next();
    }
  }

  function requireAuth(req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        requestId: req.id,
      });
    }
    return next();
  }

  function requireRole(...allowedRoles) {
    const allowedSet = new Set(allowedRoles);
    return function roleGuard(req, res, next) {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required',
          requestId: req.id,
        });
      }
      if (!allowedSet.has(req.user.role)) {
        return res.status(403).json({
          error: 'Forbidden: insufficient role permissions',
          requestId: req.id,
        });
      }
      return next();
    };
  }

  return {
    attachSession,
    requireAuth,
    requireRole,
  };
}
