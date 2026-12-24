import test from 'node:test';import assert from 'node:assert/strict';
import {integrationDatabase,integrationEnvironment,makeIntegrationArtifactReadOnly} from '../integration-runtime.mjs';
import {localSessionCookieName} from '../local-development.mjs';
const databaseUrl='postgresql://test:test@127.0.0.1:55432/ceairm_integration';
test('integration identity rejects other hosts, databases, ports and URL options',()=>{
 assert.ok(integrationDatabase(databaseUrl));
 for(const value of [databaseUrl.replace('127.0.0.1','production'),databaseUrl.replace('55432','5432'),databaseUrl.replace('ceairm_integration','postgres'),databaseUrl+'?options=unsafe'])assert.throws(()=>integrationDatabase(value));
 assert.ok(integrationDatabase('postgresql://test:test@127.0.0.1:5432/airline_operations',{ci:true}));
});
test('integration process cannot inherit real workers, credentials, loaders or production cookies',()=>{
 const env=integrationEnvironment({databaseUrl,root:'/private/tmp/test',sha:'a'.repeat(40),ambient:{DATABASE_URL:'remote',NODE_OPTIONS:'--require bad',COS_SECRET_KEY:'bad',DINGTALK_APP_SECRET:'bad',ATTENDANCE_WORKER_ENABLED:'true'}});
 for(const key of ['COS_SECRET_KEY','DINGTALK_APP_SECRET','NODE_OPTIONS'])assert.equal(env[key],undefined);
 for(const key of ['ATTENDANCE_WORKER_ENABLED','ATTENDANCE_EVENTS_ENABLED','ATTENDANCE_APPROVAL_PLAN_DUE_ENABLED'])assert.equal(env[key],'false');
 assert.equal(env.HOST,'127.0.0.1');assert.equal(env.PORT,'8800');assert.equal(localSessionCookieName('/tmp/test',env),'muc_integration_sid');
 assert.throws(()=>integrationEnvironment({databaseUrl,root:'/tmp/test',sha:'a'.repeat(40),port:8788}));
});

import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
test('CI requires disjoint storage and keeps local preview paths unchanged',()=>{
 const base={databaseUrl:'postgresql://test:test@127.0.0.1:5432/airline_operations',root:'/tmp/release',sha:'a'.repeat(40),ci:true};
 for(const runtimeRoot of [undefined,'/tmp/release','/tmp/release/embedded','/tmp','relative'])assert.throws(()=>integrationEnvironment({...base,runtimeRoot}));
 const env=integrationEnvironment({...base,runtimeRoot:'/tmp/isolated-runtime'});
 assert.equal(env.DB_PATH,'/tmp/isolated-runtime/data/muc.sqlite');
 assert.equal(env.UPLOAD_DIR,'/tmp/isolated-runtime/uploads');
});
test('artifact is truly read-only, preserving executable bits and not following links', {skip:process.getuid?.()===0},()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ceairm-readonly-fixture-'));
 const root=path.join(temp,'release'),runtime=path.join(temp,'runtime');
 fs.mkdirSync(root);fs.mkdirSync(runtime);
 const nested=path.join(root,'nested');fs.mkdirSync(nested);
 const file=path.join(nested,'run.sh');fs.writeFileSync(file,'fixture',{mode:0o755});fs.chmodSync(file,0o755);
 const outside=path.join(runtime,'outside');fs.writeFileSync(outside,'unchanged',{mode:0o600});
 fs.symlinkSync(outside,path.join(root,'link'));
 try{
  makeIntegrationArtifactReadOnly(root);
  assert.equal(fs.statSync(file).mode&0o777,0o555);
  assert.throws(()=>fs.writeFileSync(file,'changed'),{code:'EACCES'});
  assert.throws(()=>fs.writeFileSync(path.join(nested,'new'),'changed'),{code:'EACCES'});
  fs.writeFileSync(outside,'still writable');
 }finally{
  fs.chmodSync(root,0o700);fs.chmodSync(nested,0o700);fs.rmSync(temp,{recursive:true,force:true});
 }
});
