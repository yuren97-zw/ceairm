import assert from 'node:assert/strict';
import test from 'node:test';
import { filterReviewedStandards, bindReviewedSearch, standardCandidatePickerHtml, openStandardCandidatePicker, openExecutionStandardPicker } from '../public/maintenance-standard-picker.mjs';
const escape = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const original = { title:'<原工作>',category:'单项工作',chapter:'29',reportExplanation:'原范围\n完整文本' };
const candidates = [{id:'std-one',version:3,title:'<候选>',category:'单项工作',chapter:'29',workScope:'候选范围\n全部显示',aircraftCodes:['A320'],standardHours:1.2}];

test('candidate drawer renders complete scope, aircraft and version with no automatic selection', () => {
  const html = standardCandidatePickerHtml({ title:'选择标准',original,candidates,escapeHtml:escape });
  assert.match(html,/&lt;原工作>/); assert.match(html,/&lt;候选>/);
  assert.ok(html.includes('候选范围\n全部显示'));
  assert.match(html,/A320 · 1.2小时 · V3/);
  assert.ok(!html.includes(' checked'));
  assert.match(html,/data-standard-picker-confirm disabled/);
  assert.doesNotMatch(html,/data-standard-unlisted/);
  const sourceHtml = standardCandidatePickerHtml({
    title:'从已评议数据库选择', original:{}, candidates, escapeHtml:escape, allowUnlistedRegistration:true
  });
  assert.match(sourceHtml,/从已评议数据库选择[\s\S]*新增未收录非例行工作[\s\S]*name="standard-candidate"[\s\S]*确认选用/);
  assert.doesNotMatch(sourceHtml,/std-one|V3/);
  assert.match(sourceHtml,/type="checkbox" name="standard-candidate"/);
  assert.match(sourceHtml,/data-picked-only/);
  assert.match(html,/type="radio" name="standard-candidate"/);
  assert.match(sourceHtml,/reviewed-meta[\s\S]*1.2 h/);
});

test('picker sizes independently, retains context on failure and restores focus after confirmed selection', async t => {
  const beforeDocument = globalThis.document, beforeWindow = globalThis.window;
  t.after(() => { globalThis.document = beforeDocument; globalThis.window = beforeWindow; });
  const listeners = {}, confirm = {}, message = {}, radio = {};
  let removed = false, focused = false, opened = false, accepted = false, expectedVersion=3;
  const opener = { isConnected:true,focus(){focused=true;} };
  const dialog = {
    style:{},setAttribute(){},removeAttribute(){},innerHTML:'',
    addEventListener(name,callback){listeners[name]=callback;},
    querySelector(selector){return selector==='[data-standard-picker-confirm]'?confirm:message;},
    querySelectorAll(){return [confirm,radio];},
    showModal(){opened=true;},close(){listeners.close();},remove(){removed=true;},
    getBoundingClientRect(){return {left:0,right:390,top:100,bottom:700};}
  };
  globalThis.window={innerWidth:390};
  globalThis.document={activeElement:opener,createElement:()=>dialog,body:{append(){}}};
  const picker=openStandardCandidatePicker({parent:{open:true},original,candidates,escapeHtml:escape,onSelect:async standard=>{assert.equal(standard.version,expectedVersion);return accepted;}});
  assert.equal(dialog.style.width,undefined); assert.equal(opened,true);
  listeners.change({target:{name:'standard-candidate',value:'0'}});
  assert.equal(confirm.disabled,false);
  const event={target:{closest:selector=>selector==='[data-standard-picker-confirm]'?{}:null}};
  await listeners.click(event);
  assert.equal(removed,false); assert.match(message.textContent,/选择未保存/);
  expectedVersion=4;picker.setCandidates([{...candidates[0],version:4}]);assert.equal(confirm.disabled,true);
  listeners.change({target:{name:'standard-candidate',value:'0'}});accepted=true; await listeners.click(event);
  assert.equal(removed,true); assert.equal(focused,true);
});

