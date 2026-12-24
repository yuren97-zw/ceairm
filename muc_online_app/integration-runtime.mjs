import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function integrationDatabase(url,{ci=false}={}) {
  const parsed=new URL(url);
  if(!['postgres:','postgresql:'].includes(parsed.protocol)||parsed.hostname!=='127.0.0.1'||parsed.search||parsed.hash)throw Error('Only an explicit loopback integration database is allowed');
  const validDatabase=ci?parsed.pathname==='/airline_operations'||/^\/ceairm_artifact_[a-f0-9]{16}$/.test(parsed.pathname):parsed.pathname==='/ceairm_integration';
  if(parsed.port!==(ci?'5432':'55432')||!validDatabase||!parsed.username||!parsed.password)throw Error('Integration database identity mismatch');
  return parsed.href;
}

export function integrationEnvironment({databaseUrl,root,runtimeRoot=root,sha,port=8800,ambient={},ci=false,adminPassword=crypto.randomBytes(32).toString('base64url')}) {
  integrationDatabase(databaseUrl,{ci});
  if(!path.isAbsolute(root)||! /^[0-9a-f]{40}$/.test(sha)||!Number.isInteger(port)||port<1024||[5432,55432,8787,8788,8792].includes(port))throw Error('Unsafe integration runtime identity');
  if(ci){
    if(!path.isAbsolute(runtimeRoot))throw Error('CI runtime path must be absolute');
    const release=path.resolve(root),runtime=path.resolve(runtimeRoot);
    if(release===runtime||runtime.startsWith(release+path.sep)||release.startsWith(runtime+path.sep))throw Error('CI runtime must be separate from release tree');
  }
  const safe=Object.fromEntries(['PATH','HOME','LANG','LC_ALL','TZ','TMPDIR'].filter(k=>typeof ambient[k]==='string').map(k=>[k,ambient[k]]));
  return {...safe,NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),MUC_INTEGRATION:'true',MUC_BUILD_SHA:sha,APP_VERSION:'integration-'+sha,APP_ORIGIN:`http://127.0.0.1:${port}`,COOKIE_SECURE:'false',DATABASE_URL:databaseUrl,PGSSLMODE:'disable',DB_PATH:ci?path.join(runtimeRoot,'data','muc.sqlite'):path.join(root,'unused.sqlite'),UPLOAD_DIR:path.join(runtimeRoot,'uploads'),ATTENDANCE_ENV_FILE:'',ATTENDANCE_SYNC_ENABLED:'false',ATTENDANCE_WORKER_ENABLED:'false',ATTENDANCE_EVENTS_ENABLED:'false',ATTENDANCE_APPROVAL_PLANS_ENABLED:'false',ATTENDANCE_APPROVAL_PLAN_DUE_ENABLED:'false',ATTENDANCE_VALIDATION_ENABLED:'false',ATTENDANCE_MANUAL_ONLY:'true',INITIAL_ADMIN_PASSWORD:adminPassword};
}

export function readIntegrationConfig(file) {
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.nlink!==1||(stat.mode&0o077))throw Error('Integration credentials must be a private regular file');
  const config=JSON.parse(fs.readFileSync(file,'utf8'));
  integrationDatabase(config.databaseUrl);
  return config;
}

// Only for a freshly extracted, validated CI artifact, never a shared checkout.
// Keep executable bits; do not dereference the archive's validated npm links.
export function makeIntegrationArtifactReadOnly(root) {
  if(process.getuid?.()===0)throw Error('Read-only artifact verification must run as a non-root account');
  function visit(p){
    const stat=fs.lstatSync(p);
    if(stat.isSymbolicLink())return;
    if(stat.isDirectory())for(const name of fs.readdirSync(p))visit(path.join(p,name));
    else if(!stat.isFile())throw Error('Unexpected artifact entry');
    fs.chmodSync(p,stat.mode&0o555);
    try{fs.accessSync(p,fs.constants.W_OK);}
    catch(error){if(error.code==='EACCES'||error.code==='EPERM')return;throw error;}
    throw Error('CI artifact remains writable');
  }
  visit(root);
}
