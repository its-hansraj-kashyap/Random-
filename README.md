# BITA Cloud Info Tech — Full-Stack Production Platform

**Fast. Secure. Reliable. Pretty. Scalable.**  
Production web platform for **https://bitacloudinfotech.com/** combining a pre-compressed React 19 + Vite + Tailwind frontend, a stateless Node.js 22 ESM Express API + background queue worker, Nginx Brotli load balancer, PostgreSQL 16, Redis 7, Kubernetes HPA, Prometheus alerting, and automated backup/rollback runbooks.

---

## Architecture

```mermaid
flowchart LR
    U[Browser / Client] -->|HTTPS / HTTP2 + Brotli| N[Nginx Edge Load Balancer]
    N -->|Static .br / .gz| S[React 19 + Vite dist]
    N -->|least_conn /api/*| A1[API Replica 1 :4000]
    N -->|least_conn /api/*| A2[API Replica 2 :4000]
    N -->|least_conn /api/*| A3[API Replica 3 :4000]
    A1 & A2 & A3 --> R[(Redis 7 AOF: Cache, Sessions, Rate Limit, Queue)]
    A1 & A2 & A3 --> P[(PostgreSQL 16: Normalized Schema)]
    R --> W[Background Worker: Retries, DLQ, Circuit Breaker]
    W --> WH[Outbound Webhook / CRM]
    P --> B[scripts/backup.sh -> gzip + SHA-256 + S3]
    A1 & A2 & A3 -.->|/metrics CIDR-restricted| PM[Prometheus + alerts.yml]
```

| Layer | Tech | Scaling / Reliability |
|---|---|---|
| **Edge / Static** | Nginx 1.27 + `ngx_brotli` | HTTP/2, Brotli (`brotli_static` + dynamic), `www` → apex 301, real 404s, strict security headers |
| **Frontend** | React 19, Vite, Tailwind | Pre-compressed `.br`/`.gz`, debounced search, pagination, view transitions, skeletons, optimistic UI, `AbortController` timeouts |
| **API** | Node.js 22 ESM, Express, Zod | Stateless replicas, Redis caching (`X-Cache`), Argon2id + HttpOnly cookies, RBAC, idempotency keys, circuit breaker, OpenTelemetry, `pino` |
| **Worker** | Node.js 22 background queue | Redis-backed jobs (`notifications`, `reports`, `cache warm`), exponential backoff retries, DLQ |
| **Data** | PostgreSQL 16 + Redis 7 AOF | Parameterized queries, `statement_timeout`, batched JOINs (no N+1), normalized schema (`server/db/schema.sql`) |

---

## Local Development

Zero external services required for local dev/tests (API falls back cleanly to in-memory cache/session/queue/repo adapters when `DATABASE_URL` and `REDIS_URL` are unset).

```bash
# 1. Copy env contract
cp .env.example .env

# 2. Terminal A — Backend API (port 4000)
cd server
npm ci
npm run dev

# 3. Terminal B — Background Worker (optional)
cd server
npm run worker

# 4. Terminal C — Frontend Vite Dev Server (proxies /api and /healthz -> :4000)
npm ci
npm run dev
```

Run verification locally:

```bash
# Frontend build (emits dist/assets/*.br and *.gz)
npm run build

# Backend integration tests
cd server && npm test

# Script syntax check
bash -n scripts/*.sh
```

---

## Environment Contract

See [.env.example](.env.example) for the full list.

- **Public frontend (`VITE_*`) — bundled into browser JS, NEVER secrets:**
  - `VITE_API_BASE_URL` (leave empty for same-origin `/api/v1`)
  - `VITE_BOOKING_URL` (`https://cal.com/bitacloudinfotech/30min`)
- **Server-only secrets (Node.js API & Worker):**
  - `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET` (`>= 32` chars in prod), `WEBHOOK_API_KEY`, `SEED_*_PASSWORD` (required in prod), `OTEL_EXPORTER_OTLP_ENDPOINT`

---

## Horizontal Scaling — Docker Compose

Starts Nginx edge LB, **3 stateless `api` replicas**, `worker`, `postgres:16-alpine` (auto-loads `server/db/schema.sql`), and `redis:7-alpine` (AOF persistence).

```bash
cp .env.example .env   # Fill strong POSTGRES_PASSWORD, REDIS_PASSWORD, SESSION_SECRET

docker compose up -d --build
docker compose ps

# Scale API horizontally on demand
docker compose up -d --scale api=6
```

