import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const stateSource=app.slice(app.indexOf('const testRunReportStates='),app.indexOf('async function openTestRunCorrection('));
function setup(){
 const pending=[],listeners={},state={user:{id:'reviewer',personId:'r1',rbacPermissions:['maintenance.export'],dataScopes:[]}},panels=[];
 let queries=0;
 const document={querySelectorAll(selector){return selector==='[data-test-run-panel]'?panels:panels.map(row=>row.output);},addEventListener(event,fn){listeners[event]=fn;}};
 const context=vm.createContext({state,document,hasRbac:()=>true,escapeHtml:String,URLSearchParams,
  apiRequest(url){queries++;return new Promise(resolve=>pending.push({url,resolve}));},handleAuthExpired(){}});
 vm.runInContext(stateSource,context);
 function panel(which='manage'){
  const output={innerHTML:'',replaceChildren(){this.innerHTML='';}},input={value:'',closest:()=>instance,matches:()=>true};
  const instance={dataset:{testRunPanel:which},output,input,querySelector(selector){return selector==='[data-test-run-output]'?output:input;}};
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
