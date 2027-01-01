import {createHash} from 'node:crypto';
// Read-only statistical attribution, separated from work-team evidence and all
// settlement algorithms. An explicit, forward-only baseline is the activation gate.
export const ADMIN_ATTRIBUTION_SCHEMA=`create table if not exists maintenance_admin_attribution_policy(
 id integer primary key check(id=1), effective_date text not null, captured_at text not null,
 captured_by text not null, reason text not null
);
create table if not exists maintenance_admin_attribution_baseline(
 person_id text primary key, administrative_team_id text, administrative_team_name text
);`;
const clean=v=>String(v??'').trim();
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const exactTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN;
const bjDate=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const fail=message=>{throw Object.assign(Error(message),{status:409});};
export const ADMIN_FALLBACK_LABEL='归属待核实';
const LEGACY_PREFIX='历史原口径｜';
const reserved=label=>label===ADMIN_FALLBACK_LABEL||label.startsWith(LEGACY_PREFIX);
// The string contract is shared by options, filtering, grouping and exports.
// Reserve all unique short names, then disambiguate globally using the complete
// path, and append the immutable ID only for residual collisions. No visibility
// scope or query ordering can cause one team to take another team's label.
function uniqueTeamLabels(groups,baselineGroups){
 const units=new Map(groups.map(g=>[g.id,g]));
 const facts=new Map(groups.filter(g=>g.unit_type==='administrative_team').map(g=>[g.id,{id:g.id,name:clean(g.name)||g.id,path:''}]));
 for(const row of baselineGroups){
   if(row.administrative_team_id&&!facts.has(row.administrative_team_id))
     facts.set(row.administrative_team_id,{id:row.administrative_team_id,name:clean(row.administrative_team_name)||row.administrative_team_id,path:''});
 }
 for(const x of facts.values()){
   let p=units.get(x.id)?.parent_id,parts=[],seen=new Set([x.id]);
   while(p&&!seen.has(p)){seen.add(p);const u=units.get(p);if(!u)break;parts.unshift(clean(u.name)||u.id);p=u.parent_id;}
   x.path=parts.join('／');
 }
 const counts=new Map();for(const x of facts.values())counts.set(x.name,(counts.get(x.name)||0)+1);
 const labels=new Map(),used=new Set();
 const rows=[...facts.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 for(const x of rows){if(counts.get(x.name)===1&&!reserved(x.name)){labels.set(x.id,x.name);used.add(x.name);}}
 const bases=new Map(),baseCounts=new Map();
 for(const x of rows){if(labels.has(x.id))continue;
   let base=x.path?x.name+'（'+x.path+'）':x.name;
   if(reserved(base))base='行政班组｜'+base;
   bases.set(x.id,base);baseCounts.set(base,(baseCounts.get(base)||0)+1);
 }
 for(const x of rows){if(labels.has(x.id))continue;
   const base=bases.get(x.id);
   let label=baseCounts.get(base)>1?base+'〔'+x.id+'〕':base;
   while(used.has(label)||reserved(label))label+='〔'+x.id+'〕';
   labels.set(x.id,label);used.add(label);
 }
 return {labels,facts};
}
export function administrativeAttributionSummary(attribution,rows=[]){
 const legacy=rows.filter(r=>r.teamAttributionBasis==='LEGACY').length,unresolved=rows.filter(r=>r.teamAttributionBasis==='UNRESOLVED').length;
 return {administrativeAttributionEffectiveDate:attribution.effectiveDate,administrativeAttributionRangeBasis:attribution.rangeBasis,
   teamAttributionLegacyCount:legacy,teamAttributionUnresolvedCount:unresolved,teamAttributionFallbackCount:legacy+unresolved};
}
const legacy=(team,basis='LEGACY',active=false)=>({team:active&&basis==='UNRESOLVED'?ADMIN_FALLBACK_LABEL:clean(team)||ADMIN_FALLBACK_LABEL,administrativeTeamId:null,teamAttributionBasis:basis,teamAttributionFallback:true});

// No writes. Only aggregate counts and a digest of the exact captured facts
// leave this function. The private row list never leaves the initializer.
function baselineSnapshot({db,date,stamp}){
 const blockers=[];
 if(!validDate(date)||date<=bjDate(stamp))blockers.push('须选择未来作业日，禁止回填历史');
 const previous=db.prepare('select 1 from maintenance_admin_attribution_policy where id=1').get();
 const baseline=db.prepare('select 1 from maintenance_admin_attribution_baseline limit 1').get();
 if(previous)blockers.push('行政归属基线已启用，不允许覆盖');
 if(baseline&&!previous)blockers.push('存在未核实的行政基线，拒绝覆盖');
 if(validDate(date)){
   const oldClosed=db.prepare("select 1 from maintenance_hour_periods where state='CLOSED' and month>=? limit 1").get(date.slice(0,7));
   const oldHours=db.prepare("select 1 from maintenance_effective_hour_results h join maintenance_flights f on f.id=h.flight_id where f.date>=? and h.status='已确认' limit 1").get(date);
   const oldRelease=db.prepare("select 1 from maintenance_sortie_results s join maintenance_flights f on f.id=s.flight_id where f.date>=? and s.status='已确认' limit 1").get(date);
   const oldTrial=db.prepare("select 1 from maintenance_test_run_sorties where work_date>=? and status='CONFIRMED' limit 1").get(date);
   if(oldClosed||oldHours||oldRelease||oldTrial)blockers.push('生效日期涉及已有正式结果或封账期，须另选更晚日期以保留原口径');
 }
 const people=db.prepare(`select p.id,t.id as team_id,t.name as team_name from personnel p
    left join organization_units t on t.id=p.administrative_team_id and t.unit_type='administrative_team'
    where p.data_status='active' order by p.id`).all();
 const sha256=createHash('sha256').update(JSON.stringify([date,people.map(p=>[p.id,p.team_id||null,clean(p.team_name)||null])])).digest('hex');
 return {rows:people,summary:{effectiveDate:date,people:people.length,known:people.filter(p=>p.team_id&&clean(p.team_name)).length,blockers,sha256}};
}
export function previewAdministrativeAttribution({db,effectiveDate,clock=Date.now}){
 return baselineSnapshot({db,date:clean(effectiveDate),stamp:clock()}).summary;
}
// Not called by startup, reads or report writes. The operator must explicitly
// approve activation and a future local work date. No past source is backfilled.
// Use the existing authorization/organization transaction lock for the snapshot.
export function initializeAdministrativeAttribution({db,effectiveDate,actor,reason,expectedPreviewSha256,clock=Date.now}){
 const date=clean(effectiveDate),who=clean(actor),why=clean(reason);
 if(!validDate(date)||!who||!why||why.length>1000)fail('须明确未来生效日期、批准人及依据');
 db.exec('begin immediate');
 try{
  if(db.kind==='postgres')db.exec('select pg_advisory_xact_lock(54002010,31)');
  const stamp=clock(),capturedAt=new Date(stamp).toISOString(),prepared=baselineSnapshot({db,date,stamp});
  if(prepared.summary.blockers.length)fail(prepared.summary.blockers.join('；'));
  if(expectedPreviewSha256!==undefined&&expectedPreviewSha256!==prepared.summary.sha256)fail('批准预检后行政基线已经变化，请重新预检与批准');
  const put=db.prepare('insert into maintenance_admin_attribution_baseline(person_id,administrative_team_id,administrative_team_name) values(?,?,?)');
  for(const p of prepared.rows)put.run(p.id,p.team_id||null,clean(p.team_name)||null);
  db.prepare('insert into maintenance_admin_attribution_policy(id,effective_date,captured_at,captured_by,reason) values(1,?,?,?,?)').run(date,capturedAt,who,why);
  db.exec('commit');return {...prepared.summary,capturedAt};
 }catch(e){db.exec('rollback');throw e;}
}

// A request-local read model: only caller-authorized person IDs are loaded
// (null is allowed for already-authorized all-person management exports).
// The original history is append-only through the normal organization workflow.
// A new event before or after activation date supersedes baseline at its own time.
export function createAdministrativeAttribution({db,personIds=null,dateFrom='',dateTo=''}){
 const policy=db.prepare('select effective_date,captured_at from maintenance_admin_attribution_policy where id=1').get();
 const enabled=Boolean(policy&&validDate(policy.effective_date)&&Number.isFinite(exactTime(policy.captured_at)));
 const start=enabled?policy.effective_date:'';
 const rangeBasis=!enabled||validDate(dateTo)&&dateTo<start?'LEGACY':validDate(dateFrom)&&dateFrom>=start?'ADMINISTRATIVE':'MIXED';
 const cache=new Map(),byPerson=new Map();
 // Global organization identities only; no unscoped personal records exposed.
 const units=db.prepare('select id,name,parent_id,unit_type from organization_units order by id').all();
 const frozenGroups=enabled?db.prepare("select distinct administrative_team_id,administrative_team_name from maintenance_admin_attribution_baseline where administrative_team_id is not null order by administrative_team_id,administrative_team_name").all():[];
 const {labels,facts}=uniqueTeamLabels(units,frozenGroups);
 const ids=personIds===null?null:[...new Set(personIds)].filter(Boolean);
 const scope=ids===null?[null]:Array.from({length:Math.ceil(ids.length/400)},(_,i)=>ids.slice(i*400,i*400+400));
 const add=(person,event)=>{if(!byPerson.has(person))byPerson.set(person,[]);byPerson.get(person).push(event);};
 if(enabled&&rangeBasis!=='LEGACY')for(const chunk of scope){
   const clause=chunk?` where person_id in (${chunk.map(()=>'?').join(',')})`:'';
   for(const row of db.prepare('select * from maintenance_admin_attribution_baseline'+clause).all(...(chunk||[]))){
     add(row.person_id,{at:exactTime(policy.captured_at),id:clean(row.administrative_team_id),name:clean(row.administrative_team_name)});
   }
   // No current personnel organization is used to infer past data. Only the
   // post-capture authoritative events, with original timestamps, may override.
   const sql='select person_id,administrative_team_id,changed_at,id from personnel_organization_history where changed_at>=?'+(chunk?` and person_id in (${chunk.map(()=>'?').join(',')})`:'')+' order by person_id,changed_at,id';
   for(const row of db.prepare(sql).all(policy.captured_at,...(chunk||[])))add(row.person_id,{at:exactTime(row.changed_at),id:clean(row.administrative_team_id),name:''});
 }
 for(const rows of byPerson.values())rows.sort((a,b)=>a.at-b.at);
 function administrative(person,date){
   if(!enabled||!validDate(date)||date<start)return null;
   const key=JSON.stringify([person,date]);if(cache.has(key))return cache.get(key);
   const rows=byPerson.get(person)||[],at=Date.parse(date+'T00:00:00+08:00'),end=at+86400000;
   // Equal timestamps with conflicting teams or a true same-workday group
   // change are ambiguous given a date-only maintenance source.
   const prior=rows.filter(x=>Number.isFinite(x.at)&&x.at<=at).at(-1);
   let out=null;
   if(prior&&prior.id&&!rows.some(x=>!Number.isFinite(x.at)||x.at===prior.at&&x.id!==prior.id||x.at>at&&x.at<end&&x.id!==prior.id)){
     const name=labels.get(prior.id);
     if(name)out={team:name,administrativeTeamId:prior.id,teamAttributionBasis:'ADMINISTRATIVE',teamAttributionFallback:false};
   }
   cache.set(key,out);return out;
 }
 function forResult(person,date,workTeam){
   if(!enabled||validDate(date)&&date<start){
     const r=legacy(workTeam);
     if(rangeBasis==='MIXED')r.team=LEGACY_PREFIX+r.team;
     return r;
   }
   return administrative(person,date)||legacy(workTeam,'UNRESOLVED',true);
 }
 return {enabled,effectiveDate:start,rangeBasis,forResult,
   // Never use a current name as an administrative identity if missing.
   labelForTeam:(id,fallback)=>rangeBasis==='LEGACY'?(clean(fallback)||ADMIN_FALLBACK_LABEL):labels.get(id)||ADMIN_FALLBACK_LABEL,
   historicalSelectionName:label=>rangeBasis==='MIXED'&&label.startsWith(LEGACY_PREFIX)?label.slice(LEGACY_PREFIX.length):rangeBasis==='LEGACY'?label:null,
   // Operational handovers carry stable from/to IDs; a legacy-only query
   // retains the raw name contract. No attendance or work ownership is changed.
   workingTeamMatches:(label,id,name)=>{
     if(rangeBasis==='LEGACY')return clean(name)===label;
     if(rangeBasis==='MIXED'&&label.startsWith(LEGACY_PREFIX))return clean(name)===label.slice(LEGACY_PREFIX.length);
     return Boolean(id&&labels.get(id)===label);
   }};
}
