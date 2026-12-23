#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/airline-operations-center}"
ENV_FILE="${DEPLOY_AGENT_ENV:-/etc/airline-operations-center-deploy.env}"
SYSTEMD_DIR="${SYSTEMD_DIR:-/etc/systemd/system}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TIMER=airline-operations-center-deploy.timer
POLLER=airline-operations-center-deploy.service
disable_timer() {
  systemctl disable --now "$TIMER"
  [[ "$(systemctl show --property=ActiveState --value "$TIMER")" == inactive ]] ||
    { echo 'Deployment timer is still active; installation aborted.' >&2; exit 1; }
  [[ "$(systemctl show --property=UnitFileState --value "$TIMER")" == disabled ]] ||
    { echo 'Deployment timer is not persistently disabled; installation aborted.' >&2; exit 1; }
}
if [[ "$(systemctl show --property=LoadState --value "$TIMER")" != not-found ]]; then
  disable_timer
fi
if [[ "$(systemctl show --property=LoadState --value "$POLLER")" != not-found ]]; then
  systemctl stop "$POLLER"
  [[ "$(systemctl show --property=ActiveState --value "$POLLER")" == inactive ]] || exit 1
fi
[[ ! -L "$APP_ROOT" && ! -L "$APP_ROOT/scripts" ]] || exit 1
[[ "$(stat -c '%u:%a' "$APP_ROOT")" == '0:755' ]] || { echo 'Root application parent must be trusted before installer runs.' >&2; exit 1; }
if [[ -e "$APP_ROOT/scripts" ]]; then
  [[ "$(stat -c '%u:%a' "$APP_ROOT/scripts")" == '0:750' ]] || { echo 'Replace business-owned tooling directory under separate approval; not changed.' >&2; exit 1; }
fi
install -d -m 0750 "$APP_ROOT/scripts"
[[ ! -L "$APP_ROOT/deploy-guard" ]] || exit 1
if [[ -e "$APP_ROOT/deploy-guard" ]]; then
  [[ "$(stat -c '%u:%a' "$APP_ROOT/deploy-guard")" == '0:700' ]] || exit 1
else
  install -d -m 0700 "$APP_ROOT/deploy-guard"
fi
for script in \
  deploy.sh \
  deploy-guard.sh \
  health-check.sh \
  migrate.sh \
  release-poller.sh \
  rollback.sh \
  startup-gate.sh \
  health-watchdog.sh; do
  install -m 0750 "$SCRIPT_DIR/$script" "$APP_ROOT/scripts/$script"
done
# Keep plaintext deployment snapshots separate from encrypted offsite backups.
[[ ! -L "$APP_ROOT/deploy-guard/backups" ]] || exit 1
if [[ -e "$APP_ROOT/deploy-guard/backups" ]]; then
  [[ ! -L "$APP_ROOT/deploy-guard/backups" && "$(stat -c '%u:%a' "$APP_ROOT/deploy-guard/backups")" == '0:700' ]] || exit 1
else
  install -d -m 0700 "$APP_ROOT/deploy-guard/backups"
fi
install -m 0750 "$SCRIPT_DIR/backup-airline-operations-center.sh" "$APP_ROOT/scripts/backup.sh"
install -d -m 0755 "$SYSTEMD_DIR"
# Stage the drop-in alongside trusted scripts. Do not change the live business
# service or the existing watchdog unit automatically: the production runbook
# requires a separately authorized maintenance window and effective-unit review.
install -m 0644 "$SCRIPT_DIR/90-deploy-guard.conf" "$APP_ROOT/scripts/90-deploy-guard.conf"
install -m 0644 "$SCRIPT_DIR/airline-operations-center-deploy.service" "$SYSTEMD_DIR/airline-operations-center-deploy.service"
install -m 0644 "$SCRIPT_DIR/airline-operations-center-deploy.timer" "$SYSTEMD_DIR/airline-operations-center-deploy.timer"

if [[ ! -f "$ENV_FILE" ]]; then
  install -m 0600 /dev/null "$ENV_FILE"
  cat >> "$ENV_FILE" <<'EOF'
GITHUB_REPOSITORY=yuren97-zw/ceairm
GITHUB_TOKEN=replace-with-fine-grained-contents-read-token
EOF
fi

systemctl daemon-reload
disable_timer
repository="$(sed -n 's/^GITHUB_REPOSITORY=//p' "$ENV_FILE" | tail -1)"
token="$(sed -n 's/^GITHUB_TOKEN=//p' "$ENV_FILE" | tail -1)"
if [[ -z "$repository" || -z "$token" || "$token" == replace-with-* ]]; then
  echo "Deployment agent files installed, but the timer remains disabled." >&2
  echo "Set a fine-grained GitHub token with repository Contents: read in $ENV_FILE, then run this installer again." >&2
  exit 0
fi

echo "Review effective service and watchdog units, install the staged drop-in in an approved maintenance window, and explicitly authorize timer activation separately."
# Never start a poller as a side effect of installing safety scripts.
systemctl list-timers airline-operations-center-deploy.timer --no-pager
