import zlib from 'node:zlib';

const COMPRESSIBLE_RE = /^(text\/|application\/(json|javascript|xml|x-javascript)|image\/svg\+xml)/i;

/**
 * Brotli compression middleware using Node built-in zlib.brotliCompress
 * with gzip fallback when the client sends Accept-Encoding: gzip.
 */
export function createCompressionMiddleware({ minBytes = 256, brotliQuality = 4 } = {}) {
  return function compress(req, res, next) {
    if (req.method === 'HEAD') return next();

    const acceptEncoding = String(req.get('accept-encoding') || '').toLowerCase();
    const supportsBr = /\bbr\b/.test(acceptEncoding);
    const supportsGzip = /\bgzip\b/.test(acceptEncoding);

    if (!supportsBr && !supportsGzip) {
      return next();
    }

    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);
    const chunks = [];
    let bypassed = false;

    function shouldBypass() {
      if (bypassed) return true;
      if (res.getHeader('content-encoding')) return true;
      const contentType = String(res.getHeader('content-type') || '');
      if (!contentType || !COMPRESSIBLE_RE.test(contentType)) return true;
      return false;
    }

    function appendVaryAcceptEncoding() {
      const existing = res.getHeader('vary');
      if (!existing) {
        res.setHeader('Vary', 'Accept-Encoding');
      } else if (!String(existing).toLowerCase().includes('accept-encoding')) {
        res.setHeader('Vary', `${existing}, Accept-Encoding`);
      }
    }

    res.write = (chunk, encoding, cb) => {
      if (shouldBypass()) {
        bypassed = true;
        return originalWrite(chunk, encoding, cb);
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (typeof cb === 'function') cb();
      return true;
    };

    res.end = (chunk, encoding, cb) => {
      if (typeof chunk === 'function') {
        cb = chunk;
        chunk = undefined;
        encoding = undefined;
      } else if (typeof encoding === 'function') {
        cb = encoding;
        encoding = undefined;
      }

      if (shouldBypass() || res.statusCode === 204 || res.statusCode === 304) {
        bypassed = true;
        return originalEnd(chunk, encoding, cb);
      }

      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }

      const body = Buffer.concat(chunks);
      if (body.length < minBytes) {
        return originalEnd(body, cb);
      }

      appendVaryAcceptEncoding();

      const onCompressed = (err, compressed) => {
        if (err || !compressed || res.headersSent) {
          return originalEnd(body, cb);
        }
        res.setHeader('Content-Encoding', supportsBr ? 'br' : 'gzip');
        res.setHeader('Content-Length', String(compressed.length));
        return originalEnd(compressed, cb);
      };

      if (supportsBr) {
        zlib.brotliCompress(
          body,
          {
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality,
            },
          },
          onCompressed
        );
      } else {
        zlib.gzip(body, { level: zlib.constants.Z_DEFAULT_COMPRESSION }, onCompressed);
      }

      return true;
    };

    next();
  };
}
