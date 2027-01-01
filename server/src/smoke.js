import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from './app.js';
import { hashPassword, verifyPassword } from './lib/password.js';

async function runSmoke() {
  // 1. Verify Argon2id works in this Node 22 environment
  const hash = await hashPassword('SmokeTest!2027');
  assert.ok(hash.startsWith('$argon2id$'), 'Expected argon2id hash prefix');
  assert.equal(await verifyPassword(hash, 'SmokeTest!2027'), true);
  assert.equal(await verifyPassword(hash, 'WrongPassword'), false);

  // 2. Boot app with ephemeral port and verify core endpoints
  const app = await createApp({
    configOverrides: { NODE_ENV: 'test', LOG_LEVEL: 'silent' },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);

    const ready = await fetch(`${base}/readyz`);
    assert.equal(ready.status, 200);

    const svc1 = await fetch(`${base}/api/v1/services?page=1&limit=2`);
    assert.equal(svc1.status, 200);
    assert.equal(svc1.headers.get('x-cache'), 'MISS');
    const svc1Body = await svc1.json();
    assert.equal(svc1Body.items.length, 2);
    assert.equal(svc1Body.total, 6);

    const svc2 = await fetch(`${base}/api/v1/services?page=1&limit=2`);
    assert.equal(svc2.headers.get('x-cache'), 'HIT');

    const metricsRes = await fetch(`${base}/api/v1/metrics/summary`);
    assert.equal(metricsRes.status, 200);
    const metricsBody = await metricsRes.json();
    assert.equal(typeof metricsBody.p95, 'number');

    console.log('SMOKE OK:', {
      argon2id: true,
      healthz: health.status,
      readyz: ready.status,
      servicesTotal: svc1Body.total,
      cacheSecondHit: svc2.headers.get('x-cache'),
      p95Ms: metricsBody.p95,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.locals.close();
  }
}

runSmoke().catch((err) => {
  console.error('SMOKE FAILED:', err);
  process.exit(1);
});
