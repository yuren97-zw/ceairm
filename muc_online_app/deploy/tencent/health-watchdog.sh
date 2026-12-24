#!/usr/bin/env bash
# Production monitor still recovers a hung server after two checks, but never while held.
set -euo pipefail
APP_ROOT=/opt/airline-operations-center
G="$APP_ROOT/deploy-guard"
S=airline-operations-center.service
secure(){ [[ ! -L "$1" && "$(stat -c '%u:%a' "$1" 2>/dev/null)" == "0:$2" ]]; }
[[ $(id -u) == 0 ]] && secure "$APP_ROOT" 755 && secure "$APP_ROOT/scripts" 750 && secure "$G" 700 || { echo 'WATCHDOG_GUARD_INVALID'; exit 1; }
umask 077
exec 8>>"$G/operation.lock"
flock -n 8 || { echo 'WATCHDOG_SKIP_LOCK'; exit 0; }
if [[ -e "$G/HOLD" || -L "$G/HOLD" ]]; then echo 'WATCHDOG_SKIP_HOLD'; exit 0; fi
health(){ [[ "$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/health 2>/dev/null || true)" == 200 ]]; }
if health; then echo 'WATCHDOG_HEALTHY'; exit 0; fi
sleep 5
if health; then echo 'WATCHDOG_RECOVERED_WITHOUT_RESTART'; exit 0; fi
# Existing Node diagnostic signal retained. No legacy .env sourcing or DB URL on argv.
if [[ "$(systemctl show "$S" -p MainPID --value)" =~ ^[1-9][0-9]*$ ]]; then
  systemctl kill --kill-whom=main --signal=USR2 "$S" || true
fi
[[ ! -e "$G/HOLD" && ! -L "$G/HOLD" ]] || { echo 'WATCHDOG_SKIP_HOLD'; exit 0; }
echo 'WATCHDOG_RESTART'
systemctl restart "$S"
