import {normalizeNonroutineCategory,assertActiveNonroutineCategory,singleRoleFields,normalizeSingleRole} from './public/maintenance-allocation-categories.mjs';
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

function definitionFrom(input,previousCategory) {
  const reportedHours=input.requestedHours;
  if(!Object.hasOwn(input,'requestedHours'))throw fail('请填写建议工时',400);
  if(!['number','string'].includes(typeof reportedHours))throw fail('提报工时须大于0，以0.1小时为单位',400);
  const requestedHours=Number(reportedHours);
  if(!Number.isFinite(requestedHours)||requestedHours<=0||requestedHours>10000||Math.abs(requestedHours*10-Math.round(requestedHours*10))>1e-8){
      throw fail('提报工时须大于0且不超过10000，以0.1小时为单位',400);
  }
  const definition={
    category:normalizeNonroutineCategory(input.category),chapter:String(input.chapter??'').trim(),
    title:String(input.title??'').trim(),workScope:String(input.workScope??'').trim(),
    requestedHours,ruleBasedHours:false
  };
  const {category,chapter,title,workScope}=definition;
  if(Object.hasOwn(input,'standardHours'))throw fail('未收录工作不能直接填写标准工时',400);
  if(!Object.hasOwn(NONROUTINE_CATEGORY_STRATEGIES,category)||!chapter||chapter.length>200||
    !title||title.length>500||!workScope||workScope.length>4000){
    throw fail('请填写有效类别、章节、标题、工作描述',400);
  }
  assertActiveNonroutineCategory(category,{previousCategory});
  try{Object.assign(definition,singleRoleFields(category,input.allocationRole));}catch(e){throw fail(e.message,400);}
  if (!previousCategory && definition.allocationRole && definition.allocationRole !== '主做') throw fail('新增工时平均分配工作统一使用主做',400);
  return definition;
}

function hasExactCandidates(result,definition){
  const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  return result.status==='NEEDS_SELECTION'&&result.candidates.some(candidate=>
    ['category','chapter','title','workScope'].every(field=>normalize(candidate[field])===normalize(definition[field])));
}

export function lockedNonroutineFields(definition) {
  return {category:definition.category,chapter:definition.chapter,title:definition.title,
    reportExplanation:definition.workScope,standardHours:definition.requestedHours,...singleRoleFields(definition.category,definition.allocationRole)};
}

export function assertNonroutineFields(raw,fields) {
  for(const [key,value] of Object.entries(fields)){
    if(Object.hasOwn(raw,key)&&(key==='category'?normalizeNonroutineCategory(raw[key])!==normalizeNonroutineCategory(value):String(raw[key]??'')!==String(value??'')))throw fail('非例行项目定义已锁定，请核对项目来源');
  }
}

