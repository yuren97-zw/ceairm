import {createHash} from 'node:crypto';

// Read-only management projection. No allocation, report or settlement writes.
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const active=(s,now)=>s.module==='maintenance'&&(!s.resource||s.resource==='hour_result')&&
  (!s.validFrom||Date.parse(s.validFrom)<=now)&&(!s.validTo||Date.parse(s.validTo)>=now);
export function dashboardAccess(user,hasRbac,now=Date.now()){
  const scopes=(user?.dataScopes||[]).filter(s=>active(s,now)).map(s=>s.scopeType);
  const manage=!!user?.id&&hasRbac(user,'maintenance.stats.manage.view');
  const broad=scopes.some(s=>['all','department','personnel_group','specified_groups'].includes(s));
  return {team:manage&&(broad||scopes.some(s=>['administrative_team','specified_teams'].includes(s))),group:manage&&broad};
}
const num=v=>Number(v)||0;
const cents=v=>Math.round(num(v)*100);
const round=v=>Math.round(v*100)/100;
const text=v=>String(v??'').trim();
const teamName=v=>text(v)||'归属待核实';
const fixedTeams=['一组','二组','三组','四组','一班组','二班组','三班组','四班组'];
const byName=(a,b)=>String(a).localeCompare(String(b),'zh-Hans-CN');
const byTeam=(a,b)=>{const x=fixedTeams.indexOf(a),y=fixedTeams.indexOf(b);return x>=0&&y>=0?x-y:x>=0?-1:y>=0?1:byName(a,b);};
const dateBJ=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
const shiftDay=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const parsed=v=>{try{return JSON.parse(v);}catch{return null;}};
const sorted=(a,b)=>byName(a.id,b.id);
const keyword=(row,q)=>[row.name,row.team,row.role,row.title,row.aircraftNo,row.flightNo,row.id].some(x=>text(x).toLowerCase().includes(q));
const metricKeys=['confirmed','routine','nonroutine','rate','release','trial','pending','opportunities','dispatch','executing','reviewing','completed','handover','reviews','corrections','support','outstanding','unassigned','preflight','turnaround','postflight','other','shiftUnknown','person'];
const sortKeys=['name','team','role','confirmed','routine','nonroutine','effectiveShifts','rate','release','trial','pending','outstanding'];
const statusMap={'未派工':'dispatch','已派工':'executing','已提报':'executing','待复核':'reviewing','已确认':'completed'};
const typeMap={'航前':'preflight','短停':'turnaround','航后':'postflight'};
const empty=()=>({routine:0,nonroutine:0,confirmed:0,pending:0,release:0,trial:0,effectiveShifts:null,rate:null,outstanding:0,coverage:null});
const amount=row=>row.amount;
function summarize(hours,releases,trials){
 const n=empty();
 for(const h of hours){if(h.status==='已确认'){n[h.type]+=cents(h.amount);n.confirmed+=cents(h.amount);}else if(h.status==='待复核')n.pending+=cents(h.amount);}
 for(const k of ['routine','nonroutine','confirmed','pending'])n[k]/=100;
 n.release=releases.filter(r=>r.status==='已确认').reduce((v,x)=>v+x.amount,0);
 n.trial=trials.filter(r=>r.status==='已确认').reduce((a,b)=>a+b.amount,0);
 return n;
}
function sortPage(rows,params){
 const key=sortKeys.includes(params.sort)?params.sort:'name',dir=params.order==='desc'?-1:1;
 const q=text(params.search).toLowerCase().slice(0,100),role=text(params.role);
 const filtered=rows.filter(r=>(!q||keyword(r,q))&&(!role||r.role===role));
 const ordered=filtered.sort((a,b)=>{
   const x=a[key],y=b[key];
   if(x==null||y==null){if(x==null&&y!=null)return 1;if(y==null&&x!=null)return -1;}
   else{const v=typeof x==='number'&&typeof y==='number'?x-y:(key==='team'||(key==='name'&&!a.personId&&!b.personId)?byTeam(x,y):byName(x,y));if(v)return dir*v;}
   return byName(a.name,b.name)||byName(a.id,b.id);
 });
 const pageSize=Math.max(1,Math.min(100,Math.trunc(num(params.pageSize)||20)));
 const page=Math.max(1,Math.min(Math.max(1,Math.ceil(ordered.length/pageSize)),Math.trunc(num(params.page)||1)));
 return {ordered,page,pageSize,total:ordered.length,rows:ordered.slice((page-1)*pageSize,page*pageSize)};
}
export function shiftWindow(now){
 const today=dateBJ(now),startOfDay=Date.parse(today+'T00:00:00+08:00'),minutes=(now-startOfDay)/60000;
 const day=minutes>=510&&minutes<1230;
 const date=minutes<510?shiftDay(today,-1):today;
 const start=Date.parse(date+'T'+(day?'08:30':'20:30')+':00+08:00');
 return {date,day:day?'白班':'夜班',start,end:start+12*3600000,label:day?'08:30–20:30':'20:30–次日08:30'};
}
function planStamp(f){
 const kind=f.work_kind||f.work_type;
 const raw=kind==='航前'?f.planned_departure:(f.planned_arrival||f.planned_departure);
 if(!raw)return null;
 const v=text(raw);
 if(/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)){
  const [h,m,s='00']=v.split(':');if(+h>23||+m>59||+s>59)return null;
  const t=Date.parse(f.date+'T'+h.padStart(2,'0')+':'+m+':'+s+'+08:00');return Number.isFinite(t)?t:null;
 }
 if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(v)){
  const t=Date.parse(v.replace(' ','T')+(/(?:Z|[+-]\d{2}:\d{2})$/.test(v)?'':'+08:00'));
  return Number.isFinite(t)?t:null;
 }
 return null;
}
// A confirmed handover is authoritative when present. Otherwise only a unique
// frozen assignment team is usable; an unassigned or ambiguous opportunity stays unallocated.
export function opportunityResponsibility(assigned,accepted){
 if(accepted)return teamName(accepted);
 const names=[...new Set(assigned.map(x=>text(x.team)).filter(Boolean))];
 return names.length===1?names[0]:'归属待核实';
}
export function createManagementDashboard({db,hasRbac,scopePredicate,correctionStatuses=null,clock=Date.now,defaultLocationId='maintenance-location-qingdao'}){
 const all=(s,...v)=>db.prepare(s).all(...v);
 const one=(s,...v)=>db.prepare(s).get(...v);
 function read(params,user,{exporting=false}={}){
  const access=dashboardAccess(user,hasRbac,clock());
  const view=params.view==='group'?'group':'team';
  if(!access[view])fail('当前账号没有该管理统计范围',403);
  const today=dateBJ(clock()),month=text(params.month)||today.slice(0,7);
  if(!/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(month))fail('统计月份无效');
  const [year,m]=month.split('-').map(Number);
  const first=month+'-01',last=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
  const cutoff=month===today.slice(0,7)?today:last;
  const location=text(params.locationId);
  if(location.length>128)fail('地点无效');
  const perm='maintenance.stats.manage.view',baseScope=scopePredicate(user,perm,'p');
  const departments=all("select distinct p.department_id as id,d.name from personnel p join organization_units d on d.id=p.department_id where ("+baseScope.sql+") and d.unit_type='department' order by d.name,p.department_id",...baseScope.params);
  const ownDepartment=one('select department_id from personnel where id=?',user.personId||'')?.department_id;
  const requestedDepartment=text(params.departmentId);
  if(requestedDepartment&&!departments.some(d=>d.id===requestedDepartment))fail('所选车间不存在或超出权限',404);
  const departmentId=requestedDepartment||(departments.find(d=>d.id===ownDepartment)||departments[0])?.id||'';
  const scope=departmentId?{sql:'('+baseScope.sql+') and p.department_id=?',params:[...baseScope.params,departmentId]}:baseScope;
  const personRows=all('select p.id,p.name,p.data_status,p.employment_status,p.department_id,p.administrative_team_id,'
    +'a.name as admin_team,wt.name as working_team,g.maintenance_eligible,'
    +"(select u.function_category from users u where u.person_id=p.id order by u.id limit 1) as role "
    +'from personnel p left join organization_units a on a.id=p.administrative_team_id left join organization_units g on g.id=p.personnel_group_id '
    +'left join capability_current_states c on c.person_id=p.id left join organization_units wt on wt.id=c.working_team_id '
    +'where '+scope.sql+' order by p.id',...scope.params);
  const peopleMap=new Map(personRows.map(p=>[p.id,p])),own=peopleMap.get(user.personId);
  // Work result rows are filtered in SQL by action-bound personnel scope and month
  // before aggregation; frozen contribution names are retained, not replaced with present-day team.
  const locationWhere=location?' and coalesce(nullif(f.location_id,\'\'),?)=?':'';
  const locArgs=location?[defaultLocationId,location]:[];
  const where='f.date>=? and f.date<=?'+locationWhere;
  const cols='f.date,f.flight_no,f.departure_flight_no,f.aircraft_no,f.work_kind,f.work_type,f.location_id,f.location_name_snapshot';
  const resultRows=all("select h.id,h.person_id,h.user_name,h.team,h.owner_type,h.owner_id,h.flight_id,h.role,h.hours,h.adjusted_hours,h.status,"+cols+",s.title from maintenance_effective_hour_results h join maintenance_flights f on f.id=h.flight_id join personnel p on p.id=h.person_id left join maintenance_subtasks s on h.owner_type='subtask' and s.id=h.owner_id where "+where+" and h.status in ('已确认','待复核') and ("+scope.sql+") order by h.id",first,cutoff,...locArgs,...scope.params);
  const rowsFor=(r,kind)=>({id:r.id,personId:r.person_id,name:r.user_name||peopleMap.get(r.person_id)?.name||'未命名',team:teamName(r.team),date:r.date,flightId:r.flight_id,flightNo:[r.flight_no,r.departure_flight_no].filter(Boolean).join('/'),aircraftNo:r.aircraft_no||'',title:r.title||r.work_kind||r.work_type||kind,role:r.role||'',status:r.status,type:kind,amount:kind==='release'?num(r.sorties)||1:round(r.adjusted_hours??r.hours)});
  const hours=resultRows.map(r=>rowsFor(r,r.owner_type==='subtask'?'nonroutine':'routine'));
  const releases=all("select s.id,s.person_id,s.user_name,s.team,s.flight_id,s.status,s.sorties,"+cols+" from maintenance_sortie_results s join maintenance_flights f on f.id=s.flight_id join personnel p on p.id=s.person_id where "+where+" and s.status='已确认' and ("+scope.sql+") order by s.id",first,cutoff,...locArgs,...scope.params).map(r=>rowsFor(r,'release'));
  const trials=all("select t.subtask_id,t.flight_id,t.work_date as date,t.status,tp.person_id,tp.user_name,tp.team,tp.half_units,f.flight_no,f.departure_flight_no,f.aircraft_no,s.title from maintenance_test_run_sorties t join maintenance_test_run_sortie_people tp on tp.subtask_id=t.subtask_id join maintenance_flights f on f.id=t.flight_id join personnel p on p.id=tp.person_id left join maintenance_subtasks s on s.id=t.subtask_id where t.work_date>=? and t.work_date<=?"+locationWhere+" and t.status='CONFIRMED' and ("+scope.sql+") order by t.subtask_id,tp.person_id",first,cutoff,...locArgs,...scope.params).map(r=>({...rowsFor({...r,id:r.subtask_id+':'+r.person_id,status:'已确认'},'trial'),amount:num(r.half_units)/2}));
  const roster=personRows.filter(p=>p.data_status==='active'&&Number(p.maintenance_eligible)===1&&!['离职','停职'].includes(p.employment_status));
  const rosterTeam=p=>teamName(p.working_team||p.admin_team);
  const teams=[...new Set([...roster.map(rosterTeam),...hours.map(r=>r.team),...releases.map(r=>r.team),...trials.map(r=>r.team)])].sort(byTeam);
  const requested=text(params.team);
  if(requested&&!teams.includes(requested))fail('所选班组不存在或超出权限',404);
  const team=view==='team'?(requested||(own&&teams.includes(rosterTeam(own))?rosterTeam(own):teams[0]||'')):requested;
  const selected=r=>!team||r.team===team;
  const h=hours.filter(selected),r=releases.filter(selected),t=trials.filter(selected);
  const selectedRoster=roster.filter(p=>!team||rosterTeam(p)===team);
  const pGroups=new Map();
  function member(id,group,name){
   const key=id+'\u0000'+group;
   if(!pGroups.has(key))pGroups.set(key,{id:key,personId:id,team:group,name:name||peopleMap.get(id)?.name||'未命名',role:peopleMap.get(id)?.role||'未核实'});
   return pGroups.get(key);
  }
  for(const p of selectedRoster)member(p.id,rosterTeam(p),p.name);
  for(const row of [...h,...r,...t])member(row.personId,row.team,row.name);
  // Only verified attendance rows with a historical team snapshot and exact day match
  // are usable. A location-specific rate is not supportable without an attendance
  // location fact. No new access to raw attendance rows is exposed.
  const canAttend=hasRbac(user,'attendance.stats.read')&&!location;
  const attendanceScope=canAttend?scopePredicate(user,'attendance.stats.read','p'):null;
  const attendanceBy=new Map(),historyBy=new Map(),attAllowed=new Set();
  if(canAttend){
    for(const a of all("select p.id from personnel p where ("+scope.sql+") and ("+attendanceScope.sql+")",...scope.params,...attendanceScope.params))attAllowed.add(a.id);
    for(const a of all("select d.person_id,d.work_date,d.input_json,d.result_json,rf.verified_at,rf.generation,rf.verified_generation,rf.error from attendance_days d join personnel p on p.id=d.person_id join attendance_refresh rf on rf.person_id=d.person_id and rf.work_date=d.work_date where d.work_date>=? and d.work_date<=? and ("+scope.sql+") and ("+attendanceScope.sql+") order by d.person_id,d.work_date",first,cutoff,...scope.params,...attendanceScope.params))attendanceBy.set(a.person_id+'\\u0000'+a.work_date,a);
    for(const a of all("select h.person_id,h.changed_at,o.name as team from personnel_organization_history h join personnel p on p.id=h.person_id left join organization_units o on o.id=h.administrative_team_id where h.changed_at<=? and ("+scope.sql+") and ("+attendanceScope.sql+") order by h.person_id,h.changed_at,h.id",new Date(Date.parse(cutoff+'T23:59:59+08:00')).toISOString(),...scope.params,...attendanceScope.params)){
      if(!historyBy.has(a.person_id))historyBy.set(a.person_id,[]);historyBy.get(a.person_id).push(a);
    }
  }
  const coverageReason=location?'地点缺少可核验人班归属，暂不参与人班均比较':!canAttend?'缺少考勤统计授权，暂不参与人班均比较':'有效人班须经源数据复核且历史班组、作业日期相符；缺证时不参与比较';
  const dates=[];for(let d=first;d<=cutoff;d=shiftDay(d,1))dates.push(d);
  function rateFor(member,memberHours){
    if(!canAttend||!attAllowed.has(member.personId)||member.team==='归属待核实')return {};
    const hist=(historyBy.get(member.personId)||[]).sort((a,b)=>Date.parse(a.changed_at)-Date.parse(b.changed_at));
    const verified=new Set();
    let evidenceDays=0;
    for(const d of dates){
      const at=Date.parse(d+'T00:00:00+08:00'),end=at+86400000;
      const prior=hist.filter(x=>Date.parse(x.changed_at)<=at).at(-1);
      if(!prior||!prior.team)return {};
      // Do not attribute a partial day across a team change.
      if(hist.some(x=>Date.parse(x.changed_at)>at&&Date.parse(x.changed_at)<end))return {};
      if(prior.team!==member.team)continue;
      const row=attendanceBy.get(member.personId+'\\u0000'+d);
      if(!row||row.error||Number(row.generation)!==Number(row.verified_generation)||!row.verified_at)return {};
      const input=parsed(row.input_json),result=parsed(row.result_json);
      if(!input?.covered||input.identityIssue||input.scheduleConflict||!result||result.date!==d)return {};
      if((input.approvals||[]).some(x=>x.approved&&!x.revoked))return {};
      if(result.category==='休息'&&input.rest&&!(input.points||[]).length){if(Date.parse(row.verified_at)<end)return {};evidenceDays++;continue;}
      if(!['白班','夜班'].includes(result.category)||result.shift!==result.category)return {};
      const points=input.points||[],on=points.filter(x=>x.type==='OnDuty'),off=points.filter(x=>x.type==='OffDuty');
      if(points.length!==2||on.length!==1||off.length!==1||off[0].planned-on[0].planned!==12*3600000||dateBJ(on[0].planned)!==d||Date.parse(row.verified_at)<off[0].planned)return {};
      const punches=result.punchDetails||[];
      if(!['OnDuty','OffDuty'].every(kind=>punches.some(x=>x.type===kind&&x.status==='有效打卡'&&x.actual)))return {};
      verified.add(d);evidenceDays++;
    }
    // Count only hours on a verified, exactly corresponding full-duty work date
    // in the frozen team. For night shifts, the source work date must be the
    // shift start date; no calendar-day inference is made.
    const confirmed=memberHours.filter(x=>x.status==='已确认');
    if(!evidenceDays||confirmed.some(x=>!verified.has(x.date))||!verified.size)return {};
    const confirmedHours=confirmed.reduce((a,b)=>a+cents(b.amount),0)/100;
    return {effectiveShifts:verified.size,rate:round(confirmedHours/verified.size),coverage:100};
  }
  function weighted(rows){
    if(!rows.length||rows.some(x=>x.effectiveShifts==null||x.rate==null))return {};
    const shifts=rows.reduce((n,x)=>n+x.effectiveShifts,0);
    if(!shifts)return {};
    return {effectiveShifts:shifts,rate:round(rows.reduce((n,x)=>n+cents(x.confirmed),0)/100/shifts),coverage:100};
  }
  const personRowsOut=[...pGroups.values()].map(p=>({...p,...summarize(h.filter(x=>x.personId===p.personId&&x.team===p.team),r.filter(x=>x.personId===p.personId&&x.team===p.team),t.filter(x=>x.personId===p.personId&&x.team===p.team)),...rateFor(p,h.filter(x=>x.personId===p.personId&&x.team===p.team)),attention:'按同岗位与实际参与核实'}));
  // Opportunities: query visible IDs in scoped time range (assignment, result, creator).
  // An ambiguous responsible team never causes a duplicate count; unassigned stays separately visible to workshop.
  const win=shiftWindow(clock()),dateMin=view==='team'?win.date:first,dateMax=view==='team'?shiftDay(win.date,1):cutoff;
  const scopedExists="(exists(select 1 from maintenance_assignments a join personnel p on p.id=a.person_id where a.flight_id=f.id and ("+scope.sql+")) or exists(select 1 from users u join personnel p on p.id=u.person_id where u.id=f.created_by and ("+scope.sql+")) or exists(select 1 from maintenance_effective_hour_results h join personnel p on p.id=h.person_id where h.flight_id=f.id and ("+scope.sql+")))";
  const visibleFlights=all("select f.id,f.date,f.flight_no,f.departure_flight_no,f.aircraft_no,f.work_kind,f.work_type,f.status,f.planned_arrival,f.planned_departure from maintenance_flights f where f.date>=? and f.date<=?"+locationWhere+" and "+scopedExists+" order by f.id",dateMin,dateMax,...locArgs,...scope.params,...scope.params,...scope.params);
  const ownFlightIds=new Set(visibleFlights.map(f=>f.id));
  const asg=all('select distinct a.flight_id,a.team,a.person_id from maintenance_assignments a join maintenance_flights f on f.id=a.flight_id where f.date>=? and f.date<=?'+locationWhere+' and '+scopedExists+' order by a.flight_id,a.team,a.person_id',dateMin,dateMax,...locArgs,...scope.params,...scope.params,...scope.params).filter(a=>ownFlightIds.has(a.flight_id));
  const asgBy=new Map();
  for(const a of asg){if(!asgBy.has(a.flight_id))asgBy.set(a.flight_id,[]);asgBy.get(a.flight_id).push(a);}
  const handovers=hasRbac(user,'handover.view')?all("select h.id,h.from_team_name,h.to_team_name,h.status,h.confirmed_at,h.submitted_at,o.maintenance_flight_id as flight_id from handover h join handover_opportunity o on o.handover_id=h.id join maintenance_flights f on f.id=o.maintenance_flight_id where f.date>=? and f.date<=?"+locationWhere+" and coalesce(o.removed_at,'')='' and h.status in ('pending','accepted')"+(hasRbac(user,'handover.history.all')?'':" and (h.created_by=? or exists(select 1 from handover_recipient rr where rr.handover_id=h.id and rr.user_id=?))")+" order by h.confirmed_at desc,h.id",dateMin,dateMax,...locArgs,...(hasRbac(user,'handover.history.all')?[]:[user.id,user.id])).filter(x=>ownFlightIds.has(x.flight_id)):[];
  const accepted=new Map();for(const x of handovers)if(x.status==='accepted'&&x.to_team_name&&!accepted.has(x.flight_id)&&(view==='team'||Date.parse(x.confirmed_at)<=Date.parse(cutoff+'T23:59:59+08:00')))accepted.set(x.flight_id,x.to_team_name);
  const opp=visibleFlights.map(f=>{
    const name=opportunityResponsibility(asgBy.get(f.id)||[],accepted.get(f.id)),stamp=planStamp(f);
    const permittedTeam=teams.includes(name)||name==='归属待核实';
    return {id:f.id,date:f.date,flightId:f.id,flightNo:[f.flight_no,f.departure_flight_no].filter(Boolean).join('/'),aircraftNo:f.aircraft_no||'',title:f.work_kind||f.work_type||'其他',status:f.status,team:permittedTeam?name:'归属待核实',statusKey:statusMap[f.status]||'other',typeKey:typeMap[f.work_kind||f.work_type]||'other',inShift:stamp!==null&&stamp>=win.start&&stamp<win.end,unknownTime:stamp===null,amount:1};
  });
  const oppSelected=opp.filter(selected);
  const running=view==='team'?oppSelected.filter(x=>x.inShift):oppSelected;
  const shiftUnknown=view==='team'?oppSelected.filter(x=>x.unknownTime):[];
  const outstanding=oppSelected.filter(x=>x.status!=='已确认');
  const unassignedDetails=opp.filter(x=>x.team==='归属待核实'&&(view==='group'||x.inShift||x.unknownTime));
  const handoverDetails=[...new Map(handovers.filter(x=>x.status==='pending'&&(!team||x.from_team_name===team||x.to_team_name===team)).map(x=>[x.id,{id:x.id,date:x.submitted_at||'',title:'跨班组交接 '+(teams.includes(x.from_team_name)?x.from_team_name:'其他班组')+' → '+(teams.includes(x.to_team_name)?x.to_team_name:'其他班组'),team:teams.includes(x.from_team_name)?x.from_team_name:'其他班组',status:'待接收',amount:1}])).values()].sort(sorted);
  // Cross-team support is only asserted where the opportunity has a verified single
  // responsible team and a scoped frozen participant belongs to another team.
  const supportMap=new Map();for(const o of opp){if(o.team==='归属待核实')continue;for(const a of asgBy.get(o.id)||[]){if(!peopleMap.has(a.person_id)||!a.team||a.team===o.team||(team&&o.team!==team&&a.team!==team))continue;const key=o.id+':'+a.person_id;
   supportMap.set(key,{id:key,date:o.date,flightId:o.id,aircraftNo:o.aircraftNo,flightNo:o.flightNo,team:teamName(a.team),name:peopleMap.get(a.person_id)?.name||'',title:'支援 '+o.team+' · '+o.title,status:'参与记录',amount:1});}}
  const support=[...supportMap.values()].sort(sorted);
  const reviewRows=all("select distinct c.id,c.flight_id,c.subtask_id,c.state,f.date,f.aircraft_no,f.flight_no,s.title from maintenance_nonroutine_review_cases c join maintenance_flights f on f.id=c.flight_id join maintenance_subtasks s on s.id=c.subtask_id where "+where+" and c.state in ('PENDING_ACCEPTANCE','IN_REVIEW','SEALED') and (exists(select 1 from maintenance_assignments a join personnel p on p.id=a.person_id where a.owner_type='subtask' and a.owner_id=c.subtask_id and ("+scope.sql+")) or exists(select 1 from users u join personnel p on p.id=u.person_id where u.id=c.applicant_account_id and ("+scope.sql+"))) order by c.id",first,cutoff,...locArgs,...scope.params,...scope.params);
  const teamHasSubtask=id=>!team||Boolean(one("select 1 from maintenance_assignments a join personnel p on p.id=a.person_id where a.owner_type='subtask' and a.owner_id=? and a.team=? and ("+scope.sql+") limit 1",id,team,...scope.params));
  const reviewDetails=reviewRows.filter(x=>teamHasSubtask(x.subtask_id)).map(x=>({id:x.id,date:x.date,flightId:x.flight_id,flightNo:x.flight_no,aircraftNo:x.aircraft_no,title:x.title,status:({PENDING_ACCEPTANCE:'待受理',IN_REVIEW:'评议中',SEALED:'待终审'})[x.state],amount:1}));
  const correctionRows=all("select distinct c.id,c.state,c.work_month,c.flight_id,c.subtask_id,c.posted_at,f.date,f.aircraft_no,f.flight_no,s.title from maintenance_nonroutine_corrections c join maintenance_flights f on f.id=c.flight_id join maintenance_subtasks s on s.id=c.subtask_id where "+where+" and exists(select 1 from maintenance_assignments a join personnel p on p.id=a.person_id where a.owner_type='subtask' and a.owner_id=c.subtask_id and ("+scope.sql+")) order by c.id",first,cutoff,...locArgs,...scope.params);
  const scopedCorrections=correctionRows.filter(x=>teamHasSubtask(x.subtask_id));
  const settlement=correctionStatuses?correctionStatuses(scopedCorrections):new Map();
  const statusText={NOT_POSTED:'更正待入账期',DISABLED:'已办理 / 绩效未启用',PENDING_SYNC:'已办理 / 绩效待同步',NO_OPEN_PERIOD:'已办理 / 无可用结算账期',UNVERIFIED:'已办理 / 绩效待核对'};
  const correctionDetails=scopedCorrections.map(x=>({row:x,status:settlement.get(x.id)?.status||(x.state==='POSTED'?'UNVERIFIED':'NOT_POSTED')})).filter(x=>x.status!=='SYNCED').map(({row:x,status})=>({id:x.id,date:x.date,flightId:x.flight_id,flightNo:x.flight_no,aircraftNo:x.aircraft_no,title:x.title,status:statusText[status]||statusText.UNVERIFIED,amount:1}));
  const summary={...summarize(h,r,t),...weighted(personRowsOut)};
  const groupRows=teams.filter(k=>!team||k===team).map(k=>({id:k,name:k,team:k,...summarize(h.filter(x=>x.team===k),r.filter(x=>x.team===k),t.filter(x=>x.team===k)),...weighted(personRowsOut.filter(x=>x.team===k)),outstanding:outstanding.filter(x=>x.team===k).length}));
  const details={
    confirmed:h.filter(x=>x.status==='已确认'),routine:h.filter(x=>x.status==='已确认'&&x.type==='routine'),nonroutine:h.filter(x=>x.status==='已确认'&&x.type==='nonroutine'),pending:h.filter(x=>x.status==='待复核'),release:r,trial:t,rate:personRowsOut.filter(x=>x.rate!=null).map(x=>({id:x.id,personId:x.personId,name:x.name,team:x.team,title:'有效人班 '+x.effectiveShifts+' · 确认 '+x.confirmed+'h',amount:x.rate,status:'源数据已核验'})),
    opportunities:running,dispatch:running.filter(x=>x.statusKey==='dispatch'),executing:running.filter(x=>x.statusKey==='executing'),reviewing:running.filter(x=>x.statusKey==='reviewing'),completed:running.filter(x=>x.statusKey==='completed'),
    preflight:running.filter(x=>x.typeKey==='preflight'),turnaround:running.filter(x=>x.typeKey==='turnaround'),postflight:running.filter(x=>x.typeKey==='postflight'),other:running.filter(x=>x.typeKey==='other'||x.statusKey==='other'),
    outstanding,unassigned:unassignedDetails,shiftUnknown,handover:handoverDetails,reviews:reviewDetails,corrections:correctionDetails,support,person:[...h,...r,...t]
  };
  const snapshot=createHash('sha256').update(JSON.stringify({user:user.id,view,month,cutoff,location,departmentId,team,win:view==='team'?win.date+win.day:null,details,rates:coverageReason,personRowsOut})).digest('hex');
  if(params.snapshot&&params.snapshot!==snapshot)fail('统计已更新，请刷新看板后再查看明细',409);
  const dataRows=view==='team'||team?personRowsOut:groupRows;
  const page=sortPage(dataRows,params);
  if(exporting){
    if(!hasRbac(user,'maintenance.export'))fail('没有维修统计导出权限',403);
    const exp=scopePredicate(user,'maintenance.export','p');
    const allowed=new Set(all('select p.id from personnel p where '+exp.sql,...exp.params).map(x=>x.id));
    if([...pGroups.values()].some(p=>!allowed.has(p.personId)))fail('导出权限小于看板范围，请缩小班组范围',403);
    return {rows:page.ordered,view,team,month,location,departmentId};
  }
  if(params.metric){
    const metric=text(params.metric);if(!metricKeys.includes(metric))fail('不支持的明细指标');
    let items=details[metric]||[];
    if(params.personId){
      const id=text(params.personId);if(!peopleMap.has(id))fail('人员不存在或超出权限',404);
      items=items.filter(x=>x.personId===id);
    }
    if(metric==='person'&&!params.personId)fail('请选择成员');
    const pageSize=Math.max(1,Math.min(100,Math.trunc(num(params.pageSize)||20))),total=items.length;
    const page=Math.max(1,Math.min(Math.max(1,Math.ceil(total/pageSize)),Math.trunc(num(params.page)||1)));
    const sum=metric==='rate'?summary.rate:metric==='person'?null:['confirmed','routine','nonroutine','pending'].includes(metric)?items.reduce((v,x)=>v+cents(x.amount),0)/100:items.reduce((v,x)=>v+num(x.amount),0);
    return {metric,month,team,location,snapshot,total,page,pageSize,sum,items:items.slice((page-1)*pageSize,page*pageSize),note:metric==='rate'?coverageReason:''};
  }
  const period=one('select state from maintenance_hour_periods where month=?',month);
  return {access,view,month,cutoff,team,teams,location,departmentId,departments,snapshot,summary,coverageReason,periodState:period?.state==='CLOSED'?'已封账':period?.state==='OPEN'?'未封账':'账期状态待核实',
    shift:{...win,counts:Object.fromEntries(['opportunities','dispatch','executing','reviewing','completed','preflight','turnaround','postflight','other','shiftUnknown'].map(k=>[k,details[k].length]))},
    pending:{opportunities:outstanding.length,reviews:reviewDetails.length,corrections:correctionDetails.length,handover:hasRbac(user,'handover.view')?handoverDetails.length:null,support:support.length,unassigned:details.unassigned.length},
    groups:groupRows.map(({id,name,team,confirmed,routine,nonroutine,rate,release,trial,pending,outstanding})=>({id,name,team,confirmed,routine,nonroutine,rate,release,trial,pending,outstanding})),
    rows:page.rows,total:page.total,page:page.page,pageSize:page.pageSize,exportAllowed:hasRbac(user,'maintenance.export')};
 }
 return {read};
}
