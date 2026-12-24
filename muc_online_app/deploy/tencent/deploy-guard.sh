#!/usr/bin/env bash
# Only sourced by deploy/rollback. The operator keeps ingress and all other writers stopped.
GUARD="$APP_ROOT/deploy-guard"
HOLD="$GUARD/HOLD"
SERVICE=airline-operations-center
guard_fail(){ echo "$*" >&2; exit 1; }
secure_metadata(){
 local target="$1" mode="$2" owner actual
 [[ ! -L "$target" ]] || guard_fail 'Symlink forbidden for guard evidence.'
 read -r owner actual < <(stat -c '%u %a' "$target" 2>/dev/null || stat -f '%u %Lp' "$target")
 [[ "$owner" == "$(id -u)" && "$actual" == "$mode" ]] || guard_fail 'Guard evidence must be owned by the invoking deployment owner and private.'
}
guard_lock(){
  umask 077
  secure_metadata "$APP_ROOT" 755
  secure_metadata "$APP_ROOT/scripts" 750
  [[ -e "$GUARD" ]] || install -d -m 0700 "$GUARD"
  secure_metadata "$GUARD" 700
  exec 8>"$GUARD/operation.lock"
  flock -n 8 || guard_fail 'Another release operation is active.'
}
field(){ awk -F= -v key="$1" '$1==key {n++; sub(/^[^=]*=/,""); v=$0} END{if(n!=1||v=="") exit 1; print v}' "$RECEIPT"; }
watermark(){
  (set -a; source "$ENV_FILE"; set +a
   : "${DATABASE_URL:?}"
   guard_psql -XAw -v ON_ERROR_STOP=1 -t -c "select current_database() || ':' || (select system_identifier::text from pg_control_system()) || ':' || md5(coalesce((select string_agg(version, ',' order by version) from schema_migrations),''));")
}
record(){
  local stage="$1"
  printf 'stage=%s\noperation=%s\nversion=%s\nbefore=%s\nafter=%s\n' "$stage" "$OPERATION" "$VERSION" "$BEFORE" "${AFTER:-unknown}" > "$GUARD/.state.$$"
  mv -f "$GUARD/.state.$$" "$HOLD"
}
check_receipt(){
  [[ "$VERSION" =~ ^production-[0-9a-f]{40}$ ]] || guard_fail 'Invalid production version.'
  RECEIPT="$GUARD/$VERSION.$OPERATION.approved"
  [[ -f "$RECEIPT" && ! -L "$RECEIPT" ]] || guard_fail 'Version-specific approved maintenance evidence is missing.'
  secure_metadata "$RECEIPT" 600
  [[ "$(field version)" == "$VERSION" && "$(field operation)" == "$OPERATION" ]] || guard_fail 'Approval does not match operation.'
  [[ "$(field writers)" == 'stopped-and-ingress-held' ]] || guard_fail 'No stop-write approval.'
  [[ "$(field backup_restore)" == 'verified' ]] || guard_fail 'No restored backup acceptance.'
  [[ "$(field compatibility)" == 'verified-for-target' ]] || guard_fail 'Compatibility not accepted.'
  field evidence >/dev/null
  EXPECTED="$(field after)"
  BEFORE="$(watermark)"
  [[ "$BEFORE" == "$(field before)" ]] || guard_fail 'Live database watermark differs from approved evidence.'
  if [[ "$OPERATION" == rollback ]]; then
    [[ "$EXPECTED" == "$BEFORE" ]] || guard_fail 'Rollback only starts an approved target on the existing database.'
  fi
}
enter_hold(){
  record 'in-progress'
  trap 'guard_exit "$?"' EXIT
  mv -- "$RECEIPT" "$GUARD/$VERSION.$OPERATION.used.$(date -u +%Y%m%dT%H%M%SZ).$$"
  systemctl stop "$SERVICE"
  [[ "$(systemctl show --property=ActiveState --value "$SERVICE")" == inactive ]] || guard_fail 'App inactive state could not be verified.'
  [[ "$(watermark)" == "$BEFORE" ]] || guard_fail 'Database changed before stop-write was attained.'
}
guard_exit(){
  local rc="$1"
  trap - EXIT
  rm -f -- /run/ceairm-deploy-guard/start.once
  if ((rc)); then
    systemctl stop "$SERVICE" || echo 'CRITICAL: stop failed; keep network ingress held and contact operations.' >&2
    record 'failed-manual-handoff' || true
    echo 'Release held. No automatic code rollback or database restore.' >&2
  fi
  exit "$rc"
}
complete_release(){
  local dir=/run/ceairm-deploy-guard now
  # No permit until the version, migration manifest and live watermark have been checked.
  [[ "$(readlink -f "$APP_ROOT/app/current")" == "$APP_ROOT/releases/$VERSION" ]] || guard_fail 'Unexpected current pointer.'
  require_exact_migrations "$APP_ROOT/releases/$VERSION"
  [[ "$(watermark)" == "$AFTER" ]] || guard_fail 'Unexpected startup watermark.'
  systemctl reset-failed "$SERVICE"
  record 'startup-authorized'
  [[ ! -L "$dir" ]] || guard_fail 'Unsafe runtime permit directory.'
  install -d -m 0700 "$dir"
  secure_metadata "$dir" 700
  now=$(date +%s)
  printf 'boot=%s\nissued=%s\nexpires=%s\nversion=%s\nowner=%s\nwatermark=%s\nhold_sha=%s\n' \
    "$(cat /proc/sys/kernel/random/boot_id)" "$now" "$((now+30))" "$VERSION" "$$" "$AFTER" "$(sha256sum "$HOLD" | cut -d' ' -f1)" > "$dir/.permit.$$"
  mv -T -- "$dir/.permit.$$" "$dir/start.once"
  systemctl start "$SERVICE"
  rm -f -- "$dir/start.once"
  [[ "$(systemctl show "$SERVICE" --property=ActiveState --value)" == active ]] || guard_fail 'Startup gate did not permit an active service.' 
  "$APP_ROOT/scripts/health-check.sh" "$VERSION"
  record 'health-ok-manual-validation'
}
set_version(){
  local build_sha="${VERSION#production-}"
  if grep -q '^APP_VERSION=' "$ENV_FILE"; then sed -i "s/^APP_VERSION=.*/APP_VERSION=$VERSION/" "$ENV_FILE"
  else printf '\nAPP_VERSION=%s\n' "$VERSION" >> "$ENV_FILE"; fi
  if grep -q '^MUC_BUILD_SHA=' "$ENV_FILE"; then sed -i "s/^MUC_BUILD_SHA=.*/MUC_BUILD_SHA=$build_sha/" "$ENV_FILE"
  else printf '\nMUC_BUILD_SHA=%s\n' "$build_sha" >> "$ENV_FILE"; fi
}
migration_manifest(){
 local path
 for path in "$1"/migrations/*.sql; do
   [[ -f "$path" && ! -L "$path" ]] || guard_fail 'Missing or unsafe migration file.'
   [[ "${path##*/}" =~ ^[0-9]+_.+\.sql$ ]] && printf '%s\n' "${path##*/}"
 done
}
applied_manifest(){
 (set -a; source "$ENV_FILE"; set +a
  : "${DATABASE_URL:?}"
  guard_psql -XAw -v ON_ERROR_STOP=1 -t -c 'select version from schema_migrations;')
}
require_exact_migrations(){
 local expected actual
 expected="$(migration_manifest "$1" | LC_ALL=C sort)" || guard_fail 'Target migration manifest unreadable.'
 actual="$(applied_manifest | LC_ALL=C sort)" || guard_fail 'Live migration manifest unreadable.'
 [[ -n "$expected" && "$actual" == "$expected" ]] || guard_fail 'Target migration manifest does not exactly match applied database migrations; maintenance remains under operator control.'
}
guard_psql(){ guard_pg_command psql "$@"; }
guard_pg_command(){
  node - "$@" <<'NODE'
const {spawnSync}=require('node:child_process');
try {
 const url=new URL(process.env.DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||url.pathname.length<2||url.hash)throw Error();
 const env={...process.env};delete env.DATABASE_URL;
 const fields={PGHOST:url.hostname.replace(/^\[|\]$/g,''),PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:decodeURIComponent(url.pathname.slice(1))};
 if(!fields.PGUSER)throw Error();
 const opts={sslmode:'PGSSLMODE',sslrootcert:'PGSSLROOTCERT',sslcert:'PGSSLCERT',sslkey:'PGSSLKEY',connect_timeout:'PGCONNECT_TIMEOUT',application_name:'PGAPPNAME',channel_binding:'PGCHANNELBINDING',target_session_attrs:'PGTARGETSESSIONATTRS'};
 for(const [k,v] of url.searchParams){if(!Object.hasOwn(opts,k))throw Error();fields[opts[k]]=v;}
 const binary=process.argv[2];if(!['psql','pg_dump'].includes(binary))throw Error();
 const r=spawnSync(binary,process.argv.slice(3),{env:{...env,...fields},stdio:'inherit'});
 if(r.error||r.status===null)throw Error();
 process.exitCode=r.status;
}catch {console.error('Unable to establish approved PostgreSQL probe. URL details suppressed.');process.exitCode=1;}
NODE
}
# Read-only hard gate: refuse incompatible or untrusted runtime layout BEFORE HOLD.
verify_business_storage_paths(){
  local app_uid app_gid deploy_uid parent dir owner group mode value
  deploy_uid="$(id -u)"
  app_uid="$(id -u airline)" || guard_fail 'Business identity airline missing.'
  app_gid="$(id -g airline)" || guard_fail 'Business group airline missing.'
  [[ "$app_uid" != "$deploy_uid" ]] || guard_fail 'Deployment and business identities must differ.'
  [[ "$(systemctl show --property=User --value "$SERVICE")" == airline &&
     "$(systemctl show --property=Group --value "$SERVICE")" == airline ]] ||
     guard_fail 'Unexpected business service identity.'
  [[ "$(systemctl show --property=WorkingDirectory --value "$SERVICE")" == "$APP_ROOT/app/current" ]] ||
     guard_fail 'Unexpected business working directory.'
  [[ "$(systemctl show --property=EnvironmentFiles --value "$SERVICE")" == "$ENV_FILE (ignore_errors=no)" ]] ||
     guard_fail 'Expected exactly one trusted service environment file.'
  parent="$APP_ROOT/runtime"
  # Validate the exact literal assignments, never source or print values here.
  node - "$ENV_FILE" "$parent" <<'NODE' || guard_fail 'Runtime environment paths are missing, ambiguous or unsafe.'
const fs=require('node:fs'), path=require('node:path'), {parseEnv}=require('node:util');
try {
 const file=process.argv[2], parent=process.argv[3], raw=fs.readFileSync(file,'utf8'), env=parseEnv(raw);
 if(!path.isAbsolute(parent)||path.normalize(parent)!==parent||fs.realpathSync(parent)!==parent)throw Error();
 for(const [key,expected] of [['DB_PATH',parent+'/data/muc.sqlite'],['UPLOAD_DIR',parent+'/uploads']]){
  const candidates=raw.split(/\r?\n/).filter(line=>new RegExp('^\\s*(?:export\\s+)?'+key+'\\s*=').test(line));
  if(candidates.length!==1||candidates[0]!==key+'='+expected||env[key]!==expected)throw Error();
 }
 const pgLines=raw.split(/\r?\n/).filter(line=>/^\s*(?:export\s+)?DATABASE_URL\s*=/.test(line));
 if(pgLines.length!==1 || !/^DATABASE_URL=/.test(pgLines[0]) || env.ATTENDANCE_ENV_FILE)throw Error();
 const db=new URL(env.DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(db.protocol)||!db.hostname||!db.username||db.pathname.length<2||db.hash)throw Error();
 // The SQLite default must never be silently activated under a PostgreSQL deployment.
 try{fs.lstatSync(parent+'/data/muc.sqlite');throw Error('sentinel exists');}catch(e){if(e.code!=='ENOENT')throw e;}
}catch{process.exitCode=1;}
NODE
  [[ -d "$parent" && ! -L "$parent" ]] || guard_fail 'Trusted runtime parent missing or symbolic.'
  read -r owner group mode < <(stat -c '%u %g %a' "$parent" 2>/dev/null || stat -f '%u %g %Lp' "$parent")
  [[ "$owner" == "$deploy_uid" && "$group" == "$app_gid" && "$mode" == 750 ]] ||
    guard_fail 'Runtime parent must be deployment-owned, airline group and 0750.'
  runuser -u airline -- test -x "$parent" && ! runuser -u airline -- test -w "$parent" ||
    guard_fail 'Business account must traverse but not replace the runtime parent.'
  for dir in "$parent/data" "$parent/uploads"; do
    [[ -d "$dir" && ! -L "$dir" ]] || guard_fail 'Business runtime directory missing or symbolic.'
    read -r owner group mode < <(stat -c '%u %g %a' "$dir" 2>/dev/null || stat -f '%u %g %Lp' "$dir")
    [[ "$owner" == "$app_uid" && "$group" == "$app_gid" && "$mode" == 750 ]] ||
      guard_fail 'Business runtime directory must be airline-owned and 0750.'
    runuser -u airline -- test -w "$dir" && runuser -u airline -- test -x "$dir" ||
      guard_fail 'Business account cannot access a runtime directory.'
  done
}

