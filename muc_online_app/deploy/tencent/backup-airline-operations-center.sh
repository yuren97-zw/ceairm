#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/airline-operations-center}"
ENV_FILE="$APP_ROOT/deploy-guard/runtime.env"
[[ -d "$APP_ROOT/deploy-guard" && ! -L "$APP_ROOT/deploy-guard" && ! -L "$ENV_FILE" ]] || exit 1
[[ "$(stat -c '%u:%a' "$APP_ROOT/deploy-guard")" == "$(id -u):700" && "$(stat -c '%u:%a' "$ENV_FILE")" == "$(id -u):600" ]] || { echo 'Trusted maintenance environment unavailable.' >&2; exit 1; }
BACKUP_DIR="${BACKUP_DIR:-$APP_ROOT/backups}"
STAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="$BACKUP_DIR/postgres-$STAMP.dump"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing environment file: $ENV_FILE" >&2
  exit 1
fi

set -a
source "$ENV_FILE"
set +a
: "${DATABASE_URL:?DATABASE_URL is required}"

[[ -d "$BACKUP_DIR" && ! -L "$BACKUP_DIR" && "$(stat -c '%u:%a' "$BACKUP_DIR")" =~ ^0:7[05]0$ ]] || { echo 'Prepare protected backup directory before deployment.' >&2; exit 1; }
[[ "$(stat -c '%u:%a' "$APP_ROOT/scripts")" == "$(id -u):750" && ! -L "$APP_ROOT/scripts" ]] || exit 1
helper="$APP_ROOT/scripts/deploy-guard.sh"
[[ -f "$helper" && ! -L "$helper" && "$(stat -c '%u:%a' "$helper")" == "$(id -u):750" ]] || exit 1
source "$helper"
guard_pg_command pg_dump --format=custom --no-owner --no-privileges --file="$BACKUP_FILE"
sha256sum "$BACKUP_FILE" > "$BACKUP_FILE.sha256"

if [[ -n "${COS_BACKUP_URI:-}" ]]; then
  command -v coscli >/dev/null || { echo "coscli is required for offsite backup" >&2; exit 1; }
  coscli cp "$BACKUP_FILE" "${COS_BACKUP_URI%/}/$(basename "$BACKUP_FILE")"
  coscli cp "$BACKUP_FILE.sha256" "${COS_BACKUP_URI%/}/$(basename "$BACKUP_FILE.sha256")"
fi

echo "$BACKUP_FILE"
