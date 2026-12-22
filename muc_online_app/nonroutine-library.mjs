import {nonroutineCategoryLabel} from './public/maintenance-allocation-categories.mjs';
import {standardPublicationApplicability} from './maintenance-standard-publication-authority.mjs';
import {describeAircraftScope} from './maintenance-nonroutine-aircraft.mjs';
import {effectiveMaintenanceStandardRows,NONROUTINE_CATEGORY_STRATEGIES} from './maintenance-standards.mjs';
import {createWorkStandardIntake} from './maintenance-work-standard-intake.mjs';
import {createStandardPublication} from './maintenance-standard-publication.mjs';
import {createStandardManagement,normalizeMaintenanceStandardDefinition} from './maintenance-standard-management.mjs';
import {createStandardReview} from './maintenance-standard-review.mjs';
import {loadWorkStandardRecognition} from './maintenance-work-recognition-source.mjs';
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status})};
const fields=['category','chapter','title','workScope','standardHours','allocationRole'];
const definition=v=>({category:v.category,...(v.category==="拖机"?{allocationRole:v.allocation_role||"主做"}:{}),chapter:v.chapter,title:v.title,workScope:v.work_scope,standardHours:Number(v.standard_hours)});
const key=v=>[v.chapter,v.title].map(x=>x.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase()).join('|');
// All writes run in the caller's maintenance transaction, including admission and publication.
export function createLibrary({db,clock,randomId,authorize,referenceSnapshot,reviewEnabled,aircraftConfig,aircraftEnabled=false}){
 const one=(sql,...args)=>db.prepare(sql).get(...args),all=(sql,...args)=>db.prepare(sql).all(...args);
 const parent=id=>one('select * from maintenance_standards where id=?',id);
 const requireOwner=(user,item)=>{if(!authorize(user,item))fail('当前终审资格或数据范围不允许此操作',403)};
 const work=id=>one('select * from maintenance_nonroutine_review_cases where id=?',id);
 const source=id=>one("select work_case_id from maintenance_nr_library_events where standard_id=? and work_case_id is not null order by created_at limit 1",id)?.work_case_id||one('select work_case_id from maintenance_standard_work_sources where standard_id=?',id)?.work_case_id;
 const linked=id=>one("select standard_id from maintenance_nr_library_events where work_case_id=? and action in ('REOPEN','REVISION','PUBLISHED') order by created_at desc limit 1",id);
 function log(id,version,caseId,action,user,reason){
   db.prepare('insert into maintenance_nr_library_events(id,standard_id,version_id,work_case_id,action,actor_id,reason,created_at) values(?,?,?,?,?,?,?,?)').run(randomId('lib'),id,version,caseId||null,action,user.id,reason,clock());
 }
 function scopeLabel(version){
   if(!aircraftConfig)return '';
   return describeAircraftScope({aircraftCodes:JSON.parse(version.aircraft_codes_json),genericAircraft:Number(version.generic_aircraft)===1},aircraftConfig());
 }
 function versions(id){return all('select * from maintenance_standard_versions where standard_id=? order by version desc',id)}
 function checkUnique(d,id){
   const published=all("select v.* from maintenance_standard_versions v join maintenance_standards s on s.id=v.standard_id where s.status='PUBLISHED'");
   if(effectiveMaintenanceStandardRows(published,clock()).some(v=>v.standard_id!==id&&key(v)===key(d)))fail('已有相同 ATA 和标题的有效标准，请核对后办理');
 }
 function services(user,item){
   const can=actor=>actor.id===user.id&&authorize(actor,item);
   const options={db,clock,randomId,transaction:fn=>fn(),can,referenceSnapshot,direct:true,aircraftEnabled};
   const previewApplicability=scope=>standardPublicationApplicability(scope,aircraftConfig?.());
   const publication=createStandardPublication({...options,previewApplicability,
     approveApplicability(scope,actor){
       const checked=previewApplicability(scope);
       return checked.ready?{...checked,approved:true,approvedBy:actor.id,approvedAt:clock()}:null;
     }
   });
   return {publication,options};
 }
 function publish(id,versionId,user,item,reason){
   const {publication}=services(user,item);
   const v=one('select * from maintenance_standard_versions where id=? and standard_id=?',versionId,id);
   if(!v||Number(v.standard_hours)<=0)fail('仅正工时可发布');
   checkUnique(v,id);
   const payload={revision:Number(parent(id).revision),versionId,reason:reason.slice(0,2000)};
   const {result}=publication.admit(id,{...payload,decision:'INCLUDE',...(aircraftEnabled&&Number(v.generic_aircraft)===1?{genericScopeApproved:true}:{}),clientId:randomId('admit')},user);
   publication.publish(id,{...payload,revision:Number(result.standard.revision),admissionId:result.admission.id,effectiveAt:'IMMEDIATE',clientId:randomId('publish')},user);
 }
 function admit(item,final,user,reason){
   requireOwner(user,item);
   if(linked(item.id))fail('已有修订或重新纳入记录');
   const {options,publication}=services(user,item);
   const intake=createWorkStandardIntake({...options,publicationView:publication.view});
   const application=JSON.parse(item.application_json||'{}');
   const {result}=intake.intake(item.id,{finalId:final.id,reason:reason.slice(0,2000),genericAircraft:false,aircraftCodes:application.aircraftGroupCodes||[],clientId:randomId('intake')},user);
   publish(result.standard.id,result.version.id,user,item,reason);
   log(result.standard.id,result.version.id,item.id,final.admission_decision==='EXCLUDE'?'REOPEN':'PUBLISHED',user,reason);
 }
 function onFinal(item,final,user){
   if(final.admission_decision==='INCLUDE')admit(item,final,user,final.reason||'终审确认纳入并发布');
 }
 function finishRevision(round,choice,user,reason){
   const id=round.standard_id,caseId=source(id),item=caseId?work(caseId):null;
   requireOwner(user,item);
   const disabled=parent(id).status==='DISABLED';
   if(choice==='INCLUDE'){
     if(disabled)db.prepare("update maintenance_standards set status='PUBLISHED' where id=?").run(id);
     publish(id,round.version_id,user,item,reason||'终审确认纳入并发布');
     if(disabled)db.prepare("update maintenance_standards set status='DISABLED' where id=?").run(id);
   }else{
     db.prepare("update maintenance_standard_versions set status='WITHDRAWN' where id=?").run(round.version_id);
     db.prepare("update maintenance_nr_library_events set action='DECLINED' where version_id=? and action='REVISION'").run(round.version_id);
   }
   log(id,round.version_id,caseId,choice==='INCLUDE'?'PUBLISHED':'REJECTED',user,reason||round.reason);
 }
 function list(user,q){
   requireOwner(user,undefined);
   const rows=[],lookup=new Map(),origins=new Map(),stamp=clock();
   for(const v of all("select v.*,s.status as parent_status,s.revision from maintenance_standard_versions v join maintenance_standards s on s.id=v.standard_id where s.status in ('PUBLISHED','DISABLED') order by v.version desc")){
     if(!lookup.has(v.standard_id))lookup.set(v.standard_id,[]);
     lookup.get(v.standard_id).push(v);
   }
   for(const r of all("select standard_id,work_case_id from maintenance_standard_work_sources union select standard_id,work_case_id from maintenance_nr_library_events where work_case_id is not null and action<>'DECLINED'"))origins.set(r.standard_id,r.work_case_id);
   const voids=new Map(all("select case_id,actor_id,created_at,detail_json from maintenance_nonroutine_review_events where event_type='VOID_REPORT'").map(event=>[event.case_id,event]));
   const cases=all("select c.*,f.reason,f.decision_json,f.admission_decision,f.finalized_by,f.created_at as finalized_at from maintenance_nonroutine_review_cases c left join maintenance_nonroutine_review_finals f on f.case_id=c.id where c.state in ('FINALIZED','CANCELLED') order by c.updated_at desc");
   const byId=new Map(cases.map(c=>[c.id,c]));
   for(const [id,vs] of lookup){
     const v=effectiveMaintenanceStandardRows(vs,stamp)[0],origin=origins.get(id),item=byId.get(origin);
     if(!v||origin&&!item||!authorize(user,item||null))continue;
     rows.push({id,caseId:origin,revision:Number(v.revision),version:Number(v.version),status:v.parent_status==='DISABLED'?'停用':'启用',...definition(v),aircraftScopeLabel:scopeLabel(v),date:v.published_at,actor:v.published_by,
       pending:vs.some(x=>x.status==='DRAFT'),history:vs.filter(x=>x.status==='PUBLISHED').map(x=>({...definition(x),version:x.version,date:x.published_at}))});
   }
   // Standalone decisions have no report or participant scope. Only a global finalizer may read them.
   if(authorize(user,null)){
     for(const v of all(`select v.*,s.status as parent_status,s.revision,f.case_id as round_id,f.finalized_by,f.created_at as finalized_at,e.reason
       from maintenance_nr_library_events e join maintenance_standard_versions v on v.id=e.version_id and v.standard_id=e.standard_id
       join maintenance_standards s on s.id=v.standard_id
       join maintenance_standard_review_finals f on f.id=v.review_final_id and f.version_id=v.id
       where e.action='REJECTED' and e.work_case_id is null and f.admission_decision='EXCLUDE' order by f.created_at desc`)){
       rows.push({id:v.id,standardRound:v.round_id,archive:true,status:'归档',...definition(v),aircraftScopeLabel:scopeLabel(v),version:Number(v.version),revision:Number(v.revision),
         actor:v.finalized_by,date:v.finalized_at,reason:v.reason,linked:v.published_at?'已重新纳入':v.parent_status==='DRAFT'&&Number(v.version)===1?'':'修订未通过'});
     }
   }
   for(const c of cases){
     if(!authorize(user,c))continue;
     const voided=voids.get(c.id),d=JSON.parse(c.decision_json||c.application_json);
     if(c.state==='CANCELLED'&&!voided||!voided&&c.admission_decision!=='EXCLUDE')continue;
     const link=linked(c.id);
     rows.push({id:c.id,archive:true,status:voided?'已作废':'归档',category:d.category,chapter:d.chapter,title:d.title,workScope:d.workScope,aircraftScopeLabel:d.aircraftGroupName||JSON.parse(c.application_json).aircraftGroupName||'历史空白 · 待核定',standardHours:voided?null:d.recognizedHours,
       revision:Number(c.revision),actor:voided?.actor_id||c.finalized_by,date:voided?.created_at||c.finalized_at||c.updated_at,reason:voided?JSON.parse(voided.detail_json).reason:c.reason,linked:link?(parent(link.standard_id).status==='DRAFT'?'修订中':'已重新纳入'):one('select 1 from maintenance_standard_work_sources where work_case_id=?',c.id)?'已关联标准':''});
   }
   const term=String(q.search||'').trim().toLowerCase();
   const filtered=rows.filter(r=>(!q.status||q.status===r.status)&&(!q.zero||r.standardHours===0)&&(!q.actor||r.actor?.includes(q.actor))&&(!q.from||r.date.slice(0,10)>=q.from)&&(!q.to||r.date.slice(0,10)<=q.to)&&[r.category,nonroutineCategoryLabel(r.category),r.chapter,r.title,r.workScope].join(' ').toLowerCase().includes(term));
   const offset=Math.max(0,Number(q.offset)||0);
   return {items:filtered.slice(offset,offset+30),total:filtered.length,categories:Object.keys(NONROUTINE_CATEGORY_STRATEGIES)};
 }
 function change(user,p){
   const {id,action,revision,archive}=p,reason=String(p.reason||'').trim();
   if(!reason||reason.length>2000)fail('请填写操作原因，最多2000字',400);
   if(archive&&action==='reopen'){
     const rejected=one(`select v.* from maintenance_standard_versions v
       join maintenance_nr_library_events e on e.version_id=v.id and e.standard_id=v.standard_id
       join maintenance_standard_review_finals f on f.id=v.review_final_id and f.version_id=v.id
       where v.id=? and e.work_case_id is null and e.action='REJECTED' and f.admission_decision='EXCLUDE'`,id);
     if(rejected){
       requireOwner(user,null);
       const sid=rejected.standard_id,s=parent(sid);
       if(s.status!=='DRAFT'||source(sid)||Number(s.revision)!==revision||versions(sid).length!==1||Number(rejected.version)!==1||
          rejected.status!=='WITHDRAWN'||rejected.published_at||rejected.admission_decision!=='EXCLUDE')fail('该标准归档不可重复纳入');
       db.prepare("update maintenance_standard_versions set status='DRAFT' where id=? and status='WITHDRAWN'").run(id);
       publish(sid,id,user,null,reason);
       log(sid,id,null,'REOPEN',user,reason);
       return;
     }
   }
   const origin=archive?id:source(id),item=origin?work(origin):null;
   if(origin&&!item)fail('原工作记录不存在');
   requireOwner(user,item);
   let base,v;
   if(archive){
     const {decision,final}=loadWorkStandardRecognition(db,id);
     if(item.state!=='FINALIZED'||Number(item.revision)!==revision||final.admission_decision!=='EXCLUDE'||linked(id)||one('select 1 from maintenance_standard_work_sources where work_case_id=?',id))fail('该归档不可重复纳入');
     if(action==='reopen'){
       if(!(decision.recognizedHours>0))fail('零工时请先修订');
       admit(item,final,user,reason);return;
     }
     base={...decision,standardHours:decision.recognizedHours};
   }else{
     const s=parent(id),vs=versions(id);
     v=effectiveMaintenanceStandardRows(vs,clock())[0];
     if(!v||!['PUBLISHED','DISABLED'].includes(s.status)||Number(s.revision)!==revision||v.version!==p.version||vs.some(x=>x.status==='DRAFT'||x.status==='PUBLISHED'&&Number(x.version)>Number(v.version)))fail('版本已有变化或存在待处理版本，请刷新');
     base=definition(v);
     if(action==='enable'||action==='disable'){
       if(s.status!==(action==='enable'?'DISABLED':'PUBLISHED'))fail('标准状态已变化');
       if(action==='enable')checkUnique(v,id);
       db.prepare('update maintenance_standards set status=?,revision=revision+1,updated_at=? where id=?').run(action==='enable'?'PUBLISHED':'DISABLED',clock(),id);
       log(id,v.id,origin,action,user,reason);return;
     }
   }
   if(action!=='revise'||!reviewEnabled)fail('当前无法发起修订');
   if(!p.definition||Object.keys(p.definition).some(k=>!fields.includes(k)))fail('仅允许修订工作定义及单一工种',400);
   const desired={...p.definition,...(p.definition.category===base.category&&base.allocationRole&&!String(p.definition.allocationRole??'').trim()?{allocationRole:base.allocationRole}:{})};
   const d=normalizeMaintenanceStandardDefinition({...desired,aircraftCodes:[],genericAircraft:false},{allowUnspecifiedAircraft:true});
   if(!d.standardHours||fields.every(k=>d[k]===base[k]))fail('请修改至少一项内容，标准工时须大于零');
   const {options}=services(user,item);
   const manager=createStandardManagement(options);
   const scope=archive?{aircraftCodes:JSON.parse(item.application_json||'{}').aircraftGroupCodes||[],genericAircraft:false}:
     {aircraftCodes:JSON.parse(v.aircraft_codes_json),genericAircraft:Number(v.generic_aircraft)===1};
   const input={definition:{...desired,...(aircraftEnabled?scope:{})},reason,clientId:randomId('edit')};
   const result=archive?manager.create(input,user):manager.revise(id,{...input,revision,baseVersion:v.version},user);
   const version=result.versions[0],standardId=result.standard.id;
   log(standardId,version.id,origin,'REVISION',user,reason);
   const rounds=createStandardReview({...options,qualifiedAccount:()=>null});
   const {review}=rounds.request(standardId,{versionId:version.id,revision:Number(result.standard.revision),reason,clientId:randomId('request')},user);
   return review.id;
 }
 return {list,change,onFinal,finishRevision,source};
}
