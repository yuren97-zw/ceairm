"""Run deployment entry points only against temporary paths, a fake service and no network."""
import fcntl,hashlib,os,pathlib,shutil,subprocess,tarfile,tempfile
src=pathlib.Path(__file__).resolve().parent
v='production-'+'a'*40
old='production-'+'b'*40
def scenario(case):
 with tempfile.TemporaryDirectory() as temp:
  p=pathlib.Path(temp).resolve()
  for f in ('scripts','bin','releases','app','shared','deploy-guard','payload/node_modules'):(p/f).mkdir(parents=True)
  g=p/'deploy-guard';g.chmod(0o700);p.chmod(0o755);(p/'scripts').chmod(0o750);(p/'shared').chmod(0o750);(p/'app').chmod(0o755);(p/'releases').chmod(0o755)
  (p/'payload/migrations').mkdir();(p/'payload/migrations/001_base.sql').touch();(p/'payload/migrations/002_new.sql').touch()
  def script(path,data):
   q=p/path;q.write_text('#!/bin/bash\nset -eu\n'+data+'\n');q.chmod(0o700)
  for f in ('deploy.sh','deploy-guard.sh','rollback.sh','release-poller.sh'):shutil.copy(src/f,p/'scripts'/f)
  # Redirect only the fixture copy's runtime permit and boot-ID paths; never touch host /run.
  helper=p/'scripts/deploy-guard.sh'
  helper.write_text(helper.read_text().replace('/run/ceairm-deploy-guard',str(p/'permit')).replace('/proc/sys/kernel/random/boot_id',str(p/'boot-id')))
  (p/'boot-id').write_text('synthetic-boot-id\n')
  script('bin/mv','if [[ "$1" == -T && "$(uname)" == Darwin ]]; then shift; fi; exec /bin/mv "$@"')
  (p/'shared/.env').write_text('touch '+str(p/'unsafe-env-executed')+'\n'); (g/'runtime.env').write_text('DATABASE_URL=postgresql://qa:dummy@127.0.0.1/synthetic\n'); (g/'runtime.env').chmod(0o600); (p/'scripts/deploy-guard.sh').chmod(0o750)
  # Synthetic runtime layout. UID/GID checks and service identity are simulated by fixture-only wrappers.
  for d in ("runtime","runtime/data","runtime/uploads"):
   (p/d).mkdir(mode=0o750)
   (p/d).chmod(0o750)
  envfile=g/'runtime.env'
  envfile.write_text(envfile.read_text()+f"DB_PATH={p}/runtime/data/muc.sqlite\nUPLOAD_DIR={p}/runtime/uploads\n")
  if case=="missing-path": envfile.write_text(envfile.read_text().split("DB_PATH=")[0])
  if case=="relative-path": envfile.write_text(envfile.read_text().replace(str(p)+"/runtime/uploads","runtime/uploads"))
  if case=="traversal-path": envfile.write_text(envfile.read_text().replace(str(p)+"/runtime/uploads",str(p)+"/runtime/data/../uploads"))
  if case=="duplicate-path": envfile.write_text(envfile.read_text()+f"export DB_PATH={p}/runtime/data/muc.sqlite\n")
  if case=="pg-missing": envfile.write_text("\n".join(x for x in envfile.read_text().splitlines() if not x.startswith("DATABASE_URL="))+"\n")
  if case=="attendance-overlay": envfile.write_text(envfile.read_text()+"ATTENDANCE_ENV_FILE=/synthetic/overlay\n")
  if case=="sqlite-sentinel": (p/'runtime/data/muc.sqlite').touch()
  if case=="parent-symlink":
   (p/'runtime').rename(p/'other-runtime'); (p/'runtime').symlink_to(p/'other-runtime')
  if case=="child-symlink":
   (p/'runtime/uploads').rmdir(); (p/'runtime/uploads').symlink_to(p/'runtime/data')
  if case=="bad-parent-mode": (p/'runtime').chmod(0o770)
  if case=="bad-child-mode": (p/'runtime/uploads').chmod(0o777)
  if case=="missing-child": (p/'runtime/uploads').rmdir()
  script("bin/id", 'if [[ "$*" == "-u airline" ]]; then echo 99999; elif [[ "$*" == "-g airline" ]]; then echo 99998; else exec /usr/bin/id "$@"; fi')
  script("bin/runuser", '[[ "$1 $2 $3 $4 $5" == "-u airline -- test -w" || "$1 $2 $3 $4 $5" == "-u airline -- test -x" ]] || exit 91; if [[ "$5" == -w && "$6" == "$APP_ROOT/runtime" ]]; then [[ "$CASE" == parent-writable ]]; elif [[ "$CASE" == child-unwritable && "$5" == -w && "$6" == "$APP_ROOT/runtime/uploads" ]]; then exit 1; else test -d "$6"; fi')
  (p/'mark').write_text('db:1:old\n')
  (p/'payload/.release-version').write_text(v+'\n')
  if case!='no-previous':
   work=p/'releases'/old;work.mkdir();(work/'node_modules').mkdir();(work/'.release-version').write_text(old);(work/'migrations').mkdir();(work/'migrations/001_base.sql').touch();(p/'app/current').symlink_to(work)
  if case=='existing':(p/'releases'/v).mkdir()
  if case=='outside-link':(p/'payload/node_modules/escape').symlink_to(p/'shared/.env')
  archive=p/'artifact.tar.gz'
  with tarfile.open(archive,'w:gz') as tar:tar.add(p/'payload',arcname='.')
  (p/'artifact.tar.gz.sha256').write_text(hashlib.sha256(archive.read_bytes()).hexdigest()+'  artifact.tar.gz\n')
  def receipt(version,op,before,after):
   file=g/f'{version}.{op}.approved';file.write_text(f'version={version}\noperation={op}\nwriters=stopped-and-ingress-held\nbackup_restore=verified\ncompatibility=verified-for-target\nevidence=QA\nbefore={before}\nafter={after}\nartifact_sha256={hashlib.sha256(archive.read_bytes()).hexdigest()}\n');file.chmod(0o600)
  if case!='no-receipt':receipt(v,'deploy','db:1:bad' if case=='wrong-db' else 'db:1:old','db:1:bad' if case=='bad-after' else 'db:1:new')
  script('bin/psql','[[ "$PGDATABASE" == synthetic && "$*" != *synthetic* && -z "${DATABASE_URL:-}" ]]; if [[ "$*" == *"select version from schema_migrations;"* ]]; then echo 001_base.sql; if grep -q :new "$APP_ROOT/mark";then echo 002_new.sql;fi; else cat "$APP_ROOT/mark";fi')
  script('bin/chown','exit 0')
  script('bin/stat','if [[ "$*" == *"%u %g %a"* || "$*" == *"%u %g %Lp"* ]]; then target="${!#}"; mode="$(/usr/bin/stat -c %a "$target" 2>/dev/null || /usr/bin/stat -f %Lp "$target")"; if [[ "$target" == "$APP_ROOT/runtime" ]]; then owner="$(/usr/bin/id -u)"; [[ "$CASE" != bad-parent-owner ]] || owner=99999; else owner=99999; [[ "$CASE" != bad-child-owner ]] || owner="$(/usr/bin/id -u)"; fi; echo "$owner 99998 $mode"; exit 0; fi; case "$CASE:${!#}" in legacy-layout:*/scripts|legacy-release-paths:*/app|legacy-release-paths:*/releases) echo "987654 750";; *) if [[ "$(uname)" == Darwin && "$1" == -c ]]; then shift; format="$1"; shift; format="${format//%a/%Lp}"; exec /usr/bin/stat -f "$format" "$@"; fi; exec /usr/bin/stat "$@";; esac')

  script('bin/flock','python3 -c "import fcntl; fcntl.flock(8, fcntl.LOCK_EX|fcntl.LOCK_NB)"')
  script('bin/sed','if [[ "$(uname)" == Darwin && "$1" == -i ]]; then shift; exec /usr/bin/sed -i "" "$@"; fi; exec /usr/bin/sed "$@"')
  script('bin/curl','echo network >> "$APP_ROOT/events"; exit 99')
  script('bin/systemctl','if [[ "$1" == show ]]; then case "$2" in --property=User) [[ "$CASE" != wrong-user ]] && echo airline || echo root; exit 0;; --property=Group) echo airline; exit 0;; --property=WorkingDirectory) echo "$APP_ROOT/app/current"; exit 0;; --property=EnvironmentFiles) echo "$APP_ROOT/deploy-guard/runtime.env (ignore_errors=no)"; [[ "$CASE" != extra-env ]] || echo "/synthetic/extra (ignore_errors=no)"; exit 0;; esac; fi; echo "$*" >> "$APP_ROOT/events"; case "$1" in stop) rm -f "$APP_ROOT/running";; start) [[ "$CASE" != start ]] || exit 2; touch "$APP_ROOT/running";; show) if test -e "$APP_ROOT/running"; then echo active; else echo inactive; fi;; esac')
  script('scripts/backup.sh','[[ "$CASE" != backup ]] || exit 4; cd "$APP_ROOT"; echo evidence > data.dump; sha256sum "$APP_ROOT/data.dump" > data.dump.sha256; echo "$APP_ROOT/data.dump"')
  script('scripts/migrate.sh','echo migrate >> "$APP_ROOT/events"; printf "db:1:new\\n" > "$APP_ROOT/mark"; [[ "$CASE" != migration ]]')
  script('scripts/health-check.sh','[[ "$CASE" != health ]]')
  for f in ('migrate.sh','backup.sh','health-check.sh'):(p/'scripts'/f).chmod(0o750)
  if case=='legacy-layout':
   (p/'scripts').chmod(0o750); (p/'app').chmod(0o750); (p/'releases').chmod(0o750)
  if case=='legacy-release-paths':
   (p/'app').chmod(0o750); (p/'releases').chmod(0o750)
  env={**os.environ,'APP_ROOT':str(p),'PATH':str(p/'bin')+':'+os.environ['PATH'],'CASE':case}
  def execute(*args):return subprocess.run(['/bin/bash',str(p/'scripts'/args[0]),*map(str,args[1:])],env=env,capture_output=True,text=True)
  if case=='unsafe-receipt':(g/f'{v}.deploy.approved').chmod(0o644)
  if case=='unsafe-guard':g.chmod(0o770)
  if case=='bad-checksum':(p/'artifact.tar.gz.sha256').write_text('0'*64+'  artifact.tar.gz\n')
  if case=='concurrent':
   with (g/'operation.lock').open('w') as fd:
    fcntl.flock(fd,fcntl.LOCK_EX)
    x=execute('deploy.sh',archive,v)
  else:x=execute('deploy.sh',archive,v)
  events=lambda:(p/'events').read_text() if (p/'events').exists() else ''
  if case in ('missing-path', 'relative-path', 'traversal-path', 'duplicate-path', 'pg-missing', 'attendance-overlay', 'sqlite-sentinel', 'parent-symlink', 'child-symlink', 'bad-parent-mode', 'bad-child-mode', 'missing-child', 'bad-parent-owner', 'bad-child-owner', 'parent-writable', 'child-unwritable', 'wrong-user', 'extra-env'):
   assert x.returncode and not events() and not (g/'HOLD').exists(),(case,x.stderr)
   assert (g/f'{v}.deploy.approved').exists(),case
   y=execute('rollback.sh',old);assert y.returncode and not events() and not (g/'HOLD').exists(),(case,y.stderr)
  elif case in ('no-receipt','wrong-db','existing','concurrent','bad-checksum','unsafe-receipt','unsafe-guard','legacy-layout','legacy-release-paths'):
   assert x.returncode and not events() and not (g/'HOLD').exists(),x.stderr
  elif case in ('success','no-previous','rollback'):
   assert x.returncode==0 and 'health-ok' in (g/'HOLD').read_text(),x.stderr
   assert (p/'app/current').resolve().name==v and events().count('migrate')==1
   assert execute('deploy.sh',archive,v).returncode!=0
   assert execute('release-poller.sh').returncode==0 and 'network' not in events()
   if case=='rollback':
    assert execute('rollback.sh',old).returncode!=0
    receipt(old,'rollback','db:1:old','db:1:old')
    assert execute('rollback.sh',old).returncode!=0
    receipt(old,'rollback','db:1:new','db:1:new')
    bad=execute('rollback.sh',old); assert bad.returncode and 'manifest' in bad.stderr and events().count('start')==1
    (p/'mark').write_text('db:1:old\n');receipt(old,'rollback','db:1:old','db:1:old')
    z=execute('rollback.sh',old);assert z.returncode==0,z.stderr
    assert (p/'app/current').resolve().name==old and events().count('migrate')==1
  else:
   assert x.returncode and 'failed-manual-handoff' in (g/'HOLD').read_text(),x.stderr
   assert not (p/'running').exists() and events().count('stop')>=2
   assert events().count('start')==int(case in ('start','health')),(x.stderr,events())
   assert execute('release-poller.sh').returncode==0 and 'network' not in events()
   assert execute('deploy.sh',archive,v).returncode!=0
  assert not (p/'unsafe-env-executed').exists()
  assert not (p/'permit/start.once').exists()
  if 'start ' in events(): assert 0 <= events().find('reset-failed ') < events().find('start ')
  print('PASS',case)
