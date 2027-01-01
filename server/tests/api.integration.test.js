import assert from 'node:assert/strict';
import http from 'node:http';
import { Writable } from 'node:stream';
import { describe, it } from 'node:test';
import zlib from 'node:zlib';
import supertest from 'supertest';

import { createApp } from '../src/app.js';
import { createCircuitBreaker } from '../src/lib/circuitBreaker.js';
import { createLogger } from '../src/lib/logger.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { createJobQueue } from '../src/lib/queue.js';

const DEMO_USERS = {
  admin: { email: 'admin@bitacloudinfotech.com', password: 'Admin!Dev2027' },
  editor: { email: 'editor@bitacloudinfotech.com', password: 'Editor!Dev2027' },
  viewer: { email: 'viewer@bitacloudinfotech.com', password: 'Viewer!Dev2027' },
};

const VALID_INQUIRY = {
  name: 'Ada Lovelace',
  company: 'Analytical Engines Ltd',
  email: 'ada@analytical.example',
  jobTitle: 'VP Engineering',
  service: 'Microsoft Fabric Lakehouse',
  message: 'We need a production lakehouse migration with sub-second analytics.',
};

function makeLogCapture() {
  const chunks = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString('utf8'));
      callback();
    },
  });
  return {
    stream,
    getText: () => chunks.join(''),
    getLines: () =>
      chunks
        .join('')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
  };
}

async function loginAs(agent, role) {
  const creds = DEMO_USERS[role];
  const res = await agent.post('/api/v1/auth/login').send(creds);
  assert.equal(res.status, 200, `Expected ${role} login to return 200, got ${res.status}`);
  return res;
}

