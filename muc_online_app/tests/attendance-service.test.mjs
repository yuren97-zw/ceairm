import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createAttendanceService} from '../attendance-service.mjs';
import {configuration,DingTalkError} from '../attendance-dingtalk.mjs';
const clock=()=>Date.parse('2026-10-22T22:00:00+08:00');
const admin={id:'admin',all:true,permissions:['attendance.read','attendance.stats.read','attendance.record.manage','attendance.export']};
const reader={id:'reader',personId:'p1',permissions:['attendance.read']};
function fixture(options={}){
 const db=new DatabaseSync(':memory:');db.exec("create table settings(key text primary key,value text,updated_at text);create table personnel(id text primary key,employee_no text,name text,department text,home_team text,data_status text);insert into personnel values('p1','54000001','人员一','航线','一组','active'),('p2','54000002','人员二','航线','二组','active');");
 let purpose='培训',calls=0;
 const client={directory:async()=>({departments:[{id:'1',name:'青岛航线维修车间'}],users:[{userId:'u1',employeeNo:'54000001',name:'人员一',departmentIds:['1']},{userId:'u2',employeeNo:'54000002',name:'人员二',departmentIds:['1']}]}),results:async()=>[],schedules:async()=>[],day:async(user,date)=>{calls++;return {userid:user,work_date:Date.parse(date+'T00:00:00+08:00'),attendance_result_list:[],check_record_list:[],approve_list:[{procInst_id:'a',tag_name:'出差',begin_time:Date.parse('2026-09-01T00:00:00+08:00'),end_time:Date.parse('2026-10-01T00:00:00+08:00')}]};},approval:async()=>({status:'COMPLETED',result:'agree',formComponentValues:[{name:'出差事由',value:purpose}]}),...options.client};
 const personnelAccess={predicate:u=>u.all?{sql:'1=1',params:[]}:{sql:'p.id=?',params:[u.personId]},hasAll:u=>!!u.all,requirePerson(u,m,id){if(!u.all&&id!==u.personId)throw Object.assign(Error('not found'),{status:404});}};
 const config={...configuration({DINGTALK_APP_KEY:'test',DINGTALK_APP_SECRET:'test',DINGTALK_OP_USER_ID:'op',DINGTALK_ROOT_DEPT_ID:'1',ATTENDANCE_WORKER_ENABLED:'true'}),...options.config};
 const actionScopePredicate=(u,p,alias='p')=>personnelAccess.predicate(u,alias);const actionScopeHasAll=u=>personnelAccess.hasAll(u);const requireActionScope=(u,p,id)=>personnelAccess.requirePerson(u,'attendance',id);const deps={db,client,actionScopePredicate,actionScopeHasAll,requireActionScope,isAdmin:u=>u.id==='admin',hasRbac:(u,p)=>u.permissions.includes(p),audit:()=>{},clock,config};
 return {db,service:createAttendanceService(deps),deps,setPurpose:v=>purpose=v,get calls(){return calls;}};
}
async function drain(service,max=50){for(let i=0;i<max;i++)await service.tick();}
test('DingTalk day report reconciles a single overnight down-punch by its workday and column IDs',async()=>{
 const date='2026-10-18',start=Date.parse(date+'T19:40:00+08:00'),end=Date.parse('2026-10-19T08:30:00+08:00');
 let result='出差',missing='0',fail=false;
 const queries=[];
 const f=fixture({client:{
  schedules:async users=>users.flatMap(userid=>[{userid,work_date:start,id:1,check_type:'OnDuty',is_rest:'N',plan_check_time:start},{userid,work_date:start,id:2,check_type:'OffDuty',is_rest:'N',plan_check_time:end}]),
  day:async userid=>({userid,work_date:start,attendance_result_list:[
   {plan_id:1,plan_check_time:start,user_check_time:start-60000,check_type:'OnDuty',source_type:'USER',time_result:'Normal'},
   {plan_id:2,plan_check_time:end,user_check_time:end,check_type:'OffDuty',source_type:'SYSTEM',time_result:'NotSigned'}
  ],approve_list:[],check_record_list:[]}),
  reportColumns:async()=>({columns:[{id:12,name:'下班缺卡次数'},{id:11,name:'下班1打卡结果'}]}),
  reportValues:async(user,ids,from,to)=>{
   queries.push({user,ids,from,to});
   if(fail)throw Error('unavailable');
   return {column_vals:[
    {column_vo:{id:12},column_vals:[{date:date+' 00:00:00',value:missing}]},
    {column_vo:{id:11},column_vals:[{date:date+' 00:00:00',value:result}]}
   ]};
  }
 }});
 const sync=async()=>{
  f.service.enqueue({from:date,to:date,user:admin});
  await drain(f.service);
  return f.service.snapshot(reader,{month:'2026-10'}).people[0].days.find(d=>d.date===date);
 };
 let day=await sync();
 assert.deepEqual(queries[0],{user:'u1',ids:['11','12'],from:date,to:date});
 assert.equal(day.category,'夜班');
 assert.equal(day.punchDetails[1].status,'钉钉报表确认');
 assert.deepEqual(day.punchDetails[1].rawStatus,['NotSigned']);
 assert.equal(day.punchDetails[1].actual,null);
 assert.equal(day.overtime.actual,null);
 assert.equal(day.overtime.seconds,0);
 assert.equal(day.overtime.status,'钉钉报表确认 · 出差');
 assert.equal(day.missingPunchPoints.length,0);
 fail=true;assert.equal((await sync()).category,'夜班');
 fail=false;result='';day=await sync();assert.equal(day.category,'待核对');
 assert.equal(day.punchDetails[1].status,'与钉钉结果待核对');
 missing='1';day=await sync();assert.equal(day.category,'缺卡');
 assert.equal(day.missingPunchPoints.length,1);
 f.db.close();
});
test('schedule display uses cached versioned DingTalk names without changing attendance inputs',async()=>{
 const requests=[];
 const dates=['2026-09-01','2026-09-02'];
 const at=(date,time)=>Date.parse(date+'T'+time+'+08:00');
 const f=fixture({client:{
  schedules:async(users,from)=>users.flatMap(userid=>[
   {userid,work_date:at(from,'00:00:00'),check_type:'OnDuty',is_rest:'N',plan_check_time:at(from,'19:40:00'),shift_id:13,shift_version:from===dates[0]?1:2},
   {userid,work_date:at(from,'00:00:00'),check_type:'OffDuty',is_rest:'N',plan_check_time:at(from===dates[0]?dates[1]:'2026-09-03','08:30:00'),shift_id:13,shift_version:from===dates[0]?1:2}
  ]),
  historicalShiftName:async(id,version)=>{requests.push([id,version]);return version==='1'?'旧名称':'新名称';}
 }});
 f.service.enqueue({from:dates[0],to:dates[1],user:admin});
 await drain(f.service);
 const snapshot=()=>f.service.snapshot(reader,{month:'2026-09'}).people[0].days;
 assert.deepEqual(requests,[['13','1'],['13','2']]);
 const days=snapshot();
 assert.deepEqual(days.slice(0,2).map(d=>d.scheduleDisplay.label),['旧名称','新名称']);
 assert.equal(days[0].scheduleDisplay.points[1].planned,at(dates[1],'08:30:00'));
 assert.equal(days[2].scheduleDisplay.label,'未同步');
 assert.ok(days.slice(0,2).every(d=>d.input.points.every(p=>!Object.hasOwn(p,'name'))));
 assert.equal(days[0].overtime.seconds,null);
 snapshot();
 assert.equal(requests.length,2);
 f.db.close();
});
test('schedule display distinguishes confirmed empty, rest, conflict, and multi-segment schedules',async()=>{
 const {scheduleDisplay,scheduleShiftKey}=await import('../attendance-schedule-display.mjs');
 const at=time=>Date.parse('2026-10-21T'+time+'+08:00');
 const input={covered:true,rest:false,scheduleRestFlags:[],points:[]};
 const names=new Map();
 const display=props=>scheduleDisplay({input:{...input,...props}},names);
 assert.equal(display({}).label,'未排班');
 assert.equal(display({covered:false}).label,'未同步');
 assert.equal(display({rest:true,scheduleRestFlags:['Y']}).label,'休息');
 assert.equal(display({scheduleRestFlags:['N']}).label,'排班待核对');
 const points=[['OnDuty','08:00:00'],['OffDuty','12:00:00'],['OnDuty','13:00:00'],['OffDuty','18:00:00']].map(([type,time])=>({type,planned:at(time),shiftId:'1',shiftVersion:'3'}));
 const result=display({points});
 assert.equal(result.label,'班次名称未取得');assert.equal(result.points.length,4);
 names.set(scheduleShiftKey(points[0]),'钉钉白班正式名称');
 assert.equal(display({points}).label,'钉钉白班正式名称');
 assert.equal(display({points,scheduleConflict:true,rest:true,scheduleRestFlags:['N','Y']}).label,'排班待核对');
});
test('status masks persisted Stream connection without modifying stored history or invoking synchronization',()=>{
 const f=fixture({config:{eventsEnabled:false}}),saved={enabled:true,connected:true,lastEventAt:'2026-10-28T11:15:51Z'};f.service.hybrid.setState('stream',saved);
 const before=f.db.prepare('select * from attendance_sync_state').all();
 for(const user of [admin,reader]){const value=f.service.status(user).hybrid.stream;assert.equal(value.enabled,false);assert.equal(value.connected,false);assert.equal(value.lastEventAt,saved.lastEventAt);}
 assert.deepEqual(f.db.prepare('select * from attendance_sync_state').all(),before);assert.equal(f.calls,0);f.db.close();
});
test('full sync persists unique people-days, repeat is idempotent and source change is audited',async()=>{
 const f=fixture();f.service.enqueue({from:'2026-09-01',to:'2026-09-02',user:admin});await drain(f.service);
 assert.equal(f.db.prepare('select count(*) as n from attendance_days').get().n,4);assert.equal(f.service.status(admin).runs[0].status,'completed');
 let s=f.service.snapshot(reader,{month:'2026-09'});assert.equal(s.people.length,1);assert.equal(s.people[0].counts['培训'],2);assert.equal(s.people[0].counts['未同步'],28);assert.equal(s.people[0].overtimeSeconds,null);
 const dv1=f.service.status(admin).dataVersion;
 f.service.enqueue({from:'2026-09-01',to:'2026-09-02',user:admin});await drain(f.service);assert.equal(f.db.prepare('select count(*) as n from attendance_changes').get().n,0);
 assert.equal(f.service.status(admin).dataVersion,dv1);
 f.setPurpose('派驻');f.service.enqueue({from:'2026-09-01',to:'2026-09-02',user:admin});await drain(f.service);
 assert.notEqual(f.service.status(admin).dataVersion,dv1);
 assert.equal(f.service.snapshot(reader,{month:'2026-09'}).dataVersion,f.service.hybrid.state('dataVersion'));
 assert.equal(f.db.prepare('select count(*) as n from attendance_days').get().n,4);assert.equal(f.db.prepare('select count(*) as n from attendance_changes').get().n,4);assert.equal(f.service.snapshot(reader,{month:'2026-09'}).people[0].counts['派驻'],2);
 assert.equal(f.service.changes(reader,{month:'2026-09'}).length,2);f.db.close();
});
test('worker resumes after service recreation, same approval read once per run',async()=>{
 let approvals=0;const f=fixture({client:{approval:async()=>{approvals++;return {status:'COMPLETED',result:'agree',formComponentValues:[{name:'出差事由',value:'培训'}]};}}});f.service.enqueue({from:'2026-09-01',to:'2026-09-02',user:admin});await f.service.tick();await f.service.tick();await f.service.tick();
 const second=createAttendanceService(f.deps);await drain(second);assert.equal(f.db.prepare("select count(*) as n from attendance_tasks where status='done'").get().n,4);assert.equal(approvals,1);f.db.close();
});
test('failed refresh keeps previous data, missing details mark partial instead of success',async()=>{
 const f=fixture();f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:admin});await drain(f.service);f.deps.client.day=async()=>{throw new DingTalkError('budget','BUDGET');};
 f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:admin});await drain(f.service);assert.equal(f.db.prepare('select count(*) as n from attendance_days').get().n,2);assert.ok(f.service.status(admin).runs.some(r=>r.status==='partial'));assert.ok(f.service.snapshot(reader,{month:'2026-09'}).people[0].days[0].stale);f.db.close();
 const g=fixture({client:{approval:async()=>{throw new DingTalkError('denied','403');}}});g.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:admin});await drain(g.service);assert.equal(g.service.status(admin).runs[0].status,'partial');assert.equal(g.service.snapshot(reader,{month:'2026-09'}).people[0].days[0].category,'待核对');g.db.close();
});
test('scopes protect list, guessed person ID, changes and manual sync, stats/export permissions separate',async()=>{
 const f=fixture();assert.equal(f.service.snapshot(reader,{month:'2026-09',personId:'p2'}).people.length,0);assert.throws(()=>f.service.snapshot(reader,{month:'2026-09'},'attendance.stats.read'),{status:403});assert.throws(()=>f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:reader}),{status:403});assert.throws(()=>f.service.capabilityStatuses(reader,'p2'),{status:404});
 const scoped={...reader,permissions:[...reader.permissions,'attendance.record.manage']};f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:scoped});await drain(f.service);assert.equal(f.db.prepare('select count(*) as n from attendance_tasks').get().n,1);f.db.close();
});
test('two worker instances cannot process same leased unit',async()=>{
 let release,entered;const wait=new Promise(r=>entered=r),gate=new Promise(r=>release=r);const f=fixture({client:{directory:async()=>{entered();await gate;return {departments:[],users:[{userId:'u1',employeeNo:'54000001',name:'人员一',departmentIds:[]}]};}}});
 f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:admin});const first=f.service.tick();await wait;await createAttendanceService(f.deps).tick();assert.equal(f.db.prepare('select count(*) as n from attendance_batches').get().n,0);release();await first;assert.equal(f.db.prepare('select count(*) as n from attendance_batches').get().n,1);f.db.close();
});
test('duplicate employee IDs do not silently merge users',async()=>{
 const f=fixture({client:{directory:async()=>({departments:[],users:[{userId:'u1',employeeNo:'54000001',name:'同名',departmentIds:[]},{userId:'u2',employeeNo:'54000001',name:'同名',departmentIds:[]}]})}});f.service.enqueue({from:'2026-09-01',to:'2026-09-01',user:admin});await drain(f.service);assert.equal(f.db.prepare('select count(*) as n from attendance_days').get().n,0);assert.equal(f.service.status(admin).identityIssues.length,2);assert.equal(f.service.status(admin).runs[0].status,'failed');f.db.close();
});
test('adjacent context crosses month boundaries without changing monthly totals, timestamps or access scope',()=>{
 const f=fixture();const insert=f.db.prepare('insert into attendance_days(person_id,work_date,input_json,result_json,source_hash,updated_at,run_id) values(?,?,?,?,?,?,?)');
 for(const [personId,date,updatedAt] of [['p1','2026-09-30','2026-10-01T00:00:00Z'],['p1','2026-10-01','2026-10-02T00:00:00Z'],['p2','2026-10-01','2026-10-04T00:00:00Z']])insert.run(personId,date,JSON.stringify({date,covered:true,rest:true,points:[],punches:[],approvals:[]}), '{}','hash',updatedAt,'test-run');
 const s=f.service.snapshot(reader,{month:'2026-09'}),p=s.people[0];assert.equal(p.days.length,30);assert.equal(p.counts['休息'],1);assert.equal(p.contextDays.length,6);assert.equal(p.contextDays.find(d=>d.date==='2026-10-01').category,'休息');assert.equal(p.contextDays.find(d=>d.date==='2026-10-02').category,'未同步');assert.equal(s.lastSyncedAt,'2026-10-01T00:00:00Z');assert.equal(s.people.length,1);assert.equal(s.people[0].personId,'p1');assert.equal(Object.values(p.counts).reduce((a,b)=>a+b,0),30);assert.equal(f.service.snapshot(reader,{month:'2026-09',personId:'p2'}).people.length,0);assert.equal(f.calls,0);f.db.close();
});
test('category export scope filters completed monthly counts with OR, preserves all days and authorization',()=>{
 const f=fixture();const insert=f.db.prepare('insert into attendance_days(person_id,work_date,input_json,result_json,source_hash,updated_at,run_id) values(?,?,?,?,?,?,?)');
 insert.run('p1','2026-09-01',JSON.stringify({date:'2026-09-01',covered:true,rest:true,points:[],punches:[],approvals:[]}), '{}','hash','2026-10-01T00:00:00Z','test');
 const base=f.service.snapshot(admin,{month:'2026-09'});
 const selected=f.service.snapshot(admin,{month:'2026-09',categories:['休息','不存在']},'attendance.export');assert.equal(selected.people.length,1);assert.deepEqual(selected.people[0],base.people[0]);assert.deepEqual(selected.categories,base.categories);assert.equal(selected.people[0].days.length,30);
 assert.equal(f.service.snapshot(admin,{month:'2026-09',categories:['休息','未同步']}).people.length,2);
 assert.equal(f.service.snapshot(admin,{month:'2026-09',categories:[]}).people.length,2);
 assert.equal(f.service.snapshot(admin,{month:'2026-09',categories:['不存在']}).people.length,0);
 assert.equal(f.service.snapshot(admin,{month:'2026-09',query:'人员二',categories:['休息']}).people.length,0);
 assert.equal(f.service.snapshot(reader,{month:'2026-09',categories:['未同步']}).people.length,1);
 assert.throws(()=>f.service.snapshot(reader,{month:'2026-09',categories:['未同步']},'attendance.export'),{status:403});assert.equal(f.calls,0);f.db.close();
});
test('enterprise leave catalog fixes unused columns across months without changing any person-day calculation',async()=>{
 const f=fixture({client:{leaveTypes:async()=>[{name:'公休假'},{name:'病假'},{name:'事假'}]}});
 const insert=f.db.prepare('insert into attendance_days(person_id,work_date,input_json,result_json,source_hash,updated_at,run_id) values(?,?,?,?,?,?,?)');
 insert.run('p1','2026-10-23',JSON.stringify({date:'2026-10-23',covered:true,points:[],punches:[],approvals:[{kind:'请假',subType:'历史假种',approved:true,revoked:false,start:1,end:2}]}),'{}','hash','2026-10-23T00:00:00Z','test');
 const before=f.service.snapshot(reader,{month:'2026-09'});assert.ok(before.categories.includes('历史假种'));assert.equal(before.leaveTypes.status,'not_loaded');
 const types=await f.service.refreshLeaveTypes(admin);assert.equal(types.status,'ready');assert.ok(types.names.includes('病假'));
 const after=f.service.snapshot(reader,{month:'2026-09'});assert.deepEqual(after.people,before.people);assert.ok(after.categories.includes('公休假'));assert.ok(after.categories.includes('病假'));assert.ok(after.categories.includes('事假'));assert.equal(after.people[0].counts['病假']||0,0);
 assert.ok(f.service.snapshot(reader,{month:'2026-10'}).categories.includes('病假'));assert.equal(f.service.snapshot(reader,{month:'2026-09',categories:['病假']}).people.length,0);
 const p2={...reader,personId:'p2'};assert.ok(!f.service.snapshot(p2,{month:'2026-09'}).leaveTypes.names.includes('历史假种'));
 const second=createAttendanceService(f.deps);assert.equal(second.snapshot(reader,{month:'2026-09'}).leaveTypes.status,'ready');assert.equal(f.calls,0);f.db.close();
});
test('catalog permission failure, invalid response and network failure retain last good catalog and read permissions remain separate',async()=>{
 const f=fixture({client:{leaveTypes:async()=>[{name:'病假'}]}});await assert.rejects(()=>f.service.refreshLeaveTypes(reader),{status:403});
 await f.service.refreshLeaveTypes(admin);const good=f.service.status(admin).leaveTypes;
 f.deps.client.leaveTypes=async()=>{throw new DingTalkError('private vendor content','60011');};const stale=await f.service.refreshLeaveTypes(admin);assert.equal(stale.status,'stale');assert.deepEqual(stale.names,good.names);assert.equal(stale.lastSyncedAt,good.lastSyncedAt);assert.match(stale.error,/qyapi_holiday_readonly/);assert.ok(!stale.error.includes('private'));
 f.deps.client.leaveTypes=async()=>({});assert.equal((await f.service.refreshLeaveTypes(admin)).status,'stale');assert.deepEqual(f.service.status(admin).leaveTypes.names,['病假']);f.db.close();
 const g=fixture({client:{leaveTypes:async()=>{throw new DingTalkError('denied','60011');}}});assert.equal((await g.service.refreshLeaveTypes(admin)).status,'unavailable');assert.equal(g.service.snapshot(reader,{month:'2026-09'}).leaveTypes.lastSyncedAt,null);g.db.close();
});
test('automatic catalog query is cached daily, disabled scheduling causes no query, and shared lease prevents concurrent manual refresh',async()=>{
 let calls=0,now=clock();const f=fixture({config:{enabled:true},client:{leaveTypes:async()=>{calls++;return [{name:'病假'}];}}});
 const service=createAttendanceService({...f.deps,clock:()=>now});await service.tick();await service.tick();assert.equal(calls,1);now+=86400000;await service.tick();assert.equal(calls,2);assert.equal(f.calls,0);f.db.close();
 const g=fixture({client:{leaveTypes:async()=>{calls++;return [];}}});await g.service.tick();assert.equal(calls,2);g.db.close();
 let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);const h=fixture({client:{leaveTypes:async()=>{entered();await gate;return [{name:'病假'}];}}});const pending=h.service.refreshLeaveTypes(admin);await started;await assert.rejects(()=>createAttendanceService(h.deps).refreshLeaveTypes(admin),{status:409});release();await pending;h.db.close();
});

