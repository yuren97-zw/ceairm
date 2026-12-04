import {NONROUTINE_CATEGORY_STRATEGIES} from './maintenance-standards.mjs';

export const NONROUTINE_SELECTION_SCHEMA=`create table if not exists maintenance_nonroutine_selections (
  id text primary key,
  flight_id text not null,
  account_id text not null,
  entry_point text not null check(entry_point in ('dispatch','execute')),
  definition_json text not null,
  standard_snapshot_json text,
  subtask_id text unique,
  discarded_at text,
  created_at text not null
);
create index if not exists maintenance_nonroutine_selection_flight
  on maintenance_nonroutine_selections(flight_id);`;

const fail=(message,status=409)=>Object.assign(new Error(message),{status});

function definitionFrom(input) {
  const definition={
    category:String(input.category??'').trim(),chapter:String(input.chapter??'').trim(),
    title:String(input.title??'').trim(),workScope:String(input.workScope??'').trim(),
    requestedHours:Number(input.requestedHours)
  };
  const {category,chapter,title,workScope,requestedHours}=definition;
  if(!Object.hasOwn(NONROUTINE_CATEGORY_STRATEGIES,category)||!chapter||chapter.length>200||
    !title||title.length>500||!workScope||workScope.length>4000||!Number.isFinite(requestedHours)||
    requestedHours<=0||requestedHours>10000||Math.abs(requestedHours*10-Math.round(requestedHours*10))>1e-8){
    throw fail('请填写有效类别、章节、标题、工作范围及以0.1小时为单位的申请工时',400);
  }
  return definition;
}

function hasExactCandidates(result,definition){
  const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  return result.status==='NEEDS_SELECTION'&&result.candidates.some(candidate=>
    ['category','chapter','title','workScope'].every(field=>normalize(candidate[field])===normalize(definition[field])));
}

export function lockedNonroutineFields(definition) {
  return {category:definition.category,chapter:definition.chapter,title:definition.title,
    reportExplanation:definition.workScope,standardHours:definition.requestedHours};
}

export function assertNonroutineFields(raw,fields) {
  for(const [key,value] of Object.entries(fields)){
    if(Object.hasOwn(raw,key)&&String(raw[key]??'')!==String(value??''))throw fail('非例行项目定义已锁定，请核对项目来源');
  }
}

export function createNonroutineSelections({db,match,clock}) {
  function register(flight,actor,input) {
    const id=String(input.selectionId??'');
    if(!/^sel-[a-f0-9]{36}$/.test(id))throw fail('无效的项目选择标识',400);
    const previous=db.prepare('select * from maintenance_nonroutine_selections where id=?').get(id);
    if(previous&&(previous.discarded_at||previous.flight_id!==flight.id||previous.account_id!==actor.id||previous.entry_point!==input.entryPoint)){
      throw fail('项目选择不可用');
    }
    let standard=null;
    let definition;
    if(input.standardId){
      if(!Number.isSafeInteger(input.standardVersion)||input.standardVersion<1)throw fail('必须选择明确版本的标准',400);
      const result=match({standardId:input.standardId,standardVersion:input.standardVersion},flight.aircraft_type);
      if(result.status!=='MATCHED')throw fail('所选标准已失效或不适用当前机型');
      standard=result.standard;
      definition={category:standard.category,chapter:standard.chapter,title:standard.title,
        workScope:standard.workScope,requestedHours:standard.standardHours};
    }else{
      definition=definitionFrom(input);
      const result=match(definition,flight.aircraft_type);
      if(result.status==='MATCHED'||hasExactCandidates(result,definition))throw fail('数据库已有适用的工作标准，请返回选择该标准');
      if(result.status==='BLOCKED')throw fail('无法核对标准适用性，请核对当前维修机会机型');
    }
    const facts=JSON.stringify(definition);
    if(previous){
      const old=JSON.parse(previous.standard_snapshot_json||'null');
      if(previous.definition_json!==facts||old?.id!==standard?.id||old?.version!==standard?.version){
        throw fail('原选择标识已用于其他项目，请重新选择');
      }
    }else{
      db.prepare('insert into maintenance_nonroutine_selections(id,flight_id,account_id,entry_point,definition_json,standard_snapshot_json,created_at) values(?,?,?,?,?,?,?)')
        .run(id,flight.id,actor.id,input.entryPoint,facts,standard?JSON.stringify(standard):null,clock());
    }
    return {selectionId:id,...definition,standard};
  }

  function read(flightId,raw,user,{dispatch=false,shared=false}={}){
    const row=raw.id&&!dispatch
      ?db.prepare('select * from maintenance_nonroutine_selections where subtask_id=? and flight_id=?').get(String(raw.id),flightId)
      :raw.selectionId?db.prepare('select * from maintenance_nonroutine_selections where id=? and flight_id=?').get(String(raw.selectionId),flightId):null;
    if(!row){
      if(raw.selectionId)throw fail('所选项目不属于当前维修机会');
      return null;
    }
    if(row.discarded_at)throw fail('项目来源已经删除');
    if(raw.selectionId&&raw.selectionId!==row.id)throw fail('项目来源已锁定');
    if(dispatch){
      if(row.entry_point!=='dispatch'||row.account_id!==user.id)throw fail('项目来源不可用');
    }else if(!raw.id&&(row.entry_point!=='execute'||row.subtask_id||(!shared&&row.account_id!==user.id)||raw.clientId!==row.id)){
      throw fail('项目来源不可用或已使用');
    }
    const definition=JSON.parse(row.definition_json);
    const locked=lockedNonroutineFields(definition);
    assertNonroutineFields(raw,locked);
    return {row,definition,locked,standard:JSON.parse(row.standard_snapshot_json||'null')};
  }

  function verify(selection,flight,{adoptExact=false}={}){
    const standard=selection.standard;
    const result=match(standard?{standardId:standard.id,standardVersion:standard.version}:selection.definition,flight.aircraft_type);
    if((standard&&result.status!=='MATCHED')||result.status==='BLOCKED'||hasExactCandidates(result,selection.definition)||(!standard&&result.status==='MATCHED'&&!adoptExact)){
      throw fail('适用标准已变化，请重新核对项目来源');
    }
    return standard||adoptExact&&result.status==='MATCHED'?result.standard:null;
  }

  function bind(id,subtaskId){
    const result=db.prepare('update maintenance_nonroutine_selections set subtask_id=? where id=? and discarded_at is null and (subtask_id is null or subtask_id=?)').run(subtaskId,id,subtaskId);
    if(!result.changes)throw fail('该项目来源已用于其他工作');
  }
  return {register,read,verify,bind};
}
