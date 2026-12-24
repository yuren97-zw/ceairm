import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {nonroutineCategoryLabel,normalizeNonroutineCategory,nonroutineRolesForCategory} from '../public/maintenance-allocation-categories.mjs';
import {frozenNonroutineFinalPolicy} from '../nonroutine-frozen-policy.mjs';
import {normalizeMaintenanceStandardDefinition} from '../maintenance-standard-management.mjs';
import {MAINTENANCE_STANDARDS_SCHEMA,createMaintenanceStandards} from '../maintenance-standards.mjs';

test('single-role category aliases do not create duplicate categories, and trial activation is explicit',()=>{
 assert.equal(normalizeNonroutineCategory('工时平均分配'),'拖机');
 assert.equal(normalizeNonroutineCategory('周检'),'拖机');
 assert.equal(nonroutineCategoryLabel('拖机'),'工时平均分配');
 assert.deepEqual(nonroutineRolesForCategory('拖机','检验'),['检验']);
 assert.deepEqual(nonroutineRolesForCategory('拖机'),['主做']);
 assert.equal(nonroutineRolesForCategory('试车').length,3);
 assert.deepEqual(nonroutineRolesForCategory('试车',null,{testRunSorties:true}),['辅助']);
});

test('category proportions freeze separately and subsequent category decisions cannot substitute live configuration',()=>{
 const participants=[{role:'主做'},{role:'检验'}];
 const make=(a,b)=>({strategy:'ROLE_COMBINATION',allowedRoles:['主做','检验'],combinations:{'主做+检验':{'主做':a,'检验':b}}});
 const frozen={policy_json:JSON.stringify({strategy:'ROLE_COMBINATION',version:'snap',categoryPolicies:{'工卡指令':make(.6,.4),'单项工作':make(.7,.3),'拖机':{strategy:'EQUAL',allowedRoles:['检验']}}})};
 const card=frozenNonroutineFinalPolicy(frozen,'工卡指令',participants),item=frozenNonroutineFinalPolicy(frozen,'单项工作',participants);
 assert.equal(card.ratios['主做'],.6);
 assert.equal(item.ratios['主做'],.7);
 assert.equal(card.version,item.version);
 assert.equal(frozenNonroutineFinalPolicy(frozen,'拖机',[{role:'检验'}]).strategy,'EQUAL');
 assert.throws(()=>frozenNonroutineFinalPolicy(frozen,'拖机',[{role:'主做'}]),/工种/);
 assert.throws(()=>frozenNonroutineFinalPolicy(frozen,'人工除冰',participants),/工种/);
});

test('published standard explicitly preserves its eligible role, and non-single-role standards reject that field',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(MAINTENANCE_STANDARDS_SCHEMA);
 const at='2026-12-01T00:00:00.000Z', now='2026-12-02T00:00:00.000Z';
 const values={category:'周检',chapter:'05',title:'指定工种示例',workScope:'仅用于测试',standardHours:2.4,aircraftCodes:[],genericAircraft:true,allocationRole:'检验'};
 assert.equal(normalizeMaintenanceStandardDefinition(values).allocationRole,'检验');
 assert.throws(()=>normalizeMaintenanceStandardDefinition({...values,category:'工卡指令'}),/仅工时平均分配/);
 db.prepare("insert into maintenance_standards(id,status,created_by,created_at,updated_at) values('s','PUBLISHED','authority',?,?)").run(at,at);
 db.prepare("insert into maintenance_standard_versions(id,standard_id,version,category,chapter,title,work_scope,standard_hours,aircraft_codes_json,generic_aircraft,status,admission_decision,effective_at,published_by,published_at,created_at,allocation_role) values('v','s',1,'拖机','05',?,?,2.4,'[]',1,'PUBLISHED','INCLUDE',?,'authority',?,?,?)").run(values.title,values.workScope,at,at,at,'检验');
 const hit=createMaintenanceStandards({db,clock:()=>now}).match({standardId:'s',standardVersion:1},'A320');
 assert.equal(hit.status,'MATCHED');assert.equal(hit.standard.standardHours,2.4);assert.equal(hit.standard.allocationRole,'检验');
});