test('shared page size remains admin-only and durable while historical manual order is ignored and preserved',()=>{
 const f=fixture();assert.equal(f.service.displaySettings(reader).pageSize,20);assert.equal(f.service.displaySettings(reader).canManage,false);
 assert.throws(()=>f.service.saveDisplaySettings(reader,{pageSize:50}),{status:403});
 for(const pageSize of [30,0,'50',null])assert.throws(()=>f.service.saveDisplaySettings(admin,{pageSize}),{status:400});
 const legacy={categoryOrder:['未同步','白班'],pageSize:20};f.db.prepare('insert into settings values(?,?,?)').run('attendanceDisplay',JSON.stringify(legacy),'old');
 const before=f.service.snapshot(admin,{month:'2026-09'});
 const saved=f.service.saveDisplaySettings(admin,{categoryOrder:'ignored legacy payload',pageSize:50});assert.equal(saved.categoryOrder[0],'白班');assert.ok(saved.updatedAt);
 assert.deepEqual(JSON.parse(f.db.prepare("select value from settings where key='attendanceDisplay'").get().value).categoryOrder,legacy.categoryOrder);
 const restarted=createAttendanceService(f.deps);assert.equal(restarted.displaySettings(reader).pageSize,50);
 const after=restarted.snapshot(admin,{month:'2026-09'});assert.deepEqual(after.people,before.people);assert.equal(f.calls,0);f.db.close();
});
test('new API leave types automatically appear before no-record/future, remain zero across months and keep classification unchanged',async()=>{
 const f=fixture({client:{leaveTypes:async()=>[{name:'新增护理假'},{name:'病假'}]}});const before=f.service.snapshot(admin,{month:'2026-09'});
 await f.service.refreshLeaveTypes(admin);
 for(const month of ['2026-09','2026-10']){const s=f.service.snapshot(admin,{month});assert.ok(s.categories.includes('新增护理假'));assert.ok(s.categories.indexOf('病假')<s.categories.indexOf('新增护理假'));if(s.categories.includes('未来日期'))assert.ok(s.categories.indexOf('新增护理假')<s.categories.indexOf('未来日期'));assert.ok(s.people.every(p=>!p.counts['新增护理假']));}
 assert.deepEqual(f.service.snapshot(admin,{month:'2026-09'}).people,before.people);assert.equal(f.calls,0);f.db.close();
});

