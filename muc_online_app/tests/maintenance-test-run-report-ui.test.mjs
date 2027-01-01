import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const stateSource=app.slice(app.indexOf('const testRunReportStates='),app.indexOf('async function openTestRunCorrection('));
function setup(){
 const pending=[],listeners={},state={user:{id:'reviewer',personId:'r1',rbacPermissions:['maintenance.export'],dataScopes:[]}},panels=[];
 let queries=0;
 const document={querySelectorAll(selector){return selector==='[data-test-run-panel]'?panels:selector==='[data-test-run-team]'?panels.filter(row=>row.dataset.testRunPanel==='manage').map(row=>row.team):panels.map(row=>row.output);},addEventListener(event,fn){listeners[event]=fn;}};
 const context=vm.createContext({state,document,hasRbac:()=>true,escapeHtml:String,URLSearchParams,
  apiRequest(url){queries++;return new Promise(resolve=>pending.push({url,resolve}));},handleAuthExpired(){}});
 vm.runInContext(app.slice(app.indexOf('function maintenanceAttributionPolicyText(data={})'),app.indexOf('function maintenanceReportFilterOptions()')),context);
 vm.runInContext(stateSource,context);
 function panel(which='manage'){
  const output={innerHTML:'',replaceChildren(){this.innerHTML='';}},input={value:'',closest:()=>instance,matches:selector=>selector==='[data-test-run-month]'},team={value:'',innerHTML:'',disabled:true,closest:()=>instance,matches:selector=>selector==='[data-test-run-team]'};
  const instance={dataset:{testRunPanel:which},output,input,team,querySelector(selector){return selector==='[data-test-run-output]'?output:selector==='[data-test-run-team]'?team:input;}};
  panels.splice(0,panels.length,instance);return instance;
 }
 return {context,state,pending,panel,listeners,queryCount:()=>queries};
}
const data=n=>({confirmedSorties:n,pendingSorties:0,people:[],rows:[]});
test('trial report survives parent repaint at either side of response without another query',async()=>{
 const h=setup(),old=h.panel();
 const query=h.context.fetchTestRunReport('manage','2026-05');
 assert.match(old.output.innerHTML,/查询中/);
 const next=h.panel();
 assert.match(h.context.testRunReportPanel(true),/value="2026-05"[\s\S]*查询中/);
 h.pending[0].resolve(data(53));await query;
 assert.match(next.output.innerHTML,/已确认 <strong>53/);
 assert.equal(next.input.value,'2026-05');
 assert.match(h.context.testRunReportPanel(true),/已确认 <strong>53/);
 assert.equal(h.queryCount(),1);
});
test('old month, account and revoked access cannot reinsert a stale trial response',async()=>{
 const h=setup(),shown=h.panel();
 const first=h.context.fetchTestRunReport('manage','2026-05');
 shown.input.value='2026-06';h.listeners.change({target:shown.input});
 const next=h.context.fetchTestRunReport('manage','2026-06');
 h.pending[1].resolve(data(11));await next;
 h.pending[0].resolve(data(53));await first;
 assert.match(shown.output.innerHTML,/已确认 <strong>11/);
 assert.doesNotMatch(shown.output.innerHTML,/53/);
 const old=h.context.fetchTestRunReport('manage','2026-07');
 h.state.user={...h.state.user,id:'other'};
 h.pending[2].resolve(data(99));await old;
 assert.doesNotMatch(h.context.testRunReportPanel(true),/>99</);
 h.context.clearTestRunReportStates();assert.equal(shown.output.innerHTML,'');
});

