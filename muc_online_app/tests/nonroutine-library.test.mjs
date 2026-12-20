import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {publicationFixture} from './fixtures/maintenance-standard-publication.mjs';
import {createNonroutineReview} from '../nonroutine-review.mjs';
import {createNonroutineFinalization} from '../nonroutine-finalization.mjs';
import {createStandardReview} from '../maintenance-standard-review.mjs';
import {createMaintenanceStandards} from '../maintenance-standards.mjs';
import {createLibrary} from '../nonroutine-library.mjs';
for(const choice of ['INCLUDE','EXCLUDE','ZERO','ARCHIVE_EDIT','DISABLED_EDIT','DECLINE'])test('work library '+choice,t=>{
 const {common,db,finalizer:user,members}=publicationFixture(t);
 db.exec(fs.readFileSync(new URL('../migrations/074_nonroutine_library.sql',import.meta.url),'utf8'));
 const lib=createLibrary({...common,authorize:u=>u===user,reviewEnabled:true});
 const rounds=createNonroutineReview(common),policy={strategy:'ROLE_COMBINATION',category:'单项工作',ratios:{主做:1},valid:true,version:'frozen'},participants=[{personId:'worker',role:'主做'}];
 const def={category:'单项工作',chapter:'36',title:'测试',workScope:'示例'};
 const id=rounds.create({flightId:'f',subtaskId:'s',reportBatchId:'b',applicationRevision:1,applicantId:user.id,snapshot:{...def,requestedHours:2},participants,policySnapshot:policy});
 db.prepare("insert into maintenance_nonroutine_review_channels(id,case_id,subtask_id,state,created_at,updated_at) values('channel',?,'s','WAITING_REVIEW','t','t')").run(id);
 for(const actor of members)rounds.submitOpinion(id,{revision:0,hours:2,basis:'测试'},actor);
 const final=createNonroutineFinalization({...common,onFinal:lib.onFinal,capturePolicy:()=>policy,post:()=>({state:'NEEDS_ATTENTION',detail:{code:'test'}})});
 const input={revision:2,decision:{...def,recognizedHours:choice==='ZERO'?0:2},reason:'测试',participantsVerified:true,participants,admissionDecision:choice==='INCLUDE'?choice:'EXCLUDE'};
 assert.throws(()=>final.finalize(id,{...input,admissionDecision:'PENDING'},user));
 final.finalize(id,input,user);final.finalize(id,input,user);
 assert.throws(()=>lib.list(members[0],{}));
 const list=()=>lib.list(user,{}).items;
 const pick=()=>createMaintenanceStandards({...common,aircraftEnabled:false}).list({projectPicker:true}).items.find(row=>row.title===def.title);
 const change=(action,extra={})=>common.transaction(()=>lib.change(user,{...list()[0],action,reason:'测试',...extra}));
 if(choice==='ZERO'){assert.throws(()=>change('reopen'));assert.equal(pick(),undefined);return}
 if(['EXCLUDE','DISABLED_EDIT','DECLINE'].includes(choice)){assert.equal(pick(),undefined);change('reopen')}
 if(choice!=='ARCHIVE_EDIT'){assert.equal(list()[0].status,'启用');change('disable');assert.equal(list()[0].status,'停用');assert.equal(pick(),undefined);if(choice!=='DISABLED_EDIT')change('enable')}
 const rid=change('revise',{definition:{...def,standardHours:3}});
 const rev=createStandardReview({...common,finishRevision:lib.finishRevision});
 assert.equal(rev.view(rid,user).state,'IN_REVIEW');
 for(const actor of members)rev.submitOpinion(rid,{revision:0,hours:3,basis:'测试'},actor);
 if(choice==='INCLUDE')assert.equal(pick().standardHours,2);
 rev.finalize(rid,{revision:2,decision:{...def,recognizedHours:3},admissionDecision:choice==='DECLINE'?'EXCLUDE':'INCLUDE',reason:'发布'},user);
 if(choice==='DECLINE'){assert.equal(pick().standardHours,2);assert.equal(list()[0].pending,false);return}
 if(choice==='DISABLED_EDIT'){assert.equal(pick(),undefined);change('enable')}
 assert.equal(pick().standardHours,3);
 assert.equal(list()[0].version,choice==='ARCHIVE_EDIT'?1:2);
 assert.equal(list()[0].standardHours,3);
 assert.equal(JSON.parse(db.prepare('select decision_json from maintenance_nonroutine_review_finals').get().decision_json).recognizedHours,2);
});