function rawHttpGet(baseUrl, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: 'GET',
        headers,
      },
      (res) => {
        const buffers = [];
        res.on('data', (chunk) => buffers.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(buffers),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('BITA Cloud API integration suite', () => {
  it('returns 200 for /healthz and /readyz with expected status payloads', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);

      const health = await request.get('/healthz');
      assert.equal(health.status, 200);
      assert.equal(health.body.status, 'ok');
      assert.equal(typeof health.body.uptimeSeconds, 'number');

      const ready = await request.get('/readyz');
      assert.equal(ready.status, 200);
      assert.equal(ready.body.status, 'ready');
      assert.equal(ready.body.checks.cache.ok, true);
      assert.equal(ready.body.checks.database.ok, true);
    } finally {
      await app.locals.close();
    }
  });

  it('paginates /api/v1/services and /api/v1/cases with page, limit, total, totalPages, hasNext', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);

      const svcP1 = await request.get('/api/v1/services?page=1&limit=2');
      assert.equal(svcP1.status, 200);
      assert.equal(svcP1.body.page, 1);
      assert.equal(svcP1.body.limit, 2);
      assert.equal(svcP1.body.items.length, 2);
      assert.ok(svcP1.body.total > 2);
      assert.equal(svcP1.body.totalPages, Math.ceil(svcP1.body.total / 2));
      assert.equal(svcP1.body.hasNext, true);
      assert.equal(svcP1.body.hasPrev, false);
      assert.ok(Array.isArray(svcP1.body.items[0].deliverables));

      const svcP2 = await request.get('/api/v1/services?page=2&limit=2');
      assert.equal(svcP2.status, 200);
      assert.equal(svcP2.body.page, 2);
      assert.equal(svcP2.body.hasPrev, true);
      assert.notEqual(svcP2.body.items[0].slug, svcP1.body.items[0].slug);

      // Clamp excessive limit to 50 max
      const svcClamped = await request.get('/api/v1/services?page=1&limit=999');
      assert.equal(svcClamped.status, 200);
      assert.equal(svcClamped.body.limit, 50);

      const casesP1 = await request.get('/api/v1/cases?page=1&limit=2');
      assert.equal(casesP1.status, 200);
      assert.equal(casesP1.body.page, 1);
      assert.equal(casesP1.body.limit, 2);
      assert.equal(casesP1.body.items.length, 2);
      assert.ok(casesP1.body.total >= 2);
      assert.equal(casesP1.body.totalPages, Math.ceil(casesP1.body.total / 2));
      assert.equal(typeof casesP1.body.hasNext, 'boolean');
    } finally {
      await app.locals.close();
    }
  });

  it('filters catalog via ?q= and returns clean empty items: [] on zero matches', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);

      const matched = await request.get('/api/v1/services?q=fabric');
      assert.equal(matched.status, 200);
      assert.ok(matched.body.items.length >= 1);
      assert.ok(
        matched.body.items.every((item) =>
          `${item.title} ${item.summary} ${item.category} ${(item.deliverables || []).join(' ')}`
            .toLowerCase()
            .includes('fabric')
        )
      );

      const emptyServices = await request.get('/api/v1/services?q=nonexistent_zzz_99999');
      assert.equal(emptyServices.status, 200);
      assert.deepEqual(emptyServices.body.items, []);
      assert.equal(emptyServices.body.total, 0);
      assert.equal(emptyServices.body.totalPages, 0);
      assert.equal(emptyServices.body.hasNext, false);

      const emptyCases = await request.get('/api/v1/cases?q=nonexistent_zzz_99999');
      assert.equal(emptyCases.status, 200);
      assert.deepEqual(emptyCases.body.items, []);
      assert.equal(emptyCases.body.total, 0);
    } finally {
      await app.locals.close();
    }
  });

  it('serves X-Cache MISS then HIT and invalidates on admin cache flush', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const adminAgent = supertest.agent(app);

      const first = await adminAgent.get('/api/v1/services?page=1&limit=3');
      assert.equal(first.status, 200);
      assert.equal(first.headers['x-cache'], 'MISS');

      const second = await adminAgent.get('/api/v1/services?page=1&limit=3');
      assert.equal(second.status, 200);
      assert.equal(second.headers['x-cache'], 'HIT');
      assert.deepEqual(second.body, first.body);

      await loginAs(adminAgent, 'admin');
      const flush = await adminAgent.post('/api/v1/cache/flush');
      assert.equal(flush.status, 200);
      assert.equal(flush.body.ok, true);
      assert.ok(flush.body.removedKeys >= 1);

      // Session survives cache flush (sess: prefix preserved)
      const meAfterFlush = await adminAgent.get('/api/v1/auth/me');
      assert.equal(meAfterFlush.status, 200);
      assert.equal(meAfterFlush.body.user.role, 'admin');

      const third = await adminAgent.get('/api/v1/services?page=1&limit=3');
      assert.equal(third.status, 200);
      assert.equal(third.headers['x-cache'], 'MISS');
    } finally {
      await app.locals.close();
    }
  });

  it('compresses JSON responses with Brotli when Accept-Encoding: br is sent', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      await withServer(app, async (baseUrl) => {
        const res = await rawHttpGet(baseUrl, '/api/v1/services?page=1&limit=10', {
          'Accept-Encoding': 'br',
        });
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers['content-encoding'], 'br');
        assert.match(String(res.headers.vary || ''), /accept-encoding/i);

        const decompressed = zlib.brotliDecompressSync(res.body).toString('utf8');
        const parsed = JSON.parse(decompressed);
        assert.ok(Array.isArray(parsed.items));
        assert.ok(parsed.items.length >= 1);
      });
    } finally {
      await app.locals.close();
    }
  });

  it('safely neutralizes SQL injection payloads with zero data leaks', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);
      const payloads = [
        "' OR 1=1 --",
        "'; DROP TABLE services; --",
        "' UNION SELECT password_hash, email, role, null, null, null FROM users --",
      ];

      for (const payload of payloads) {
        const encoded = encodeURIComponent(payload);
        const svcRes = await request.get(`/api/v1/services?q=${encoded}`);
        assert.equal(svcRes.status, 200);
        assert.deepEqual(svcRes.body.items, []);
        assert.equal(svcRes.body.total, 0);
        assert.doesNotMatch(JSON.stringify(svcRes.body), /argon2id|passwordHash|password_hash|sql syntax/i);

        const caseRes = await request.get(`/api/v1/cases?q=${encoded}`);
        assert.equal(caseRes.status, 200);
        assert.deepEqual(caseRes.body.items, []);
        assert.doesNotMatch(JSON.stringify(caseRes.body), /argon2id|passwordHash|password_hash|sql syntax/i);
      }

      // Invalid sort column rejected cleanly by Zod allowlist
      const badSort = await request.get('/api/v1/services?sort=id;DROP%20TABLE%20users');
      assert.equal(badSort.status, 400);
      assert.doesNotMatch(JSON.stringify(badSort.body), /stack|DROP TABLE/i);
    } finally {
      await app.locals.close();
    }
  });

  it('hashes passwords with Argon2id, sets HttpOnly SameSite=Strict cookie, serves /me, and invalidates on logout', async () => {
    const hash = await hashPassword('CorrectHorseBatteryStaple!99');
    assert.ok(hash.startsWith('$argon2id$'));
    assert.equal(await verifyPassword(hash, 'CorrectHorseBatteryStaple!99'), true);
    assert.equal(await verifyPassword(hash, 'WrongPassword'), false);
    assert.equal(await verifyPassword('not-argon2-hash', 'anything'), false);

    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const agent = supertest.agent(app);

      const badLogin = await agent
        .post('/api/v1/auth/login')
        .send({ email: DEMO_USERS.admin.email, password: 'wrong-password' });
      assert.equal(badLogin.status, 401);

      const loginRes = await loginAs(agent, 'admin');
      const setCookie = (loginRes.headers['set-cookie'] || []).join('; ');
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Strict/i);
      assert.equal(loginRes.body.user.passwordHash, undefined);
      assert.equal(loginRes.body.user.role, 'admin');

      const meRes = await agent.get('/api/v1/auth/me');
      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.user.email, DEMO_USERS.admin.email);
      assert.equal(meRes.body.user.role, 'admin');

      const logoutRes = await agent.post('/api/v1/auth/logout');
      assert.equal(logoutRes.status, 200);
      assert.equal(logoutRes.body.ok, true);

      const meAfterLogout = await agent.get('/api/v1/auth/me');
      assert.equal(meAfterLogout.status, 401);
    } finally {
      await app.locals.close();
    }
  });

  it('enforces RBAC across unauthenticated, viewer, editor, and admin roles', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const anon = supertest(app);
      const viewer = supertest.agent(app);
      const editor = supertest.agent(app);
      const admin = supertest.agent(app);

      // Seed one inquiry via public POST
      const created = await anon.post('/api/v1/inquiries').send(VALID_INQUIRY);
      assert.equal(created.status, 201);
      const inquiryId = created.body.inquiry.id;

      // Unauthenticated -> 401
      assert.equal((await anon.get('/api/v1/inquiries')).status, 401);
      assert.equal((await anon.patch(`/api/v1/inquiries/${inquiryId}`).send({ status: 'reviewing' })).status, 401);
      assert.equal((await anon.delete(`/api/v1/inquiries/${inquiryId}`)).status, 401);
      assert.equal((await anon.post('/api/v1/cache/flush')).status, 401);

      // Viewer -> 403 on inquiries & admin endpoints
      await loginAs(viewer, 'viewer');
      assert.equal((await viewer.get('/api/v1/inquiries')).status, 403);
      assert.equal((await viewer.patch(`/api/v1/inquiries/${inquiryId}`).send({ status: 'reviewing' })).status, 403);
      assert.equal((await viewer.delete(`/api/v1/inquiries/${inquiryId}`)).status, 403);
      assert.equal((await viewer.post('/api/v1/cache/flush')).status, 403);

      // Editor -> 200 on GET/PATCH inquiries, 403 on DELETE & cache flush
      await loginAs(editor, 'editor');
      const editorList = await editor.get('/api/v1/inquiries');
      assert.equal(editorList.status, 200);
      assert.ok(editorList.body.items.some((i) => i.id === inquiryId));

      const editorPatch = await editor
        .patch(`/api/v1/inquiries/${inquiryId}`)
        .send({ status: 'reviewing' });
      assert.equal(editorPatch.status, 200);
      assert.equal(editorPatch.body.inquiry.status, 'reviewing');

      assert.equal((await editor.delete(`/api/v1/inquiries/${inquiryId}`)).status, 403);
      assert.equal((await editor.post('/api/v1/cache/flush')).status, 403);

      // Admin -> 200 on DELETE & cache flush
      await loginAs(admin, 'admin');
      const flushRes = await admin.post('/api/v1/cache/flush');
      assert.equal(flushRes.status, 200);
      assert.equal(flushRes.body.ok, true);

      const delRes = await admin.delete(`/api/v1/inquiries/${inquiryId}`);
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.ok, true);
    } finally {
      await app.locals.close();
    }
  });

  it('deduplicates POST /api/v1/inquiries with Idempotency-Key and rejects payload mismatch', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);
      const admin = supertest.agent(app);
      const idemKey = 'idem-test-key-001';

      const first = await request
        .post('/api/v1/inquiries')
        .set('Idempotency-Key', idemKey)
        .send(VALID_INQUIRY);
      assert.equal(first.status, 201);
      assert.equal(first.headers['idempotent-replayed'], undefined);

      const replay = await request
        .post('/api/v1/inquiries')
        .set('Idempotency-Key', idemKey)
        .send(VALID_INQUIRY);
      assert.equal(replay.status, 201);
      assert.equal(replay.headers['idempotent-replayed'], 'true');
      assert.equal(replay.body.inquiry.id, first.body.inquiry.id);

      // Different body with same key -> 409 Conflict
      const mismatch = await request
        .post('/api/v1/inquiries')
        .set('Idempotency-Key', idemKey)
        .send({ ...VALID_INQUIRY, company: 'Different Corp' });
      assert.equal(mismatch.status, 409);

      // Confirm only 1 inquiry row was inserted
      await loginAs(admin, 'admin');
      const list = await admin.get('/api/v1/inquiries');
      assert.equal(list.status, 200);
      assert.equal(list.body.total, 1);
    } finally {
      await app.locals.close();
    }
  });

  it('rate limits requests returning 429 with Retry-After after threshold', async () => {
    const app = await createApp({
      logStream: makeLogCapture().stream,
      rateLimits: { windowMs: 60_000, generalMax: 3, authMax: 10, inquiryMax: 10 },
    });
    try {
      const request = supertest(app);
      assert.equal((await request.get('/api/v1/services')).status, 200);
      assert.equal((await request.get('/api/v1/services')).status, 200);
      assert.equal((await request.get('/api/v1/services')).status, 200);

      const limited = await request.get('/api/v1/services');
      assert.equal(limited.status, 429);
      assert.ok(limited.headers['retry-after'], 'Expected Retry-After header on 429 response');
      assert.ok(Number(limited.headers['retry-after']) >= 1);
    } finally {
      await app.locals.close();
    }
  });

  it('opens circuit breaker after repeated failures and serves fallback without crashing', async () => {
    let calls = 0;
    const breaker = createCircuitBreaker({
      name: 'test-webhook',
      failureThreshold: 2,
      cooldownMs: 60_000,
      fallback: (_err, ctx) => ({
        ok: false,
        delivered: false,
        fallback: true,
        shortCircuited: Boolean(ctx.shortCircuited),
        notificationStatus: 'queued_retry',
      }),
    });

    const app = await createApp({
      logStream: makeLogCapture().stream,
      breaker,
      notifierFn: async () => {
        calls += 1;
        throw new Error('Upstream webhook unavailable');
      },
    });

    try {
      const request = supertest(app);

      const r1 = await request.post('/api/v1/inquiries').send(VALID_INQUIRY);
      assert.equal(r1.status, 201);
      assert.equal(r1.body.notification.fallback, true);
      assert.equal(r1.body.notification.breakerState, 'CLOSED');

      const r2 = await request.post('/api/v1/inquiries').send({
        ...VALID_INQUIRY,
        email: 'second@analytical.example',
      });
      assert.equal(r2.status, 201);
      assert.equal(r2.body.notification.fallback, true);
      assert.equal(r2.body.notification.breakerState, 'OPEN');
      assert.equal(calls, 2);

      // Third request short-circuits immediately without invoking failing notifier
      const r3 = await request.post('/api/v1/inquiries').send({
        ...VALID_INQUIRY,
        email: 'third@analytical.example',
      });
      assert.equal(r3.status, 201);
      assert.equal(r3.body.notification.fallback, true);
      assert.equal(r3.body.notification.breakerState, 'OPEN');
      assert.equal(calls, 2);
    } finally {
      await app.locals.close();
    }
  });

  it('enqueues, processes, retries with backoff, moves to DLQ, and exposes job status', async () => {
    let fakeNow = Date.now();
    const queue = createJobQueue({
      maxAttempts: 2,
      baseBackoffMs: 100,
      now: () => fakeNow,
    });
    const app = await createApp({
      logStream: makeLogCapture().stream,
      queue,
    });

    try {
      const editor = supertest.agent(app);
      await loginAs(editor, 'editor');

      // Enqueue a job via API
      const enqueueOk = await editor
        .post('/api/v1/jobs')
        .send({ type: 'warm_catalog_cache', payload: { source: 'qa' } });
      assert.equal(enqueueOk.status, 202);
      const okJobId = enqueueOk.body.job.id;

      // Process successfully
      const processed = await app.locals.queue.processNext(app.locals.handlers);
      assert.equal(processed.id, okJobId);
      assert.equal(processed.status, 'completed');

      // Enqueue a flaky job that succeeds on retry #2
      let flakyAttempts = 0;
      const retryJob = await app.locals.queue.enqueue('generate_audit_report', { scope: 'retry' });
      const customHandlers = {
        generate_audit_report: async () => {
          flakyAttempts += 1;
          if (flakyAttempts === 1) throw new Error('Transient failure');
          return { reportReady: true };
        },
        send_inquiry_notification: async () => {
          throw new Error('Permanent failure');
        },
      };

      const firstTry = await app.locals.queue.processNext(customHandlers);
      assert.equal(firstTry.id, retryJob.id);
      assert.equal(firstTry.status, 'queued');
      assert.equal(firstTry.attempts, 1);

      // Before backoff elapses, job is not ready
      assert.equal(await app.locals.queue.processNext(customHandlers), null);

      // Advance clock past backoff window -> succeeds on attempt 2
      fakeNow += 150;
      const secondTry = await app.locals.queue.processNext(customHandlers);
      assert.equal(secondTry.id, retryJob.id);
      assert.equal(secondTry.status, 'completed');
      assert.equal(secondTry.attempts, 2);

      // Enqueue a permanently failing job with maxAttempts: 1 -> DLQ
      const deadJob = await app.locals.queue.enqueue(
        'send_inquiry_notification',
        { id: 'dead-test' },
        { maxAttempts: 1 }
      );
      const deadProcessed = await app.locals.queue.processNext(customHandlers);
      assert.equal(deadProcessed.id, deadJob.id);
      assert.equal(deadProcessed.status, 'dead');

      const dlq = await app.locals.queue.getDlq();
      assert.ok(dlq.some((j) => j.id === deadJob.id));

      // Verify API exposes job statuses and stats
      const jobsRes = await editor.get('/api/v1/jobs?page=1&limit=20');
      assert.equal(jobsRes.status, 200);
      assert.ok(jobsRes.body.items.some((j) => j.id === okJobId && j.status === 'completed'));
      assert.ok(jobsRes.body.items.some((j) => j.id === retryJob.id && j.status === 'completed'));
      assert.ok(jobsRes.body.items.some((j) => j.id === deadJob.id && j.status === 'dead'));
      assert.equal(jobsRes.body.stats.dead, 1);
    } finally {
      await app.locals.close();
    }
  });

  it('returns 504 Gateway Timeout when a slow handler exceeds configured timeout', async () => {
    const app = await createApp({
      logStream: makeLogCapture().stream,
      requestTimeoutMs: 60,
      onRegisterRoutes(instance) {
        instance.get('/api/v1/__slow', (_req, res) => {
          const t = setTimeout(() => {
            if (!res.headersSent) res.status(200).json({ ok: true });
          }, 250);
          t.unref?.();
        });
      },
    });

    try {
      const request = supertest(app);
      const res = await request.get('/api/v1/__slow');
      assert.equal(res.status, 504);
      assert.match(String(res.body.error || ''), /timeout/i);
    } finally {
      await app.locals.close();
    }
  });

  it('exposes Prometheus histogram buckets on /metrics and numeric p95 on /api/v1/metrics/summary', async () => {
    const app = await createApp({ logStream: makeLogCapture().stream });
    try {
      const request = supertest(app);

      await request.get('/api/v1/services');
      await request.get('/api/v1/cases');

      const prom = await request.get('/metrics');
      assert.equal(prom.status, 200);
      assert.match(prom.headers['content-type'], /text\/plain/);
      assert.match(prom.text, /# TYPE http_request_duration_seconds histogram/);
      assert.match(prom.text, /http_request_duration_seconds_bucket\{le="0\.05"\}/);
      assert.match(prom.text, /http_request_duration_seconds_bucket\{le="\+Inf"\}/);
      assert.match(prom.text, /circuit_breaker_state\{name="inquiry_webhook"\}/);
      assert.match(prom.text, /cache_hit_ratio/);

      const summary = await request.get('/api/v1/metrics/summary');
      assert.equal(summary.status, 200);
      assert.equal(typeof summary.body.p95, 'number');
      assert.equal(typeof summary.body.latencyMs.p95, 'number');
      assert.ok(summary.body.totalRequests >= 2);
      assert.equal(typeof summary.body.cacheHitRate, 'number');
    } finally {
      await app.locals.close();
    }
  });

  it('redacts sensitive keys in structured JSON logs', async () => {
    const capture = makeLogCapture();
    const logger = createLogger({ level: 'info', service: 'qa-test', destination: capture.stream });

    logger.info(
      {
        authorization: 'Bearer super-secret-token',
        cookie: 'bita_sid=opaque-session-id',
        password: 'PlaintextPassword!123',
        apiKey: 'sk-live-secret-key',
        secret: 'top-secret-value',
        'x-api-key': 'header-secret',
        req: {
          headers: {
            authorization: 'Bearer nested-token',
            cookie: 'bita_sid=nested-sid',
            'x-api-key': 'nested-api-key',
          },
        },
        body: {
          password: 'NestedPassword!456',
          apiKey: 'nested-key',
          secret: 'nested-secret',
        },
      },
      'Redaction verification event'
    );

    const raw = capture.getText();
    const parsed = capture.getLines();
    assert.equal(parsed.length, 1);

    // Ensure every secret value is completely absent from serialized JSON log output
    const forbidden = [
      'super-secret-token',
      'opaque-session-id',
      'PlaintextPassword!123',
      'sk-live-secret-key',
      'top-secret-value',
      'header-secret',
      'nested-token',
      'nested-sid',
      'nested-api-key',
      'NestedPassword!456',
      'nested-key',
      'nested-secret',
    ];
    for (const secretValue of forbidden) {
      assert.equal(raw.includes(secretValue), false, `Log leaked secret: ${secretValue}`);
    }

    assert.equal(parsed[0].authorization, '[REDACTED]');
    assert.equal(parsed[0].cookie, '[REDACTED]');
    assert.equal(parsed[0].password, '[REDACTED]');
    assert.equal(parsed[0].apiKey, '[REDACTED]');
    assert.equal(parsed[0].secret, '[REDACTED]');
    assert.equal(parsed[0]['x-api-key'], '[REDACTED]');
    assert.equal(parsed[0].req.headers.authorization, '[REDACTED]');
    assert.equal(parsed[0].req.headers.cookie, '[REDACTED]');
    assert.equal(parsed[0].body.password, '[REDACTED]');
  });
});