---

## Production Scaling — Kubernetes HPA

Manifest: [infra/k8s/deployment-hpa.yaml](infra/k8s/deployment-hpa.yaml)

- Namespace: `bita-cloud`
- `bita-api` Deployment: 3 initial replicas, zero-downtime `RollingUpdate`, non-root read-only filesystem, `startupProbe`/`livenessProbe` (`/healthz`), `readinessProbe` (`/readyz`), resource requests/limits
- `bita-api-hpa`: Scales **3 → 12 replicas** on CPU (`70%`) and Memory (`80%`)
- `PodDisruptionBudget`: `minAvailable: 2` (`api`), `minAvailable: 1` (`worker`)

```bash
# Create secrets (never commit raw credentials)
kubectl -n bita-cloud create secret generic bita-cloud-secrets \
  --from-literal=DATABASE_URL="$DATABASE_URL" \
  --from-literal=REDIS_URL="$REDIS_URL" \
  --from-literal=SESSION_SECRET="$(openssl rand -hex 32)"

kubectl apply -f infra/k8s/deployment-hpa.yaml
kubectl -n bita-cloud get hpa,pdb,pods
```

---

## Security & SEO Checklist

- [x] `server_tokens off`, HTTP/2, TLS 1.2/1.3, `www` → apex single-hop 301
- [x] `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`
- [x] Deprecated `X-XSS-Protection` removed
- [x] Real `404` on unknown routes (no SPA soft-404s); static `/robots.txt`, `/sitemap.xml`, `/.well-known/` excluded
- [x] `immutable` caching **only** on hashed `/assets/*-[hash].*`; `no-cache` on `index.html`
- [x] `/metrics` restricted strictly to private/internal CIDRs in Nginx
- [x] Zero secrets in `VITE_*` or frontend bundles; `Idempotency-Key` on mutating POSTs
- [x] Argon2id hashing, opaque `HttpOnly; Secure; SameSite=Strict` session cookies, RBAC (`viewer`/`editor`/`admin`), parameterized SQL + Zod allowlists
- [x] CI runs `npm audit --audit-level=high` and secret pattern scanning on every push/PR

---

## Observability & Alerts

Prometheus alert rules live in [infra/monitoring/alerts.yml](infra/monitoring/alerts.yml) and match the live metrics on `GET /metrics`:

- **Latency:** `ApiHighP95Latency` (**p95 > 300ms** for 5m), `ApiCriticalP95Latency` (> 750ms)
- **Errors:** `ApiHigh5xxErrorRate` (**5xx > 1%** for 3m)
- **Resilience:** `CircuitBreakerOpen` (`circuit_breaker_state == 2`), `JobQueueBacklogHigh` (`> 100`), `JobQueueDeadLetterNonEmpty` (`> 0`)
- **Infra:** `ContainerRestartLoop` / `ApiProcessFrequentRestarts`

---

## Runbooks

### Automated Backup (`scripts/backup.sh`)

Dumps PostgreSQL in custom format (`pg_dump -Fc`), gzips, writes a SHA-256 checksum, optionally uploads to S3, and prunes expired backups. Scheduled daily at `02:00 UTC` via [.github/workflows/backup.yml](.github/workflows/backup.yml).

```bash
# Safe dry-run
./scripts/backup.sh --dry-run

# Live backup with S3 upload and 14-day retention
DATABASE_URL="postgres://..." BACKUP_S3_BUCKET="my-backups" ./scripts/backup.sh

# Verify checksum
sha256sum -c /var/backups/bita-cloud/*.dump.gz.sha256
```

### Automated Rollback (`scripts/rollback.sh`)

Restores the previous tagged Docker image (or atomically switches a release symlink) and **blocks on `/readyz`** before succeeding. Automatically triggered by [.github/workflows/deploy.yml](.github/workflows/deploy.yml) if post-deploy readiness polling fails.

```bash
# Preview rollback
./scripts/rollback.sh --mode docker --tag v1.2.3 --dry-run

# Execute Docker rollback and verify /readyz
./scripts/rollback.sh --mode docker --tag v1.2.3 --readyz-url http://127.0.0.1:4000/readyz

# Execute atomic symlink rollback (bare-metal Nginx)
./scripts/rollback.sh --mode symlink --readyz-url https://bitacloudinfotech.com/readyz
```
