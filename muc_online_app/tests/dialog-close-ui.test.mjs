import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const start=source.indexOf('  const close = event.target.closest("[data-close]");');
const end=source.indexOf('  const more =',start);
assert.ok(start>=0&&end>start);
function click(id,target,blocked=false){const looked=[],closed=[];const context={event:{target:{closest:()=>id===null?null:{dataset:{close:id}}}},document:{getElementById(value){looked.push(value);return target;}},maintenanceDialogCloseBlocked:()=>blocked,closeDialog:value=>closed.push(value)};vm.runInNewContext(source.slice(start,end),context);return {looked,closed};}
test('module-owned empty close controls do not reach global dialog handling',()=>{for(const id of [null,'',undefined])assert.deepEqual(click(id),{looked:[],closed:[]});});
test('named native dialogs still close using exact IDs without selector parsing',()=>{const dialog={id:'dialog:with.punctuation',tagName:'DIALOG'};assert.deepEqual(click(dialog.id,dialog),{looked:[dialog.id],closed:[dialog]});});
test('missing targets and non-dialog elements are ignored',()=>{for(const target of [null,{tagName:'DIV'}])assert.equal(click('not-a-dialog',target).closed.length,0);});
test('a protected nonroutine dialog cannot be closed by its close button',()=>{assert.deepEqual(click('maintenanceTaskDialog',{tagName:'DIALOG'},true).closed,[]);});

test('nonroutine backdrop dismisses only a click that started and ended outside',()=>{
 const listeners=new Map();
 let requests=0;
 const dialog={matches:()=>true,getBoundingClientRect:()=>({left:10,right:100,top:10,bottom:100}),requestClose(){requests++;}};
 const body={matches:()=>false};
 const from=source.indexOf('function maintenanceBackdropTarget');
 const to=source.indexOf('function renderPreviewFallback',from);
 vm.runInNewContext(source.slice(from,to),{maintenanceDialogCloseBlocked:()=>false,document:{addEventListener(name,fn){listeners.set(name,fn);}}});
 const pointer=(target,x)=>({target,clientX:x,clientY:x,isPrimary:true,button:0,detail:1});
 listeners.get('pointerdown')(pointer(body,20));
 listeners.get('click')(pointer(dialog,2));
 listeners.get('pointerdown')(pointer(dialog,2));
 listeners.get('pointercancel')();
 listeners.get('click')(pointer(dialog,2));
 listeners.get('pointerdown')(pointer(dialog,2));
 listeners.get('click')(pointer(dialog,20));
 assert.equal(requests,0);
 listeners.get('pointerdown')(pointer(dialog,2));
 listeners.get('click')(pointer(dialog,2));
 assert.equal(requests,1);
});
