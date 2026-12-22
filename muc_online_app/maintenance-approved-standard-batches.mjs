import {assertActiveNonroutineCategory,normalizeNonroutineCategory} from './public/maintenance-allocation-categories.mjs';
import {createHash} from 'node:crypto';
import {effectiveMaintenanceStandardRows} from './maintenance-standards.mjs';
import {importedStandardDefinition} from './maintenance-standard-import.mjs';

export const APPROVED_STANDARD_BATCH_SCHEMA=`create table if not exists maintenance_approved_standard_batches(
 id text primary key,
 created_by text not null,
 filename text not null,
 file_sha256 text not null,
 sheet_name text not null,
 issue text not null,
 approval_reference text not null,
 rows_json text not null,
 created_at text not null,
 published_by text,
 published_at text,
 confirmation_hash text,
 result_json text,
 unique(file_sha256,sheet_name)
);
create table if not exists maintenance_approved_standard_batch_items(
 batch_id text not null references maintenance_approved_standard_batches(id),
 row_number integer not null,
 standard_id text not null references maintenance_standards(id),
 version_id text not null references maintenance_standard_versions(id),
 previous_version_id text references maintenance_standard_versions(id),
 action text not null check(action in ('新增','修订','停用')),
 primary key(batch_id,row_number)
);
create index if not exists maintenance_approved_standard_items_previous on maintenance_approved_standard_batch_items(previous_version_id);
create index if not exists maintenance_approved_standard_items_standard on maintenance_approved_standard_batch_items(standard_id);`;

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
const actions=new Set(['新增','修订','停用']);
const isObject=value=>value&&typeof value==='object'&&!Array.isArray(value);
const overlap=(a,b)=>!a.aircraftCodes.length||!b.aircraftCodes.length||a.genericAircraft||b.genericAircraft||a.aircraftCodes.some(code=>b.aircraftCodes.includes(code));
const identity=(a,b)=>key(a.chapter)===key(b.chapter)&&key(a.title)===key(b.title)&&overlap(a,b);

