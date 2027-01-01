#!/usr/bin/env bash
set -euo pipefail

SERVER_IP="${SERVER_IP:-130.210.57.48}"
REPO_URL="${REPO_URL:-https://github.com/its-hansraj-kashyap/Random-.git}"
APP_DIR="${APP_DIR:-$HOME/bita-cloud}"

echo "==> 1. Opening OS firewall ports 80 & 443..."
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
fi
sudo iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
sudo iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT 2>/dev/null || true

echo "==> 2. Installing git, openssl, curl & Docker..."
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl git openssl
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER" || true

echo "==> 3. Cloning/updating repo in $APP_DIR..."
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

echo "==> 4. Generating .env with strong random secrets..."
PG_PASS="$(openssl rand -hex 16)"
REDIS_PASS="$(openssl rand -hex 16)"
SESS_SECRET="$(openssl rand -hex 32)"
ADMIN_PASS="Admin-$(openssl rand -hex 6)!"
EDITOR_PASS="Editor-$(openssl rand -hex 6)!"
VIEWER_PASS="Viewer-$(openssl rand -hex 6)!"

cat > .env <<EOF
VITE_API_BASE_URL=
VITE_BOOKING_URL=https://cal.com/bitacloudinfotech/30min

POSTGRES_DB=bita_cloud
POSTGRES_USER=bita
POSTGRES_PASSWORD=${PG_PASS}
REDIS_PASSWORD=${REDIS_PASS}
SESSION_SECRET=${SESS_SECRET}

CORS_ORIGINS=https://${SERVER_IP}
TRUST_PROXY=1

SEED_ADMIN_EMAIL=admin@bitacloudinfotech.com
SEED_ADMIN_PASSWORD=${ADMIN_PASS}
SEED_EDITOR_EMAIL=editor@bitacloudinfotech.com
SEED_EDITOR_PASSWORD=${EDITOR_PASS}
SEED_VIEWER_EMAIL=viewer@bitacloudinfotech.com
SEED_VIEWER_PASSWORD=${VIEWER_PASS}

TLS_CERTS_DIR=./certs
EOF
chmod 600 .env

echo "==> 5. Generating self-signed TLS cert for IP ${SERVER_IP}..."
mkdir -p certs/live/bitacloudinfotech.com
openssl req -x509 -nodes -days 30 -newkey rsa:2048 \
  -keyout certs/live/bitacloudinfotech.com/privkey.pem \
  -out certs/live/bitacloudinfotech.com/fullchain.pem \
  -subj "/CN=${SERVER_IP}" \
  -addext "subjectAltName=IP:${SERVER_IP}" 2>/dev/null

echo "==> 6. Writing test Nginx config & Compose override..."
cat > nginx.test.conf <<'EOF'
server_tokens off;

map $http_x_request_id $proxy_request_id {
    default $http_x_request_id;
    ""      $request_id;
}

upstream api_backend {
    least_conn;
    server api:4000 max_fails=3 fail_timeout=10s;
    keepalive 32;
}

server {
    listen 80 default_server;
    server_name _;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl default_server;
    http2 on;
    server_name _;

    root /var/www/bitacloudinfotech/dist;
    index index.html;

    ssl_certificate     /etc/letsencrypt/live/bitacloudinfotech.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bitacloudinfotech.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    brotli on;
    brotli_static on;
    brotli_types text/plain text/css application/javascript application/json image/svg+xml application/xml;
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml application/xml;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location /api/ {
        proxy_pass http://api_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Request-ID $proxy_request_id;
        proxy_connect_timeout 3s;
        proxy_send_timeout 10s;
        proxy_read_timeout 10s;
    }

    location = /healthz { proxy_pass http://api_backend; }
    location = /readyz  { proxy_pass http://api_backend; }
    location = /metrics {
        allow 127.0.0.1;
        allow 10.0.0.0/8;
        allow 172.16.0.0/12;
        deny all;
        proxy_pass http://api_backend;
    }

    location ~* ^/assets/.+-[a-zA-Z0-9_-]{8,}\.(js|css|woff2?|svg|png|webp|avif)$ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

cat > docker-compose.test.yml <<'EOF'
services:
  nginx:
    volumes:
      - ./nginx.test.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certs:/etc/letsencrypt:ro
EOF

echo "==> 7. Building & starting full stack (first build takes ~2-3 min on ARM)..."
sudo docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build

echo "==> 8. Waiting for API readiness & seeding Postgres..."
for i in $(seq 1 30); do
  if curl -fsSk https://127.0.0.1/readyz >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
sudo docker compose -f docker-compose.yml -f docker-compose.test.yml exec -T api node db/seed.js

echo ""
echo "=========================================================="
echo " DEPLOYED! Open: https://${SERVER_IP}"
echo " (Click 'Advanced -> Proceed' for the self-signed cert)"
echo "=========================================================="
echo "Healthz : $(curl -sk https://127.0.0.1/healthz)"
echo "Readyz  : $(curl -sk https://127.0.0.1/readyz)"
echo "Services: $(curl -sk "https://127.0.0.1/api/v1/services?page=1&limit=2" | head -c 160)..."
echo ""
echo "Team Portal test accounts (also saved in ~/bita-cloud/.env):"
echo "  Admin  : admin@bitacloudinfotech.com  /  ${ADMIN_PASS}"
echo "  Editor : editor@bitacloudinfotech.com /  ${EDITOR_PASS}"
echo "  Viewer : viewer@bitacloudinfotech.com /  ${VIEWER_PASS}"
echo "=========================================================="