export function createNonroutineSelections({db,match,clock,requireGroup}) {
  function register(flight,actor,input,{review=false}={}) {
    const id=String(input.selectionId??'');
    if(!/^sel-[a-f0-9]{36}$/.test(id))throw fail('无效的项目选择标识',400);
    const previous=db.prepare('select * from maintenance_nonroutine_selections where id=?').get(id);
    if(previous&&(previous.discarded_at||previous.flight_id!==flight.id||previous.account_id!==actor.id||previous.entry_point!==input.entryPoint)){
      throw fail('项目选择不可用');
    }
    const previousDefinition=previous?JSON.parse(previous.definition_json):null;
    const previousStandard=previous?JSON.parse(previous.standard_snapshot_json||"null"):null;
    let standard=null;
    let definition;
    if(input.standardId){
      if(Object.hasOwn(input,'requestedHours')||Object.hasOwn(input,'standardHours'))throw fail('已收录工作须使用对应版本的标准工时',400);
      if(!Number.isSafeInteger(input.standardVersion)||input.standardVersion<1)throw fail('必须选择明确版本的标准',400);
      const result=match({standardId:input.standardId,standardVersion:input.standardVersion},flight.aircraft_type);
      if(result.status!=='MATCHED')throw fail('所选标准已失效或不适用当前机型');
      standard=result.standard;
      assertActiveNonroutineCategory(standard.category,{previousCategory:previousStandard?.id===standard.id&&previousStandard.version===standard.version?previousDefinition?.category:null});
      if(Object.hasOwn(input,'allocationRole')&&input.allocationRole!==normalizeSingleRole(standard.category,standard.allocationRole))throw fail('已收录工作须使用该标准版本锁定的分配工种');
      definition={category:standard.category,chapter:standard.chapter,title:standard.title,
        workScope:standard.workScope,requestedHours:standard.standardHours,...singleRoleFields(standard.category,standard.allocationRole)};
    }else{
      definition=definitionFrom({...input,...(!Object.hasOwn(input,"allocationRole")&&previousDefinition?.allocationRole?{allocationRole:previousDefinition.allocationRole}:{})},previousDefinition?.category);
      if(requireGroup){
        const group=requireGroup(input.aircraftGroupId);
        const saved=previous?JSON.parse(previous.definition_json):null;
        Object.assign(definition,saved?.aircraftGroupId===group.aircraftGroupId?{
          aircraftGroupId:saved.aircraftGroupId,aircraftGroupName:saved.aircraftGroupName,aircraftGroupCodes:saved.aircraftGroupCodes
        }:group);
      }
      const result=match({...definition,projectPicker:true},flight.aircraft_type);
      if(result.status==='MATCHED'||hasExactCandidates(result,definition))throw fail('数据库已有适用的工作标准，请返回选择该标准');
      if(result.status==='BLOCKED')throw fail('无法核对标准适用性，请核对当前维修机会机型');
    }
    if(review)definition.reviewSupplement=true;
    const facts=JSON.stringify(definition);
    if(previous){
      const old=JSON.parse(previous.standard_snapshot_json||'null');
      const sameDefinition=Object.keys({...definition,...previousDefinition}).every(key=>key==='allocationRole'?normalizeSingleRole(definition.category,definition.allocationRole)===normalizeSingleRole(previousDefinition.category,previousDefinition.allocationRole):JSON.stringify(definition[key])===JSON.stringify(previousDefinition[key]));
      if(!sameDefinition||old?.id!==standard?.id||old?.version!==standard?.version){
        throw fail('原选择标识已用于其他项目，请重新选择');
      }
    }else{
      db.prepare('insert into maintenance_nonroutine_selections(id,flight_id,account_id,entry_point,definition_json,standard_snapshot_json,created_at) values(?,?,?,?,?,?,?)')
        .run(id,flight.id,actor.id,input.entryPoint,facts,standard?JSON.stringify(standard):null,clock());
    }
    return {selectionId:id,...definition,standard};
  }

  function read(flightId,raw,user,{dispatch=false,shared=false,review=false}={}){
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
    if(Boolean(definition.reviewSupplement)!==review)throw fail('项目来源不能用于当前入口');
    const locked=lockedNonroutineFields(definition);
    assertNonroutineFields(raw,locked);
    return {row,definition,locked,standard:JSON.parse(row.standard_snapshot_json||'null')};
  }

  function verify(selection,flight,{adoptExact=false}={}){
    const standard=selection.standard;
    if(!standard&&requireGroup)requireGroup(selection.definition.aircraftGroupId);
    const result=match(standard?{standardId:standard.id,standardVersion:standard.version}:{...selection.definition,projectPicker:true},flight.aircraft_type);
    if((standard&&result.status!=='MATCHED')||result.status==='BLOCKED'||hasExactCandidates(result,selection.definition)||(!standard&&result.status==='MATCHED'&&!adoptExact)){
      throw fail('适用标准已变化，请重新核对项目来源');
    }
    if(standard&&normalizeSingleRole(standard.category,standard.allocationRole)!==normalizeSingleRole(result.standard.category,result.standard.allocationRole))throw fail('标准版本的分配工种与原选择不一致，请重新选择');
    if(!standard&&adoptExact&&result.status==='MATCHED'){
      assertActiveNonroutineCategory(result.standard.category,{previousCategory:selection.definition.category});
      if(normalizeSingleRole(selection.definition.category,selection.definition.allocationRole)!==normalizeSingleRole(result.standard.category,result.standard.allocationRole))throw fail('新匹配标准分配工种与原工作不同，请重新选择');
    }
    return standard||adoptExact&&result.status==='MATCHED'?result.standard:null;
  }

  function bind(id,subtaskId){
    const result=db.prepare('update maintenance_nonroutine_selections set subtask_id=? where id=? and discarded_at is null and (subtask_id is null or subtask_id=?)').run(subtaskId,id,subtaskId);
    if(!result.changes)throw fail('该项目来源已用于其他工作');
  }
  return {register,read,verify,bind};
}
