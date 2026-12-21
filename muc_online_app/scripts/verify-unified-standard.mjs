import {createMaintenanceStandards} from '../maintenance-standards.mjs';
import {renderReviewWorkbench} from '../public/nonroutine-review-workbench.mjs';
import {initialStandardFinalDraft} from '../public/maintenance-standard-finalization-view.mjs';
import {randomBytes} from 'node:crypto';
import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const tempDir=await fs.mkdtemp(path.join(os.tmpdir(),'unified-'));
Object.assign(process.env,{DATABASE_URL:'',MUC_NO_LISTEN:'1',DB_PATH:path.join(tempDir,'test.sqlite'),UPLOAD_DIR:path.join(tempDir,'uploads'),MUC_MAINTENANCE_V101:'draft',MUC_NONROUTINE_AIRCRAFT_ENABLED:'0',APP_ORIGIN:'http://127.0.0.1:8788'});
for(const key of ['NONROUTINE_REVIEW','NONROUTINE_MANUAL','NONROUTINE_SUBMISSION','NONROUTINE_SOURCE_SELECTION','NONROUTINE_FINALIZATION','STANDARDS_MANAGEMENT','STANDARDS_REVIEW','STANDARDS_PUBLICATION','APPROVED_STANDARDS_IMPORT'])process.env['MUC_'+key+'_ENABLED']='1';
const {db,measuredRoute}=await import('../server.mjs');
const server=http.createServer(measuredRoute);
await new Promise((ok,no)=>server.once('error',no).listen(8788,'127.0.0.1',ok));
try{
const origin=process.env.APP_ORIGIN;
const call=async(path,method='GET',body,cookie='',status=200)=>{
 const r=await fetch(origin+path,{headers:{origin,cookie,'Content-Type':'application/json'},method,body:JSON.stringify(body)});
 const result=await r.json();
 assert.equal(r.status,status,path+' '+JSON.stringify(result).slice(0,300));
 return path==='/api/login'?r.headers.get('set-cookie').split(';')[0]:result;
};
const login=u=>call('/api/login','POST',{username:u.username,password:'muc2026'});
const template=db.prepare("select * from users where id='54002010'").get();
let testEmployeeSequence = 99000000;
function createMaintenanceTestAccount(template, { id, username = id, name }) {
  const personId = `person-${id}`;
  const stamp = new Date().toISOString();
  const employeeNo = String(testEmployeeSequence++);
  const group = db.prepare("select id,parent_id from organization_units where unit_type='personnel_group' and maintenance_eligible=1 order by code limit 1").get();
  const team = group ? db.prepare("select id from organization_units where unit_type='administrative_team' and parent_id=? order by code limit 1").get(group.id) : null;
  db.prepare(`insert into personnel(id,employee_no,name,department,home_team,employment_status,data_status,department_id,personnel_group_id,administrative_team_id,created_at,updated_at)
    values(?,?,?,?,?,'在职','active',?,?,?,?,?)`).run(personId, employeeNo, name, template.department || "维修部", "一组", group?.parent_id || null, group?.id || null, team?.id || null, stamp, stamp);
  const row = { ...template, id, username, name, role: "receiver", status: "active", person_id: personId };
  db.prepare(`insert into users(${Object.keys(row).join(",")}) values(${Object.keys(row).map(() => "?").join(",")})`).run(...Object.values(row));
  const workerRole = db.prepare("select id from rbac_roles where code='worker'").get();
  if (workerRole) db.prepare("insert into rbac_user_roles(user_id,role_id,created_at) values(?,?,?)").run(id, workerRole.id, stamp);
  db.prepare(`insert into rbac_user_scopes(id,user_id,module,scope_type,scope_id,valid_from,valid_to,created_at,updated_at)
    values(?,?,?,?,?,'','',?,?)`).run(`scope-${id}`, id, "maintenance", "administrative_team", team?.id || "", stamp, stamp);
  return { ...row, personId };
}
  const assign=(account,code,full=false)=>{db.prepare('insert into rbac_user_roles(user_id,role_id,created_at) values(?,?,?)').run(account.id,db.prepare('select id from rbac_roles where code=?').get(code).id,new Date().toISOString());if(full)db.prepare("update rbac_user_scopes set scope_type='all',scope_id='' where user_id=? and module='maintenance'").run(account.id);};
  const members=Array.from({length:12},(_,index)=>{const user=createMaintenanceTestAccount(template,{id:`std-review-member-${index}`,name:`独立标准评议${index}`});assign(user,'addon_nonroutine_reviewer');return user;});
  const finalizer=createMaintenanceTestAccount(template,{id:'std-review-finalizer',name:'独立标准终审'});assign(finalizer,'addon_nonroutine_review_finalizer',true);
  const draftManager=createMaintenanceTestAccount(template,{id:'standard-draft-manager-api',name:'仅草稿管理员'});assign(draftManager,'addon_maintenance_standard_manager',true);
  const workTables=['maintenance_flights','maintenance_subtasks','maintenance_assignments','maintenance_report_batches','maintenance_report_entries','maintenance_hour_results','maintenance_nonroutine_hour_adjustments','maintenance_nonroutine_role_results','maintenance_nonroutine_review_cases','maintenance_nonroutine_review_channels'];
  const snapshot=()=>workTables.map(table=>JSON.stringify(db.prepare(`select * from ${table} order by id`).all()));
const narrow=createMaintenanceTestAccount(template,{id:'narrow-final',name:'小组终审'});
assign(narrow,'addon_nonroutine_review_finalizer');
const published=[];
const manager=await login(draftManager),owner=await login(finalizer),limited=await login(narrow);
const voters=await Promise.all(members.map(login));
const old=snapshot();
const caps=await call('/api/maintenance/standard-management-capabilities','GET',undefined,manager);
assert.equal(caps.unifiedReview,true);
assert.equal(caps.aircraftEnabled,false);
assert.equal(caps.approvedImportEnabled,false);
for(const choice of ['INCLUDE','EXCLUDE']){
 const base='/api/maintenance/standard-management';
 const def={category:'单项工作',chapter:'29',title:'隔离验证'+choice,workScope:'左侧'};
 const created=await call(base,'POST',{clientId:'draft-'+choice,reason:'隔离测试',definition:{...def,standardHours:2}},manager);
 const req=await call(base+'/'+created.standard.id+'/request-review','POST',{clientId:'review-'+choice,revision:1,versionId:created.versions[0].id,reason:'申请标准评议'},manager);
 assert.equal(req.review.state,'IN_REVIEW');
 assert.equal(req.review.seats.length,0);
 const url='/api/maintenance/standard-reviews/'+req.review.id;
 const listed=await call('/api/maintenance/standard-reviews','GET',undefined,voters[0]);
 assert.ok(listed.items.some(x=>x.id===req.review.id));
 const form=(await call(url,'GET',undefined,voters[0])).review;
 assert.match(renderReviewWorkbench({purpose:'STANDARD',review:form,accountId:members[0].id},String),/data-nr-field-review/);
 for(const [i,cookie] of voters.entries()){
 const fieldChoices=Object.fromEntries(['category','chapter','title','workScope','hours'].map(k=>[k,{choice:'accept'}]));
 if(i)fieldChoices.hours={choice:'change',value:2+i/10};
 else fieldChoices.title={choice:'change',value:'标题修改',clientId:'suggest-'+choice};
 const body={revision:0,hours:2+i/10,basis:'模拟依据'+i,fieldChoices};
 await call(url+'/opinion','POST',body,cookie);
 if(!i)await call(url+'/opinion','POST',body,cookie,409);
 }
 const {review:sealed}=await call(url,'GET',undefined,owner);
 assert.equal(sealed.submittedCount,12);console.log('sealed',sealed.revision,sealed.state,sealed.submittedCount);
 assert.equal(sealed.suggestions.length,1);
 const mine=(await call(url,'GET',undefined,voters[1])).review;
 assert.equal(mine.opinions.length,1);
 assert.equal(mine.suggestions.length,0);
 const html=renderReviewWorkbench({purpose:'STANDARD',review:sealed,accountId:finalizer.id,finalDraft:initialStandardFinalDraft(sealed)},String);
 assert.match(html,/纳入并发布/);assert.doesNotMatch(html,/value="PENDING"|人工受理与指定人员|适用机型/);
 const payload={revision:sealed.revision,reason:'隔离终审',decision:{...def,recognizedHours:2.5},admissionDecision:choice};
 await call(url+'/finalize','POST',payload,limited,403);
 await call(url+'/finalize','POST',{...payload,admissionDecision:'PENDING'},owner,400);
 if(choice==='EXCLUDE'){
   await call(url+'/finalize','POST',{...payload,admissionDecision:'INCLUDE',decision:{...payload.decision,title:'隔离验证INCLUDE'}},owner,409);
   assert.equal((await call(url,'GET',undefined,owner)).review.state,'SEALED');
 }
 await call(url+'/finalize','POST',payload,owner);
 await call(url+'/finalize','POST',payload,owner);
 await call(url+'/finalize','POST',{...payload,reason:'改写'},owner,409);
 const v=db.prepare('select * from maintenance_standard_versions where id=?').get(created.versions[0].id);
 console.log(choice,v.status,v.generic_aircraft,v.aircraft_codes_json);
 assert.equal(!!v.published_at,choice==='INCLUDE');
 assert.equal(Number(v.generic_aircraft),0);
 const ref={standardId:created.standard.id,standardVersion:1};
 const picker=createMaintenanceStandards({db,aircraftEnabled:false});
 assert.equal(picker.match(ref,'A320').status,choice==='INCLUDE'?'MATCHED':'BLOCKED');
 assert.equal(createMaintenanceStandards({db,aircraftEnabled:true}).match(ref,'A320').status,'BLOCKED');
 const library='/api/maintenance/nonroutine-library';
 const get=async cookie=>(await call(library,'GET',undefined,cookie)).items.find(x=>x.title===def.title);
 const row=await get(owner);
 assert.equal(row.status,choice==='INCLUDE'?'启用':'归档');
 assert.equal(await get(limited),undefined);
 if(choice==='EXCLUDE'){
   const reopen={archive:true,action:'reopen',id:row.id,revision:row.revision,reason:'隔离测试重新纳入'};
   await call(library,'POST',reopen,limited,403);
   await call(library,'POST',reopen,owner);
   await call(library,'POST',reopen,owner,409);
   assert.equal(picker.match(ref,'A350').status,'MATCHED');
   assert.equal(db.prepare('select admission_decision from maintenance_standard_review_finals where id=?').get(v.review_final_id).admission_decision,'EXCLUDE');
 }
 published.push(created.standard.id);
 assert.deepEqual(snapshot(),old);
}
const rootCookie=await login(template);
    const route='/api/maintenance/approved-standard-batches';
    const capabilities=await call('/api/maintenance/standard-management-capabilities','GET',undefined,rootCookie);
    assert.equal(capabilities.approvedImportEnabled,true);
    const file=(issue,hours,action='新增')=>({filename:'已审定.csv',issue,approvalReference:'验收审定依据',
      contentBase64:Buffer.from('操作,类别,ATA,标题,工作描述,标准工时,适用机型,通用适用\n'
        +action+',试车,991,已审定导入标准,已审定描述,'+hours+',,是').toString('base64')});
    const confirm=(batch,target)=>({issue:batch.issue,approvalReference:batch.approval_reference,rows:[{rowNumber:2,digest:batch.items[0].digest,
      ...(target?{standardId:target.id,versionId:target.versionId,revision:target.revision}:{})}]});
    const initial=await call(route+'/preview','POST',file('第一期','1.5'),rootCookie);
    const initialResult=await call(route+'/'+initial.id+'/commit','POST',confirm(initial),rootCookie);
assert.equal(initialResult.summary.added,1);console.log('import',initialResult.summary);
published.push(initialResult.results[0].standardId);
const flight=(await call('/api/maintenance/flights','POST',{date:'2027-04-01',flightNo:'UNIFIED-QA',aircraftNo:'B-QA',aircraftType:'A350',workKind:'停场'},rootCookie,201)).flight;
const base='/api/maintenance/flights/'+flight.id;
const catalog=await call(base+'/standards?projectPicker=1','GET',undefined,rootCookie);
for(const standardId of published){
 const found=catalog.items.find(x=>x.id===standardId);
 assert.ok(found);
 const selectionId='sel-'+randomBytes(18).toString('hex');
 await call(base+'/nonroutine-selections','POST',{selectionId,entryPoint:'dispatch',standardId,standardVersion:1},rootCookie);
 const made=await call(base+'/subtasks','POST',{selectionId},rootCookie,201);
 assert.ok(made.flight.subtasks.length);
 console.log('dispatch',found.title,found.standardHours);
}
}finally{server.close();db.close();await fs.rm(tempDir,{recursive:true,force:true});}