test('excluded leave is not stored by catalog refresh and old persisted catalog cannot rediscover it',async()=>{const f=fixture({client:{leaveTypes:async()=>[{name:'新冠关爱假',code:'excluded'},{name:'婚假',code:'marriage'}]}});await f.service.refreshLeaveTypes(admin);assert.deepEqual(f.service.status(admin).leaveTypes.names,['婚假']);assert.ok(!f.db.prepare("select types_json from attendance_leave_catalog where id='enterprise'").get().types_json.includes('新冠关爱假'));f.db.prepare("update attendance_leave_catalog set types_json=? where id='enterprise'").run(JSON.stringify([{name:'新冠关爱假'},{name:'婚假'}]));assert.deepEqual(f.service.status(admin).leaveTypes.names,['婚假']);f.db.close();});

 test('global approval operations are hidden from scoped and non-managing viewers',()=>{
 const f=fixture({config:{approvalPlansEnabled:true}});f.service.approvalPlans.queue('outside-instance');
 for(const user of [reader,{...reader,all:true},{...reader,permissions:[...reader.permissions,'attendance.stats.read','attendance.record.manage']}]){
  assert.deepEqual(f.service.snapshot(user,{month:'2026-10'}).approvalPlanStatus,{enabled:true});assert.equal(f.service.status(user).approvalPlans,null);
 }
 assert.equal(Number(f.service.snapshot(admin,{month:'2026-10'}).approvalPlanStatus.queue.pending),1);f.db.close();
 });

