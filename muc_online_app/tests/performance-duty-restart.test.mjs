import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";

test("restart preserves only existing explicit performance duties and does not restore revoked duties", t=>{
  const root=mkdtempSync(path.join(os.tmpdir(),"performance-duty-restart-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,"app.sqlite");
  const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"test",MUC_NO_LISTEN:"1",DB_PATH:file,UPLOAD_DIR:path.join(root,"uploads"),HOST:"127.0.0.1",MUC_NONROUTINE_REVIEW_ENABLED:"1"};
  const start=()=>{
    const result=spawnSync(process.execPath,["--input-type=module","-e",
      "const app=await import('./server.mjs');app.db.close();"],
      {cwd:new URL("../",import.meta.url),env,encoding:"utf8",timeout:30000});
    assert.equal(result.status,0,result.error?.message||result.stderr);
  };
  const perform=fn=>{const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}};
  const subject="54002010", duties=["addon_performance_close","addon_performance_reopen"];
  const stamp="2026-11-18T00:00:00.000Z";
  const read=()=>perform(db=>db.prepare("select r.code, a.created_at from rbac_user_roles a join rbac_roles r on a.role_id=r.id where a.user_id=? order by 1").all(subject).map(r=>({...r})));
  const dutyRows=()=>read().filter(r=>duties.includes(r.code));
  start();assert.deepEqual(dutyRows(),[]);
  perform(db=>{
    const grant=db.prepare("insert into rbac_user_roles(user_id,role_id,created_at) select ?,id,? from rbac_roles where code=?");
    for(const code of [...duties,"addon_nonroutine_reviewer"])assert.equal(grant.run(subject,stamp,code).changes,1);
  });
  start();assert.deepEqual(dutyRows(),duties.map(code=>({code,created_at:stamp})));
  assert.deepEqual(read().map(r=>r.code),[...duties,"system_admin"]);
  perform(db=>db.prepare("delete from rbac_user_roles where user_id=? and role_id in (select id from rbac_roles where code=?)").run(subject,duties[1]));
  start();assert.deepEqual(dutyRows(),[{code:duties[0],created_at:stamp}]);
});