export function createApprovedStandardBatches({db,transaction,can,clock,randomId,applicability}){
 function authorize(user){if(!can(user))throw fail('当前账户需要导入已审定非例行清单权限及全维修数据范围',403);}
 function load(id,user){
  authorize(user);
  const row=db.prepare('select * from maintenance_approved_standard_batches where id=?').get(id);
  if(!row||(row.created_by!==user.id&&!row.result_json))throw fail('未找到可办理的导入批次',404);
  return row;
 }
 function catalog(at){
  const rows=db.prepare(`select v.*,s.revision as parent_revision,s.status as parent_status from maintenance_standard_versions v
    join maintenance_standards s on s.id=v.standard_id
    where s.status='PUBLISHED' or (s.status='DISABLED' and exists (
     select 1 from maintenance_approved_standard_batch_items stop where stop.standard_id=s.id and stop.action='停用'
    )) order by v.standard_id,v.version`).all();
  return effectiveMaintenanceStandardRows(rows,at).map(row=>({
   id:row.standard_id,disabled:row.parent_status==='DISABLED',versionId:row.id,version:Number(row.version),revision:Number(row.parent_revision),
   category:row.category,allocationRole:row.allocation_role??null,chapter:row.chapter,title:row.title,workScope:row.work_scope,standardHours:Number(row.standard_hours),
   aircraftCodes:JSON.parse(row.aircraft_codes_json),genericAircraft:Number(row.generic_aircraft)===1
  }));
 }
 function projection(row,at){
  const {rows_json,confirmation_hash,result_json,...metadata}=row;
  if(result_json)return {...metadata,result:JSON.parse(result_json)};
  const standards=catalog(at),active=standards.filter(item=>!item.disabled);
  const items=JSON.parse(rows_json).map(raw=>{
   const action=String(raw.action??'').trim(),rowNumber=raw.rowNumber;
   try{
    if(raw.sourceError)throw fail(raw.sourceError);
    if(!actions.has(action))throw fail('操作须填写新增、修订或停用');
    if(!key(raw.chapter)||!key(raw.title))throw fail('请填写 ATA 和标题');
    if(action!=='停用')assertActiveNonroutineCategory(raw.category);
    const definition=action==='停用'?null:importedStandardDefinition(raw);
    if(definition){
     const scope=applicability(definition);
     if(!scope.ready)throw fail(scope.reason);
    }
    const suggested=standards.filter(item=>(action==='修订'||!item.disabled)&&key(item.chapter)===key(raw.chapter)&&(!definition||overlap(definition,item)))
      .sort((a,b)=>Number(key(b.title)===key(raw.title))-Number(key(a.title)===key(raw.title))||a.id.localeCompare(b.id));
    const duplicates=definition?active.filter(item=>identity(item,definition)).map(item=>item.id):[];
    const candidates=action==='新增'?[]:suggested.map(item=>item.id);
    const item={rowNumber,action,chapter:raw.chapter,title:raw.title,definition,candidates,duplicates,sourceStandardId:String(raw.standardId||'').trim()};
    // The chosen target is separately bound to its version and optimistic revision.
    return {...item,digest:hash({...item,duplicates:duplicates.map(id=>active.find(standard=>standard.id===id))})};
   }catch(error){return {rowNumber,action,title:raw.title,error:error.message};}
  });
  return {...metadata,items,catalog:standards,summary:{
   added:items.filter(item=>item.action==='新增').length,revised:items.filter(item=>item.action==='修订').length,
   stopped:items.filter(item=>item.action==='停用').length,blocked:items.filter(item=>item.error).length
  }};
 }
 function preview(file,metadata,user){return transaction(()=>{
  authorize(user);
  const issue=typeof metadata.issue==='string'?metadata.issue.trim():'',reference=typeof metadata.approvalReference==='string'?metadata.approvalReference.trim():'';
  if(!issue||issue.length>200||!reference||reference.length>2000)throw fail('请填写清单期次及原审核依据');
  if(!file.rows.length||file.rows.length>1000||new Set(file.rows.map(row=>row.rowNumber)).size!==file.rows.length)throw fail('每批须包含 1 至 1000 行');
  const previous=db.prepare('select * from maintenance_approved_standard_batches where file_sha256=? and sheet_name=?').get(file.fileSha256,file.sheetName);
  if(previous){
   if(previous.result_json)return projection(previous,clock());
   if(previous.created_by!==user.id)throw fail('同一文件已有待确认批次，请由原导入人继续',409);
   db.prepare('update maintenance_approved_standard_batches set issue=?,approval_reference=? where id=?').run(issue,reference,previous.id);
   return projection(load(previous.id,user),clock());
  }
  const id=randomId('approved-std');
  db.prepare(`insert into maintenance_approved_standard_batches(id,created_by,filename,file_sha256,sheet_name,issue,approval_reference,rows_json,created_at)
    values(?,?,?,?,?,?,?,?,?)`).run(id,user.id,file.filename,file.fileSha256,file.sheetName,issue,reference,JSON.stringify(file.rows),clock());
  return projection(load(id,user),clock());
 });}
 function commit(id,body,user){return transaction(()=>{
  const row=load(id,user);
  if(!isObject(body)||!Array.isArray(body.rows)||body.rows.length>1000)throw fail('请确认整批清单');
  const requestHash=hash(body);
  if(row.result_json){
   if(row.confirmation_hash!==requestHash)throw fail('此批次已经生效',409);
   return {...JSON.parse(row.result_json),replayed:true};
  }
  if(body.issue!==row.issue||body.approvalReference!==row.approval_reference)throw fail('清单期次或审核依据已变化，请重新预览',409);
  const stamp=clock(),current=projection(row,stamp);
  if(current.summary.blocked||body.rows.length!==current.items.length)throw fail('请修正预览错误后整批确认',409);
  const confirmations=new Map(body.rows.map(item=>[item?.rowNumber,item]));
  const targets=new Set();
  const plans=current.items.map(item=>{
   const chosen=confirmations.get(item.rowNumber);
   if(!chosen||chosen.digest!==item.digest)throw fail(`第 ${item.rowNumber} 行预览已变化，请重新核对`,409);
   if(item.action==='新增'){
    if(item.duplicates.length)throw fail(`第 ${item.rowNumber} 行已有同 ATA、同标题且机型重叠的标准，请核对后改为修订或调整清单`,409);
    return {item,target:null};
   }
   const target=current.catalog.find(standard=>standard.id===chosen.standardId);
   if(!target||item.action==='停用'&&target.disabled||target.versionId!==chosen.versionId||target.revision!==chosen.revision)throw fail(`第 ${item.rowNumber} 行须选定当前旧标准，请重新核对`,409);
   if(targets.has(target.id))throw fail(`第 ${item.rowNumber} 行与本批其他行指向同一标准`,409);
   targets.add(target.id);
   return {item,target};
  });
  const live=current.catalog.filter(item=>!item.disabled&&!targets.has(item.id));
  for(const {item} of plans){
   if(!item.definition)continue;
   if(live.some(existing=>identity(existing,item.definition)))throw fail(`第 ${item.rowNumber} 行的结果与另一条有效标准重叠`,409);
   live.push(item.definition);
  }
  const results=plans.map(({item,target})=>{
   const standardId=target?.id??randomId('mst');
   if(item.action==='停用'){
    db.prepare("update maintenance_standards set status='DISABLED',revision=revision+1,updated_at=? where id=?").run(stamp,standardId);
    return {rowNumber:item.rowNumber,action:item.action,standardId,previous:target,versionId:target.versionId,version:target.version,title:target.title};
   }
   if(target)db.prepare("update maintenance_standards set status='PUBLISHED',revision=revision+1,updated_at=? where id=?").run(stamp,standardId);
   else db.prepare("insert into maintenance_standards(id,status,revision,created_by,created_at,updated_at) values(?,'PUBLISHED',1,?,?,?)").run(standardId,user.id,stamp,stamp);
   const version=Number(db.prepare('select coalesce(max(version),0) as latest from maintenance_standard_versions where standard_id=?').get(standardId).latest)+1;
   const versionId=randomId('msv'),d={...item.definition};
   const raw=JSON.parse(row.rows_json).find(source=>source.rowNumber===item.rowNumber);
   if(target?.category===normalizeNonroutineCategory(d.category)&&target.allocationRole&&!String(raw?.allocationRole??'').trim())d.allocationRole=target.allocationRole;
   db.prepare(`insert into maintenance_standard_versions(id,standard_id,version,category,chapter,title,work_scope,standard_hours,allocation_role,aircraft_codes_json,
    generic_aircraft,status,admission_decision,effective_at,published_by,published_at,created_at)
    values(?,?,?,?,?,?,?,?,?,?,?,'PUBLISHED','INCLUDE',?,?,?,?)`)
    .run(versionId,standardId,version,d.category,d.chapter,d.title,d.workScope,d.standardHours,d.allocationRole??null,JSON.stringify(d.aircraftCodes),Number(d.genericAircraft),stamp,user.id,stamp,stamp);
   return {rowNumber:item.rowNumber,action:item.action,standardId,versionId,version,title:d.title,previous:target,definition:d};
  });
  const insert=db.prepare('insert into maintenance_approved_standard_batch_items(batch_id,row_number,standard_id,version_id,previous_version_id,action) values(?,?,?,?,?,?)');
  for(const item of results)insert.run(id,item.rowNumber,item.standardId,item.versionId,item.previous?.versionId??null,item.action);
  const result={batchId:id,issue:row.issue,approvalReference:row.approval_reference,publishedBy:user.id,effectiveAt:stamp,summary:current.summary,results};
  db.prepare('update maintenance_approved_standard_batches set published_by=?,published_at=?,confirmation_hash=?,result_json=? where id=?')
   .run(user.id,stamp,requestHash,JSON.stringify(result),id);
  return result;
 });}
 function recent(user){
  authorize(user);
  return db.prepare(`select id,filename,issue,created_at,published_at from maintenance_approved_standard_batches
    where published_at is not null or created_by=? order by created_at desc,id desc limit 50`).all(user.id);
 }
 return {preview,recent,view:(id,user)=>projection(load(id,user),clock()),commit};
}
