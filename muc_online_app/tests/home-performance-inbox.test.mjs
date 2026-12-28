import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function setup(){
  const button={hidden:true},timers=new Set();
  const c=vm.createContext({AbortController,document:{querySelector:()=>button},
    state:{user:{id:'a'}},hasRbac:()=>true,setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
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
