#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/airline-operations-center}"
ENV_FILE="$APP_ROOT/deploy-guard/runtime.env"
[[ -d "$APP_ROOT/deploy-guard" && ! -L "$APP_ROOT/deploy-guard" && ! -L "$ENV_FILE" ]] || exit 1
[[ "$(stat -c '%u:%a' "$APP_ROOT/deploy-guard")" == "$(id -u):700" && "$(stat -c '%u:%a' "$ENV_FILE")" == "$(id -u):600" ]] || { echo 'Trusted maintenance environment unavailable.' >&2; exit 1; }
RELEASE_DIR="${1:-$APP_ROOT/app/current}"

set -a
source "$ENV_FILE"
set +a
cd "$RELEASE_DIR"
exec node scripts/run-postgres-migrations.mjs