test('lightweight summary preserves totals and scope without day payloads or DingTalk calls',()=>{
 const f=fixture(),insert=f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)');
 for(const person of ['p1','p2'])for(const date of ['2026-09-01','2026-09-02','2026-10-01'])insert.run(person,date,JSON.stringify({date,covered:true,rest:true,points:[],punches:[],approvals:[],vendorNote:'private detail '.repeat(1000)}),'{}','hash','2026-10-01T00:00:00Z','test');
 const full=f.service.snapshot(admin,{month:'2026-09'}),timings=[];
 const summary=f.service.snapshot(admin,{month:'2026-09'},'attendance.stats.read',{detailLevel:'summary',onTiming:(name,ms)=>timings.push([name,ms])});
 assert.equal(summary.detailLevel,'summary');assert.deepEqual(summary.categories,full.categories);assert.equal(summary.lastSyncedAt,full.lastSyncedAt);
 for(let i=0;i<full.people.length;i++){const p=summary.people[i],original=full.people[i];for(const key of ['counts','overtimeSeconds','computedDays','uncomputableDays'])assert.deepEqual(p[key],original[key]);assert.equal(p.dayCount,30);assert.equal(p.issueCount,0);assert.equal(p.days,undefined);assert.equal(p.contextDays,undefined);}
 assert.ok(JSON.stringify(summary).length<JSON.stringify(full).length/10);assert.deepEqual(timings.map(t=>t[0]),['attendance_read','attendance_classify','attendance_metadata']);assert.ok(timings.every(t=>t[1]>=0));
 assert.throws(()=>f.service.snapshot(reader,{month:'2026-09'},'attendance.read',{detailLevel:'summary'}),{status:403});
 const compact=f.service.snapshot(reader,{month:'2026-09'},'attendance.read',{detailLevel:'compact'});assert.equal(compact.people.length,1);assert.equal(compact.people[0].days.length,30);assert.equal(compact.people[0].contextDays.length,0);assert.ok(compact.people[0].days.every(d=>!('input'in d)));
 const detail=f.service.snapshot(reader,{month:'2026-09',personId:'p1'});assert.equal(detail.people.length,1);assert.equal(detail.people[0].contextDays.find(d=>d.date==='2026-10-01').category,'休息');assert.ok(detail.people[0].days[0].input.vendorNote);
 assert.equal(f.service.snapshot(reader,{month:'2026-09',personId:'p2'},'attendance.read',{detailLevel:'compact'}).people.length,0);assert.equal(f.calls,0);f.db.close();
});
test('summary issue counts match full view including dynamic date boundaries',()=>{
 const f=fixture();for(const date of ['2026-10-21','2026-10-22','2026-10-23'])f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)').run('p1',date,JSON.stringify({date,covered:true,points:[{type:'OnDuty',time:Date.parse(date+'T08:00:00+08:00')}],punches:[],approvals:[]}),'{}','hash','old','test');
 const full=f.service.snapshot(admin,{month:'2026-10'}),summary=f.service.snapshot(admin,{month:'2026-10'},'attendance.stats.read',{detailLevel:'summary'});
 for(const p of full.people){const expected=p.days.filter(d=>!['未同步','未来日期','尚未到下班时间'].includes(d.category)&&(d.category==='待核对'||d.category==='缺卡'||d.issues.length||d.syncError)).length;assert.equal(summary.people.find(v=>v.personId===p.personId).issueCount,expected);}
 assert.ok(summary.people[0].issueCount>0);assert.deepEqual(summary.people[0].counts,full.people[0].counts);f.db.close();
});
test('status limits task aggregates to displayed runs without broadening personnel scope',()=>{
 const f=fixture();for(let i=0;i<45;i++){const id='run'+i,at=String(i).padStart(3,'0');f.db.prepare('insert into attendance_runs(id,from_date,to_date,status,created_at,updated_at) values(?,?,?,?,?,?)').run(id,'2026-09-01','2026-09-01','completed',at,at);f.db.prepare('insert into attendance_tasks(id,run_id,batch_id,person_id,user_id,work_date,status,next_at) values(?,?,?,?,?,?,?,?)').run(id,id,'batch',i%2?'p1':'p2','u','2026-09-01','done',at);}
 const all=f.service.status(admin).runs,scoped=f.service.status(reader).runs;assert.equal(all.length,40);assert.ok(all.every(r=>r.counts.done===1));assert.ok(scoped.every(r=>Number(r.id.slice(3))%2===1&&r.counts.done===1));assert.ok(scoped.every(r=>Number(r.id.slice(3))>=5));assert.equal(f.calls,0);f.db.close();
});
test('snapshot reuses classified results across requests until data versions or request shape change',()=>{
 const f=fixture({config:{eventsEnabled:false}});
 for(const date of ['2026-09-01','2026-09-02'])f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)').run('p1',date,JSON.stringify({date,covered:true,points:[{type:'OnDuty',time:Date.parse(date+'T08:00:00+08:00')}],punches:[],approvals:[]}),'{}','hash','old','test');
 const strip=s=>{const {generatedAt,dataVersion,...rest}=s;return rest;};
 const run=(month,filters={})=>{const timings=[];const snapshot=f.service.snapshot(admin,{month,...filters},'attendance.read',{detailLevel:'summary',onTiming:name=>timings.push(name)});return {snapshot,timings};};
 const first=run('2026-09');
 assert.equal(first.timings.includes('attendance_cache_hit'),false);
 const second=run('2026-09');
 assert.equal(second.timings.includes('attendance_cache_hit'),true);
 assert.deepEqual(strip(second.snapshot),strip(first.snapshot));
 f.service.hybrid.setState('dataVersion','test-version-2');
 const third=run('2026-09');
 assert.equal(third.timings.includes('attendance_cache_hit'),false);
 assert.deepEqual(strip(third.snapshot),strip(first.snapshot));
 assert.equal(run('2026-10').timings.includes('attendance_cache_hit'),false);
 assert.equal(f.service.snapshot(admin,{month:'2026-09'},'attendance.read',{detailLevel:'compact'}).people[0].days.length,30);
 const filtered=run('2026-09',{categories:['培训']});
 assert.equal(filtered.timings.includes('attendance_cache_hit'),true);
 assert.equal(filtered.snapshot.people.length,0);
 const visible=run('2026-09',{categories:['未同步']});
 assert.equal(visible.timings.includes('attendance_cache_hit'),true);
 assert.equal(visible.snapshot.people.length,2);
 assert.equal(f.calls,0);f.db.close();
});
test('per-day classification cache invalidates when the day input hash changes and survives bucket rollover',async()=>{
 const f=fixture();
 f.service.enqueue({from:'2026-09-01',to:'2026-09-02',user:admin});await drain(f.service);
 const first=f.service.snapshot(admin,{month:'2026-09'});
 assert.equal(first.people[0].counts['培训'],2);
 // 同一输入二次请求（跨 5 分钟桶模拟：结果必须一致）
 const second=f.service.snapshot(admin,{month:'2026-09'});
 assert.deepEqual(JSON.stringify(second.people[0].days.map(d=>[d.date,d.category])),JSON.stringify(first.people[0].days.map(d=>[d.date,d.category])));
 // 直接改库中某天输入与哈希：缓存键含 source_hash，必须立即反映新数据
 f.db.prepare("update attendance_days set input_json=?,source_hash='changed-hash' where person_id='p1' and work_date='2026-09-01'").run(JSON.stringify({date:'2026-09-01',covered:true,points:[{type:'OnDuty',time:Date.parse('2026-09-01T08:00:00+08:00')}],punches:[],approvals:[]}));
 f.service.hybrid.setState('dataVersion','direct-db-change');
 const third=f.service.snapshot(admin,{month:'2026-09'});
 assert.equal(third.people[0].days.find(d=>d.date==='2026-09-01').input.points.length,1);
 f.db.close();
});

