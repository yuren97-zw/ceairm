import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {APPROVED_STANDARD_BATCH_SCHEMA,createApprovedStandardBatches} from '../maintenance-approved-standard-batches.mjs';
import {parseStandardImportFile} from '../maintenance-standard-import.mjs';
import {MAINTENANCE_STANDARDS_SCHEMA,createMaintenanceStandards} from '../maintenance-standards.mjs';
import {createApprovedStandardWorkbench} from '../public/maintenance-approved-standard-workbench.mjs';

const publisher={id:'publisher'},ordinary={id:'ordinary'};
const columns='操作,类别,ATA,标题,工作描述,标准工时,适用机型,通用适用,标准ID';
async function sheet(...rows){
 return parseStandardImportFile({filename:'审定清单.csv',contentBase64:Buffer.from([columns,...rows].join('\n')).toString('base64')},{approved:true});
}
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(MAINTENANCE_STANDARDS_SCHEMA);
 db.exec(readFileSync(new URL('../migrations/078_approved_standard_batches.sql',import.meta.url),'utf8'));
 db.exec(APPROVED_STANDARD_BATCH_SCHEMA);
 let ids=0,day=1;
 const clock=()=>new Date(Date.UTC(2027,0,day)).toISOString();
 const service=createApprovedStandardBatches({db,clock,randomId:prefix=>prefix+'-'+ ++ids,can:user=>user.id===publisher.id,
  applicability:definition=>({ready:definition.genericAircraft||definition.aircraftCodes.every(code=>['A320','A321'].includes(code)),reason:'机型未登记'}),
  transaction(callback){db.exec('begin immediate');try{const result=callback();db.exec('commit');return result;}catch(error){db.exec('rollback');throw error;}}
 });
 return {db,service,advance:()=>day++,lookup:createMaintenanceStandards({db,clock}),
  preview:(file,issue='第一期')=>service.preview(file,{issue,approvalReference:'审定纪要 A'},publisher)};
}
function confirm(batch,targets={}){
 return {issue:batch.issue,approvalReference:batch.approval_reference,rows:batch.items.map(item=>{
  const target=batch.catalog.find(row=>row.id===targets[item.rowNumber]);
  return {rowNumber:item.rowNumber,digest:item.digest,...(target?{standardId:target.id,versionId:target.versionId,revision:target.revision}:{})};
 })};
}

test('workbench explains invalid aircraft scope at confirmation and commits a corrected list',async t=>{
 const {db,service}=fixture(t);
 const events=new Map(),root={
  innerHTML:'',querySelector:()=>null,
  addEventListener:(name,handler)=>events.set(name,handler),
  removeEventListener:name=>events.delete(name)
 };
 let commits=0;
 const api=async(path,{body}={})=>{
  if(path.endsWith('/preview')){
   const {issue,approvalReference,...file}=body;
   return service.preview(await parseStandardImportFile(file,{approved:true}),{issue,approvalReference},publisher);
  }
  if(path.endsWith('/commit')){
   commits++;
   return service.commit(path.split('/').at(-2),body,publisher);
  }
  return {items:service.recent(publisher)};
 };
 const previousConfirm=Object.getOwnPropertyDescriptor(globalThis,'confirm');
 globalThis.confirm=()=>true;
 t.after(()=>{if(previousConfirm)Object.defineProperty(globalThis,'confirm',previousConfirm);else delete globalThis.confirm;});
 const workbench=createApprovedStandardWorkbench({root,api,escapeHtml:String});
 t.after(()=>workbench.destroy());
 const preview=async scope=>{
  const spreadsheet=new File([[columns,`新增,试车,71,试车检查,详细描述,1,"A320,A321",${scope},`].join('\n')],'审定清单.csv');
  for(const [name,value,files] of [['approvedIssue','一期'],['approvedReference','审定记录'],['approvedFile','',[spreadsheet]]]){
   events.get('input')({target:{name,value,files,dataset:{}}});
  }
  await events.get('submit')({target:{matches:()=>true},preventDefault(){}});
 };
 const commit=()=>events.get('click')({target:{closest:()=>({dataset:{},hasAttribute:name=>name==='data-approved-commit'})}});
 await preview('是');
 assert.match(root.innerHTML,/本批暂不能生效[\s\S]*第 2 行 · 通用标准与指定机型不可同时设置/);
 assert.match(root.innerHTML,/data-approved-commit disabled/);
 await commit();
 assert.equal(commits,0);
 await preview('否');
 assert.doesNotMatch(root.innerHTML,/本批暂不能生效|data-approved-commit disabled/);
 await commit();
 assert.equal(commits,1);
 assert.match(root.innerHTML,/整批标准已生效/);
 assert.equal(db.prepare('select count(*) n from maintenance_approved_standard_batch_items').get().n,1);
});

