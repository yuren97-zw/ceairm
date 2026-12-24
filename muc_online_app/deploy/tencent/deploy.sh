#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/airline-operations-center}"
ARCHIVE="${1:?Usage: deploy.sh RELEASE_ARCHIVE VERSION}"
VERSION="${2:?Usage: deploy.sh RELEASE_ARCHIVE VERSION}"
[[ "$VERSION" =~ ^production-[0-9a-f]{40}$ ]] || exit 1
RELEASE_DIR="$APP_ROOT/releases/$VERSION"
STAGE_DIR="$APP_ROOT/releases/.${VERSION}.staging.$$"
CURRENT="$APP_ROOT/app/current"
export ENV_FILE="$APP_ROOT/deploy-guard/runtime.env"
OPERATION=deploy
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
[[ ! -e "$HOLD" ]] || guard_fail 'Release held; manual reconciliation required.'
[[ -f "$ENV_FILE" ]] || guard_fail 'Missing service environment.'
if [[ -d "$RELEASE_DIR" && "$(readlink -f "$CURRENT" 2>/dev/null || true)" == "$RELEASE_DIR" ]]; then
  guard_fail 'Target already selected; reconcile via documented manual validation, do not rerun.'
fi
check_receipt

[[ -f "$ARCHIVE" ]] || { echo "Release archive not found: $ARCHIVE" >&2; exit 1; }
[[ -f "$ARCHIVE.sha256" ]] || { echo "Release checksum not found: $ARCHIVE.sha256" >&2; exit 1; }
(cd "$(dirname "$ARCHIVE")" && sha256sum -c "$(basename "$ARCHIVE").sha256")
[[ "$(sha256sum "$ARCHIVE" | cut -d' ' -f1)" == "$(field artifact_sha256)" ]] || guard_fail 'Artifact differs from the SHA256 approved for this target version.'

ARCHIVE_LIST="$(mktemp)"
if ! tar -tzf "$ARCHIVE" > "$ARCHIVE_LIST"; then
  rm -f "$ARCHIVE_LIST"
  echo "Release archive cannot be listed" >&2
  exit 1
fi
if grep -Eq '(^/|(^|/)\.\.(/|$))' "$ARCHIVE_LIST"; then
  rm -f "$ARCHIVE_LIST"
  echo "Release archive contains unsafe paths" >&2
  exit 1
fi
rm -f "$ARCHIVE_LIST"

[[ ! -e "$RELEASE_DIR" ]] || guard_fail 'Existing target directory requires manual reconciliation; not proof of migration.'
enter_hold
backup="$("$APP_ROOT/scripts/backup.sh")"
backup="${backup##*$'\n'}"
[[ "$backup" == /* && -f "$backup" && -f "$backup.sha256" ]]
sha256sum -c "$backup.sha256"
printf '%s\n' "$backup" > "$GUARD/last-backup"
mkdir -m 0755 "$STAGE_DIR"
tar -xzf "$ARCHIVE" -C "$STAGE_DIR"
chown -R "$(id -u):$(id -g)" "$STAGE_DIR"
chmod -R go-w "$STAGE_DIR"
secure_release_tree "$STAGE_DIR"
[[ -d "$STAGE_DIR/node_modules" && "$(cat "$STAGE_DIR/.release-version")" == "$VERSION" ]]
record 'migration-started'
APP_VERSION="$VERSION" "$APP_ROOT/scripts/migrate.sh" "$STAGE_DIR"
AFTER="$(watermark)"
[[ "$AFTER" == "$EXPECTED" ]] || guard_fail 'Post-migration watermark is unapproved.'
require_exact_migrations "$STAGE_DIR"
record 'migration-verified'
mv "$STAGE_DIR" "$RELEASE_DIR"
ln -sfn "$RELEASE_DIR" "$CURRENT"
set_version
complete_release
echo 'Health check passed; operation remains held for manual validation.'
