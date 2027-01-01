import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function setup(){
  const button={hidden:true},timers=new Set();
  const c=vm.createContext({AbortController,document:{querySelector:()=>button},
    state:{user:{id:'a'}},hasRbac:()=>true,setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
  vm.runInContext(source.slice(source.indexOf('function maintenanceCapabilityIdentity(){'),source.indexOf('function clearMaintenancePublicationCapability(){')),c);
  vm.runInContext(source.slice(source.indexOf('let performanceInboxSeq='),source.indexOf('function renderHome()')),c);
  return {c,button,timers};
}
test('入口先显示，未读失败可重试，拒绝访问即清除',async()=>{
  const {c,button,timers}=setup();
  c.apiRequest=path=>{
    if(!path.endsWith('/inbox'))return {performance:true};
    assert.equal(button.hidden,false);
    throw Error('offline');
  };
  await c.refreshPerformanceInbox();
  assert.equal(button.hidden,false);
  assert.equal(timers.size,1);
  c.apiRequest=()=>({performance:true,notices:[1,2,3,4]});
  [...timers][0]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(button.textContent,/4 条未读/);
  c.apiRequest=()=>{throw Object.assign(Error(),{status:403});};
  await c.refreshPerformanceInbox();
  assert.ok(button.hidden);
  assert.equal(button.onclick,null);
  assert.doesNotMatch(button.textContent,/未读/);
});
test('切换账号后旧结果不能覆盖新账号，没有权限不请求',async()=>{
  const {c,button}=setup();
  const old=Promise.withResolvers();
  c.apiRequest=path=>path.endsWith('/inbox')?old.promise:{performance:true};
  const first=c.refreshPerformanceInbox();
  await new Promise(resolve=>setImmediate(resolve));
  c.state.user.id='b';
  c.apiRequest=()=>({performance:false});
  await c.refreshPerformanceInbox();
  old.resolve({notices:[1]});
  await first;
  assert.ok(button.hidden);
  let calls=0;
  c.hasRbac=()=>false;
  c.apiRequest=()=>calls++;
  await c.refreshPerformanceInbox();
  assert.equal(calls,0);
});

const deferredRequests=c=>{const requests=[];c.apiRequest=path=>{const d=Promise.withResolvers();requests.push({path,...d});return d.promise;};return requests;};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('同会话同代数的被动重绘仅共享在途请求，完成后立即释放',async()=>{
 const {c,button}=setup(),r=deferredRequests(c);
 const first=c.refreshPerformanceInbox(0,true),second=c.refreshPerformanceInbox(0,true);
 assert.equal(r.length,1);
 r[0].resolve({performance:true});await tick();assert.equal(r.length,2);
 const third=c.refreshPerformanceInbox(0,true);assert.equal(r.length,2);
 r[1].resolve({notices:[1,2]});await Promise.all([first,second,third]);assert.match(button.textContent,/2 条未读/);
 const after=c.refreshPerformanceInbox(0,true);assert.equal(r.length,3);
 r[2].resolve({performance:false});await after;assert.equal(button.hidden,true);
});
test('SSE/操作后的强制读取不共享旧请求，迟到结果不得覆盖新结果',async()=>{
 const {c,button}=setup(),r=deferredRequests(c);
 const old=c.refreshPerformanceInbox(0,true),forced=c.refreshPerformanceInbox();
 assert.equal(r.length,2);
 r[1].resolve({performance:true});await tick();assert.equal(r.length,3);
 r[2].resolve({notices:[1,2,3]});await forced;assert.match(button.textContent,/3 条未读/);
 r[0].resolve({performance:false});await old;assert.match(button.textContent,/3 条未读/);
 assert.equal(button.hidden,false);
});
test('权限、会话、数据代数或同步版本不同均不得共用请求',async()=>{
 for(const change of [s=>s.user.dataScopes=[{scopeType:'self'}],s=>s.user.credentialVersion=2,s=>s.maintenanceTaskListSession=2,s=>s.user.id='b',s=>s.maintenanceReadGeneration=2,s=>s.maintenanceSyncVersion=2]){
  const {c,button}=setup(),r=deferredRequests(c);
  const prev=c.refreshPerformanceInbox(0,true);change(c.state);
  const next=c.refreshPerformanceInbox(0,true);assert.equal(r.length,2);
  r[1].resolve({performance:true});await tick();assert.equal(r.length,3);
  r[2].resolve({notices:[1]});await next;
  r[0].reject(Object.assign(Error('previous'),{status:403}));await prev;
  assert.equal(button.hidden,false);assert.match(button.textContent,/1 条未读/);
 }
});
test('撤权、重新进入及异常重试不复用原请求与结果',async()=>{
 const {c,button,timers}=setup(),r=deferredRequests(c);
 const first=c.refreshPerformanceInbox(0,true);
 c.hasRbac=()=>false;await c.refreshPerformanceInbox(0,true);
 c.hasRbac=()=>true;c.state.maintenanceTaskListSession=2;
 const second=c.refreshPerformanceInbox(0,true);assert.equal(r.length,2);
 r[1].reject(Error('offline'));await second;
 assert.equal(timers.size,2);[...timers].at(-1)();assert.equal(r.length,3);
 r[2].resolve({performance:true});await tick();r[3].resolve({notices:[1,2]});await tick();
 r[0].resolve({performance:false});await first;assert.equal(button.hidden,false);assert.match(button.textContent,/2 条未读/);
 // After a completed denial, another repaint independently rechecks the server.
 const deny=c.refreshPerformanceInbox();r[4].reject(Object.assign(Error('revoked'),{status:403}));await deny;
 assert.equal(button.hidden,true);
 const recheck=c.refreshPerformanceInbox(0,true);assert.equal(r.length,6);r[5].resolve({performance:false});await recheck;
});