test('reviewed work search uses title or scope, independently matches exact ATA and keeps version identity',()=>{
  const second={...candidates[0],id:'another',category:'工卡指令',title:'全部显示',chapter:'290',version:4};
  const items=[...candidates,second];
  assert.equal(filterReviewedStandards(items,'全部显示','')[0],second);
  assert.deepEqual(filterReviewedStandards(items,'全部显示','２９'),candidates);
  assert.deepEqual(filterReviewedStandards(items,'单项工作',''),[]);
  assert.deepEqual(filterReviewedStandards(items,'','2'),[]);
  assert.deepEqual(filterReviewedStandards(items,'全部显示','29','工卡指令'),[]);
  assert.deepEqual(filterReviewedStandards(items,'全部显示','','工卡指令'),[second]);
  assert.deepEqual(filterReviewedStandards(items,'',''),items);
});

test('search waits for composition, cancels stale changes and resets the previous selection',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const search=new EventTarget(),ata=new EventTarget(),category=new EventTarget(),dialog=new EventTarget(),list={};
  dialog.open=true;
  dialog.querySelector=key=>key.includes('search')?search:key.includes('ata]')?ata:key.includes('category')?category:list;
  search.value=ata.value=category.value='';
  let cleared=0;
  const results=[];
  bindReviewedSearch(dialog,{clearSelection(){cleared++},setCandidates(rows){results.push(rows);return true}},candidates,()=>{});
  search.dispatchEvent(new Event('compositionstart'));
  search.value='hou';search.dispatchEvent(new Event('input'));
  t.mock.timers.tick(500);
  assert.equal(results.length,0);assert.ok(cleared);assert.ok(list.inert);
  search.value='候选';search.dispatchEvent(new Event('compositionend'));
  t.mock.timers.tick(200);
  ata.value='2';ata.dispatchEvent(new Event('input'));
  ata.value='29';ata.dispatchEvent(new Event('input'));
  t.mock.timers.tick(299);assert.equal(results.length,0);
  t.mock.timers.tick(1);assert.deepEqual(results,[candidates]);assert.equal(list.inert,false);
  category.value='工卡指令';category.dispatchEvent(new Event('change'));assert.deepEqual(results.at(-1),[]);
  category.value='';category.dispatchEvent(new Event('change'));assert.deepEqual(results.at(-1),candidates);
  search.value='无结果';search.dispatchEvent(new Event('input'));dialog.dispatchEvent(new Event('close'));
  t.mock.timers.tick(400);assert.equal(results.length,3);
});

const delayed=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixtureParent(){const parent=new EventTarget();parent.open=true;parent.isConnected=true;return parent;}
test('concurrent open for the same parent makes one lookup and stale close cannot apply its response',async()=>{
  const parent=fixtureParent(),gate=delayed();let count=0;
  const options={parent,flightId:'f1',entryPoint:'execute',opener:{},api:()=>{count++;return gate.promise;}};
  const first=openExecutionStandardPicker(options);
  assert.equal(await openExecutionStandardPicker(options),null);
  assert.equal(count,1);
  parent.open=false;parent.dispatchEvent(new Event('close'));gate.resolve({});
  assert.equal(await first,null);
});
test('failed lookup releases the guard; superseded reply does not overwrite the new opportunity',async()=>{
  const parent=fixtureParent();let current='old';
  const old=delayed(),latest=delayed();let calls=0;
  const opts=(flightId,gate)=>({parent,entryPoint:'execute',flightId,opener:{},isCurrent:()=>current===flightId,api:()=>{calls++;return gate.promise;}});
  const cancelled=openExecutionStandardPicker(opts('old',old));
  current='new';const next=openExecutionStandardPicker(opts('new',latest));
  old.reject(new Error('outdated'));assert.equal(await cancelled,null);
  latest.reject(new Error('network'));await assert.rejects(next,/network/);
  const another=delayed(),retry=openExecutionStandardPicker(opts('new',another));assert.equal(calls,3);
  parent.open=false;parent.dispatchEvent(new Event('close'));another.resolve({});
  assert.equal(await retry,null);
});