test('V1.4 self summary binds identity on server and unbound admin never falls back to one visible person',()=>{
 const f=fixture();assert.equal(f.service.selfSummary(admin).status,'identity_unbound');
 const result=f.service.selfSummary(reader);assert.equal(result.personId,'p1');assert.equal(result.status,'ready');assert.equal(result.availableCredits,null);assert.equal('people' in result,false);assert.equal(result.overtimeSeconds,null);
});

test('V1.4 home schedule uses trusted plan on a missing-punch day and exposes the all-exception count basis',()=>{
 const f=fixture(),date='2026-10-22',input={date,covered:true,points:[{type:'OnDuty',planned:Date.parse(date+'T08:30:00+08:00')},{type:'OffDuty',planned:Date.parse(date+'T19:40:00+08:00')}],punches:[],approvals:[]};
 f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)').run('p1',date,JSON.stringify(input),'{}','plan-only',new Date(clock()).toISOString(),'fixture');
 const value=f.service.selfSummary(reader);assert.equal(value.schedule,'白班');assert.equal(value.issueCount,1);assert.match(value.issueCountBasis,/全部原始异常/);assert.equal(f.service.snapshot(reader,{month:'2026-10',personId:'p1'}).people[0].days.find(d=>d.date===date).category,'缺卡');f.service.stop();f.db.close();
});
test('R13 personal seven-day range crosses December/January in both directions without a monthly cutoff',()=>{
 for(const date of ['2026-12-31','2027-01-01']){const f=fixture(),service=createAttendanceService({...f.deps,clock:()=>Date.parse(date+'T12:00:00+08:00')}),result=service.selfDetails(reader,'schedule');assert.equal(result.dates.length,7);assert.equal(result.days.length,7);assert.ok(result.dates.some(d=>d.startsWith('2026-12')));assert.ok(result.dates.some(d=>d.startsWith('2027-01')));service.stop();f.service.stop();f.db.close();}
});