import {reviewStatistics} from '../nonroutine-review.mjs';
import {renderHourSummary} from '../public/nonroutine-finalization-view.mjs';
test('unable is distinct from zero and statistics adapt to the number of estimates',()=>{
 const stats=(...v)=>reviewStatistics([...v,...Array(12-v.length).fill('unable')]);
 assert.deepEqual(stats(),{validCount:0,unableCount:12});
 assert.deepEqual(stats(0),{validCount:1,unableCount:11});
 assert.deepEqual(stats(0,4),{validCount:2,unableCount:10});
 assert.deepEqual(stats(0,1,4),{validCount:3,unableCount:9,mean:1.67,median:1});
 assert.deepEqual(stats(0,1,3,4),{validCount:4,unableCount:8,mean:2,median:2});
 assert.deepEqual(stats(0,1,3,5,20),{validCount:5,unableCount:7,trimmedMean:3,median:3});
 assert.deepEqual(stats(0,1,2,3,4,5,6,7,8,9),{validCount:10,unableCount:2,trimmedMean:4.5,median:4.5});
});
test('12 explicit unable decisions seal work and revision and require independent reasons',t=>{
 const {common,db,finalizer:user,members}=publicationFixture(t);
 db.exec(fs.readFileSync(new URL('../migrations/074_nonroutine_library.sql',import.meta.url),'utf8'));
 const lib=createLibrary({...common,authorize:u=>u===user,reviewEnabled:true});
 const policy={strategy:'ROLE_COMBINATION',category:'单项工作',ratios:{主做:1},valid:true,version:'frozen'};
 const participants=[{personId:'worker',role:'主做'}];
 const def={category:'单项工作',chapter:'36',title:'无法判断测试',workScope:'示例'};
 const rounds=createNonroutineReview(common);
 const id=rounds.create({flightId:'f',subtaskId:'s',reportBatchId:'b',applicationRevision:1,applicantId:user.id,snapshot:{...def,requestedHours:2},participants,policySnapshot:policy});
 db.prepare("insert into maintenance_nonroutine_review_channels(id,case_id,subtask_id,state,created_at,updated_at) values('channel',?,'s','WAITING_REVIEW','t','t')").run(id);
 function seal(service,key){
   const fieldChoices={category:{choice:'accept'},chapter:{choice:'accept'},title:{choice:'accept'},workScope:{choice:'accept'},hours:{choice:'unable'}};
   const body={revision:0,fieldChoices,basis:'缺少信息'};
   assert.throws(()=>service.submitOpinion(key,{...body,basis:'  '},members[0]),/原因/);
   assert.throws(()=>service.submitOpinion(key,{...body,hours:0},members[0]),/数值/);
   for(const actor of members)service.submitOpinion(key,body,actor);
   const view=service.view(key,user);
   assert.equal(view.state,'SEALED');
   assert.equal(view.statistics.unableCount,12);
   assert.ok(view.opinions.every(o=>o.hours===null));
   assert.match(renderHourSummary(view,String),/无人给出工时数值/);
 }
 seal(rounds,id);
 const final=createNonroutineFinalization({...common,onFinal:lib.onFinal,capturePolicy:()=>policy,post:()=>({state:'NEEDS_ATTENTION',detail:{code:'test'}})});
 const input={revision:2,decision:{...def,recognizedHours:2},reason:'',participantsVerified:true,participants,admissionDecision:'INCLUDE'};
 assert.throws(()=>final.finalize(id,input,user),/全员/);
 final.finalize(id,{...input,reason:'独立认定'},user);
 const rid=common.transaction(()=>lib.change(user,{...lib.list(user,{}).items[0],action:'revise',reason:'修订',definition:{...def,standardHours:3}}));
 const rev=createStandardReview({...common,finishRevision:lib.finishRevision});
 seal(rev,rid);
 const decision={revision:2,decision:{...def,recognizedHours:3},admissionDecision:'INCLUDE',reason:''};
 assert.throws(()=>rev.finalize(rid,decision,user),/全员/);
 assert.equal(rev.finalize(rid,{...decision,reason:'独立认定'},user).finalization.statistics.unableCount,12);
});
