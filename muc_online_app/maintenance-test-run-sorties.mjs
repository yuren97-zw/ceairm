const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function jobDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw fail('请选择有效的试车实际作业日期');
 return value;
}
export function normalizeTestRunInput(raw,category,people,{previous,workDate,required=false}={}){
 const hasIds=Object.hasOwn(raw,'testRunPersonIds'),hasDate=Object.hasOwn(raw,'testRunWorkDate');
 if(category!=='试车'){
  if((hasIds&&(!Array.isArray(raw.testRunPersonIds)||raw.testRunPersonIds.length))||(hasDate&&raw.testRunWorkDate))throw fail('只有试车类别可以登记试车架次');
  return null;
 }
 const values=hasIds?raw.testRunPersonIds:previous?.people?.map(row=>row.personId)||[];
 if(!Array.isArray(values)||values.length>2||values.some(id=>typeof id!=='string'||!id||id!==id.trim())||new Set(values).size!==values.length)throw fail('请选择1至2名不重复的实际试车人员');
 if(!values.length){if(required)throw fail('试车正式报工须选择1至2名实际试车人员');return null;}
 const previousPeople=new Map((previous?.people||[]).map(row=>[row.personId,row]));
 const date=jobDate(hasDate?raw.testRunWorkDate:previous?.workDate||workDate);
 return {workDate:date,people:[...values].sort().map(id=>{
  const row=previousPeople.get(id)||people.get(id);if(!row)throw fail('试车人员不存在或不在当前可选范围');
  return {personId:id,name:row.name||'',team:row.team||'',halfUnits:values.length===1?2:1};
 })};
}
export function createTestRunSorties({db,clock}){
 const get=id=>{
  const r=db.prepare('select * from maintenance_test_run_sorties where subtask_id=?').get(id);if(!r)return null;
  return {subtaskId:r.subtask_id,flightId:r.flight_id,workDate:r.work_date,status:r.status,revision:Number(r.revision),people:db.prepare('select * from maintenance_test_run_sortie_people where subtask_id=? order by person_id').all(id).map(p=>({personId:p.person_id,name:p.user_name,team:p.team,halfUnits:Number(p.half_units)}))};
 };
 const write=(id,flightId,data,status,actor,reason,{expectedRevision,requestId,request}={})=>{
  const before=get(id);
  if(requestId){
   const replay=db.prepare('select after_json,reason from maintenance_test_run_sortie_revisions where subtask_id=? and request_id=?').get(id,requestId);
   if(replay){
    const recovered=JSON.parse(replay.after_json);
    if(replay.reason!==reason||recovered.status!==status||JSON.stringify(recovered.people)!==JSON.stringify(data.people)||recovered.workDate!==data.workDate)throw fail('相同试车更正请求标识不可用于不同内容',409);
    return recovered;
   }
  }
  if(expectedRevision!==undefined&&expectedRevision!==before?.revision)throw fail('试车架次版本已变化，请刷新后重试',409);
  if(before&&(before.flightId!==flightId||before.status==='VOID'&&status!=='VOID'))throw fail('原试车架次已锁定或已冲销',409);
  if(before&&before.status===status&&before.workDate===data.workDate&&JSON.stringify(before.people)===JSON.stringify(data.people))return before;
  const revision=(before?.revision||0)+1,stamp=clock();
  if(before){
   const result=db.prepare('update maintenance_test_run_sorties set work_date=?,status=?,revision=?,updated_at=? where subtask_id=? and revision=?').run(data.workDate,status,revision,stamp,id,before.revision);
   if(Number(result.changes)!==1)throw fail('试车架次版本已变化，请刷新后重试',409);
  }else db.prepare('insert into maintenance_test_run_sorties(subtask_id,flight_id,work_date,status,revision,updated_at) values(?,?,?,?,?,?)').run(id,flightId,data.workDate,status,revision,stamp);
  db.prepare('delete from maintenance_test_run_sortie_people where subtask_id=?').run(id);
  const put=db.prepare('insert into maintenance_test_run_sortie_people(subtask_id,person_id,user_name,team,half_units) values(?,?,?,?,?)');
  for(const row of data.people)put.run(id,row.personId,row.name,row.team,row.halfUnits);
  const after={subtaskId:id,flightId,workDate:data.workDate,status,revision,people:data.people};
  db.prepare('insert into maintenance_test_run_sortie_revisions(subtask_id,revision,actor_id,reason,request_id,before_json,after_json,created_at) values(?,?,?,?,?,?,?,?)').run(id,revision,String(actor||''),reason,requestId||null,before?JSON.stringify(before):null,JSON.stringify(request?{...after,request}:after),stamp);
  return after;
 };
 const stage=(id,flightId,data,actor)=>{
  const previous=get(id);
  if(previous?.status==='CONFIRMED'){
   if(!data||data.workDate!==previous.workDate||JSON.stringify(data.people)!==JSON.stringify(previous.people))throw fail('已确认试车只能通过独立架次更正修改',409);
   return previous;
  }
  if(!data)return previous?.status==='PENDING'?write(id,flightId,previous,'VOID',actor,'未确认试车撤销'):previous;
  return write(id,flightId,data,'PENDING',actor,'保存试车来源');
 };
 const settle=(id,actor,{eligible,stillTestRun=true,reason}={})=>{
  const previous=get(id);
  if(previous?.status!=='PENDING')return previous;
  if(!stillTestRun)return write(id,previous.flightId,previous,'VOID',actor,reason||'非例行终审调整为非试车类别');
  if(!eligible)return previous;
  return write(id,previous.flightId,previous,'CONFIRMED',actor,'原非例行工作正式确认');
 };
 const correct=(id,raw,people,actor)=>{
  const old=get(id);if(!old||old.status==='PENDING')throw fail('没有可更正的已确认试车架次',409);
  const reason=typeof raw.reason==='string'?raw.reason.trim():'';
  const requestId=typeof raw.requestId==='string'?raw.requestId:'';
  if(!reason||reason.length>1000||!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)||!Number.isSafeInteger(raw.revision)||!['VOID','REPLACE'].includes(raw.action))throw fail('试车更正须提供版本、原因及有效请求标识');
  if(raw.action==='REPLACE'&&(!Array.isArray(raw.testRunPersonIds)||!raw.testRunWorkDate))throw fail('更正试车架次须明确选择实际日期和试车人员');
  const request={actorId:String(actor),action:raw.action,revision:raw.revision,reason,
   ...(raw.action==='REPLACE'?{personIds:[...raw.testRunPersonIds].sort(),workDate:raw.testRunWorkDate}:{})};
  const replay=db.prepare('select after_json,reason,actor_id from maintenance_test_run_sortie_revisions where subtask_id=? and request_id=?').get(id,requestId);
  if(replay){
   const {request:original,...result}=JSON.parse(replay.after_json);
   const oldRequestMatches=replay.actor_id===String(actor)&&replay.reason===reason&&result.revision===raw.revision+1&&
     (raw.action==='VOID'?result.status==='VOID':result.status==='CONFIRMED'&&result.workDate===raw.testRunWorkDate&&JSON.stringify(result.people.map(p=>p.personId))===JSON.stringify(request.personIds));
   if(original?JSON.stringify(original)!==JSON.stringify(request):!oldRequestMatches)throw fail('相同试车更正请求标识不可用于不同内容',409);
   return result;
  }
  if(old.status!=='CONFIRMED')throw fail('该试车记录已冲销',409);
  const data=raw.action==='VOID'?old:normalizeTestRunInput(raw,'试车',people,{previous:old,required:true});
  return write(id,old.flightId,data,raw.action==='VOID'?'VOID':'CONFIRMED',actor,reason,{expectedRevision:raw.revision,requestId,request});
 };
 const rows=(from,to)=>db.prepare(`select e.subtask_id as subtask_id,e.flight_id,e.work_date,e.status,e.revision,p.person_id,p.user_name,p.team,p.half_units,s.title,f.aircraft_no
   from maintenance_test_run_sorties e join maintenance_test_run_sortie_people p on p.subtask_id=e.subtask_id
   left join maintenance_subtasks s on s.id=e.subtask_id left join maintenance_flights f on f.id=e.flight_id
   where e.work_date>=? and e.work_date<=? and e.status in ('CONFIRMED','PENDING') order by e.work_date desc,e.subtask_id,p.person_id`).all(jobDate(from),jobDate(to));
 return {get,stage,settle,correct,rows,history:id=>db.prepare('select * from maintenance_test_run_sortie_revisions where subtask_id=? order by revision').all(id)};
}
