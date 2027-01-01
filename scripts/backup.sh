#!/usr/bin/env bash
# Automated PostgreSQL backup script for BITA Cloud Info Tech
# Features: pg_dump -Fc + gzip + SHA-256 checksum + retention pruning +
#           optional S3 upload hook + --dry-run mode.

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/bita-cloud}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
S3_BUCKET="${BACKUP_S3_BUCKET:-}"
S3_PREFIX="${BACKUP_S3_PREFIX:-postgres-backups}"
DB_NAME="${POSTGRES_DB:-bita_cloud}"
DRY_RUN=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Options:
  --dry-run            Log planned actions without dumping, pruning, or uploading
  --dir PATH           Backup output directory (default: ${BACKUP_DIR})
  --retention DAYS     Delete backups older than N days (default: ${RETENTION_DAYS})
  --s3-bucket BUCKET   Optional S3 bucket name for off-site upload (requires aws CLI)
  --s3-prefix PREFIX   S3 key prefix (default: ${S3_PREFIX})
  -h, --help           Show this help message

Required env:
  DATABASE_URL         PostgreSQL connection URI (e.g. postgres://user:pass@host:5432/db)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --dir)
      BACKUP_DIR="$2"
      shift 2
      ;;
    --retention)
      RETENTION_DAYS="$2"
      shift 2
      ;;
    --s3-bucket)
      S3_BUCKET="$2"
      shift 2
      ;;
    --s3-prefix)
      S3_PREFIX="$2"
      shift 2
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
  printf '[%s] [backup] %s\n' "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" "$*"
}

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
  echo "ERROR: BACKUP_RETENTION_DAYS must be a non-negative integer (got: ${RETENTION_DAYS})" >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" && "$DRY_RUN" -eq 0 ]]; then
  echo "ERROR: DATABASE_URL must be set (or run with --dry-run)." >&2
  exit 1
fi

TIMESTAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
BASE_NAME="${DB_NAME}_${TIMESTAMP}.dump"
DUMP_PATH="${BACKUP_DIR}/${BASE_NAME}.gz"
SHA_PATH="${DUMP_PATH}.sha256"

if [[ "$DRY_RUN" -eq 1 ]]; then
  log "DRY-RUN: Would create directory ${BACKUP_DIR}"
  log "DRY-RUN: Would execute: pg_dump -Fc --no-owner --no-privileges \"\$DATABASE_URL\" | gzip -9 > \"${DUMP_PATH}\""
  log "DRY-RUN: Would compute SHA-256 checksum -> ${SHA_PATH}"
  if [[ -n "$S3_BUCKET" ]]; then
    log "DRY-RUN: Would upload ${DUMP_PATH} and ${SHA_PATH} to s3://${S3_BUCKET}/${S3_PREFIX}/"
  else
    log "DRY-RUN: S3 upload disabled (BACKUP_S3_BUCKET unset)"
  fi
  log "DRY-RUN: Would prune *.dump.gz and *.dump.gz.sha256 older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
  exit 0
fi

# Verify required tools
for cmd in pg_dump gzip sha256sum; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command not found: ${cmd}" >&2
    exit 1
  fi
done

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

log "Starting custom-format PostgreSQL dump for ${DB_NAME} -> ${DUMP_PATH}"
TMP_PATH="${DUMP_PATH}.tmp"
trap 'rm -f "$TMP_PATH"' EXIT

pg_dump -Fc --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "$TMP_PATH"

if [[ ! -s "$TMP_PATH" ]]; then
  echo "ERROR: Backup output is empty: ${TMP_PATH}" >&2
  exit 1
fi

mv "$TMP_PATH" "$DUMP_PATH"
chmod 600 "$DUMP_PATH"
trap - EXIT

# Write verifiable SHA-256 checksum (basename allows portable verification)
(cd "$BACKUP_DIR" && sha256sum "$(basename "$DUMP_PATH")" > "$(basename "$SHA_PATH")")
chmod 600 "$SHA_PATH"

FILE_SIZE="$(du -h "$DUMP_PATH" | awk '{print $1}')"
CHECKSUM="$(awk '{print $1}' "$SHA_PATH")"
log "Backup complete: ${DUMP_PATH} (${FILE_SIZE}, sha256=${CHECKSUM})"

# Optional off-site S3 upload hook
if [[ -n "$S3_BUCKET" ]]; then
  if ! command -v aws >/dev/null 2>&1; then
    echo "ERROR: BACKUP_S3_BUCKET is set but 'aws' CLI is not installed." >&2
    exit 1
  fi
  S3_DEST="s3://${S3_BUCKET}/${S3_PREFIX%/}"
  log "Uploading archive and checksum to ${S3_DEST}/"
  aws s3 cp "$DUMP_PATH" "${S3_DEST}/$(basename "$DUMP_PATH")" --sse AES256 --only-show-errors
  aws s3 cp "$SHA_PATH" "${S3_DEST}/$(basename "$SHA_PATH")" --sse AES256 --only-show-errors
  log "S3 upload complete."
fi

# Retention pruning
log "Pruning local backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
PRUNED_COUNT="$(find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*.dump.gz' -o -name '*.dump.gz.sha256' \) -mtime +"$RETENTION_DAYS" -print -delete | wc -l | tr -d ' ')"
log "Pruned ${PRUNED_COUNT} expired backup file(s)."