test('personal trial totals expand one status at a time and follow month changes',async()=>{
 const h=setup(),panel=h.panel('own');
 h.state.maintenanceMonth='2026-12';
 h.state.maintenancePersonalStats={};
 const view=app.slice(app.indexOf('function renderMaintenanceData()'),app.indexOf('function maintenanceReportFilterOptions()'));
 assert.ok(view.indexOf('testRunReportPanel()')>view.indexOf('maintenance-insights-card'));
 const markup=h.context.testRunReportPanel();
 assert.match(markup,/个人试车架次/);
 assert.doesNotMatch(markup,/data-test-run-load|查看明细/);
 const first=h.context.loadPersonalTestRuns();
 h.context.loadPersonalTestRuns();
 assert.equal(h.queryCount(),1);
 assert.match(h.pending[0].url,/scope=own&dateFrom=2026-12-01&dateTo=2026-12-31/);
 h.pending[0].resolve({confirmedSorties:1.5,pendingSorties:1,rows:[
  {date:'2026-12-05',status:'CONFIRMED',aircraftNo:'B-1111',title:'试车甲',sorties:1.5},
  {date:'2026-12-08',status:'PENDING',aircraftNo:'B-2222',title:'试车乙',sorties:1}
 ]});
 await first;
 assert.match(panel.output.innerHTML,/1\.5<small>架次/);
 assert.doesNotMatch(panel.output.innerHTML,/B-1111|B-2222/);
 panel.scrollIntoView=()=>{};
 panel.input.focus=()=>{};
 const click=status=>h.listeners.click({target:{closest:()=>({dataset:{testRunStatus:status},closest:()=>panel})}});
 click('CONFIRMED');
 assert.match(panel.output.innerHTML,/试车甲.*12-05 · B-1111/);
 assert.doesNotMatch(panel.output.innerHTML,/试车乙/);
 click('PENDING');
 assert.match(panel.output.innerHTML,/试车乙/);
 assert.doesNotMatch(panel.output.innerHTML,/试车甲/);
 click('PENDING');
 assert.doesNotMatch(panel.output.innerHTML,/试车甲|试车乙/);
 assert.equal(h.queryCount(),1);
 click('PENDING');
 panel.input.value='2026-11';
 const november=h.listeners.change({target:panel.input});
 panel.input.value='2026-10';
 const october=h.listeners.change({target:panel.input});
 assert.match(h.pending[1].url,/dateTo=2026-11-30/);
 h.pending[2].resolve(data(0));await october;
 h.pending[1].resolve(data(20));await november;
 assert.match(panel.output.innerHTML,/当月暂无待确认的试车记录/);
 assert.doesNotMatch(panel.output.innerHTML,/试车乙|20<small>/);
 h.state.maintenanceMonth='2027-02';
 const february=h.context.loadPersonalTestRuns();
 assert.match(h.pending[3].url,/dateTo=2027-02-28/);
 h.pending[3].resolve(data(1));await february;
 assert.equal(panel.input.value,'2027-02');
});

test('management statistical-team options are authorized month rows only; changing team is a fresh exact scoped query',async()=>{
 const h=setup(),p=h.panel();
 const all=h.context.fetchTestRunReport('manage','2027-01');assert.equal(p.team.disabled,true);assert.doesNotMatch(h.pending[0].url,/team=/);
 h.pending[0].resolve({...data(2),rows:[{team:'一组',sorties:0.5,status:'CONFIRMED'},{team:'二组',sorties:1.5,status:'CONFIRMED'}]});await all;
 assert.equal(p.team.disabled,false);assert.match(p.team.innerHTML,/一组/);assert.match(p.team.innerHTML,/二组/);
 p.team.value='一组';const first=h.listeners.change({target:p.team});
 p.team.value='二组';const latest=h.listeners.change({target:p.team});
 assert.match(h.pending[1].url,/team=%E4%B8%80%E7%BB%84/);assert.match(h.pending[2].url,/team=%E4%BA%8C%E7%BB%84/);
 h.pending[2].resolve({...data(1.5),rows:[{team:'二组'}]});await latest;h.pending[1].resolve({...data(0.5),rows:[{team:'一组'}]});await first;
 assert.equal(p.team.value,'二组');assert.match(p.output.innerHTML,/已确认 <strong>1.5/);
 assert.match(h.context.testRunReportParams('manage','2027-01','二组').toString(),/team=%E4%BA%8C%E7%BB%84/);
 assert.doesNotMatch(h.context.testRunReportParams('own','2027-01','二组').toString(),/team=/);
 p.team.value='无权组';h.listeners.change({target:p.team});assert.equal(h.queryCount(),3);
 p.input.value='2027-02';h.listeners.change({target:p.input});assert.equal(p.team.disabled,true);assert.doesNotMatch(p.team.innerHTML,/一组|二组/);assert.equal(p.team.value,'');
 const feb=h.context.fetchTestRunReport('manage','2027-02');assert.doesNotMatch(h.pending[3].url,/team=/);h.pending[3].resolve({...data(1),rows:[{team:'二组'}]});await feb;
 assert.doesNotMatch(p.team.innerHTML,/一组/);assert.match(p.team.innerHTML,/二组/);
 const delayed=h.context.fetchTestRunReport('manage','2027-02');h.state.user={...h.state.user,id:'other'};h.context.clearTestRunReportStates();
 h.pending[4].resolve({...data(9),rows:[{team:'旧账号组'}]});await delayed;
 assert.doesNotMatch(h.context.testRunReportPanel(true),/旧账号组|一组|二组/);assert.equal(p.team.disabled,true);
});
