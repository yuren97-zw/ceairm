#!/usr/bin/env bash
# systemd ExecCondition=+... ; no startup permitted on an invalid guard.
set -euo pipefail
umask 077
APP_ROOT=/opt/airline-operations-center
GUARD="$APP_ROOT/deploy-guard"
PERMIT_DIR=/run/ceairm-deploy-guard
PERMIT="$PERMIT_DIR/start.once"
deny(){ printf 'CEAIRM startup denied: %s\n' "$*" >&2; exit 1; }
secure(){ [[ ! -L "$1" && "$(stat -c '%u:%a' "$1" 2>/dev/null)" == "0:$2" ]]; }
[[ $(id -u) == 0 ]] || deny 'not root'
secure "$APP_ROOT" 755 && secure "$APP_ROOT/scripts" 750 && secure "$GUARD" 700 || deny 'untrusted guard directory'
# No HOLD: normal process recovery, manual start and boot are permitted.
if [[ ! -e "$GUARD/HOLD" && ! -L "$GUARD/HOLD" ]]; then exit 0; fi
secure "$GUARD/HOLD" 600 && [[ -f "$GUARD/HOLD" ]] || deny 'invalid HOLD'
secure "$PERMIT_DIR" 700 && secure "$PERMIT" 600 && [[ -f "$PERMIT" ]] || deny 'HOLD; no trusted one-time permit'
# Consume before any later check; all invalid attempts require fresh operator approval.
CLAIM="$PERMIT_DIR/claimed.$$"
mv -T -- "$PERMIT" "$CLAIM" || deny 'permit already consumed'
trap 'rm -f -- "$CLAIM"' EXIT
value(){ awk -F= -v k="$2" '$1==k{n++; sub(/^[^=]*=/,""); v=$0} END{if(n!=1||v=="")exit 1;print v}' "$1"; }
[[ "$(value "$CLAIM" boot)" == "$(cat /proc/sys/kernel/random/boot_id)" ]] || deny 'wrong boot'
now=$(date +%s); issued=$(value "$CLAIM" issued); expires=$(value "$CLAIM" expires)
[[ "$issued" =~ ^[0-9]{10}$ && "$expires" =~ ^[0-9]{10}$ ]] || deny 'invalid time'
((now>=issued && now<=expires && expires-issued<=30)) || deny 'expired permit'
VERSION=$(value "$CLAIM" version)
[[ "$VERSION" =~ ^production-[0-9a-f]{40}$ && "$(value "$GUARD/HOLD" version)" == "$VERSION" && "$(value "$GUARD/HOLD" stage)" == startup-authorized ]] || deny 'wrong version or stage'
[[ "$(value "$CLAIM" hold_sha)" == "$(sha256sum "$GUARD/HOLD" | cut -d' ' -f1)" ]] || deny 'HOLD changed'
owner=$(value "$CLAIM" owner)
[[ "$owner" =~ ^[0-9]+$ && "$owner" -gt 1 && "$(stat -c %u "/proc/$owner" 2>/dev/null)" == 0 && "$(stat -Lc '%d:%i' "/proc/$owner/fd/8" 2>/dev/null)" == "$(stat -c '%d:%i' "$GUARD/operation.lock")" ]] || deny 'release owner missing'
# A second open must conflict with the release process' live exclusive lock.
exec 9>>"$GUARD/operation.lock"
if flock -n 9; then deny 'operation lock not held'; fi
secure "$APP_ROOT/scripts/deploy-guard.sh" 750 || deny 'untrusted helper'
ENV_FILE="$GUARD/runtime.env"
source "$APP_ROOT/scripts/deploy-guard.sh"
verify_runtime_paths
target="$APP_ROOT/releases/$VERSION"
[[ "$(readlink -f "$APP_ROOT/app/current")" == "$target" && "$(cat "$target/.release-version")" == "$VERSION" ]] || deny 'release pointer mismatch'
secure_release_tree "$target"
require_exact_migrations "$target"
[[ "$(watermark)" == "$(value "$CLAIM" watermark)" && "$(value "$CLAIM" watermark)" == "$(value "$HOLD" after)" ]] || deny 'database watermark mismatch'
printf 'CEAIRM startup authorized for one invocation: %s\n' "$VERSION"
