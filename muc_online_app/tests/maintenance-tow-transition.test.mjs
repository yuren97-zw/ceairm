import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {nonroutineCategoryLabel,NONROUTINE_COMBINATION_CATEGORIES,assertManagedSingleRoleSource,rejectRetiredTowAmount} from '../public/maintenance-allocation-categories.mjs';
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('retired monetary key always rejects direct requests, independent of configuration and readiness',()=>{
 assert.throws(()=>rejectRetiredTowAmount([{ruleType:' nonroutineCategoryHours ',name:'拖机',value:3}]),{status:409});
 assert.throws(()=>rejectRetiredTowAmount([{rule_type:'nonroutineCategoryHours',name:'拖机',value:0}]),{status:409});
 assert.doesNotThrow(()=>rejectRetiredTowAmount([{rule_type:'nonroutineCombinationRatio',name:'工卡指令::主做::主做',value:1}]));
});
test('new direct equal allocation and category conversion stop while existing work and managed sources continue',()=>{
 for(const category of ['拖机','周检','工时平均分配']){
  assert.throws(()=>assertManagedSingleRoleSource(category),{status:409});
  assert.throws(()=>assertManagedSingleRoleSource(category,{existingCategory:'其他'}),{status:409});
  assert.doesNotThrow(()=>assertManagedSingleRoleSource(category,{existingCategory:'拖机'}));
  assert.doesNotThrow(()=>assertManagedSingleRoleSource(category,{managed:true}));
 }
 assert.doesNotThrow(()=>assertManagedSingleRoleSource('试车'));
});
function context(){const state={maintenanceRules:[{id:'tow',rule_type:'nonroutineCategoryHours',name:'拖机',value:3}],maintenanceRuleGroupsOpen:new Set(),maintenanceWorkReportDraft:{towDefaultHours:99,selections:new Map(),selectionOrder:new Map()}};
 const ctx=vm.createContext({state,activeNonroutineCategories:["工卡指令","单项工作","拖机","试车"],nonroutineCategoryLabel,NONROUTINE_COMBINATION_CATEGORIES,subtaskCategories:['工卡指令','单项工作','拖机','其他'],maintenanceSubtaskRoles:()=>['主做'],escapeHtml:String,hasRbac:()=>true,maintenanceOpportunityOptions:[],maintenanceRolesForOpportunity:()=>[],maintenanceRatioLabel:String,renderMaintenanceAircraftHours:()=>''});
 for(const name of ['maintenanceLegacyCategories','setMaintenanceWorkContextCategory','renderMaintenanceCategoryStrategies','renderMaintenanceHours']){const start=app.indexOf(`function ${name}(`);vm.runInContext(app.slice(start,app.indexOf('\n}',start)+2),ctx);}return ctx;}
test('managed unlisted, imported and published tow amounts never inherit the old default on category selection',()=>{
 const c=context();for(const input of [{manualManaged:true,standardHours:''},{sourceFingerprint:'import',standardHours:2.3},{manualManaged:true,standardSnapshot:{standardHours:0},standardHours:0}]){const row={...input,category:'其他',roles:['主做']};c.setMaintenanceWorkContextCategory(row,'拖机');assert.equal(row.standardHours,input.standardHours);}
 const old={category:'其他',standardHours:1,roles:['主做']};c.setMaintenanceWorkContextCategory(old,'拖机');assert.equal(old.standardHours,1);
});
test('retired rule display omits old amount and renders each category combination independently',()=>{
 const c=context(),html=c.renderMaintenanceHours();
 assert.doesNotMatch(html,/旧默认|data-maint-tow-history|data-rule-type="nonroutineCategoryHours"/);
 assert.match(html,/工卡指令/);assert.match(html,/单项工作/);
 assert.equal((html.match(/data-maint-rule-group="nonroutine:/g)||[]).length,14);
 assert.ok(!c.maintenanceLegacyCategories().includes('拖机'));assert.ok(c.maintenanceLegacyCategories('拖机').includes('拖机'));
});

test('eight-category strategy summary uses the server projection and distinguishes three undecided classes from legacy work',()=>{
 const c=context();c.state.maintenanceCategoryStrategies={'工卡指令':'ROLE_COMBINATION','单项工作':'ROLE_COMBINATION','拖机':'EQUAL','三方附加':'EQUAL','试车':'EQUAL','其他':'UNDECIDED','人工除冰':'UNDECIDED','联合除冰':'UNDECIDED'};
 const html=c.renderMaintenanceCategoryStrategies();assert.equal((html.match(/· 角色组合分配/g)||[]).length,2);assert.equal((html.match(/· 有效参与人均分/g)||[]).length,3);assert.equal((html.match(/· 待业务确定/g)||[]).length,3);assert.match(html,/修改比例不重算已提报、已确认工时/);assert.ok(!html.includes('<input'));assert.match(html,/在途沿用提报快照/);
 c.state.maintenanceCategoryStrategies=null;assert.match(c.renderMaintenanceCategoryStrategies(),/尚未读取/);assert.ok(!c.renderMaintenanceCategoryStrategies().includes('有效参与人均分'));
});
