import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const code=src.slice(src.indexOf('function maintenanceCapabilityIdentity(){'),src.indexOf('function invalidateMaintenanceList()'));
function fixture(permissions=[]){
 const state={user:{id:'a',credentialVersion:1,rbacPermissions:permissions,dataScopes:[],rbacRoles:[]},maintenanceTaskListSession:1};
 const pending=[],requests=[];const c=vm.createContext({state,hasRbac:p=>state.user.rbacPermissions?.includes(p),apiRequest:path=>{requests.push(path);return new Promise((resolve,reject)=>pending.push({resolve,reject}));},handleAuthExpired:async()=>{state.user={id:''};}});
 vm.runInContext(code,c);return {state,c,pending,requests};
}
test('ordinary workers omit denied publication probe; positive hints still use authoritative server',async()=>{
 const h=fixture();assert.equal(await h.c.loadMaintenancePublicationCapability(),true);assert.equal(h.requests.length,0);assert.equal(h.state.maintenancePublicationEnabled,false);
 h.state.user.rbacPermissions=['maintenance.standard.publish'];const p=h.c.loadMaintenancePublicationCapability();assert.equal(h.requests.length,1);h.pending[0].reject(Object.assign(Error('denied'),{status:403}));await p;assert.equal(h.state.maintenancePublicationEnabled,false);
 await h.c.loadMaintenancePublicationCapability();assert.equal(h.requests.length,1);
 h.state.user.dataScopes=[{scopeType:'all'}];const q=h.c.loadMaintenancePublicationCapability();h.pending[1].resolve({enabled:true});await q;assert.equal(h.state.maintenancePublicationEnabled,true);
 h.state.user.rbacPermissions=[];await h.c.loadMaintenancePublicationCapability();assert.equal(h.state.maintenancePublicationEnabled,false);
});
test('late response cannot enable across logout, same account relogin, scope change, or credential change',async()=>{
 const h=fixture(['maintenance.standard.publish']);const old=h.c.loadMaintenancePublicationCapability();h.state.maintenanceTaskListSession++;h.c.clearMaintenancePublicationCapability();const next=h.c.loadMaintenancePublicationCapability();h.pending[0].resolve({enabled:true});assert.equal(await old,false);assert.equal(h.state.maintenancePublicationEnabled,false);
 h.pending[1].resolve({enabled:true});await next;assert.equal(h.state.maintenancePublicationEnabled,true);
 h.state.user.credentialVersion++;const expired=h.c.loadMaintenancePublicationCapability();h.pending[2].reject(Object.assign(Error('expired'),{status:401}));assert.equal(await expired,false);assert.equal(h.state.user.id,'');
});
test('network failure is retried rather than cached as durable denial',async()=>{
 const h=fixture(['maintenance.standard.publish']);const first=h.c.loadMaintenancePublicationCapability();h.pending[0].reject(Error('network'));await first;const second=h.c.loadMaintenancePublicationCapability();assert.equal(h.requests.length,2);h.pending[1].resolve({enabled:true});await second;assert.equal(h.state.maintenancePublicationEnabled,true);
});
