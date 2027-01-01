# Multi-stage Dockerfile for BITA Cloud Info Tech
# Targets:
#   - web (default): Vite/React 19 build served by Nginx with ngx_brotli
#   - api: Stateless Node.js 22 ESM Express API with Argon2id native module

# -----------------------------------------------------------------------------
# Stage 1: Build React/Vite frontend (emits hashed + pre-compressed .br/.gz)
# -----------------------------------------------------------------------------
FROM node:22-alpine AS web-builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY index.html vite.config.js tailwind.config.js postcss.config.js ./
COPY public ./public
COPY src ./src

# Only public build-time Vite vars (never pass server secrets as build args)
ARG VITE_API_BASE_URL=""
ARG VITE_BOOKING_URL="https://cal.com/bitacloudinfotech/30min"
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_BOOKING_URL=${VITE_BOOKING_URL}

RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Compile ngx_brotli dynamic modules matching nginx:1.27-alpine
# -----------------------------------------------------------------------------
FROM nginx:1.27-alpine AS brotli-builder

RUN apk add --no-cache \
      autoconf automake brotli-dev build-base cmake curl \
      git linux-headers openssl-dev pcre2-dev zlib-dev \
    && NGINX_VERSION=$(nginx -v 2>&1 | sed -n 's|^nginx version: nginx/\([0-9.]*\).*|\1|p') \
    && git clone --depth 1 --recurse-submodules https://github.com/google/ngx_brotli.git /tmp/ngx_brotli \
    && curl -fsSL "https://nginx.org/download/nginx-${NGINX_VERSION}.tar.gz" | tar -xz -C /tmp \
    && cd "/tmp/nginx-${NGINX_VERSION}" \
    && ./configure --with-compat --add-dynamic-module=/tmp/ngx_brotli \
    && make modules \
    && mkdir -p /out \
    && cp objs/ngx_http_brotli_filter_module.so objs/ngx_http_brotli_static_module.so /out/

# -----------------------------------------------------------------------------
# Stage 3: Nginx static + reverse-proxy load balancer (target: web)
# -----------------------------------------------------------------------------
FROM nginx:1.27-alpine AS web

RUN apk add --no-cache brotli-libs curl

COPY --from=brotli-builder /out/ngx_http_brotli_filter_module.so /etc/nginx/modules/
COPY --from=brotli-builder /out/ngx_http_brotli_static_module.so /etc/nginx/modules/

# Load Brotli modules at top of /etc/nginx/nginx.conf
RUN sed -i '1iload_module modules/ngx_http_brotli_filter_module.so;\nload_module modules/ngx_http_brotli_static_module.so;' /etc/nginx/nginx.conf

COPY --from=web-builder /app/dist /var/www/bitacloudinfotech/dist
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsSk https://127.0.0.1/healthz -H "Host: bitacloudinfotech.com" || exit 1

CMD ["nginx", "-g", "daemon off;"]

# -----------------------------------------------------------------------------
# Stage 4: Install Node.js 22 API production dependencies (with argon2 build)
# -----------------------------------------------------------------------------
FROM node:22-alpine AS api-deps
WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

# -----------------------------------------------------------------------------
# Stage 5: Stateless Node.js 22 API runtime (target: api)
# -----------------------------------------------------------------------------
FROM node:22-alpine AS api
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0

RUN apk add --no-cache tini

COPY --from=api-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node server/package.json ./
COPY --chown=node:node server/src ./src
COPY --chown=node:node server/db ./db

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "src/index.js"]
