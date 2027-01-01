#!/usr/bin/env bash
# Automated rollback script for BITA Cloud Info Tech
# Supports two release strategies:
#   1. docker:  Redeploys the previous tagged Docker image via docker compose
#   2. symlink: Repoints a release symlink (e.g. /var/www/current) to the previous release dir
# Always verifies the /readyz health gate after rollback and exits non-zero on failure.

set -euo pipefail

MODE="${ROLLBACK_MODE:-docker}"
PREV_TAG="${PREV_IMAGE_TAG:-}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
DEPLOY_STATE_FILE="${DEPLOY_STATE_FILE:-.deploy_history}"
RELEASES_DIR="${RELEASES_DIR:-/var/www/bitacloudinfotech/releases}"
CURRENT_LINK="${CURRENT_LINK:-/var/www/bitacloudinfotech/current}"
READYZ_URL="${READYZ_URL:-http://127.0.0.1:4000/readyz}"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_INTERVAL_SECONDS="${HEALTH_INTERVAL_SECONDS:-3}"
DRY_RUN=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Options:
  --mode MODE          Rollback strategy: docker | symlink (default: ${MODE})
  --tag TAG            Explicit previous Docker image tag (docker mode)
  --compose FILE       Compose file path (default: ${COMPOSE_FILE})
  --readyz-url URL     Readiness health endpoint (default: ${READYZ_URL})
  --timeout SEC        Max seconds to poll /readyz (default: ${HEALTH_TIMEOUT_SECONDS})
  --dry-run            Log planned rollback actions without mutating state
  -h, --help           Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      MODE="$2"
      shift 2
      ;;
    --tag)
      PREV_TAG="$2"
      shift 2
      ;;
    --compose)
      COMPOSE_FILE="$2"
      shift 2
      ;;
    --readyz-url)
      READYZ_URL="$2"
      shift 2
      ;;
    --timeout)
      HEALTH_TIMEOUT_SECONDS="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

log() {
  printf '[%s] [rollback] %s\n' "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" "$*"
}

wait_for_readyz() {
  local elapsed=0
  log "Polling readiness gate: ${READYZ_URL} (timeout=${HEALTH_TIMEOUT_SECONDS}s)"
  while (( elapsed < HEALTH_TIMEOUT_SECONDS )); do
    if curl -fsS --max-time 3 "$READYZ_URL" >/dev/null 2>&1; then
      log "PASS: ${READYZ_URL} returned HTTP 2xx after ${elapsed}s."
      return 0
    fi
    sleep "$HEALTH_INTERVAL_SECONDS"
    elapsed=$((elapsed + HEALTH_INTERVAL_SECONDS))
  done
  log "FAIL: ${READYZ_URL} did not become ready within ${HEALTH_TIMEOUT_SECONDS}s."
  return 1
}

if [[ "$MODE" == "docker" ]]; then
  if [[ -z "$PREV_TAG" && -f "$DEPLOY_STATE_FILE" ]]; then
    # Read second-to-last tag (previous good release)
    PREV_TAG="$(tail -n 2 "$DEPLOY_STATE_FILE" | head -n 1 | tr -d '[:space:]')"
  fi

  if [[ -z "$PREV_TAG" ]]; then
    echo "ERROR: No previous image tag found. Pass --tag TAG or populate ${DEPLOY_STATE_FILE}." >&2
    exit 1
  fi

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log "DRY-RUN: Would run IMAGE_TAG=${PREV_TAG} docker compose -f ${COMPOSE_FILE} up -d --no-build api worker nginx"
    log "DRY-RUN: Would verify ${READYZ_URL} (timeout=${HEALTH_TIMEOUT_SECONDS}s)"
    exit 0
  fi

  if ! command -v docker >/dev/null 2>&1; then
    echo "ERROR: docker CLI not found." >&2
    exit 1
  fi

  log "Rolling back Docker Compose stack (${COMPOSE_FILE}) to IMAGE_TAG=${PREV_TAG}"
  IMAGE_TAG="$PREV_TAG" docker compose -f "$COMPOSE_FILE" up -d --no-build api worker nginx
  wait_for_readyz
  log "Docker rollback to ${PREV_TAG} succeeded and passed /readyz."

elif [[ "$MODE" == "symlink" ]]; then
  if [[ ! -d "$RELEASES_DIR" ]]; then
    echo "ERROR: Releases directory does not exist: ${RELEASES_DIR}" >&2
    exit 1
  fi

  CURRENT_TARGET=""
  if [[ -L "$CURRENT_LINK" ]]; then
    CURRENT_TARGET="$(readlink -f "$CURRENT_LINK")"
  fi

  PREV_RELEASE="$(find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d | sort -r | while read -r dir; do
    if [[ "$dir" != "$CURRENT_TARGET" ]]; then
      echo "$dir"
      break
    fi
  done)"

  if [[ -z "$PREV_RELEASE" ]]; then
    echo "ERROR: No previous release directory found in ${RELEASES_DIR}." >&2
    exit 1
  fi

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log "DRY-RUN: Would atomically relink ${CURRENT_LINK} -> ${PREV_RELEASE}"
    log "DRY-RUN: Would verify ${READYZ_URL} (timeout=${HEALTH_TIMEOUT_SECONDS}s)"
    exit 0
  fi

  log "Atomically switching symlink ${CURRENT_LINK} -> ${PREV_RELEASE}"
  TMP_LINK="${CURRENT_LINK}.rollback.$$"
  ln -sfn "$PREV_RELEASE" "$TMP_LINK"
  mv -Tf "$TMP_LINK" "$CURRENT_LINK"

  if command -v nginx >/dev/null 2>&1; then
    nginx -t && nginx -s reload || true
  fi

  wait_for_readyz
  log "Symlink rollback to ${PREV_RELEASE} succeeded and passed /readyz."

else
  echo "ERROR: Unsupported --mode '${MODE}'. Expected 'docker' or 'symlink'." >&2
  exit 1
fi
