import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function build(review=true) {
  const state={user:{id:'a'},maintenanceRightStatusUser:'',maintenanceTaskListRequest:0,maintenanceTaskListSession:0,maintenanceTaskListApplied:0,maintenanceSyncVersion:0};
  const context=vm.createContext({state,clearTimeout,hasRbac:code=>review&&code==='maintenance.review.view'});
  vm.runInContext(source.slice(source.indexOf('function maintenanceCapabilityIdentity(){'),source.indexOf('const maintenanceService = {')),context);
  return {state,...context};
}
test('review default is scoped and respects manual status filters',()=>{
  const {state,ensureMaintenanceDispatchStatusDefaults:apply}=build();
  apply(); assert.deepEqual([...state.maintenanceRightStatuses],['已派工','待复核']);
  state.maintenanceRightStatuses.delete('待复核'); apply(); assert.deepEqual([...state.maintenanceRightStatuses],['已派工']);
  const plain=build(false); plain.ensureMaintenanceDispatchStatusDefaults();assert.deepEqual([...plain.state.maintenanceRightStatuses],['已派工']);
});
test('published result cannot be replaced by older same-query, different-query, lower-version or other-account result',()=>{
  const {state,maintenanceAcceptTaskList:accept}=build();
  assert.equal(accept(2,'a','q','q',8),true);
  assert.equal(accept(1,'a','q','q',8),false);
  assert.equal(accept(3,'a','old','q',9),false);
  assert.equal(accept(4,'a','q','q',7),false);
  assert.equal(accept(5,'b','q','q',9),false);
  assert.equal(state.maintenanceSyncVersion,8);
  assert.equal(accept(6,'a','q','q',9),true);
});
test('ending a session invalidates requests even after relogin as the same user',()=>{
  const {state,invalidateMaintenanceList:invalidate,maintenanceAcceptTaskList:accept}=build();
  const request=++state.maintenanceTaskListRequest;
  invalidate();assert.equal(accept(request,'a','q','q',1),false);
  assert.equal(accept(++state.maintenanceTaskListRequest,'a','q','q',2),true);
});

test('pending base blocks pagination using the preceding base cursor',async()=>{
  const state={user:{id:'a'},maintenanceTab:'dispatch',maintenanceNextCursor:'old',maintenanceTaskListBasePending:4,maintenanceFlights:[{id:'a'}]};
  let requests=0;
  const ctx=vm.createContext({state,apiRequest:async()=>{requests++;}});
  const start=source.indexOf('  async loadMore() {');
  vm.runInContext('var svc={'+source.slice(start,source.indexOf('  async importRows(',start))+'};',ctx);
  await ctx.svc.loadMore();
  assert.equal(requests,0);
  assert.equal(state.maintenanceNextCursor,'old');
  assert.deepEqual(state.maintenanceFlights,[{id:'a'}]);
});

function tabRefreshHarness(refresh) {
 const state={user:{id:'worker'},maintenanceTab:'execute',activePage:'maintenancePage',maintenanceTabRefreshSequence:0,maintenanceTaskListSession:1};
 const notices=[];
 const ctx=vm.createContext({state,refreshMaintenance:refresh,showMaintenanceTabRefreshStatus:(s)=>notices.push(s),setTimeout:(fn)=>fn()});
 const start=source.indexOf('async function refreshMaintenanceAfterTabSwitch()');
 vm.runInContext(source.slice(start,source.indexOf('async function refreshMaintenanceFromSync(',start)),ctx);
 return {state,notices,run:ctx.refreshMaintenanceAfterTabSwitch};
}
test('tab switch retries a transient failure without a native alert',async()=>{
 let calls=0;
 const h=tabRefreshHarness(async()=>{if(++calls===1)throw Error('Failed to fetch');});
 await h.run(); assert.equal(calls,2);
 assert.deepEqual(h.notices,['','正在重试读取维修页面…','']);
});
test('legitimate tab failure is bounded and reported inline',async()=>{
 let calls=0;const h=tabRefreshHarness(async()=>{calls++;throw Error('offline');});
 await h.run(); assert.equal(calls,3);
 assert.match(h.notices.at(-1),/请重新进入/);
});
test('leaving a tab, changing session or cancelling a request cannot show old tab errors',async()=>{
 for (const leave of [s=>{s.maintenanceTab='dispatch';},s=>{s.activePage='homePage';},s=>{s.maintenanceTaskListSession++;},()=>{}]) {
  let reject;
  const h=tabRefreshHarness(()=>new Promise((_,r)=>{reject=r;}));
  const p=h.run();leave(h.state);reject(Object.assign(Error('cancelled'),{name:leave.toString()==='()=>{}'?'AbortError':'Error'}));await p;
  assert.deepEqual(h.notices,['']);
 }
});