verify_runtime_paths(){
  secure_metadata "$APP_ROOT/releases" 755
  secure_metadata "$APP_ROOT/app" 755
  secure_metadata "$ENV_FILE" 600
  for helper in deploy-guard.sh migrate.sh backup.sh health-check.sh; do
    [[ -f "$APP_ROOT/scripts/$helper" ]] || guard_fail 'Required trusted release script is missing.'
    secure_metadata "$APP_ROOT/scripts/$helper" 750
  done
}
secure_release_tree(){
  [[ -d "$1" && ! -L "$1" ]] || guard_fail 'Target release directory is missing or untrusted.'
  local bad
  bad="$(find "$1" ! -type l \( ! -user "$(id -un)" -o -perm -0020 -o -perm -0002 \) -print -quit)"
  [[ -z "$bad" ]] || guard_fail 'Target release contains untrusted owners or writable paths.'
  node - "$1" <<'NODE'
const fs=require('fs'),path=require('path');
const root=fs.realpathSync(process.argv[2]);
function walk(dir){
 for(const d of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.join(dir,d.name);
  if(d.isSymbolicLink()){
   const dest=fs.realpathSync(p);
   if(!dest.startsWith(root+path.sep)) throw Error('Release link leaves verified tree.');
  } else if(d.isDirectory())walk(p);
  else if(!d.isFile())throw Error('Unexpected file type in release.');
 }
}
walk(root);
NODE
}
