import {installAccumulation,accumulationPolicies,capAttendanceDay} from './attendance-accumulation.mjs';
import {attendanceExceptionDay,resolveOffsetFacts,reliableScheduledShift} from './attendance-offset-facts.mjs';
import {createApprovalPlanService} from './attendance-approval-plans.mjs';
import {createLeaveService} from './attendance-leave-service.mjs';
import {directoryCacheUsable,directoryScopeKey,eventUserIds,eventOutsideDirectory,DIRECTORY_REFRESH_MIN_MS,DIRECTORY_EXCLUDED_NOTE} from './attendance-event-directory.mjs';
import {APPROVAL_DETAIL_VERSION,minimizeApprovalDetail,enrichApprovalReason,readApprovalReason} from './attendance-approval-reasons.mjs';
import {createHybridCoordinator,sourcePriority} from './attendance-hybrid.mjs';
import {createAttendanceStream} from './attendance-stream.mjs';
import {confirmEmptySchedule} from './attendance-response-validation.mjs';
import {scheduleDisplay,scheduleShiftKey,versionedSchedulePoint} from './attendance-schedule-display.mjs';
import fs from 'node:fs';
import {attendanceCategoryAllowed,attendanceMatchesCategories,attendanceOrderedCategories,attendanceFixedCategoryOrder} from './public/attendance-presentation.mjs';
import crypto from 'node:crypto';
import {RULE_VERSION,dayOf,stamp,datesBetween,monthDates,classifyDay,crossNightOffPoint} from './attendance-rules.mjs';
import {configuration,configurationStatus,DingTalkClient,DingTalkError,normalizeDay,syncWindows} from './attendance-dingtalk.mjs';
const json=v=>JSON.stringify(v);
const parse=(v,fallback=null)=>{try{return JSON.parse(v);}catch{return fallback;}};
// Compare source meaning, not API list order or duplicate rows from two result endpoints.
const canonicalSource=value=>Array.isArray(value)?[...new Map(value.map(v=>{const normalized=canonicalSource(v===undefined?null:v);return [JSON.stringify(normalized),normalized];})).entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>v):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonicalSource(value[k])])):value;
const sourceHash=value=>crypto.createHash('sha256').update(JSON.stringify(canonicalSource(value))).digest('hex');
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const iso=()=>new Date().toISOString();
const uid=()=>crypto.randomUUID();
export function installAttendance(db){for(const file of ['022_attendance.sql','023_attendance_leave_catalog.sql','027_attendance_hybrid.sql','028_attendance_leave_balances.sql','072_attendance_shift_names.sql'])db.exec(fs.readFileSync(new URL('./migrations/'+file,import.meta.url),'utf8'));if(db.kind==='postgres')db.exec(fs.readFileSync(new URL('./migrations/031_attendance_event_instance_index.sql',import.meta.url),'utf8'));}
export function createAttendanceService({db,actionScopePredicate,actionScopeHasAll,requireActionScope,hasRbac,audit,isAdmin=()=>false,config=configuration(),client:customClient,clock=()=>Date.now(),onSourceUpdated=()=>{},onSourceSaved=()=>{},onLocalMaintenance=()=>{}}){
 installAttendance(db);installAccumulation(db);
 const iso=()=>new Date(clock()).toISOString();
 const owner=uid();let busy=false,timer,lastReapAt=0;
 // 分类结果快照缓存：键由规则/数据/审批/假期版本与请求形态组成；当天"未到下班"等
 // 随时钟漂移的结论由时间桶限制陈旧窗口。容量上限防止全量明细占用过多内存。
 const snapshotCache=new Map(),SNAPSHOT_CACHE_BUCKET_MS=300000,SNAPSHOT_CACHE_MAX=4;
 // 假期目录 + 历史审批类别名的计算需要对范围内全部 attendance_days 做一次扫描并解析 JSON；
 // 生产 9172 行约 30～250ms。它只随 dataVersion/leaveVersion/权限范围变化，按版本缓存。
 const leaveNamesCache=new Map(),LEAVE_NAMES_CACHE_MAX=16;
 // 整日对象缓存：过去日期的分类与当前时间无关（未来分支/尚未到时/未到下班点判定仅影响今天与未来）。
 // 键=人员+日期+当日输入哈希+前3个工作日哈希+明细级别+身份问题+时间类+任务错误；
 // 命中后按该日审批引用的事由行签名校验（WeakMap 挂载），事由变化仅使引用它的格子重算。
 const classifyCache=new Map(),CLASSIFY_CACHE_MAX=8000;
 // 签名数组用 WeakMap 挂在 day 对象上：不占用 LRU 条目（多用户多月份下 3 万条很快被驱逐，
 // 是生产上跨桶全量重算的直接原因）；day 对象被驱逐时签名随之回收。
 const daySigs=new WeakMap();
 const futureCache=new Map(),FUTURE_CACHE_MAX=2000;
 // 今天格子的分类依赖当前时刻（未到下班/尚未到时），按 5 分钟桶缓存；
 // 桶滚动后旧条目即无用——独立小缓存在每次重建时清空，避免旧桶键堆积
 // 挤占过去日期的 LRU（生产假死的直接原因）。
 const todayCache=new Map(),TODAY_CACHE_MAX=2000;
 function countRequest({source='manual',endpoint='unknown',retry=false}={}){
  const month=dayOf(clock()).slice(0,7);
  db.prepare('insert into attendance_api_usage(month,request_count) values(?,0) on conflict(month) do nothing').run(month);
  const r=db.prepare('update attendance_api_usage set request_count=request_count+1 where month=? and request_count<?').run(month,config.monthlyBudget);
  if(!r.changes)throw new DingTalkError('本月钉钉API预算已用完，覆盖尚未完成','BUDGET');
  db.prepare('insert into attendance_api_counts(month,source,endpoint,request_count,retry_count) values(?,?,?,?,?) on conflict(month,source,endpoint) do update set request_count=attendance_api_counts.request_count+1,retry_count=attendance_api_counts.retry_count+excluded.retry_count').run(month,source,endpoint,1,retry?1:0);
 }
 const client=customClient||new DingTalkClient(config,{beforeRequest:async info=>{renew();countRequest(info);}});
 const hybrid=createHybridCoordinator({db,config,clock,enqueue});
 const stream=createAttendanceStream({db,config,coordinator:hybrid,clock,beforeRequest:countRequest});
 const runSource=id=>db.prepare('select source from attendance_run_meta where run_id=?').get(id)?.source||'manual';
 let nightReportColumns=null,nightReportColumnsUntil=0;
 async function crossNightReport(task,input){
  const off=crossNightOffPoint(input);
  if(!off||off.planned>=clock()||typeof client.reportColumns!=='function'||typeof client.reportValues!=='function')return;
  const reusePrevious=()=>{
   const row=db.prepare('select input_json from attendance_days where person_id=? and work_date=?').get(task.person_id,input.date);
   const {crossNightReport:previous,organizationSnapshot,...prior}=parse(row?.input_json,{});
   if(previous&&sourceHash(prior)===sourceHash(input))input.crossNightReport=previous;
  };
  try{
   if(clock()>=nightReportColumnsUntil){
    nightReportColumns=null;
    nightReportColumnsUntil=clock()+3600000;
    const catalog=await client.reportColumns();
    const ids=['下班1打卡结果','下班缺卡次数'].map(name=>{
     const matches=(catalog?.columns||[]).filter(column=>column.name===name);
     return matches.length===1?String(matches[0].id??''):'';
    });
    if(ids.every(id=>/^\d+$/.test(id))&&ids[0]!==ids[1]){
     nightReportColumns=ids;
     nightReportColumnsUntil=clock()+86400000;
    }
   }
   if(!nightReportColumns){reusePrevious();return;}
   const result=await client.reportValues(task.user_id,nightReportColumns,input.date,input.date);
   const values=nightReportColumns.map(id=>{
    const column=(result?.column_vals||[]).filter(row=>String(row.column_vo?.id)===id);
    if(column.length!==1)return null;
    const rows=(column[0].column_vals||[]).filter(row=>dayOf(stamp(row.date))===input.date);
    return rows.length===1?rows[0].value:null;
   });
   // Only a single known off-duty point can be matched to the report's first off-duty column.
   const downMissing=String(values[1]).trim();
   if(!/^\d+(?:\.0+)?$/.test(downMissing)){reusePrevious();return;}
   if(Number(downMissing)!==0)return;
   const pointResult=['出差','正常','免打卡','审批免打卡'].includes(values[0])?values[0]:null;
   input.crossNightReport={date:input.date,planId:off.planId,planned:off.planned,downMissing:0,pointResult};
  }catch{
   // Preserve previously collected evidence only when the day inputs still agree.
   reusePrevious();
  }
 }
 function queueShiftNames(points){
  const unique=new Map(points.filter(versionedSchedulePoint).map(point=>[scheduleShiftKey(point),point]));
  if(!unique.size)return;
  const insert=db.prepare('insert into attendance_shift_names(shift_id,shift_version,next_at) values(?,?,?) on conflict(shift_id,shift_version) do nothing');
  for(const point of unique.values())insert.run(point.shiftId,point.shiftVersion,iso());
 }
 async function tickShiftNames(){
  if(typeof client.historicalShiftName!=='function'||config.validation?.enabled)return;
  if(!config.manualOnly&&!hybrid.state('shiftNameBackfillV1')){
   queueShiftNames(db.prepare('select input_json from attendance_days').all().flatMap(r=>parse(r.input_json)?.points||[]));
   hybrid.setState('shiftNameBackfillV1',true);
  }
  const row=db.prepare('select shift_id,shift_version from attendance_shift_names where name is null and next_at<=? order by next_at,shift_id,shift_version limit 1').get(iso());
  if(!row)return;
  client.requestContext='shift_catalog';
  db.prepare('update attendance_shift_names set next_at=? where shift_id=? and shift_version=?').run(new Date(clock()+86400000).toISOString(),row.shift_id,row.shift_version);
  let name;
  try{name=await client.historicalShiftName(row.shift_id,row.shift_version);}
  catch{return;} // A missing name must not fail or reschedule an attendance day.
  renew();
  db.prepare('update attendance_shift_names set name=? where shift_id=? and shift_version=?').run(name,row.shift_id,row.shift_version);
  hybrid.setState('dataVersion',uid());
 }
 const permission=(user,code)=>{if(!user?.id)throw fail('请先登录',401);if(!hasRbac(user,code))throw fail('当前账号没有权限',403);};
 const scopeFor=(user,permission)=>actionScopePredicate(user,permission,'p');
 const allFor=(user,permission)=>actionScopeHasAll(user,permission);
 const tx=fn=>{db.exec('begin immediate');try{const result=fn();db.exec('commit');return result;}catch(e){db.exec('rollback');throw e;}};
 function acquire(){const at=iso(),expires=new Date(clock()+180000).toISOString();db.prepare("insert into attendance_leases(id,owner,expires_at) values('worker',?,?) on conflict(id) do update set owner=excluded.owner,expires_at=excluded.expires_at where attendance_leases.expires_at<? or attendance_leases.owner=?").run(owner,expires,at,owner);return db.prepare("select owner from attendance_leases where id='worker'").get()?.owner===owner;}
 function renew(){const r=db.prepare("update attendance_leases set expires_at=? where id='worker' and owner=?").run(new Date(clock()+180000).toISOString(),owner);if(!r.changes)throw fail('同步任务租约已失效',409);}
 function displaySettings(user){
  permission(user,'attendance.read');
  const row=db.prepare('select value,updated_at from settings where key=?').get('attendanceDisplay');
  const value=parse(row?.value,{})||{};
  return {categoryOrder:[...attendanceFixedCategoryOrder],pageSize:[20,50,100].includes(value.pageSize)?value.pageSize:20,updatedAt:row?.updated_at||null,canManage:isAdmin(user)};
 }
 function saveDisplaySettings(user,value){
  permission(user,'attendance.read');if(!isAdmin(user))throw fail('仅管理员可保存全员显示设置',403);
  if(!value||![20,50,100].includes(value.pageSize))throw fail('显示设置无效');
  tx(()=>{
   const row=db.prepare('select value from settings where key=?').get('attendanceDisplay');
   const previous=parse(row?.value,{})||{};
   // Preserve historical stored fields, but never accept new manual category order.
   const next={...previous,pageSize:value.pageSize};
   db.prepare('insert into settings(key,value,updated_at) values(?,?,?) on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at').run('attendanceDisplay',json(next),iso());
   audit(user,'attendance_display_settings','attendance','display',json({pageSize:value.pageSize}));
  });
  return displaySettings(user);
 }
 function people(user,filters={},offsetRecordScope=null){
  const s=offsetRecordScope||scopeFor(user,'attendance.read');
  let where=`(${s.sql}) and coalesce(p.data_status,'active')<>'deleted'`;const params=[...s.params];
  for(const [key,column] of [['department','department'],['team','home_team']])if(filters[key]){where+=` and coalesce(a.${key==='team'?'team':'department'},p.${column},'')=?`;params.push(filters[key]);}
  if(filters.personId){where+=' and p.id=?';params.push(filters.personId);}
  if(filters.query){where+=" and (p.name like ? escape '!' or p.employee_no like ? escape '!')";const q='%'+String(filters.query).replace(/[!%_]/g,'!$&')+'%';params.push(q,q);}
  const department=offsetRecordScope?"coalesce(d.name,a.department,p.department,'')":"coalesce(a.department,p.department,'')";
  const team=offsetRecordScope?"coalesce(t.name,a.team,p.home_team,'')":"coalesce(a.team,p.home_team,'')";
  const organizations=offsetRecordScope?'left join organization_units d on d.id=p.department_id left join organization_units t on t.id=p.administrative_team_id':'';
  return db.prepare(`select p.id as personId,p.employee_no as employeeNo,p.name,${department} as department,${team} as team,a.user_id as userId,a.identity_issue as identityIssue,a.seen_at as directorySeenAt from personnel p left join attendance_people a on a.person_id=p.id ${organizations} where ${where} order by p.employee_no`).all(...params);
 }
 function enqueue({from,to,user=null,id=uid(),system=false,source='manual',targets=null}){
  if(config.manualOnly&&source!=='manual')throw fail('当前阶段仅允许手动权威补查',409);
  if(['validation_initial','validation_recovery'].includes(source)&&(!system||!config.validation?.enabled))throw fail('验收初始同步仅限受控验收任务',409);
  if(config.validation?.enabled&&(!['event','validation_initial','validation_recovery'].includes(source)||!targets?.length||targets.some(t=>!config.validation.personIds.includes(t.personId)||t.date<config.validation.from||t.date>config.validation.to)))throw fail('隔离验收仅允许指定人员日期的事件或初始任务',409);
  datesBetween(from,to);if(from<config.startDate||to>dayOf(clock()))throw fail(`同步期间须在${config.startDate}至今天之间`);
  if(!system){permission(user,'attendance.record.manage');permission(user,'attendance.read');}
  if(!configurationStatus(config).configured)throw fail('钉钉应用尚未配置，请由管理员配置服务器环境变量',409);
  const selected=system||allFor(user,'attendance.record.manage')?null:people(user).map(p=>p.personId);
  if(selected&&selected.length===0)throw fail('当前考勤数据范围没有可同步人员',403);
  const at=iso();const exists=db.prepare('select id from attendance_runs where id=?').get(id);if(exists)return exists;
  tx(()=>{
   db.prepare('insert into attendance_runs(id,from_date,to_date,status,actor_id,scope_json,created_at,updated_at) values(?,?,?,?,?,?,?,?) on conflict(id) do nothing').run(id,from,to,'directory',user?.id||'scheduler',json(selected),at,at);
   db.prepare('insert into attendance_run_meta(run_id,source,priority,targets_json) values(?,?,?,?) on conflict(run_id) do nothing').run(id,source,sourcePriority[source]??2,targets?json(targets):null);
  });
  if(user)audit(user,'attendance_sync','attendance',id,json({from,to}));
  return {id,status:'directory'};
 }
 const approvalPlans=createApprovalPlanService({db,client,config,clock,hybrid,enqueue,people,permission,audit});
 const leave=createLeaveService({db,client,config,clock,people,permission,audit,hybrid});
 const needsDirectoryFetch=cached=>!directoryCacheUsable(cached,config,hybrid.state('directoryRevision'),clock())||!!hybrid.state('directoryRefreshRequest')&&clock()-Date.parse(cached.at)>=DIRECTORY_REFRESH_MIN_MS;
 async function loadDirectory(run){
  let cached=hybrid.state('directory');
  if(needsDirectoryFetch(cached)){
   const revision=hybrid.state('directoryRevision');
   hybrid.setState('directoryFetchAttemptAt',iso());
   const directory=await client.directory();
   if(!Array.isArray(directory?.users)||!Array.isArray(directory?.departments))throw new DingTalkError('通讯录列表缺失','SCHEMA');
   cached={at:iso(),directory,scopeKey:directoryScopeKey(config),revision:revision??null};
   if(hybrid.state('directoryRevision')===revision){hybrid.setState('directory',cached);hybrid.setState('directoryRefreshRequest',null);}
  }
  const directory=cached.directory, dep=new Map(directory.departments.map(d=>[d.id,d]));
  const master=db.prepare("select p.id,p.employee_no,p.name,p.department,p.home_team from personnel p where coalesce(p.data_status,'active')<>'deleted'").all();
  const byNo=new Map();for(const p of master){if(!byNo.has(p.employee_no))byNo.set(p.employee_no,[]);byNo.get(p.employee_no).push(p);}
  const counts=new Map();for(const u of directory.users)if(u.employeeNo)counts.set(u.employeeNo,(counts.get(u.employeeNo)||0)+1);
  const selected=parse(run.scope_json), users=[];let identityIssues=0;
  tx(()=>{
   for(const u of directory.users){
    const matches=byNo.get(u.employeeNo)||[];let issue='';
    if(!/^\d{8}$/.test(u.employeeNo))issue='钉钉工号为空或不是8位数字';
    else if(counts.get(u.employeeNo)!==1)issue='钉钉工号对应多个用户';
    else if(matches.length!==1)issue='工号未唯一匹配人员主数据';
    const p=issue?null:matches[0];
    const old=db.prepare('select person_id from attendance_people where user_id=?').get(u.userId);
    if(old?.person_id&&p&&old.person_id!==p.id)issue='钉钉用户与既有人员关联变化';
    const other=p&&db.prepare('select user_id from attendance_people where person_id=? and user_id<>?').get(p.id,u.userId);
    if(other)issue='同一人员已关联其他钉钉用户';
    const personId=issue?null:p?.id;if(issue)identityIssues++;
    db.prepare('insert into attendance_people(user_id,person_id,employee_no,name,department,team,department_ids,identity_issue,seen_at) values(?,?,?,?,?,?,?,?,?) on conflict(user_id) do update set person_id=excluded.person_id,employee_no=excluded.employee_no,name=excluded.name,department=excluded.department,team=excluded.team,department_ids=excluded.department_ids,identity_issue=excluded.identity_issue,seen_at=excluded.seen_at').run(u.userId,personId,u.employeeNo,u.name,u.departmentIds.map(id=>dep.get(id)?.name||id).join(' / '),p?.home_team||'',json(u.departmentIds),issue,iso());
    if(personId&&(!selected||selected.includes(personId)))users.push({...u,personId});
   }
   // Keep previously mapped historical members; absence from today's directory is not historical absence.
   const known=new Set(users.map(u=>u.personId));
   for(const a of db.prepare("select * from attendance_people where person_id is not null and coalesce(identity_issue,'')='' ").all())if(master.some(p=>p.id===a.person_id)&&!known.has(a.person_id)&&(!selected||selected.includes(a.person_id)))users.push({userId:a.user_id,personId:a.person_id});
   if(!users.length){db.prepare('update attendance_runs set status=?,error=?,updated_at=? where id=?').run('failed','没有工号唯一匹配的人员，请查看身份问题',iso(),run.id);return;}
   const meta=db.prepare('select * from attendance_run_meta where run_id=?').get(run.id),targets=parse(meta?.targets_json),source=meta?.source||'manual';
   const allowed=targets?new Set(targets.map(t=>t.personId+'|'+t.date)):null;
   let reused=0,freshReused=0;
   for(const date of datesBetween(run.from_date,run.to_date)){
    const pending=users.filter(u=>!allowed||allowed.has(u.personId+'|'+date)).filter(u=>{
     const active=db.prepare("select t.id from attendance_tasks t join attendance_runs r on r.id=t.run_id where t.person_id=? and t.work_date=? and t.status='pending' and r.status='running' limit 1").get(u.personId,date);
     if(active){db.prepare('insert into attendance_task_links(run_id,task_id) values(?,?) on conflict(run_id,task_id) do nothing').run(run.id,active.id);reused++;return false;}
     if(['daily','weekly','monthly'].includes(source)&&hybrid.fresh(u.personId,date)){reused++;freshReused++;return false;}
     hybrid.ensure(u.personId,date);return true;
    });
    for(let i=0;i<pending.length;i+=10){
     const batchId=uid(),batch=pending.slice(i,i+10);
     db.prepare('insert into attendance_batches(id,run_id,from_date,to_date,users_json,status,next_at) values(?,?,?,?,?,?,?)').run(batchId,run.id,date,date,json(batch),'pending',iso());
     for(const u of batch)db.prepare('insert into attendance_tasks(id,run_id,batch_id,person_id,user_id,work_date,status,next_at) values(?,?,?,?,?,?,?,?)').run(uid(),run.id,batchId,u.personId,u.userId,date,'pending',iso());
    }
   }
   hybrid.setState('runStats:'+run.id,{reused,freshReused});
   // 只处理待解决事件；已排除事件仅在通讯录版本变化时抽样复核，且状态变化才写库。
   // 旧实现对全部 1.7 万条 directory_excluded 每次通讯录同步逐条 update，单次事务
   // 发出上万次同步查询并阻塞事件循环数分钟——这才是生产假死/502 的直接触发点。
   const validMembers=db.prepare("select a.user_id from attendance_people a join personnel p on p.id=a.person_id where coalesce(a.identity_issue,'')='' and coalesce(p.data_status,'active')<>'deleted'").all();
   const validUserIds=new Set(validMembers.map(u=>u.user_id));
   const directoryRevision=hybrid.state('directoryRevision')||'';
   const lastExcludedRevision=hybrid.state('directoryExcludedRevision')||'';
   const validHash=crypto.createHash('sha256').update([...validUserIds].sort().join(',')).digest('hex').slice(0,24);
   const directoryHash=crypto.createHash('sha256').update((cached.directory.users||[]).map(u=>String(u.userId)).sort().join(',')).digest('hex').slice(0,24);
   const unresolvedEvents=db.prepare("select id,status,payload_json from attendance_events where status='unresolved' and error like '事件人员%' order by received_at limit 2000").all();
   // 通讯录版本或有效成员变化时，才回看最近被排除的事件，避免每次同步都扫描/更新全部历史排除记录。
   const recheckExcluded=directoryRevision!==lastExcludedRevision||validHash!==(hybrid.state('directoryExcludedValidHash')||'')||directoryHash!==(hybrid.state('directoryExcludedDirectoryHash')||'');
   const excludedEvents=recheckExcluded?db.prepare("select id,status,payload_json from attendance_events where status='directory_excluded' order by received_at desc limit 1000").all():[];
   const updateEvents=(status,error,ids)=>{for(let i=0;i<ids.length;i+=300){const chunk=ids.slice(i,i+300);db.prepare(`update attendance_events set status=?,error=? where id in (${chunk.map(()=>'?').join(',')})`).run(status,error,...chunk);}};
   const toPending=[],toExcluded=[],toUnresolved=[];
   for(const event of [...unresolvedEvents,...excludedEvents]){
    const p=parse(event.payload_json,{}),ids=eventUserIds(p);
    if(ids.some(id=>validUserIds.has(id))){
     toPending.push(event.id);
     const approval=p.processInstanceId||p.process_instance_id;if(approval)approvalPlans.queue(approval,'event');
    }else if(eventOutsideDirectory(ids,cached,config,directoryRevision,clock())){if(event.status!=='directory_excluded')toExcluded.push(event.id);}
    else if(event.status==='directory_excluded')toUnresolved.push(event.id);
   }
   if(toPending.length)updateEvents('pending',null,toPending);
   if(toExcluded.length)updateEvents('directory_excluded',DIRECTORY_EXCLUDED_NOTE,toExcluded);
   if(toUnresolved.length)updateEvents('unresolved','事件人员尚未唯一匹配授权人员；需核对通讯录或事件范围',toUnresolved);
   if(recheckExcluded){hybrid.setState('directoryExcludedRevision',directoryRevision);hybrid.setState('directoryExcludedValidHash',validHash);hybrid.setState('directoryExcludedDirectoryHash',directoryHash);}
   const missingSelected=selected?.some(id=>!users.some(u=>u.personId===id));db.prepare('update attendance_runs set status=?,updated_at=?,error=? where id=?').run('running',iso(),(!selected&&identityIssues)||missingSelected?'存在工号未匹配人员，人员覆盖未完成':null,run.id);
  });
 }
 async function cachedApproval(id,kind,runId,{force=false}={}){
  const cached=db.prepare('select * from attendance_approval_cache where id=?').get(id),previous=parse(cached?.detail_json);
  const sameRun=db.prepare('select * from attendance_approvals where id=? and run_id=?').get(id,runId);
  if(sameRun&&!cached?.invalidated_at)return {detail:parse(sameRun.detail_json),status:sameRun.status};
  const compatible=kind==='出差'||previous?.schemaVersion===APPROVAL_DETAIL_VERSION&&previous.kind===kind;
  if(compatible&&!cached?.invalidated_at&&(sameRun||!force&&cached?.status==='ok'&&['ok','empty'].includes(readApprovalReason(previous,kind,config).reasonStatus)&&clock()-Date.parse(cached.fetched_at)<86400000))return {detail:previous,status:cached.status};
  const invalidated=cached?.invalidated_at||null;let detail=null,status='ok';
  try{detail=minimizeApprovalDetail(await client.approval(id),kind,config);renew();}
  catch(e){if(e.retryable||e.code==='BUDGET')throw e;status=['60011','60020','Forbidden.AccessDenied','Forbidden','403','processSetupNoPermission'].includes(e.code)?'permission_denied':'detail_missing';detail=compatible?previous:null;}
  db.prepare('insert into attendance_approval_cache(id,detail_json,status,fetched_at,invalidated_at) values(?,?,?,?,?) on conflict(id) do update set detail_json=excluded.detail_json,status=excluded.status,fetched_at=excluded.fetched_at,invalidated_at=excluded.invalidated_at').run(id,json(detail),status,iso(),status==='ok'?null:invalidated);
  db.prepare('insert into attendance_approvals(id,run_id,detail_json,status,fetched_at) values(?,?,?,?,?) on conflict(id) do update set run_id=excluded.run_id,detail_json=excluded.detail_json,status=excluded.status,fetched_at=excluded.fetched_at').run(id,runId,json(detail),status,iso());
  return {detail,status};
 }
 async function detailsFor(day,runId){
  const details=new Map();for(const a of day.approve_list){if(!['出差','外出','请假'].includes(a.tag_name)||a.tag_name==='请假'&&!attendanceCategoryAllowed(a.sub_type))continue;const id=String(a.procInst_id||a.proc_inst_id||a.procInstId||'');if(!id||details.has(id))continue;details.set(id,await cachedApproval(id,a.tag_name,runId,{force:runSource(runId)!=='event'}));}return details;
 }
 function enqueueApprovalReasons(user,{from=config.startDate,to=dayOf(clock())}={}){
  permission(user,'attendance.read');permission(user,'attendance.record.manage');if(!isAdmin(user))throw fail('仅管理员可补齐审批事由',403);datesBetween(from,to);if(from<config.startDate||to>dayOf(clock()))throw fail('事由补齐期间超出同步范围');
  const active=hybrid.state('reasonBackfillActive');if(active){const job=hybrid.state('reasonBackfill:'+active);if(job&&['pending','running'].includes(job.status))return job;}
  const predicate=scopeFor(user,'attendance.record.manage'),records=db.prepare(`select d.input_json from attendance_days d join personnel p on p.id=d.person_id where (${predicate.sql}) and d.work_date>=? and d.work_date<=?`).all(...predicate.params,from,to),instances=new Map();
  for(const row of records)for(const a of parse(row.input_json,{}).approvals||[])if(['外出','请假'].includes(a.kind)&&a.id&&a.approved&&!a.revoked&&(a.kind!=='请假'||attendanceCategoryAllowed(a.subType)))instances.set(a.id,{id:a.id,kind:a.kind});
  const job={id:'approval-reasons-'+uid(),from,to,actorId:user.id,status:instances.size?'pending':'completed',items:[...instances.values()],total:instances.size,index:0,success:0,failed:0,errors:[],createdAt:iso()};hybrid.setState('reasonBackfill:'+job.id,job);hybrid.setState('reasonBackfillActive',job.id);audit(user,'attendance_approval_reasons','attendance',job.id,json({from,to,total:job.total}));return job;
 }
 async function tickApprovalReasons(){
  const id=hybrid.state('reasonBackfillActive'),job=id&&hybrid.state('reasonBackfill:'+id);if(!job||!['pending','running'].includes(job.status)||job.nextAt&&Date.parse(job.nextAt)>clock())return false;
  const item=job.items[job.index];if(!item)return false;job.status='running';client.requestContext='approval_reason_backfill';
  try{const entry=await cachedApproval(item.id,item.kind,id);const read=readApprovalReason(entry.detail,item.kind,config);if(entry.status==='ok'&&['ok','empty'].includes(read.reasonStatus))job.success++;else{job.failed++;job.errors.push({id:item.id,status:entry.status==='ok'?read.reasonStatus:entry.status});}job.index++;job.attempts=0;job.nextAt=null;}
  catch(e){job.attempts=(job.attempts||0)+1;if(e.code==='BUDGET'){job.status='blocked';job.error='接口预算不足，保留未完成范围，待管理员重试';}else if(e.retryable&&job.attempts<4){job.nextAt=new Date(clock()+60000*job.attempts).toISOString();}else{job.failed++;job.errors.push({id:item.id,status:String(e.code||'ERROR')});job.index++;job.attempts=0;job.nextAt=null;}}
  if(job.index>=job.total)job.status=job.failed?'partial':'completed';job.updatedAt=iso();hybrid.setState('reasonBackfill:'+id,job);hybrid.setState('dataVersion',uid());return true;
 }
 function previousWorkDays(personId,date,byKey=null){
  const from=new Date(Date.parse(date+'T00:00:00Z')-3*86400000).toISOString().slice(0,10);
  const rows=byKey?[1,2,3].map(n=>byKey.get(personId+'|'+new Date(Date.parse(date+'T00:00:00Z')-n*86400000).toISOString().slice(0,10))).filter(Boolean):db.prepare('select work_date,input_json from attendance_days where person_id=? and work_date>=? and work_date<?').all(personId,from,date);
  return rows.map(r=>({...parse(r.input_json,{}),date:r.work_date}));
 }
 function saveDay(task,input,full=true){
  const person=db.prepare('select department,team,department_ids from attendance_people where user_id=?').get(task.user_id);
  input={...input,organizationSnapshot:person?{department:person.department,team:person.team,departmentIds:parse(person.department_ids,[])}:null};
  const sourceReadAt=db.prepare('select started_at from attendance_task_marks where task_id=?').get(task.id)?.started_at;
  const overnight=crossNightOffPoint(input);
  const nextDate=overnight?dayOf(overnight.planned):null;
  const nextWorkDay=nextDate?offsetSourceDays(task.person_id,nextDate,nextDate)[0]?.input:null;
  const result=classifyDay(input,clock(),sourceReadAt,{previousWorkDays:previousWorkDays(task.person_id,task.work_date),nextWorkDay});const hash=sourceHash(input),at=iso();
  tx(()=>{
   const old=db.prepare('select * from attendance_days where person_id=? and work_date=?').get(task.person_id,task.work_date);
   const dataChanged=!old||old.source_hash!==hash;
   if(old&&old.source_hash!==hash&&sourceHash(parse(old.input_json,{}))!==hash)db.prepare('insert into attendance_changes(id,person_id,work_date,before_json,after_json,changed_at,run_id) values(?,?,?,?,?,?,?)').run(uid(),task.person_id,task.work_date,old.input_json,json(input),at,task.run_id);
   db.prepare('insert into attendance_days(person_id,work_date,input_json,result_json,source_hash,updated_at,run_id) values(?,?,?,?,?,?,?) on conflict(person_id,work_date) do update set input_json=excluded.input_json,result_json=excluded.result_json,source_hash=excluded.source_hash,updated_at=excluded.updated_at,run_id=excluded.run_id').run(task.person_id,task.work_date,json(input),json(result),hash,at,task.run_id);
   const complete=!result.purposes.some(p=>p.status!=='ok'&&p.status!=='conflict');
   if(complete&&input.raw?.scheduleReadEvidence?.status==='empty_confirmed')db.prepare('insert into attendance_schedule_cache(person_id,work_date,schedules_json,verified_at) values(?,?,?,?) on conflict(person_id,work_date) do update set schedules_json=excluded.schedules_json,verified_at=excluded.verified_at,invalidated_at=null').run(task.person_id,task.work_date,'[]',sourceReadAt||at);
   if(complete)for(const failed of db.prepare("select id,run_id from attendance_tasks where person_id=? and work_date=? and status in ('failed','incomplete') and updated_at<=? and id<>?").all(task.person_id,task.work_date,sourceReadAt||at,task.id))hybrid.setState('taskRecovery:'+failed.id,{failedTaskId:failed.id,failedRunId:failed.run_id,recoveredByTaskId:task.id,recoveredByRunId:task.run_id,recoveredAt:at});
   hybrid.complete(task,complete,full);
   const newStatus=complete?'done':'incomplete';
   const prevStatus=db.prepare('select status from attendance_tasks where id=?').get(task.id)?.status;
   // 仅在当日输入真正变化或任务错误状态翻转时递增数据版本；重复读取相同数据不再触发前端自动刷新与快照缓存失效。
   if(dataChanged||prevStatus&&prevStatus!==newStatus&&(prevStatus==='failed'||prevStatus==='incomplete'||newStatus==='failed'||newStatus==='incomplete'))hybrid.setState('dataVersion',uid());
   db.prepare('update attendance_runs set updated_at=? where id=?').run(at,task.run_id);
   db.prepare('update attendance_tasks set status=?,error=?,attempts=0,updated_at=? where id=?').run(newStatus,complete?null:'审批事由资料未完整覆盖',at,task.id);
   onSourceSaved(task.person_id,task.work_date);
  });
  onSourceUpdated(task.person_id,task.work_date);
 }
 function retry(table,item,e){
  const attempts=Number(item.attempts||0)+1,code=String(e.code||'ERROR').replace(/[^\w.:-]/g,'').slice(0,80);
  const terminal=attempts>=5||['BUDGET','TIMEZONE','60011','60020','403','SCHEDULE_CONFLICT'].includes(e.code);
  if(table==='attendance_tasks')hybrid.complete(item,false);
  const safe=(v,max=100)=>String(v||'').replace(/[^\w/.:_-]/g,'').slice(0,max);
  const context=[e.endpoint&&`接口 ${safe(e.endpoint)}`,e.field&&`字段 ${safe(e.field)}`,e.responseType&&`类型 ${safe(e.responseType,24)}`].filter(Boolean).join('；');
  const message=e.code==='BUDGET'?'本月API调用预算已用完':`同步失败（${code}${context?'；'+context:''}），${terminal?'请核对后重新同步':'稍后自动重试'}`;
  db.prepare(`update ${table} set status=?,attempts=?,next_at=?,error=?${table==='attendance_tasks'?',updated_at=?':''} where id=?`).run(terminal?'failed':'pending',attempts,new Date(clock()+Math.min(3600000,60000*2**attempts)).toISOString(),message,...(table==='attendance_tasks'?[iso()]:[]),item.id);
 }
 function finishRuns(){
  // 旧实现对每条 running 运行各发 3～5 条查询；生产积压了 1,942 条 running，
  // 每个 tick 放大成近万条同步查询并阻塞事件循环数分钟。改为两条批量 SQL：
  // 先关闭失败批次中的 pending 任务，再一次性结束所有已无 pending 批/任务/链接的运行。
  const at=iso();
  // 事件运行积压时自动关闭超时任务，其待核对人日仍保留在 attendance_refresh，会再次排队。
  if(clock()-lastReapAt>60000){
   lastReapAt=clock();
   db.prepare("update attendance_runs set status='failed',error='事件同步任务积压，已自动关闭并重新排队',updated_at=? where status='directory' and created_at<? and id in (select run_id from attendance_run_meta where source='event')").run(at,new Date(clock()-15*60000).toISOString());
  }
  db.prepare("update attendance_tasks set status='failed',error='批量排班或考勤结果未完整读取',updated_at=? where status='pending' and batch_id in (select id from attendance_batches where status='failed')").run(at);
  db.prepare(`update attendance_runs set
    status=case when
      (select count(*) from attendance_tasks t where t.run_id=attendance_runs.id and t.status<>'done')>0
      or coalesce(error,'')<>''
      or exists(select 1 from attendance_task_links l join attendance_tasks t on t.id=l.task_id where l.run_id=attendance_runs.id and t.status<>'done')
      then 'partial' else 'completed' end,
    updated_at=?,
    error=case when (select count(*) from attendance_tasks t where t.run_id=attendance_runs.id and t.status<>'done')>0 then '存在未完整覆盖人员日，请查看同步明细' else error end
    where status='running'
      and not exists(select 1 from attendance_batches b where b.run_id=attendance_runs.id and b.status='pending')
      and not exists(select 1 from attendance_tasks t where t.run_id=attendance_runs.id and t.status='pending')
      and not exists(select 1 from attendance_task_links l join attendance_tasks t on t.id=l.task_id where l.run_id=attendance_runs.id and t.status='pending')`).run(at);
 }
 function validationRunAllowed(id){
  if(!config.validation?.enabled)return true;
  const m=db.prepare('select source,targets_json from attendance_run_meta where run_id=?').get(id),targets=parse(m?.targets_json);
  return ['event','validation_initial','validation_recovery'].includes(m?.source)&&Array.isArray(targets)&&targets.length>0&&targets.every(t=>config.validation.personIds.includes(t.personId)&&t.date>=config.validation.from&&t.date<=config.validation.to);
 }
 async function tick(){
  if(busy)return;
  onLocalMaintenance();
  if(!configurationStatus(config).configured)return;
  busy=true;let acquired=false;
  try{
   acquired=acquire();if(!acquired)return;
   if(!config.manualOnly)hybrid.schedule();
   if(!config.workerEnabled)return;
   approvalPlans.due();
   const recovery=config.manualOnly?null:hybrid.state('recoveryNeeded');
   if(recovery&&!config.validation?.enabled){hybrid.recover(recovery.since,recovery.reason);hybrid.setState('recoveryNeeded',null);}
   if(recovery&&config.validation?.enabled){
    const stream=hybrid.state('stream'),date=dayOf(clock());
    if(stream?.connected&&stream.connectedAt&&date>=config.validation.from&&date<=config.validation.to){
     const key=crypto.createHash('sha256').update(json([stream.connectedAt,config.validation.personIds,date])).digest('hex').slice(0,24);
     const id='validation-recovery-'+key;
     if(hybrid.state('validationRecovery')?.id!==id){
     enqueue({id,from:date,to:date,source:'validation_recovery',system:true,targets:config.validation.personIds.map(personId=>({personId,date}))});
     hybrid.setState('validationRecovery',{id,date,people:config.validation.personIds.length,connectionAt:stream.connectedAt,reason:'仅补查验收人员当日；全量历史缺口继续保留'});
     }
    }
   }

   // Read independent future approvals without expanding all historical notifications.
   if(await approvalPlans.tick())return;
   // Attendance approval notifications may carry only an instance ID, without a staff ID.
   // Resolve that ID from the authorized workflow API; never infer personnel from a name or title.
   const event=db.prepare("select * from attendance_events where status='pending' and topic in ('attendance_approve_status_change','bpms_instance_change') order by received_at limit 1").get();
   if(event&&!config.validation?.enabled&&!config.manualOnly){
    const p=parse(event.payload_json,{}),id=String(p.processInstanceId||p.process_instance_id||'');
    const known=id&&db.prepare('select input_json from attendance_days').all().some(r=>(parse(r.input_json,{}).approvals||[]).some(a=>a.id===id));
    if(id&&!known&&!p.staffId&&!p.userId&&!p.userid&&!p.userIds){
     client.requestContext='event';
     try{const detail=await client.approval(id);renew();if(!detail.originatorUserId)throw new DingTalkError('审批人员字段缺失','SCHEMA');p.staffId=String(detail.originatorUserId);db.prepare('update attendance_events set payload_json=? where id=?').run(json(p),event.id);}
     catch(e){db.prepare("update attendance_events set status='unresolved',error=? where id=?").run('审批事件人员无法读取，保留周期核对；请核实实例权限或撤销后的可读性',event.id);}
    }
   }
   if(!config.manualOnly){try{client.requestContext='leave_event';await leave.observe();hybrid.setState('leaveEventError',null);}catch(e){hybrid.setState('leaveEventError','假期事件解析未完成，等待重试及周期核对');}hybrid.processEvents();hybrid.promote();leave.schedule();}
   if(config.enabled){client.requestContext='directory';await fetchLeaveCatalog();}
   const directory=hybrid.state('directory');
   const membershipCheck=!!hybrid.state('directoryRefreshRequest')&&(!directory||clock()-Date.parse(directory.at)>=DIRECTORY_REFRESH_MIN_MS);
   if(!config.manualOnly&&!config.validation?.enabled&&(config.enabled||config.eventsEnabled||hybrid.state('directoryRevision'))&&(!directoryCacheUsable(directory,config,hybrid.state('directoryRevision'),clock())||membershipCheck)){
    const scopeHash=crypto.createHash('sha256').update(directoryScopeKey(config)).digest('hex').slice(0,12);
    enqueue({from:dayOf(clock()),to:dayOf(clock()),id:'hybrid-directory-v2-'+dayOf(clock())+'-'+scopeHash+'-'+(hybrid.state('directoryRevision')||'ttl')+'-'+Math.floor(clock()/DIRECTORY_REFRESH_MIN_MS),targets:[],source:'directory',system:true});
   }


   if(!config.manualOnly&&!db.prepare("select r.id from attendance_runs r join attendance_run_meta m on m.run_id=r.id where r.status in ('directory','running') and m.source in ('event','validation_recovery','validation_initial') limit 1").get()&&await tickApprovalReasons())return;
   if((leave.hasDueEvent()||!db.prepare("select r.id from attendance_runs r join attendance_run_meta m on m.run_id=r.id where r.status in ('directory','running') and m.source in ('event','validation_recovery','validation_initial') limit 1").get())&&await leave.tick())return;
   const run=db.prepare("select r.* from attendance_runs r left join attendance_run_meta m on m.run_id=r.id where r.status='directory' and (r.next_at is null or r.next_at<=?) order by coalesce(m.priority,2),r.created_at limit 1").get(iso());
   if(run&&!validationRunAllowed(run.id))return;
   if(run&&needsDirectoryFetch(hybrid.state('directory'))){
    const last=Date.parse(hybrid.state('directoryFetchAttemptAt'));
    if(Number.isFinite(last)&&clock()<last+DIRECTORY_REFRESH_MIN_MS){
     db.prepare('update attendance_runs set next_at=? where id=?').run(new Date(last+DIRECTORY_REFRESH_MIN_MS).toISOString(),run.id);return;
    }
   }
   if(run){client.requestContext=runSource(run.id);try{await loadDirectory(run);}catch(e){const attempts=Number(run.attempts||0)+1;db.prepare('update attendance_runs set status=?,error=?,updated_at=?,attempts=?,next_at=? where id=?').run(e.retryable&&attempts<5?'directory':'failed',`通讯录读取或工号匹配失败${e.permissionCodes?.length?'；缺少读取权限：'+e.permissionCodes.join('、'):e.code?'（'+String(e.code).replace(/[^\w.:-]/g,'')+'）':''}；请检查配置、权限和额度`,iso(),attempts,new Date(clock()+60000*attempts).toISOString(),run.id);}finally{finishRuns();}return;}
   // Finish a day before loading more history batches; new events preempt on the next tick.
   const task=db.prepare("select t.*,b.payload_json from attendance_tasks t join attendance_batches b on b.id=t.batch_id join attendance_runs r on r.id=t.run_id left join attendance_run_meta m on m.run_id=r.id where t.status='pending' and t.next_at<=? and b.status='done' and r.status='running' order by coalesce(m.priority,2),r.created_at,t.work_date limit 1").get(iso());
   const batch=db.prepare("select b.* from attendance_batches b join attendance_runs r on r.id=b.run_id left join attendance_run_meta m on m.run_id=r.id where b.status='pending' and b.next_at<=? and r.status='running' order by coalesce(m.priority,2),r.created_at,b.from_date limit 1").get(iso());
   if((task&&!validationRunAllowed(task.run_id))||(batch&&!validationRunAllowed(batch.run_id)))return;
   const priority=id=>sourcePriority[runSource(id)]??2;
   if(batch&&(!task||priority(batch.run_id)<priority(task.run_id))){
    client.requestContext=runSource(batch.run_id);
    try{
     const users=parse(batch.users_json),ids=users.map(u=>u.userId);
     // Capture generation before ANY source read, so changes during I/O remain dirty.
     for(const t of db.prepare("select * from attendance_tasks where batch_id=? and status='pending'").all(batch.id))hybrid.begin(t);
     const startedAt=iso(),cached=users.map(u=>db.prepare('select * from attendance_schedule_cache where person_id=? and work_date=?').get(u.personId,batch.from_date));
     const detailOnly=runSource(batch.run_id)==='event'&&cached.every(r=>r&&!r.invalidated_at&&clock()-Date.parse(r.verified_at)<86400000);
     // getupdatedata provides the authoritative day's attendance result list; never merge stale result-list rows.
     const results=detailOnly?[]:await client.results(ids,batch.from_date,batch.to_date);
     const schedules=detailOnly?cached.flatMap(r=>parse(r.schedules_json,[])):await client.schedules(ids,batch.from_date,batch.to_date);
     const scheduleEvidence=schedules.scheduleEvidence||null;
     renew();
     if(!scheduleEvidence&&typeof client.historicalShiftName==='function')queueShiftNames(schedules.map(row=>({shiftId:String(row.shift_id??''),shiftVersion:String(row.shift_version??'')})));
     if(!detailOnly&&!scheduleEvidence)for(const u of users){
      const rows=schedules.filter(r=>String(r.userid??r.userId)===u.userId&&dayOf(stamp(r.work_date??r.workDate))===batch.from_date).map(r=>Object.fromEntries(['userid','userId','work_date','workDate','check_type','is_rest','plan_check_time','id','shift_id','shift_version','time_zone_id'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]])));
      db.prepare('insert into attendance_schedule_cache(person_id,work_date,schedules_json,verified_at) values(?,?,?,?) on conflict(person_id,work_date) do update set schedules_json=excluded.schedules_json,verified_at=excluded.verified_at,invalidated_at=null').run(u.personId,batch.from_date,json(rows),startedAt);
     }
     db.prepare('update attendance_batches set payload_json=?,status=?,error=null where id=?').run(json({results,schedules,detailOnly,...(scheduleEvidence?{scheduleEvidence}:{})}),'done',batch.id);
    }catch(e){retry('attendance_batches',batch,e);}finishRuns();return;
   }
   if(task){
    client.requestContext=runSource(task.run_id);
    // Legacy batches were loaded before the hybrid strategy: re-read before trusting freshness.
    if(!db.prepare('select task_id from attendance_task_marks where task_id=?').get(task.id)){db.prepare("update attendance_batches set status='pending' where id=?").run(task.batch_id);return;}
    try{const data=parse(task.payload_json),day=await client.day(task.user_id,task.work_date),evidence=confirmEmptySchedule(data.scheduleEvidence,day,data.results,task.user_id,task.work_date),details=await detailsFor(day,task.run_id);const input=normalizeDay({date:task.work_date,userId:task.user_id,day,...data,details,config});if(evidence)input.raw.scheduleReadEvidence=evidence;await crossNightReport(task,input);renew();saveDay(task,input,!data.detailOnly);}
    catch(e){retry('attendance_tasks',task,e);}
   }
   finishRuns();
   if(!task&&!batch)await tickShiftNames();
  }finally{if(acquired)db.prepare("delete from attendance_leases where id='worker' and owner=?").run(owner);busy=false;}
 }
 function leaveCatalog(user){
  const row=db.prepare("select * from attendance_leave_catalog where id='enterprise'").get();
  const s=scopeFor(user,'attendance.read');
  // 目录或历史审批变化才需要重扫全部 attendance_days；目录行本身很轻，先查它再决定是否用缓存。
  const cacheKey=json(['attendanceLeaveCatalogV1',hybrid.state('dataVersion')||'',hybrid.state('leaveVersion')||'',row?.last_synced_at||'',row?.last_attempt_at||'',row?.error||'',s.sql,json(s.params)]);
  const cached=leaveNamesCache.get(cacheKey);
  if(cached){leaveNamesCache.delete(cacheKey);leaveNamesCache.set(cacheKey,cached);return cached;}
  const types=parse(row?.types_json,[])||[],known=new Set(types.map(v=>v.name).filter(attendanceCategoryAllowed));
  // Include historical approval names even when unused in the selected month.
  for(const r of db.prepare(`select d.input_json from attendance_days d join personnel p on p.id=d.person_id where (${s.sql})`).all(...s.params)){
   for(const a of parse(r.input_json,{}).approvals||[])if(a.kind==='请假'&&a.subType&&attendanceCategoryAllowed(a.subType))known.add(String(a.subType));
  }
  const value={names:[...known],status:row?.last_synced_at?(row.error?'stale':'ready'):row?.error?'unavailable':'not_loaded',lastSyncedAt:row?.last_synced_at||null,lastAttemptAt:row?.last_attempt_at||null,error:row?.error||null};
  leaveNamesCache.set(cacheKey,value);
  while(leaveNamesCache.size>LEAVE_NAMES_CACHE_MAX)leaveNamesCache.delete(leaveNamesCache.keys().next().value);
  return value;
 }
 async function fetchLeaveCatalog({force=false}={}){
  const old=db.prepare("select * from attendance_leave_catalog where id='enterprise'").get(),at=new Date(clock()).toISOString();
  if(!force&&old?.last_attempt_at&&clock()-Date.parse(old.last_attempt_at)<86400000)return;
  db.prepare("insert into attendance_leave_catalog(id,last_attempt_at) values('enterprise',?) on conflict(id) do update set last_attempt_at=excluded.last_attempt_at").run(at);
  try{
   const types=await client.leaveTypes();
   if(!Array.isArray(types)||types.some(t=>typeof t.name!=='string'||!t.name.trim()))throw new DingTalkError('假期类型目录响应不完整','SCHEMA');
   db.prepare("update attendance_leave_catalog set types_json=?,last_synced_at=?,error=null where id='enterprise'").run(json(types.filter(t=>attendanceCategoryAllowed(t.name))),at);
  }catch(e){
   const denied=e.code==='60011'||e.permissionCodes?.includes('qyapi_holiday_readonly');
   const message=denied?'缺少钉钉假期查询权限（qyapi_holiday_readonly），完整假期目录未更新':e.code==='BUDGET'?'钉钉API额度不足，完整假期目录未更新':'假期目录读取失败，保留上次成功目录；请检查网络、权限及接口响应';
   db.prepare("update attendance_leave_catalog set error=? where id='enterprise'").run(message);
  }
 }
 async function refreshLeaveTypes(user){
  permission(user,'attendance.record.manage');permission(user,'attendance.read');
  if(!configurationStatus(config).configured)throw fail('钉钉应用尚未配置',409);
  if(busy)throw fail('同步任务正在执行，请稍后刷新假期目录',409);
  busy=true;let acquired=false;
  try{acquired=acquire();if(!acquired)throw fail('其他实例正在同步，请稍后刷新假期目录',409);await fetchLeaveCatalog({force:true});return leaveCatalog(user);}
  finally{if(acquired)db.prepare("delete from attendance_leases where id='worker' and owner=?").run(owner);busy=false;}
 }
 function snapshot(user,filters={},permissionCode='attendance.read',{detailLevel='full',includeApprovalPlans=false,selfOnly=false,fresh=false,onTiming=()=>{},offsetRecordScope=null}={}){
  permission(user,permissionCode);permission(user,'attendance.read');
  if(!['full','summary','compact'].includes(detailLevel))throw fail('考勤明细级别无效');
  if(detailLevel==='summary'&&!offsetRecordScope)permission(user,'attendance.stats.read');
  const started=performance.now(),at=clock();
  if(fresh)for(const key of ['dataVersion','approvalPlanVersion','leaveVersion'])hybrid.state(key,{fresh:true});
  const dates=monthDates(filters.month||dayOf(at).slice(0,7)), members=people(user,filters,offsetRecordScope||undefined),ids=new Set(members.map(p=>p.personId));
  const contextFrom=new Date(Date.parse(dates[0]+'T00:00:00Z')-3*86400000).toISOString().slice(0,10);
  const contextTo=new Date(Date.parse(dates.at(-1)+'T00:00:00Z')+3*86400000).toISOString().slice(0,10);
  // Previous-workday context remains required by cross-midnight attribution, even for summaries.
  const contextDates=detailLevel==='full'?datesBetween(contextFrom,contextTo).filter(date=>date<dates[0]||date>dates.at(-1)):[];
  const s=offsetRecordScope||scopeFor(user,permissionCode);
  const personSql=filters.personId?' and d.person_id=?':'',personParams=filters.personId?[filters.personId]:[];
  // 分类结果只由数据版本与请求形态决定；categories 在分类之后过滤，不参与缓存键。
  const accumulation=accumulationPolicies(db);
  const cacheKey=json([accumulation.version,'attendanceSnapshotV1',RULE_VERSION,hybrid.state('dataVersion')||'',hybrid.state('approvalPlanVersion')||'',hybrid.state('leaveVersion')||'',detailLevel,permissionCode,!!offsetRecordScope,dates[0],s.sql,json(s.params),filters.personId||'',filters.department||'',filters.team||'',filters.query||'',dayOf(at),Math.floor(clock()/SNAPSHOT_CACHE_BUCKET_MS)]);
  const cached=fresh?null:snapshotCache.get(cacheKey)||null;
  if(cached){snapshotCache.delete(cacheKey);snapshotCache.set(cacheKey,cached);onTiming('attendance_cache_hit',1);onTiming('attendance_read',0);onTiming('attendance_classify',0);}
  let peopleRows=cached?.peopleRows||null,updatedAtByPerson=cached?.updatedAtByPerson||null;
  if(!cached){
  const rebuildStarted=performance.now();
  const shiftNames=new Map(detailLevel==='summary'||selfOnly?[]:db.prepare('select shift_id,shift_version,name from attendance_shift_names where name is not null').all().map(row=>[scheduleShiftKey({shiftId:row.shift_id,shiftVersion:row.shift_version}),row.name]));
  const rows=db.prepare(`select d.person_id,d.work_date,d.input_json,d.source_hash,d.updated_at,d.run_id,(select min(m.started_at) from attendance_tasks t join attendance_task_marks m on m.task_id=t.id where t.person_id=d.person_id and t.work_date=d.work_date and t.run_id=d.run_id) as source_queried_at from attendance_days d join personnel p on p.id=d.person_id where (${s.sql}) and d.work_date>=? and d.work_date<=?${personSql}`).all(...s.params,contextFrom,contextTo,...personParams);
  const approvalIds=[...new Set(rows.flatMap(r=>(parse(r.input_json,{})?.approvals||[]).map(a=>a.id)).filter(Boolean))];
  const reasonRows=selfOnly?(approvalIds.length?db.prepare(`select * from attendance_approval_cache where id in (${approvalIds.map(()=>'?').join(',')})`).all(...approvalIds):[]):db.prepare('select * from attendance_approval_cache').all();
  // 行签名取语义字段（kind/status/result/提取的事由值/reasonStatus），而非原始 detail_json：
  // 失效后重拉会重写 detail_json（序列化串必变），但只要富化输出依赖的字段不变，
  // 签名即稳定，逐格缓存不被扰动。overlay 与逐格缓存验证共用此签名。
  const reasonCache=new Map(reasonRows.map(r=>{
   const detail=parse(r.detail_json);
   const read=detail?readApprovalReason(detail,detail.kind,config):{reason:null,reasonStatus:'detail_missing'};
   const sig=[r.status,(r.invalidated_at?'1':'0'),(detail?detail.kind:''),(detail?detail.status||'':''),(detail?detail.result||'':''),(read.reason===null||read.reason===undefined?'':read.reason),read.reasonStatus].join('|');
   return [r.id,{detail,status:r.status,invalidated:!!r.invalidated_at,sig}];
  }));
  const rowSigMap=new Map(reasonRows.map(r=>[r.id,reasonCache.get(r.id).sig]));
  const enrichCache=new Map(),ENRICH_CACHE_MAX=30000;
  const overlay=input=>({...input,approvals:(input.approvals||[]).map(a=>{const sig=rowSigMap.get(a.id)||'raw';const ek=a.id+'|'+sig+'|'+JSON.stringify(a);let ea=enrichCache.get(ek);if(!ea){ea=enrichApprovalReason(a,reasonCache.get(a.id),config);enrichCache.set(ek,ea);while(enrichCache.size>ENRICH_CACHE_MAX)enrichCache.delete(enrichCache.keys().next().value);}return ea;})});
  const byKey=new Map(rows.filter(r=>ids.has(r.person_id)).map(r=>[r.person_id+'|'+r.work_date,r]));
  const taskErrors=db.prepare(`select t.person_id,t.work_date,t.error,t.updated_at from attendance_tasks t join personnel p on p.id=t.person_id where (${s.sql}) and t.work_date>=? and t.work_date<=? and t.status in ('failed','incomplete')${filters.personId?' and t.person_id=?':''} order by t.updated_at`).all(...s.params,contextFrom,contextTo,...personParams);
  const errors=new Map(taskErrors.map(r=>[r.person_id+'|'+r.work_date,r]));
  const readAt=performance.now();onTiming('attendance_read',readAt-started);
  todayCache.clear();
  peopleRows=members.map(p=>{
   // 整日对象缓存：命中即跳过 input 解析、前 3 日解析与 overlay（每格固定开销与 classifyDay 同价）。
   // 过去日期跨桶复用；今天按桶对齐；未来未覆盖日期仅依赖日期本身，键不含桶。
   const makeDay=date=>{
    const row=byKey.get(p.personId+'|'+date),todayKey=dayOf(at),timeBucket=Math.floor(clock()/SNAPSHOT_CACHE_BUCKET_MS);
    const timeClass=date>todayKey?'f'+timeBucket:date===todayKey?'t'+timeBucket:'past';
    const detailFlag=detailLevel!=='summary'?'d':'s';
    const taskError=errors.get(p.personId+'|'+date);
    const nextDate=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    const nextKey=p.personId+'|'+nextDate,nextRow=byKey.get(nextKey),nextError=errors.get(nextKey);
    const nextCovered=nextRow&&(!nextError||nextError.updated_at<nextRow.updated_at);
    const readNextDay=input=>nextCovered&&crossNightOffPoint(input)?overlay({...parse(nextRow.input_json,{}),date:nextDate}):null;
    const prevHashStr=[1,2,3].map(n=>byKey.get(p.personId+'|'+new Date(Date.parse(date+'T00:00:00Z')-n*86400000).toISOString().slice(0,10))).map(r=>r?r.source_hash:'-').join(',');
    if(date>todayKey&&!row){const memoKey=p.personId+'|'+date+'|F|'+todayKey+'|'+(p.identityIssue||'')+'|'+detailFlag;let day=futureCache.get(memoKey);if(!day){const input={date,covered:false,identityIssue:p.identityIssue};const result=classifyDay(input,at,null,{includePunchDetails:detailLevel!=='summary'});day={...result,input,sourceQueriedAt:null,updatedAt:null,runId:null,syncError:null,stale:false};futureCache.set(memoKey,day);while(futureCache.size>FUTURE_CACHE_MAX)futureCache.delete(futureCache.keys().next().value);}return day;}
    if(date===todayKey){const memoKey=p.personId+'|'+(p.identityIssue||'')+'|'+detailFlag;let day=todayCache.get(memoKey);if(!day){const input=row?overlay(parse(row.input_json)):{date,covered:false,identityIssue:p.identityIssue};const prevs=[1,2,3].map(n=>byKey.get(p.personId+'|'+new Date(Date.parse(date+'T00:00:00Z')-n*86400000).toISOString().slice(0,10))).filter(Boolean).map(r=>({...parse(r.input_json,{}),date:r.work_date})).map(overlay);const result=classifyDay(input,at,row?.source_queried_at||row?.updated_at,{previousWorkDays:prevs,nextWorkDay:readNextDay(input),includePunchDetails:detailLevel!=='summary'});const syncError=taskError && (!row || taskError.updated_at>=row.updated_at)?taskError.error:null;day={...result,input,sourceQueriedAt:row?.source_queried_at||null,updatedAt:row?.updated_at||null,runId:row?.run_id||null,syncError,stale:result.category==='待核实'||!!syncError&&!!row};todayCache.set(memoKey,day);while(todayCache.size>TODAY_CACHE_MAX)todayCache.delete(todayCache.keys().next().value);}return day;}
    const memoKey=p.personId+'|'+date+'|'+(row?row.source_hash:'nocover')+'|'+prevHashStr+'|'+(nextCovered?nextRow.source_hash:'-')+'|'+detailFlag+'|'+(p.identityIssue||'')+'|'+(taskError?taskError.error:'');
    const hit=classifyCache.get(memoKey);
    // 命中后校验该日各审批引用的事由行签名：事由缓存变化仅使引用它的格子重算，不影响全月。
    if(hit){const sigs=daySigs.get(hit);if(sigs&&sigs.every(([id,sig])=>(rowSigMap.get(id)||'raw')===sig)){if(process.env.DEBUG_CLASSIFY)console.error('[hit]',memoKey);return hit;}}
    if(process.env.DEBUG_CLASSIFY)console.error('[miss]',memoKey);
    const input=row?overlay(parse(row.input_json)):{date,covered:false,identityIssue:p.identityIssue};
    const prevs=[1,2,3].map(n=>byKey.get(p.personId+'|'+new Date(Date.parse(date+'T00:00:00Z')-n*86400000).toISOString().slice(0,10))).filter(Boolean).map(r=>({...parse(r.input_json,{}),date:r.work_date})).map(overlay);
    const nextWorkDay=readNextDay(input);
    const result=classifyDay(input,at,row?.source_queried_at||row?.updated_at,{previousWorkDays:prevs,nextWorkDay,includePunchDetails:detailLevel!=='summary'});
    const syncError=taskError && (!row || taskError.updated_at>=row.updated_at)?taskError.error:null;
    const day={...result,input,sourceQueriedAt:row?.source_queried_at||null,updatedAt:row?.updated_at||null,runId:row?.run_id||null,syncError,stale:result.category==='待核实'||!!syncError&&!!row};
    classifyCache.set(memoKey,day);
    daySigs.set(day,[...(input.approvals||[]),...(nextWorkDay?.approvals||[])].map(a=>[a.id,rowSigMap.get(a.id)||'raw']));
    while(classifyCache.size>CLASSIFY_CACHE_MAX)classifyCache.delete(classifyCache.keys().next().value);
    return day;
   };
   const viewDay=date=>{
    const day=capAttendanceDay(makeDay(date),accumulation.forDate(date));
    if(detailLevel==='summary')return day;
    const correctedRest=day.scheduleInterpretation?.kind==='rest_punch_not_work_schedule';
    day.scheduledShift=p.identityIssue?null:correctedRest?'休息':reliableScheduledShift(day.input);
    if(!selfOnly)day.scheduleDisplay=scheduleDisplay(day,shiftNames);
    return day;
   };
   const days=dates.map(viewDay),contextDays=contextDates.map(viewDay);
   const counts={};for(const d of days)counts[d.category]=(counts[d.category]||0)+1;
   const computed=days.filter(d=>d.overtime.seconds!==null);
   return {...p,days,contextDays,counts,missingPointsByDate:Object.fromEntries(days.filter(d=>d.missingPunchPoints?.length).map(d=>[d.date,d.missingPunchPoints])),overtimeSeconds:computed.length?computed.reduce((n,d)=>n+d.overtime.seconds,0):null,computedDays:computed.length,uncomputableDays:days.filter(d=>d.overtime.status==='无法计算'&&!['未来日期','未同步'].includes(d.category)).length};
  });
  if(config.approvalPlansEnabled&&permissionCode!=='attendance.export')peopleRows=approvalPlans.decorateAll(peopleRows,dates[0].slice(0,7));
  if(process.env.DEBUG_CLASSIFY||performance.now()-rebuildStarted>500)process.stderr.write(JSON.stringify({type:'slow_attendance_rebuild',detailLevel,durationMs:Number((performance.now()-rebuildStarted).toFixed(1)),cells:peopleRows.length})+"\n");
  updatedAtByPerson=new Map();for(const r of rows){if(r.work_date<dates[0]||r.work_date>dates.at(-1))continue;const previous=updatedAtByPerson.get(r.person_id);if(!previous||r.updated_at>previous)updatedAtByPerson.set(r.person_id,r.updated_at);}
  onTiming('attendance_classify',performance.now()-readAt);
  snapshotCache.set(cacheKey,{peopleRows,updatedAtByPerson});
  while(snapshotCache.size>SNAPSHOT_CACHE_MAX)snapshotCache.delete(snapshotCache.keys().next().value);
  }
  if(selfOnly)return {month:dates[0].slice(0,7),people:peopleRows,generatedAt:iso(),accumulationVersion:sourceHash(accumulation.version),dataVersion:hybrid.state('dataVersion')||''};
  if(offsetRecordScope)return peopleRows;
  const classifiedAt=performance.now();
  const leaveTypes=leaveCatalog(user);
  const settings=displaySettings(user);
  const categories=attendanceOrderedCategories([...new Set([...peopleRows.flatMap(p=>[...Object.keys(p.counts),...Object.keys(p.pendingCounts||{}),...(Object.keys(p.missingPointsByDate||{}).length?['缺卡']:[])]),...leaveTypes.names])]);
  const visiblePeople=peopleRows.filter(p=>attendanceMatchesCategories(p,filters.categories));
  const visibleIds=new Set(visiblePeople.map(p=>p.personId));
  const last=visiblePeople.map(p=>updatedAtByPerson.get(p.personId)).filter(Boolean).sort().at(-1)||null;
  const reasonInstances=new Map(visiblePeople.flatMap(p=>p.days.flatMap(d=>(d.input.approvals||[]).filter(a=>['外出','请假'].includes(a.kind)&&a.approved&&!a.revoked).map(a=>[a.id,a]))));
  const approvalReasonCoverage={total:reasonInstances.size,unresolved:[...reasonInstances.values()].filter(a=>!['ok','empty'].includes(a.reasonStatus)).length};
  const projected=visiblePeople.map(p=>{
   if(detailLevel==='full')return p;
   const {days,contextDays,approvalPlans:personPlans,...totals}=p;
   // 内部调用（假期页签审批计划）可复用已缓存的 summary，避免再建一份完整快照。
   const plans=includeApprovalPlans?{approvalPlans:personPlans}:{};
   if(detailLevel==='summary')return {...totals,...plans,dayCount:days.length,issueCount:days.filter(attendanceExceptionDay).length};
   return {...totals,...plans,contextDays:[],days:days.map(({input,approvalPlans,...d})=>({...d,purposes:d.purposes.map(({category,status})=>({category,status})),punchDetails:d.punchDetails.map(({type,planned,actual,status,reason,rawStatus})=>({type,planned,actual,status,reason,rawStatus}))}))};
  });
  onTiming('attendance_metadata',performance.now()-classifiedAt);
  return {...(detailLevel==='full'?{}:{detailLevel}),approvalPlanStatus:allFor(user,'attendance.record.manage')&&hasRbac(user,'attendance.record.manage')?approvalPlans.status():config.approvalPlansEnabled?{enabled:true}:null,approvalReasonCoverage,month:dates[0].slice(0,7),dates,people:projected,categories,leaveTypes,displaySettings:settings,generatedAt:iso(),lastSyncedAt:last,ruleVersion:RULE_VERSION,accumulationVersion:sourceHash(accumulation.version),dataVersion:hybrid.state('dataVersion')||'',historyWarning:'当前通讯录不能证明历史全员完整；历史缺失保持可见，不推断缺勤。',overtimeNote:'按末次计划下班点与对应有效实际打卡的差额按所属月份规则的单次上限累计；详情保留原始差额，不代表审批认可时长。',capabilityStatusEnabled:false};
 }
 const statusCache=new Map(),STATUS_CACHE_MAX=8,STATUS_CACHE_BUCKET_MS=10000;
 function status(user){
  permission(user,'attendance.read');const s=scopeFor(user,'attendance.read'),isAll=allFor(user,'attendance.read');
  // 缓存键只依赖进程内版本与权限范围，必须在任何数据库查询之前判断：
  // 生产 30 秒轮询命中时不再执行 130 次同步 Postgres 往返。
  const statusKey=json(['attendanceStatusV2',RULE_VERSION,hybrid.state('dataVersion')||'',hybrid.state('approvalPlanVersion')||'',hybrid.state('leaveVersion')||'',s.sql,json(s.params),isAll?'all':'scoped',dayOf(clock()),Math.floor(clock()/STATUS_CACHE_BUCKET_MS)]);
  const statusCached=statusCache.get(statusKey)||null;
  if(statusCached){statusCache.delete(statusKey);statusCache.set(statusKey,statusCached);return statusCached.value;}
  const today=dayOf(clock()),yesterday=dayOf(clock()-86400000);
  const clockBoundary=db.prepare(`select d.input_json from attendance_days d join personnel p on p.id=d.person_id where (${s.sql}) and d.work_date>=? and d.work_date<=?`).all(...s.params,yesterday,today).reduce((n,r)=>Math.max(n,...(parse(r.input_json,{}).points||[]).map(p=>p.planned).filter(t=>t&&t<=clock())),0);
  const counts=db.prepare(`select t.run_id,t.status,count(*) as n from attendance_tasks t join personnel p on p.id=t.person_id where (${s.sql}) and t.run_id in (select id from attendance_runs order by created_at desc limit 40) group by t.run_id,t.status`).all(...s.params);
  const visible=new Set(counts.map(r=>r.run_id));
  const recovered=db.prepare(`select t.id,t.run_id from attendance_tasks t join personnel p on p.id=t.person_id where (${s.sql}) and t.run_id in (select id from attendance_runs order by created_at desc limit 40) and t.status in ('failed','incomplete')`).all(...s.params).filter(t=>hybrid.state('taskRecovery:'+t.id));
  // 运行来源和复用数一次取回：此前 40 条运行各查两次（共 80 次往返）。
  const runStats=new Map(db.prepare("select id,value_json from attendance_sync_state where id like 'runStats:%'").all().map(r=>[r.id,parse(r.value_json,{})||{}]));
  const runs=db.prepare('select r.*,m.source from attendance_runs r left join attendance_run_meta m on m.run_id=r.id order by r.created_at desc limit 40').all().filter(r=>isAll||visible.has(r.id)||r.actor_id===user.id).map(r=>{const recoveredCount=recovered.filter(t=>t.run_id===r.id).length;return {id:r.id,from:r.from_date,to:r.to_date,status:r.status,createdAt:r.created_at,updatedAt:r.updated_at,error:r.error?`${r.error}${recoveredCount?`；历史失败中${recoveredCount}条已由后续权威补查恢复`:''}`:null,recoveredCount,source:r.source||'manual',reused:runStats.get('runStats:'+r.id)?.reused||0,counts:Object.fromEntries(counts.filter(c=>c.run_id===r.id).map(c=>[c.status,Number(c.n)]))};});
  const reasonJobId=hybrid.state('reasonBackfillActive'),reasonJob=reasonJobId&&hybrid.state('reasonBackfill:'+reasonJobId);
  const statusValue={approvalPlanVersion:hybrid.state('approvalPlanVersion')||'',approvalPlans:isAll&&hasRbac(user,'attendance.record.manage')?approvalPlans.status():null,approvalReasonBackfill:isAll&&reasonJob?{id:reasonJob.id,status:reasonJob.status,total:reasonJob.total,processed:reasonJob.index,success:reasonJob.success,failed:reasonJob.failed,error:reasonJob.error||null,updatedAt:reasonJob.updatedAt}:null,clockBoundary,leaveVersion:hybrid.state('leaveVersion')||'',leaveEventError:hybrid.state('leaveEventError'),dataVersion:RULE_VERSION+':'+(hybrid.state('dataVersion')||''),hybrid:{validation:config.validation?.enabled?{enabled:true,people:config.validation.personIds.length,from:config.validation.from,to:config.validation.to}:null,...hybrid.summary(s),stream:stream.connectionStatus(),workerEnabled:!!config.workerEnabled,schedulerEnabled:!!config.enabled,recovery:isAll?hybrid.state('recovery'):null,recoveryPending:!!hybrid.state('recoveryNeeded'),events:isAll?db.prepare('select topic,status,count(*) as count from attendance_events group by topic,status').all():[],eventIssues:isAll?db.prepare("select topic,status,error,received_at as receivedAt from attendance_events where status<>'directory_excluded' and (error is not null or status in ('unsupported','unresolved')) order by received_at desc limit 20").all():[],directoryExcluded:isAll?db.prepare("select topic,count(*) as count from attendance_events where status='directory_excluded' group by topic").all():[],eventMetrics:isAll?hybrid.metrics():[],verifiedEventTypes:[],eventCoverageNote:'连接成功不等于所有事件已覆盖；须完成真实样本及连续7天验证',apiCounts:isAll?db.prepare('select source,endpoint,request_count as requests,retry_count as retries from attendance_api_counts where month=?').all(dayOf(clock()).slice(0,7)):[],requestWarning:isAll&&Number(db.prepare('select request_count from attendance_api_usage where month=?').get(dayOf(clock()).slice(0,7))?.request_count)>=40000},configuration:configurationStatus(config),leaveTypes:leaveCatalog(user),runs,canSync:hasRbac(user,'attendance.record.manage'),canStats:hasRbac(user,'attendance.stats.read'),canExport:hasRbac(user,'attendance.export'),usage:isAll?db.prepare('select * from attendance_api_usage where month=?').get(dayOf(clock()).slice(0,7))||null:null,identityIssues:isAll?db.prepare("select employee_no as employeeNo,name,identity_issue as issue from attendance_people where coalesce(identity_issue,'')<>''").all():[],historyWarning:'历史组织名单完整性待核实；API无法取得的历史记录不填零。'};
  statusCache.set(statusKey,{value:statusValue});
  while(statusCache.size>STATUS_CACHE_MAX)statusCache.delete(statusCache.keys().next().value);
  return statusValue;
 }
 function changes(user,filters){permission(user,'attendance.read');const members=people(user,filters),ids=new Set(members.map(p=>p.personId)),s=scopeFor(user,'attendance.read');const dates=monthDates(filters.month);return db.prepare(`select c.* from attendance_changes c join personnel p on p.id=c.person_id where (${s.sql}) and c.work_date>=? and c.work_date<=? order by c.changed_at`).all(...s.params,dates[0],dates.at(-1)).filter(r=>ids.has(r.person_id));}
 async function tickLeaves(){if(busy||!config.workerEnabled||!configurationStatus(config).configured)return false;busy=true;let acquired=false;try{acquired=acquire();if(!acquired)return false;return await leave.tick();}finally{if(acquired)db.prepare("delete from attendance_leases where id='worker' and owner=?").run(owner);busy=false;}}
 // Internal read contract: caller must enforce identity/scope before exposing results.
 function offsetSourceDays(personId,from,to,{lock=false}={}){
  const dates=datesBetween(from,to);
  const rows=db.prepare(`select d.*,(select min(m.started_at) from attendance_tasks t join attendance_task_marks m on m.task_id=t.id where t.person_id=d.person_id and t.work_date=d.work_date and t.run_id=d.run_id) as queried_at from attendance_days d where d.person_id=? and d.work_date>=? and d.work_date<=?${lock&&db.kind==='postgres'?' for share of d':''}`).all(personId,from,to);
  const identity=db.prepare('select identity_issue from attendance_people where person_id=?').get(personId);
  const ids=[...new Set(rows.flatMap(r=>(parse(r.input_json,{})?.approvals||[]).map(a=>a.id)).filter(Boolean))];
  const cached=ids.length?db.prepare(`select * from attendance_approval_cache where id in (${ids.map(()=>'?').join(',')})${lock&&db.kind==='postgres'?' for share':''}`).all(...ids):[];
  const cache=new Map(cached.map(r=>[r.id,{detail:parse(r.detail_json),status:r.status,invalidated:!!r.invalidated_at}]));
  const errors=db.prepare("select work_date,updated_at from attendance_tasks where person_id=? and work_date>=? and work_date<=? and status in ('failed','incomplete')").all(personId,from,to);
  const byDate=new Map(rows.map(r=>[r.work_date,r]));
  return dates.map(date=>{const r=byDate.get(date),raw=parse(r?.input_json,{date,covered:false}),input={...raw,identityIssue:identity?.identity_issue||raw.identityIssue,approvals:(raw.approvals||[]).map(a=>enrichApprovalReason(a,cache.get(a.id),config))};
   if(errors.some(e=>e.work_date===date&&(!r||e.updated_at>=r.updated_at)))input.covered=false;
   return {date,input,sourceReadAt:r?.queried_at||null,sourceRevision:r?.source_hash||null};
  });
 }
 function selfDetails(user,kind,issueMonth=null){
  permission(user,'attendance.read');if(!user.personId)return {status:'identity_unbound',days:[]};
  requireActionScope(user,'attendance.read',user.personId);
  const today=dayOf(clock()),month=kind==='issues'&&issueMonth?issueMonth:today.slice(0,7),dates=kind==='schedule'?datesBetween(new Date(Date.parse(today+'T00:00:00Z')-3*86400000).toISOString().slice(0,10),new Date(Date.parse(today+'T00:00:00Z')+3*86400000).toISOString().slice(0,10)):monthDates(month);
  const from=new Date(Date.parse(dates[0]+'T00:00:00Z')-3*86400000).toISOString().slice(0,10);
  const through=new Date(Date.parse(dates.at(-1)+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const sources=offsetSourceDays(user.personId,from,through);
  const sourceByDate=new Map(sources.map(source=>[source.date,source.input]));
  const days=sources.filter(d=>dates.includes(d.date)).map(d=>({...classifyDay(d.input,clock(),d.sourceReadAt,{nextWorkDay:sourceByDate.get(new Date(Date.parse(d.date+'T00:00:00Z')+86400000).toISOString().slice(0,10)),previousWorkDays:sources.filter(p=>p.date<d.date&&p.date>=new Date(Date.parse(d.date+'T00:00:00Z')-3*86400000).toISOString().slice(0,10)).map(p=>p.input)}),input:d.input,eligibility:resolveOffsetFacts(user.personId,d.input,{now:clock(),sourceReadAt:d.sourceReadAt})}));
  return {status:'ready',personId:user.personId,month,dates,days:kind==='issues'?days.filter(attendanceExceptionDay):days,note:kind==='issues'?'原始考勤与抵消处理结果分别显示，原始记录保留。':''};
 }
 function selfSummary(user){
  permission(user,'attendance.read');
  if(!user.personId)return {status:'identity_unbound',generatedAt:iso()};
  const data=snapshot(user,{personId:user.personId},'attendance.read',{selfOnly:true});
  const person=data.people[0];
  if(!person)return {status:'not_visible',generatedAt:iso()};
  const today=person.days.find(d=>d.date===dayOf(clock()));
  const issueCount=person.days.filter(attendanceExceptionDay).length;
  return {status:'ready',personId:person.personId,month:data.month,schedule:person.identityIssue?'待核实':reliableScheduledShift(today?.input)||today?.shift||today?.category||null,missingCount:person.days.filter(d=>d.category==='缺卡').length,missingDates:person.days.filter(d=>d.category==='缺卡').map(d=>d.date),issueCount,exceptionDates:person.days.filter(attendanceExceptionDay).map(d=>d.date),issueCountBasis:'本月全部原始异常工作日数，抵消不减少原始异常',overtimeSeconds:person.overtimeSeconds,computedDays:person.computedDays,uncomputableDays:person.uncomputableDays,dataVersion:data.dataVersion,generatedAt:data.generatedAt,creditStatus:'not_configured',availableCredits:null};
 }
 return {selfDetails,offsetSourceDays,selfSummary,approvalPlans,approvalPlanRefresh(user,body){return approvalPlans.request({...user,attendancePlanAll:allFor(user,'attendance.read')},body);},approvalPlanDetails(user,filters={}){permission(user,'attendance.read');const canStats=hasRbac(user,'attendance.stats.read');const data=snapshot(user,filters,canStats?'attendance.stats.read':'attendance.read',{detailLevel:canStats?'summary':'compact',includeApprovalPlans:true});return {month:data.month,people:data.people.map(p=>({personId:p.personId,name:p.name,employeeNo:p.employeeNo,approvalPlans:p.approvalPlans||[]}))};},tickLeaves,leave,config,enqueue,enqueueApprovalReasons,tick,hybrid,snapshot,status,changes,refreshLeaveTypes,displaySettings,saveDisplaySettings,start(){if(config.eventsEnabled&&configurationStatus(config).configured)stream.start();if(!timer){timer=setInterval(()=>tick().catch(()=>{}),1000);timer.unref();tick().catch(()=>{});}},stop(){stream.stop();clearInterval(timer);timer=null;},capabilityStatuses(user,personId){permission(user,'attendance.read');requireActionScope(user,'attendance.read',personId);return {enabled:false,personId,records:[],supportedKinds:['DEPLOYED','TRAINING','OTHER'],fields:['personId','kind','startDate','endDate','recordId','version']};}};
}