test('historical morning rest reads prior month night schedule consistently in detail summary and export',async()=>{
 const {exportTables}=await import('../attendance-export.mjs');const f=fixture();
 const prev={date:'2026-08-31',covered:true,points:[{type:'OnDuty',planned:Date.parse('2026-08-31T19:40:00+08:00')},{type:'OffDuty',planned:Date.parse('2026-09-01T08:30:00+08:00')}],punches:[],approvals:[]};
 const rest={date:'2026-09-01',covered:true,rest:true,scheduleConflict:true,scheduleRestFlags:['N','Y'],points:[{type:'OnDuty',planned:Date.parse('2026-09-01T08:51:16+08:00'),shiftId:'',shiftVersion:''}],punches:[{type:'OnDuty',actual:Date.parse('2026-09-01T08:51:16+08:00'),source:'USER'}],approvals:[]};
 for(const day of [prev,rest])f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)').run('p1',day.date,JSON.stringify(day),JSON.stringify({category:'待核对'}),'unchanged','2026-09-02T00:00:00Z','fixture');
 const stored=f.db.prepare('select * from attendance_days').all();
 const full=f.service.snapshot(reader,{month:'2026-09',personId:'p1'}),compact=f.service.snapshot(reader,{month:'2026-09',personId:'p1'},'attendance.read',{detailLevel:'compact'}),summary=f.service.snapshot(admin,{month:'2026-09'},'attendance.stats.read',{detailLevel:'summary'});
 for(const result of [full,compact]){
  const day=result.people[0].days[0];
  assert.equal(day.category,'休息');
  assert.equal(day.scheduledShift,'休息');
  assert.ok(day.punchDetails.some(p=>!p.planned&&p.actual===rest.punches[0].actual));
 }
 assert.equal(summary.people.find(p=>p.personId==='p1').counts['休息'],1);
 const matrix=exportTables(full).find(([name])=>name==='逐日明细（横版）')[1];assert.equal(matrix[1][3],'休息');assert.equal(f.calls,0);assert.deepEqual(f.db.prepare('select * from attendance_days').all(),stored);f.service.stop();f.db.close();
});

