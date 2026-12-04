import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createMissingRecords,missingRecordScope} from '../attendance-missing-records.mjs';
import {missingRecordFilters} from '../public/attendance-presentation.mjs';
import {classifyDay} from '../attendance-rules.mjs';

const date='2026-11-09';
const at=time=>Date.parse(date+'T'+time+':00+08:00');
const planned=at('19:40'), readAt=at('21:00');
const account=(id,personId,role,permissions=['attendance.read'])=>({id,personId,rbacRoles:[{code:role}],permissions});
const leader=account('leader','l','team_leader',['attendance.read','attendance.offset.approve']);
const manager=account('manager','m','manager');
const worker=account('worker','a','worker',['attendance.read','attendance.offset.approve']);

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`create table personnel(id text primary key,name text,employee_no text,department_id text,administrative_team_id text,data_status text);
  create table users(id text primary key,name text);
  insert into users values ('leader','组长'),('other','其他审批人'),('worker','员工甲');
  insert into personnel values ('a','员工甲','001','d1','t1','active'),('b','员工乙','002','d1','t2','active'),
   ('c','员工丙','003','d2','t3','active'),('l','组长','004','d1','t1','active'),('m','管理者','005','d1','t2','active');`);
 for(const file of ['032_attendance_offsets.sql','037_attendance_offset_routes.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const source=new Map();
 for(const id of ['a','b','c']) {
  const input={date,covered:true,points:[{type:'OnDuty',planned:at('08:30')},{type:'OffDuty',planned:planned}],punches:[],approvals:[]};
  source.set(id,{...classifyDay(input,readAt,readAt),input,sourceQueriedAt:readAt,updatedAt:new Date(readAt).toISOString()});
  db.prepare('insert into attendance_offset_events values(?,?,?,?,?,?,?,?,?,?)').run(id,id,date,'day_off_missing',String(planned),'{}','evidence',1,1,new Date(readAt).toISOString());
 }
 function attempt(person,request,assignee,status,stamp,active=false){
  db.prepare('insert into attendance_offset_requests values(?,?,?,?,?,?,?,?,?,?)').run(request,person,'2026-11',assignee,'{}','说明 '+request,status,1,stamp,stamp);
  db.prepare('insert into attendance_offset_items values(?,?,?,?,?,?,?,?,?,?)').run('i'+request,request,person,'evidence',1,status,status==='approved'?1:0,'意见 '+request,status==='pending'?null:assignee,status==='pending'?null:stamp);
  if(active)db.prepare('insert into attendance_offset_claims values (?,?)').run(person,'i'+request);
 }
 const create=(attendanceScope={sql:'1=1',params:[]})=>createMissingRecords({
  db,clock:()=>readAt,activeMonth:()=> '2026-11',writesEnabled:true,hasPermission:(user,permission)=>user.permissions.includes(permission),
  scopeFor:user=>missingRecordScope(user,attendanceScope),
  readSource:(_user,_month,scope)=>db.prepare(`select p.* from personnel p where ${scope.sql}`).all(...scope.params).map(p=>({
   personId:p.id,name:p.name,employeeNo:p.employee_no,department:p.department_id,team:p.administrative_team_id,days:source.has(p.id)?[source.get(p.id)]:[]
  }))
 });
 return {db,source,attempt,create};
}

test('missing record scopes restrict ordinary users, teams, departments and assignees to authorized points and attempts',t=>{
 const {attempt,create,db}=fixture(t),reader=create();
 attempt('b','past','leader','rejected','2026-11-09T12:01:00Z');
 attempt('b','new','other','pending','2026-11-09T12:03:00Z',true);
 attempt('c','assigned','leader','pending','2026-11-09T12:02:00Z',true);
 const group=reader.list(leader,'2026-11');
 assert.deepEqual(group.map(({personId,type,status})=>[personId,type,status]),[
  ['c','OffDuty','pending'],['a','OnDuty','unrequested'],['a','OffDuty','unrequested'],['b','OffDuty','rejected']
 ]);
 assert.deepEqual(new Set(reader.list(manager,'2026-11').map(row=>row.personId)),new Set(['a','b']));
 assert.deepEqual(new Set(reader.list(worker,'2026-11').map(row=>row.personId)),new Set(['a']));
 assert.deepEqual(reader.history(leader,{personId:'b',date,planned}).map(row=>[row.id,row.note,row.reason]),[['past','说明 past','意见 past']]);
 assert.deepEqual(reader.history(manager,{personId:'b',date,planned}).map(row=>row.id),['new','past']);
 assert.throws(()=>reader.history(worker,{personId:'b',date,planned}),{status:404});
 assert.throws(()=>reader.list(account('denied','a','worker',[]),'2026-11'),{status:403});
 assert.deepEqual(new Set(create({sql:'p.id=?',params:['b']}).list(manager,'2026-11').map(row=>row.personId)),new Set(['b']));
 db.prepare("update attendance_offset_items set decision='approved',effective=1 where id='inew'").run();
 const effective=reader.list(leader,'2026-11').find(row=>row.personId==='b');
 assert.equal(effective.status,'offset');
 assert.equal(effective.approver,null);
 assert.deepEqual(reader.history(leader,{personId:'b',date,planned}).map(row=>row.id),['past']);
});

test('corrections stay visible, confirmed current points drive counts, and stale data is not marked corrected',t=>{
 const {attempt,create,source}=fixture(t),reader=create();
 attempt('a','allowed','leader','approved','2026-11-09T12:05:00Z',true);
 const initial=reader.list(worker,'2026-11');
 assert.equal(missingRecordFilters(initial,{count:'original'}).length,2);
 assert.equal(missingRecordFilters(initial,{count:'offset'}).length,1);
 assert.equal(missingRecordFilters(initial,{count:'remaining'}).length,1);
 const raw=source.get('a').input;
 const input={...raw,punches:[{...raw.points[1],actual:planned+5*60000,source:'USER',timeResult:'Normal'}]};
 const updated={...source.get('a'),...classifyDay(input,readAt,readAt),input};
 source.set('a',{...updated,stale:true});
 assert.equal(reader.list(worker,'2026-11').find(row=>row.type==='OffDuty').status,'unverified');
 source.set('a',updated);
 const corrected=reader.list(worker,'2026-11');
 assert.equal(corrected.length,2);
 const correctedPoint=corrected.find(row=>row.type==='OffDuty');
 assert.equal(correctedPoint.status,'corrected');
 assert.equal(correctedPoint.actual,planned+5*60000);
 assert.equal(missingRecordFilters(corrected,{count:'offset'}).length,0);
 assert.equal(missingRecordFilters(corrected,{count:'original'}).length,1);
 assert.equal(reader.history(worker,{personId:'a',date,planned})[0].status,'approved');
});