test('two approved delta batches publish immediately and retain old versions and provenance',async t=>{
 const {db,service,preview,lookup,advance}=fixture(t);
 const original=await sheet('新增,试车,71,甲项目,甲描述,1.5,"A320,A321",否,','新增,试车,72,乙项目,乙描述,2,,是,','新增,试车,73,未列项目,原描述,3,A320,否,');
 const batch=preview(original),request=confirm(batch);
 assert.equal(lookup.list({aircraftCode:'A320',projectPicker:true}).items.length,0);
 const imported=service.commit(batch.id,request,publisher);
 const [first,second,unchanged]=imported.results;
 assert.equal(service.commit(batch.id,request,publisher).replayed,true);
 assert.equal(preview(original).result.batchId,batch.id);
 assert.equal(lookup.list({aircraftCode:'A321',projectPicker:true}).items.length,2);
 assert.equal(lookup.list({aircraftCode:'B777',projectPicker:true}).items.length,1);
 advance();
 const secondBatch=preview(await sheet('修订,试车,71,甲项目,新描述,2,A320,否,','停用,,72,乙项目,,,,,','新增,试车,74,丙项目,丙描述,1,A321,否,'),'第二期');
 assert.throws(()=>service.commit(secondBatch.id,confirm(secondBatch),publisher),{status:409});
 const next=service.commit(secondBatch.id,confirm(secondBatch,{2:first.standardId,3:second.standardId}),publisher);
 assert.equal(next.results[0].version,2);
 assert.equal(next.results[1].action,'停用');
 assert.deepEqual(lookup.list({aircraftCode:'A321',projectPicker:true}).items.map(row=>row.title),['丙项目']);
 assert.equal(lookup.match({standardId:first.standardId,standardVersion:2},'A320').standard.standardHours,2);
 assert.equal(db.prepare('select standard_hours from maintenance_standard_versions where id=?').get(first.versionId).standard_hours,1.5);
 assert.equal(db.prepare('select status from maintenance_standards where id=?').get(unchanged.standardId).status,'PUBLISHED');
 assert.equal(db.prepare('select previous_version_id from maintenance_approved_standard_batch_items where batch_id=? and row_number=2').get(secondBatch.id).previous_version_id,first.versionId);
 const restore=preview(await sheet('修订,试车,72,乙项目,授权恢复,2,,是,'),'恢复期');
 assert.equal(service.commit(restore.id,confirm(restore,{2:second.standardId}),publisher).results[0].version,2);
 assert.equal(lookup.list({aircraftCode:'B777',projectPicker:true}).items[0].title,'乙项目');
});

test('permission, ambiguous targets, stale versions and audit errors prevent partial approval',async t=>{
 const {service,preview,db}=fixture(t);
 const file=await sheet('新增,试车,71,甲项目,甲描述,1.5,A320,否,','新增,试车,71,不同标题,另一描述,1,A320,否,');
 assert.throws(()=>service.preview(file,{issue:'一期',approvalReference:'依据'},ordinary),{status:403});
 const initial=preview(file),request=confirm(initial);
 assert.throws(()=>service.commit(initial.id,request,ordinary),{status:403});
 db.exec("create trigger fail_approved_audit before insert on maintenance_approved_standard_batch_items when new.row_number=3 begin select raise(abort,'abort audit'); end");
 assert.throws(()=>service.commit(initial.id,request,publisher),/abort audit/);
 assert.equal(db.prepare('select count(*) as n from maintenance_standards').get().n,0);
 db.exec('drop trigger fail_approved_audit');
 const [first]=service.commit(initial.id,request,publisher).results;
 const edits=preview(await sheet('修订,试车,71,甲项目,修订,2,A320,否,','新增,试车,73,新项目,定义,2,A320,否,'),'二期');
 assert.equal(edits.items[0].candidates.length,2);
 const old=confirm(edits,{2:first.standardId});
 db.prepare('update maintenance_standards set revision=revision+1 where id=?').run(first.standardId);
 assert.throws(()=>service.commit(edits.id,old,publisher),{status:409});
 assert.equal(db.prepare('select count(*) as n from maintenance_standards').get().n,2);
 const bad=preview(await sheet('新增,试车,74,未知机型工作,定义,2,B777,否,'),'错误');
 assert.match(bad.items[0].error,/未登记/);
});