test('scheduled shift in full and compact details and exports is independent of attendance results',async()=>{
 const {exportTables,exportHtml}=await import('../attendance-export.mjs');
 const {classifyDay}=await import('../attendance-rules.mjs');
 const {capAttendanceDay}=await import('../attendance-accumulation.mjs');
 const f=fixture();
 const plan=(date,end,changes={})=>{
  const points=[{type:'OnDuty',planned:Date.parse(date+'T08:30:00+08:00')},{type:'OffDuty',planned:Date.parse(end+'+08:00')}];
  return {date,covered:true,points,punches:points.map(p=>({...p,actual:p.planned,source:'USER'})),approvals:[],...changes};
 };
 const inputs=[
  plan('2026-10-15','2026-10-15T19:40:00'),
  plan('2026-10-16','2026-10-17T08:30:00'),
  plan('2026-10-17','2026-10-18T08:15:00',{punches:[]}),
  plan('2026-10-18','2026-10-18T19:40:00',{rest:true,scheduleConflict:true}),
  {date:'2026-10-19',covered:true,rest:true,points:[],punches:[],approvals:[]},
  plan('2026-10-20','2026-10-20T19:40:00',{points:[{type:'OnDuty',planned:Date.parse('2026-10-20T08:30:00+08:00')}],punches:[]}),
  plan('2026-10-22','2026-10-22T23:30:00',{punches:[]}),
 ];
 const readAt=new Date(clock()).toISOString();
 for(const input of inputs)f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)')
  .run('p1',input.date,JSON.stringify(input),'{}',input.date,readAt,'fixture');
 const filters={month:'2026-10',personId:'p1'};
 const full=f.service.snapshot(reader,filters),compact=f.service.snapshot(reader,filters,'attendance.read',{detailLevel:'compact'});
 const expected=['白班','24小时班','夜班',null,'休息',null,'白班'];
 for(const snapshot of [full,compact]){
  const days=inputs.map(({date})=>snapshot.people[0].days.find(d=>d.date===date));
  assert.deepEqual(days.map(d=>d.scheduledShift),expected);
  for(const [index,day] of days.entries()){
   const classified=capAttendanceDay(classifyDay(inputs[index],clock(),readAt),null);
   assert.deepEqual([day.category,day.shift,day.overtime],[classified.category,classified.shift,classified.overtime]);
  }
  assert.equal(days[2].category,'缺卡');
  assert.equal(days[6].category,'尚未到下班时间');
  assert.equal(snapshot.people[0].days[0].scheduledShift,null);
 }
 const tables=exportTables(full),detail=tables.find(([name])=>name==='逐日明细')[1];
 for(const [index,input] of inputs.entries()){
  const row=detail.find(r=>r[4]===input.date);
  assert.equal(row[detail[0].indexOf('班次')],expected[index]??'—');
 }
 const night=tables.find(([name])=>name==='夜班值班统计表')[1];
 assert.equal(night[1].at(-2),25);
 assert.match(exportHtml(full),/"scheduledShift":"夜班"/);
 assert.equal(f.calls,0);
 f.service.stop();f.db.close();
});
test('single cap invalidates cached monthly and self snapshots, preserves facts and matches exports',async()=>{
 const {exportTables,exportHtml}=await import('../attendance-export.mjs');const f=fixture();
 const date='2026-10-20',planned=Date.parse(date+'T19:40:00+08:00'),actual=Date.parse(date+'T22:00:00+08:00');
 const source={date,covered:true,points:[{type:'OffDuty',planId:'off',planned}],punches:[{type:'OffDuty',planId:'off',planned,actual,source:'USER',recordId:'p'}],approvals:[]};
 f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)').run('p1',date,JSON.stringify(source),'{}','immutable','2026-10-21T00:00:00Z','test');
 const before=f.db.prepare('select * from attendance_days').all();assert.equal(f.service.snapshot(reader,{month:'2026-10'}).people[0].overtimeSeconds,8400);
 f.db.prepare('insert into attendance_monthly_exchange_rules values(?,?,?,?,?,?,?,?)').run('cap','2026-10',7200,1,4,'admin','2026-10-22',7200);
 const snapshot=f.service.snapshot(reader,{month:'2026-10'}),day=snapshot.people[0].days.find(d=>d.date===date);
 assert.equal(snapshot.people[0].overtimeSeconds,7200);assert.equal(day.overtime.rawSeconds,8400);assert.equal(day.overtime.excessSeconds,1200);
 assert.equal(f.service.selfSummary(reader).overtimeSeconds,7200);
 const tables=exportTables(snapshot),rows=tables.find(t=>t[0]==='加班明细')[1],row=rows.find(r=>r[2]===date);
 assert.equal(row[5],7200);assert.equal(row[rows[0].indexOf('原始差额秒')],8400);assert.equal(row[rows[0].indexOf('超出未计入秒')],1200);
 assert.equal(tables.length,11);const html=exportHtml(snapshot);assert.match(html,/accumulationExplanation/);assert.match(html,/"rawSeconds":8400/);
 assert.deepEqual(f.db.prepare('select * from attendance_days').all(),before);assert.equal(f.calls,0);f.db.close();
});