for c in ('missing-path', 'relative-path', 'traversal-path', 'duplicate-path', 'pg-missing', 'attendance-overlay', 'sqlite-sentinel', 'parent-symlink', 'child-symlink', 'bad-parent-mode', 'bad-child-mode', 'missing-child', 'bad-parent-owner', 'bad-child-owner', 'parent-writable', 'child-unwritable', 'wrong-user', 'extra-env','no-receipt','wrong-db','existing','concurrent','bad-checksum','unsafe-receipt','unsafe-guard','legacy-layout','legacy-release-paths','backup','migration','bad-after','start','health','outside-link','success','no-previous','rollback'):scenario(c)

def installer(case):
 with tempfile.TemporaryDirectory() as t:
  p=pathlib.Path(t).resolve()
  for name in ('bin','systemd'):(p/name).mkdir()
  env={**os.environ,'APP_ROOT':str(p),'SYSTEMD_DIR':str(p/'systemd'),'DEPLOY_AGENT_ENV':str(p/'agent.env'),'PATH':str(p/'bin')+':'+os.environ['PATH'],'CASE':case}
  if case=='backup-symlink':
   (p/'deploy-guard').mkdir(mode=0o700); (p/'deploy-guard/backups').symlink_to(p/'nonexistent')
  (p/'agent.env').write_text('GITHUB_REPOSITORY=local/mock\nGITHUB_TOKEN=synthetic\n')
  bins={
   'stat': 'case "$*" in *scripts) echo 0:750;; *deploy-guard|*deploy-guard/backups) echo 0:700;; *) echo 0:755;; esac',
   'systemctl': """echo "$*" >> "$APP_ROOT/commands"
case "$1" in
show)
 case "$2" in
  --property=LoadState) if [[ "$CASE" == fresh && ! -e "$APP_ROOT/reloaded" ]]; then echo not-found;else echo loaded;fi;;
  --property=ActiveState) if [[ "$CASE" == active && "$4" == *.timer ]]; then echo active;else echo inactive;fi;;
  --property=UnitFileState) if [[ "$CASE" == falsely-enabled ]]; then echo enabled;else echo disabled;fi;;
 esac;;
disable) [[ "$CASE" != disable-fail ]];;
daemon-reload) touch "$APP_ROOT/reloaded";;
stop|list-timers) :;;
*) exit 1;;
esac""",
  }
  for name,cmd in bins.items():
   f=p/'bin'/name;f.write_text('#!/bin/bash\nset -eu\n'+cmd+'\n');f.chmod(0o700)
  x=subprocess.run(['/bin/bash',str(src/'install-deploy-agent.sh')],env=env,capture_output=True,text=True)
  cmds=(p/'commands').read_text()
  assert 'enable --now' not in cmds
  if case in ('present','fresh'):
   assert x.returncode==0,x.stderr
   assert cmds.count('disable --now')==(2 if case=='present' else 1),cmds
   assert cmds.count('UnitFileState')==(2 if case=='present' else 1),cmds
   assert all((p/'scripts'/x).is_file() for x in ('startup-gate.sh','health-watchdog.sh','90-deploy-guard.conf'))
   assert (p/'deploy-guard/backups').stat().st_mode & 0o777 == 0o700
   assert not (p/'systemd'/'airline-operations-center.service.d').exists()
  else:
   assert x.returncode!=0
   assert not (p/'systemd'/'airline-operations-center-deploy.timer').exists()
  print('PASS installer-'+case)
for c in ('present','fresh','disable-fail','falsely-enabled','active','backup-symlink'):installer(c)
