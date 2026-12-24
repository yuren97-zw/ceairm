#!/usr/bin/env bash
set -euo pipefail
APP_ROOT="${APP_ROOT:-/opt/airline-operations-center}"
export ENV_FILE="$APP_ROOT/deploy-guard/runtime.env"
VERSION="${1:?Usage: rollback.sh explicit-production-SHA-tag}"
OPERATION=rollback
# Refuse to source helpers across a business-writable deployment path.
for trusted_dir in "$APP_ROOT" "$APP_ROOT/scripts"; do
  [[ ! -L "$trusted_dir" ]] || exit 1
  read -r trusted_owner trusted_mode < <(stat -c '%u %a' "$trusted_dir" 2>/dev/null || stat -f '%u %Lp' "$trusted_dir")
  [[ "$trusted_owner" == "$(id -u)" && "$trusted_mode" =~ ^7[05]0$|^755$ ]] || { echo 'Untrusted release tooling directory.' >&2; exit 1; }
done
helper="$APP_ROOT/scripts/deploy-guard.sh"
[[ -f "$helper" && ! -L "$helper" ]] || exit 1
read -r helper_owner helper_mode < <(stat -c '%u %a' "$helper" 2>/dev/null || stat -f '%u %Lp' "$helper")
[[ "$helper_owner" == "$(id -u)" && "$helper_mode" == 750 ]] || exit 1
source "$helper"
guard_lock
verify_runtime_paths
verify_business_storage_paths
check_receipt
TARGET="$APP_ROOT/releases/$VERSION"
secure_release_tree "$TARGET"
[[ -d "$TARGET/node_modules" && ! -L "$TARGET" && "$(cat "$TARGET/.release-version")" == "$VERSION" ]]
require_exact_migrations "$TARGET"
# An explicitly approved manual rollback may take over a held deployment.
enter_hold
AFTER="$(watermark)"
[[ "$AFTER" == "$BEFORE" ]]
require_exact_migrations "$TARGET"
ln -sfn "$TARGET" "$APP_ROOT/app/current"
set_version
complete_release