test('morning business travel excuses an overnight down-punch across a month boundary and refreshes when revoked',()=>{
 const f=fixture();
 const date='2026-09-30',next='2026-10-01';
 const on=Date.parse(date+'T19:40:00+08:00'),off=Date.parse(next+'T08:30:00+08:00');
 const input={date,covered:true,points:[{type:'OnDuty',planned:on,planId:'on'},{type:'OffDuty',planned:off,planId:'off'}],punches:[{type:'OnDuty',planned:on,planId:'on',actual:on,source:'USER',timeResult:'Normal'}],approvals:[]};
 const approval={id:'trip-next-day',kind:'出差',approved:true,detailStatus:'ok',reason:'培训',start:Date.parse(next+'T02:05:00+08:00'),end:Date.parse(next+'T16:00:00+08:00')};
 const following={date:next,covered:true,rest:true,points:[],punches:[],approvals:[approval]};
 const save=f.db.prepare('insert into attendance_days values(?,?,?,?,?,?,?)');
 save.run('p1',date,JSON.stringify(input),'{}','night','2026-10-02T00:00:00Z','fixture');
 save.run('p1',next,JSON.stringify(following),'{}','trip','2026-10-02T00:00:00Z','fixture');
 const filters={personId:'p1',month:'2026-09'};
 const day=()=>f.service.snapshot(reader,filters).people[0].days.at(-1);
 assert.equal(day().category,'夜班');
 assert.equal(day().punchDetails[1].status,'审批免打卡');
 assert.match(day().punchDetails[1].reason,/02:05:00.*16:00:00/);
 assert.equal(day().punchDetails[1].actual,null);
 assert.equal(day().overtime.seconds,null);
 assert.deepEqual(day().missingPunchPoints,[]);
 assert.ok(!f.service.selfDetails(reader,'issues','2026-09').days.some(d=>d.date===date));
 assert.equal(f.service.snapshot(reader,{...filters,month:'2026-10'}).people[0].days[0].category,'培训');
 const update=(change,hash)=>{
  f.db.prepare('update attendance_days set input_json=?,source_hash=? where person_id=? and work_date=?')
   .run(JSON.stringify({...following,approvals:[{...approval,...change}]}),hash,'p1',next);
  f.service.hybrid.setState('dataVersion',hash);
 };
 update({start:Date.parse(next+'T09:00:00+08:00')},'morning-trip');
 const morning=day();
 assert.equal(morning.category,'夜班');
 assert.equal(morning.punchDetails[1].status,'审批免打卡');
 assert.match(morning.punchDetails[1].reason,/次日上午有已批准出差.*09:00:00/);
 assert.deepEqual(morning.missingPunchPoints,[]);
 update({start:Date.parse(next+'T12:00:00+08:00')},'noon-trip');
 assert.equal(day().category,'缺卡');
 update({revoked:true},'revoked-trip');
 assert.equal(day().category,'缺卡');
 assert.ok(f.service.selfDetails(reader,'issues','2026-09').days.some(d=>d.date===date));
 f.service.stop();f.db.close();
});
