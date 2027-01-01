import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const code=src.slice(src.indexOf('function maintenanceCapabilityIdentity(){'),src.indexOf('function invalidateMaintenanceList()'));
function make(){
 const state={user:{id:'u',credentialVersion:1,rbacPermissions:['maintenance.standard.publish','maintenance.workflow.view','maintenance.nonroutine.review.view','maintenance.hours.period.view','maintenance.standard.manage'],dataScopes:[],rbacRoles:[]},maintenanceTaskListSession:1},requests=[];
 const c=vm.createContext({state,hasRbac:p=>state.user.rbacPermissions?.includes(p),apiRequest:path=>new Promise((resolve,reject)=>requests.push({path,resolve,reject})),handleAuthExpired:async()=>{state.user={id:''};}});
 vm.runInContext(code,c);return {state,c,requests};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('parallel capability batches remain bounded, coalesce identical in-flight batches and preserve server gates',async()=>{
 const h=make();const first=h.c.loadMaintenanceCapabilities(),second=h.c.loadMaintenanceCapabilities();assert.equal(h.requests.length,3);
 h.requests.slice(0,3).forEach(x=>x.resolve({enabled:true,performance:true,libraryEnabled:true}));await tick();assert.equal(h.requests.length,6);
 const pub=h.requests.find(x=>x.path.endsWith('publication-capabilities'));assert.ok(pub);pub.reject(Object.assign(Error('denied'),{status:403}));
 h.requests.slice(3,6).filter(x=>x!==pub).forEach(x=>x.resolve({enabled:true,approve:true}));await tick();assert.equal(h.requests.length,7);
 h.requests[6].resolve({enabled:true,simulationEnabled:true,view:true});assert.equal(await first,true);assert.equal(await second,true);
 assert.equal(h.state.maintenancePublicationEnabled,false);assert.equal(h.state.maintenanceCorrectionsEnabled,true);assert.equal(h.state.maintenanceWorkflowEnabled,true);
 const refresh=h.c.loadMaintenanceCapabilities();await tick();assert.equal(h.requests.length,8);h.requests[7].resolve({enabled:true,simulationEnabled:true,view:true});await refresh;
});
test('exact path and authorization epoch dedupe only; writes and SSE invalidation cannot reuse previous pending reads',async()=>{
 const h=make();const a=h.c.maintenanceRead('/maintenance/flights?scope=execute&limit=100'),b=h.c.maintenanceRead('/maintenance/flights?scope=execute&limit=100'),c=h.c.maintenanceRead('/maintenance/flights?scope=execute');
 assert.equal(a,b);assert.notEqual(a,c);assert.equal(h.requests.length,2);
 h.c.markMaintenanceReadDirty();const d=h.c.maintenanceRead('/maintenance/flights?scope=execute&limit=100');assert.notEqual(d,a);assert.equal(h.requests.length,3);
 h.state.maintenanceTaskListSession++;const e=h.c.maintenanceRead('/maintenance/flights?scope=execute&limit=100');assert.notEqual(e,d);assert.equal(h.requests.length,4);
 h.requests.forEach(x=>x.resolve({version:9}));await Promise.all([a,b,c,d,e]);
 const fresh=h.c.maintenanceRead('/maintenance/flights?scope=execute&limit=100');assert.equal(h.requests.length,5);h.requests[4].resolve({version:10});await fresh;
});
test('late capability responses cannot repaint changed scope or account',async()=>{
 const h=make();const older=h.c.loadMaintenanceCapabilities();
 h.state.user={id:'new',credentialVersion:1,rbacPermissions:[],dataScopes:[],rbacRoles:[]};const newer=h.c.loadMaintenanceCapabilities();
 assert.equal(h.requests.length,3);
 h.requests.slice(0,3).forEach(x=>x.resolve({enabled:true}));await tick();
 // old batch started 3; new batch skips first group and probes review/correction.
 assert.equal(await older,false);
 const pending=h.requests.slice(3);assert.equal(pending.length,2);
 pending.forEach(x=>x.resolve({enabled:false}));assert.equal(await newer,true);
 assert.equal(h.state.maintenanceReviewEnabled,false);assert.equal(h.state.maintenancePublicationEnabled,false);
});
test('maintenance stream closes on access revoke; late error cannot resurrect old connection',()=>{
 const state={user:{id:'u'},maintenanceEventSource:null},created=[],revoked=[],timers=[];
 class Source{constructor(){this.handlers={};created.push(this);}addEventListener(name,fn){this.handlers[name]=fn;}close(){this.closed=true;}}
 const c=vm.createContext({state,isLoggedIn:()=>true,canView:()=>true,EventSource:Source,API_BASE_URL:'/api',clearTimeout(){},clearInterval(){},setTimeout:fn=>{timers.push(fn);return timers.length;},setInterval(){return 1;},refreshMaintenanceFromSync:async()=>{},refreshPerformanceInbox:async()=>{},hasRbac:()=>false,handleAuthExpired:msg=>revoked.push(msg)});
 const a=src.indexOf('function stopMaintenanceSync()'),b=src.indexOf('function ensureMaintenanceDialogs()',a);
 vm.runInContext(src.slice(a,b),c);c.startMaintenanceSync();
 const old=created[0];assert.equal(state.maintenanceEventSource,old);
 old.handlers['access-revoked']();assert.equal(old.closed,true);assert.equal(state.maintenanceEventSource,null);assert.equal(revoked.length,1);
 old.onerror();old.onopen();assert.equal(timers.length,0);assert.equal(state.maintenanceSseConnected,false);
 c.startMaintenanceSync();assert.equal(created.length,2);old.handlers['access-revoked']();assert.equal(revoked.length,1);assert.equal(state.maintenanceEventSource,created[1]);
 c.stopMaintenanceSync();
});
