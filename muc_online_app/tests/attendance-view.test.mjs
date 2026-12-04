import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAttendanceView} from '../public/attendance-view.mjs';
import {createAttendanceModule} from '../public/attendance.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const summarySeed=()=>({detailLevel:'summary',month:'2026-10',dates:['2026-10-01'],categories:['休息'],people:[{personId:'p',name:'测试',employeeNo:'001',counts:{休息:1},dayCount:1,issueCount:2,overtimeSeconds:null,computedDays:0,uncomputableDays:0}]});
const compactSeed=()=>({...summarySeed(),detailLevel:'compact',people:summarySeed().people.map(p=>({...p,days:[{date:'2026-10-01',category:'休息',issues:[],purposes:[],punchDetails:[],reason:'排班休息',overtime:{seconds:null,status:'无法计算'}}]}))});
test('summary renders without days; overview loads only on demand and ignores late results after destruction',async()=>{
 let calls=0,resolve;const gate=new Promise(r=>resolve=r),s=setup({data:summarySeed(),onLoadOverview:()=>{calls++;return gate;}});
 assert.match(s.content.innerHTML,/测试/);assert.match(s.host.innerHTML,/异常核对/);assert.match(s.host.innerHTML,/>2<em>人日/);assert.equal(calls,0);
 await s.listeners.get('click')({target:s.button({tab:'matrix'})});await flush();assert.equal(calls,1);assert.match(s.content.innerHTML,/正在读取考勤明细/);
 await s.listeners.get('click')({target:s.button({tab:'issues'})});assert.equal(calls,1);s.view.destroy();resolve(compactSeed());await flush();assert.equal(s.host.innerHTML,'');
});
test('lazy overview failure retains summary and can retry; person detail restores complete neighboring dates',async()=>{
 let tries=0,personCalls=0;const s=setup({data:summarySeed(),onLoadOverview:async()=>{if(++tries===1)throw Error('断线');return compactSeed();},onLoadPerson:async()=>{personCalls++;const p=compactSeed().people[0];return {...p,contextDays:[],days:p.days.map(d=>({...d,input:{covered:true},updatedAt:'2026-10-01T00:00:00Z'}))};}});
 await s.listeners.get('click')({target:s.button({tab:'matrix'})});await flush();assert.match(s.content.innerHTML,/明细读取失败：断线/);
 await s.listeners.get('click')({target:{dataset:{},hasAttribute:n=>n==='data-retry-details',closest(){return this;}}});assert.equal(tries,2);assert.match(s.content.innerHTML,/测试/);
 await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});assert.equal(personCalls,1);assert.equal(s.modal.open,true);assert.match(s.modal.innerHTML,/前后3天考勤对照/);
 await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});assert.equal(personCalls,1);s.view.destroy();
});
test('monthly module renders summary before status completes and does not request DingTalk sync or full days',async()=>{
 const s=setup();s.view.destroy();let resolveStatus;const status=new Promise(r=>resolveStatus=r),calls=[];
 const module=createAttendanceModule({host:s.host,hasPermission:()=>true,isActive:()=>true,api:async url=>{calls.push(url);if(url==='/attendance/status')return status;if(url.includes('/attendance/summary?'))return summarySeed();throw Error('Unexpected '+url);}});
 await module.load();assert.match(s.content.innerHTML,/测试/);assert.equal(calls.length,2);assert.ok(calls.some(v=>v.endsWith('&view=summary')));assert.ok(!calls.some(v=>v.includes('/days')||v.includes('/sync')));
 resolveStatus({configuration:{configured:true},runs:[]});await flush();module.destroy();
});
test('rapid deactivation/reactivation discards old monthly response and allows a new load',async()=>{
 const s=setup();s.view.destroy();let active=true,resolveOld,n=0;const old=new Promise(r=>resolveOld=r);
 const module=createAttendanceModule({host:s.host,hasPermission:()=>true,isActive:()=>active,api:async url=>url==='/attendance/status'?{configuration:{configured:true},runs:[]}:++n===1?old:summarySeed()});
 const first=module.load();active=false;module.setActive(false);active=true;module.setActive(true);await flush();assert.equal(n,2);assert.match(s.content.innerHTML,/测试/);
 resolveOld({...summarySeed(),people:[]});await first;assert.match(s.content.innerHTML,/测试/);module.destroy();
});
function setup(options={}){
 const listeners=new Map(),doc={activeElement:null,body:{style:{position:'',top:'',left:'',width:'',overflow:''}},documentElement:{style:{overflow:''}},defaultView:{scrollX:0,scrollY:240,scrollTo(x,y){this.scrollX=x;this.scrollY=y;}}};let value='',columnsOpen=false;const content={html:'',get innerHTML(){return this.html;},set innerHTML(v){this.html=v;columnsOpen=/<details class="att-columns" open/.test(v);},insertAdjacentHTML(_where,text){this.html+=text;}};
 const query={dataset:{filter:'query'},selectionStart:0,selectionEnd:0,get value(){return value;},set value(v){value=v;},matches:s=>s==='[data-filter="query"]',focus(){doc.activeElement=query;},setSelectionRange(a,b){query.selectionStart=a;query.selectionEnd=b;}};
 const modalEvents=new Map();const modal={innerHTML:'',open:false,scrollTop:0,showModal(){this.open=true;},close(){this.open=false;modalEvents.get('close')?.();},addEventListener(n,f){modalEvents.set(n,f);}};
 const details={get open(){return columnsOpen;},set open(v){columnsOpen=v;},isConnected:true,matches:s=>s==='.att-columns'};
 const host={ownerDocument:doc,html:'',get innerHTML(){return this.html;},set innerHTML(v){this.html=v;value=v.match(/data-filter="query"[^>]*value="([^"]*)"/)?.[1]||'';columnsOpen=/<details class="att-columns" open/.test(v);doc.activeElement=null;},querySelector(s){return s==='#attContent'?content:s==='[data-filter="query"]'?query:s==='.att-columns'?details:s==='[data-export-scope]'?{value:'filtered'}:s==='dialog'?modal:null;},querySelectorAll(){return [];},addEventListener(n,f){listeners.set(n,f);},removeEventListener(n){listeners.delete(n);}};
 const data={people:[{personId:'a',name:'张三',employeeNo:'001',days:[],counts:{},overtimeSeconds:null},{personId:'b',name:'李四',employeeNo:'002',days:[],counts:{},overtimeSeconds:null}],dates:[],categories:['白班','缺卡'],month:'2026-10',ruleVersion:'test'};
 const view=mountAttendanceView(host,options.data||data,options);
 const input=(v,event={})=>{value=v;query.selectionStart=query.selectionEnd=v.length;doc.activeElement=query;listeners.get('input')({target:query,...event});};
 const button=dataset=>({dataset,hasAttribute:n=>n==='data-clear'&&dataset.clear!==undefined,closest(){return this;},isConnected:true});
 return {view,host,query,content,details,modal,modalEvents,input,listeners,button};
}
test('compact header keeps only month beside the title in live and offline views',()=>{
 for(const offline of [false,true]){
  const s=setup({offline,canExport:true,canSync:true});
  assert.match(s.host.innerHTML,/<div class="att-title"><h1>考勤管理<\/h1><span class="att-month">2026-10<\/span><\/div>/);
  assert.doesNotMatch(s.host.innerHTML,/att-eyebrow|每人每天唯一归类|attendance-api-1\.0/);
  assert.equal(s.host.innerHTML.includes('data-month'),!offline);
  assert.match(s.host.innerHTML,/data-export="xlsx"/);
  s.view.destroy();
 }
});
test('missing records open on demand, show corrections by default and preserve monthly totals when drilling down',async()=>{
 const base={personId:'p',name:'测试',employeeNo:'001',date:'2026-10-01',department:'一部门',team:'一组',planned:1790812800000,type:'OffDuty'};
 const pending={...base,current:true,status:'pending',hasHistory:true};
 const corrected={...base,date:'2026-10-02',current:false,status:'corrected'};
 const offset={...base,date:'2026-10-03',current:true,status:'offset'};
 let loads=0;
 const s=setup({data:summarySeed(),onLoadMissingRecords:async()=>{loads++;return {rows:[pending,offset,corrected],statuses:{pending:'待审批',offset:'已抵消',corrected:'源记录已更正'}};},
  onMissingHistory:async()=>({attempts:[{status:'pending',note:'本人说明 <示例>',reason:'审批意见示例',activity:[]}]})});
 assert.equal(loads,0);
 await s.listeners.get('click')({target:s.button({tab:'missing-records'})});await flush();
 assert.equal(loads,1);
 assert.match(s.content.innerHTML,/待跟进.*待审批.*处理记录.*源记录已更正/s);
 assert.match(s.content.innerHTML,/原始缺卡 <strong>2<\/strong>/);
 await s.listeners.get('click')({target:s.button({missingMetric:'remaining'})});
 assert.match(s.content.innerHTML,/原始缺卡 <strong>2<\/strong>/);
 assert.doesNotMatch(s.content.innerHTML,/2026-10-02|2026-10-03/);
 await s.listeners.get('click')({target:s.button({missingDetail:'0'})});
 assert.match(s.modal.innerHTML,/申请说明：本人说明 &lt;示例&gt;/);
 assert.match(s.modal.innerHTML,/审批意见：审批意见示例/);
 s.view.destroy();
});
test('sync view keeps task history and warnings without the removed service status text',()=>{
 const s=setup({initialState:{tab:'sync'},status:{configuration:{enabled:true,configured:true,eventsEnabled:true,eventScopeConfigured:true},hybrid:{stream:{connected:true},requestWarning:true},runs:[{from:'2026-10-01',to:'2026-10-02',status:'completed',source:'daily',counts:{done:2}}]}});
 assert.match(s.content.innerHTML,/2026-10-01 至 2026-10-02/);
 assert.match(s.content.innerHTML,/本月请求达到4万提醒线/);
 assert.doesNotMatch(s.content.innerHTML,/北京时间每天12:30|定时同步：|接口配置：|本月调用：|队列执行：|事件接收：|Stream连接：|本月接口请求量包含|出差事由字段：/);
 s.view.destroy();
});
test('search debounces 300ms, keeps focus/caret, clears immediately and ignores intermediate IME input',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const s=setup();s.input('张');t.mock.timers.tick(299);assert.match(s.content.innerHTML,/李四/);
 s.input('张三');t.mock.timers.tick(299);assert.match(s.content.innerHTML,/李四/);t.mock.timers.tick(1);assert.ok(!s.content.innerHTML.includes('李四'));assert.equal(s.host.ownerDocument.activeElement,s.query);assert.equal(s.query.selectionStart,2);
 s.input('');assert.match(s.content.innerHTML,/李四/);
 s.listeners.get('compositionstart')({target:s.query});s.input('李',{isComposing:true});t.mock.timers.tick(1000);assert.match(s.content.innerHTML,/张三/);
 s.listeners.get('compositionend')({target:s.query});t.mock.timers.tick(300);assert.ok(!s.content.innerHTML.includes('张三'));assert.match(s.content.innerHTML,/李四/);s.view.destroy();
});
test('bulk and individual column selection keep the panel open and preserve selection in view state',async()=>{
 const s=setup();s.details.open=true;
 await s.listeners.get('click')({target:s.button({columnsAction:'none'})});assert.equal(s.details.open,true);assert.equal(s.view.getState().columns.size,0);assert.match(s.content.innerHTML,/姓名／工号/);
 await s.listeners.get('click')({target:s.button({columnsAction:'all'})});assert.equal(s.view.getState().columns.size,2);assert.equal(s.details.open,true);
 s.listeners.get('change')({target:{dataset:{column:'缺卡'},checked:false,hasAttribute:()=>false}});assert.equal(s.details.open,true);assert.equal(s.view.getState().columns.has('缺卡'),false);s.view.destroy();
});
test('export uses the newest pending query and detached view timers cannot render after destruction',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let filters;const s=setup({canExport:true,onExport:async(_format,_scope,value)=>{filters=value;}});s.input('002');
 await s.listeners.get('click')({target:s.button({export:'xlsx'})});assert.equal(filters.query,'002');assert.match(s.content.innerHTML,/张三/);
 s.view.destroy();const html=s.host.innerHTML;t.mock.timers.tick(1000);assert.equal(s.host.innerHTML,html);
});
test('day popup only replaces source code with seven-day context, locks background and restores it on close or destruction',async()=>{
 const {classifyDay}=await import('../attendance-rules.mjs');const now=Date.parse('2026-10-23T12:00:00+08:00');
 const make=date=>{const input={date,covered:true,rest:true,points:[],punches:[],approvals:[]};return {...classifyDay(input,now),input,updatedAt:'2026-10-23T01:00:00Z'};};
 const data={people:[{personId:'p',name:'测试',employeeNo:'001',days:[make('2026-10-01')],contextDays:[make('2026-09-28'),make('2026-09-29'),make('2026-09-30')],counts:{休息:1},overtimeSeconds:null}],dates:['2026-10-01'],categories:['休息'],month:'2026-10',ruleVersion:'test',generatedAt:new Date(now).toISOString()};
 const s=setup({data});await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});
 assert.equal(s.modal.open,true);assert.match(s.modal.innerHTML,/上下班打卡/);assert.match(s.modal.innerHTML,/加班时间（下班后）/);assert.match(s.modal.innerHTML,/出差事由/);assert.ok(!s.modal.innerHTML.includes('排班、打卡与审批依据'));assert.match(s.modal.innerHTML,/2026-09-28 至 2026-10-04/);assert.equal((s.modal.innerHTML.match(/aria-current="date"/g)||[]).length,1);assert.ok(s.modal.innerHTML.indexOf('前后3天考勤对照')>s.modal.innerHTML.indexOf('最近成功同步'));
 assert.equal(s.host.ownerDocument.body.style.position,'fixed');assert.equal(s.host.ownerDocument.body.style.top,'-240px');assert.equal(s.host.ownerDocument.documentElement.style.overflow,'hidden');
 await s.listeners.get('click')({target:{dataset:{},hasAttribute:n=>n==='data-close',closest(){return this;}}});assert.equal(s.modal.open,false);assert.equal(s.host.ownerDocument.body.style.position,'');assert.equal(s.host.ownerDocument.defaultView.scrollY,240);
 await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});s.modal.close();assert.equal(s.host.ownerDocument.body.style.position,'');await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});s.view.destroy();assert.equal(s.host.ownerDocument.body.style.position,'');assert.equal(s.host.ownerDocument.documentElement.style.overflow,'');
});
test('day popup summarizes approval and trip information with audit details collapsed',async()=>{
 const data={...compactSeed(),detailLevel:'full'};
 const day=data.people[0].days[0],reason='机型实做 <模拟>';
 const start=Date.parse('2026-10-01T08:00:00+08:00'),end=Date.parse('2026-10-03T18:00:00+08:00');
 day.approvalPlans=[{id:'trip-1',kind:'出差',state:'approved',reason,history:[{state:'pending'}]}];
 day.purposes=[{id:'trip-1',category:'培训',status:'ok',keywords:['实做'],reason,start,end},{id:'trip-2',status:'permission_denied'}];
 const s=setup({data});await s.listeners.get('click')({target:s.button({day:'p|2026-10-01'})});
 const html=s.modal.innerHTML;
 assert.match(html,/当前日期审批.*出差.*已批准.*<details><summary>审批详情<\/summary>/s);
 assert.match(html,/出差事由.*培训.*机型实做 &lt;模拟&gt;.*2026-10-01 08:00:00 至 2026-10-03 18:00:00/s);
 assert.equal((html.match(/机型实做/g)||[]).length,1);
 assert.match(html,/<details><summary>判定依据<\/summary><small>审批编号 trip-1 · 命中关键词 实做/);
 assert.match(html,/事由读取权限不足/);
 assert.doesNotMatch(html,/有效申请\d+单|读取状态：ok/);
 s.view.destroy();
});
test('calendar context is always seven dates, crosses year boundaries and distinguishes absent snapshot data',async()=>{
 const {attendanceNeighborDays}=await import('../public/attendance-presentation.mjs');
 const days=attendanceNeighborDays({days:[]},'2027-01-01',{offline:true,today:'2027-01-02'});assert.equal(days.length,7);assert.equal(days[0].date,'2026-12-29');assert.equal(days.at(-1).date,'2027-01-04');assert.equal(days[0].category,'快照未包含');assert.equal(days.at(-1).category,'未来日期');
 assert.equal(attendanceNeighborDays({days:[]},'2026-09-01',{today:'2026-10-23'})[0].category,'不在同步范围');
});
test('partial category selection is OR, resets pagination, updates cards and only filters summary',async()=>{
 const people=[['a',{缺卡:1},60],['b',{迟到:2},120],['c',{缺卡:1,迟到:1},180],['d',{缺卡:0},240]].map(([personId,counts,overtimeSeconds])=>({personId,name:'人员'+personId,employeeNo:personId,department:'航线',team:'一组',counts,overtimeSeconds,uncomputableDays:1,days:[{date:'2026-09-01',category:'休息',reason:'',issues:[]}]}));
 const data={people,categories:['白班','缺卡','迟到'],dates:['2026-09-01'],month:'2026-09',ruleVersion:'test'};
 let filters;const s=setup({data,canExport:true,onExport:async(_f,_s,value)=>{filters=value;}});
 assert.match(s.content.innerHTML,/4人/);assert.match(s.host.innerHTML,/0小时10分/);
 await s.listeners.get('click')({target:s.button({columnsAction:'none'})});assert.match(s.content.innerHTML,/4人/);
 s.details.open=true;
 s.listeners.get('change')({target:{dataset:{column:'缺卡'},checked:true,hasAttribute:()=>false}});
 assert.match(s.content.innerHTML,/2人/);assert.ok(!s.content.innerHTML.includes('人员b'));assert.ok(!s.content.innerHTML.includes('人员d'));assert.match(s.host.innerHTML,/0小时4分/);assert.equal(s.details.open,true);
 s.listeners.get('change')({target:{dataset:{column:'迟到'},checked:true,hasAttribute:()=>false}});
 assert.match(s.content.innerHTML,/3人/);assert.ok(s.content.innerHTML.includes('人员b'));assert.ok(!s.content.innerHTML.includes('人员d'));assert.match(s.host.innerHTML,/0小时6分/);
 await s.listeners.get('click')({target:s.button({export:'xlsx'})});assert.deepEqual(filters.categories,['缺卡','迟到']);
 const restored=setup({data,initialState:s.view.getState()});assert.match(restored.content.innerHTML,/3人/);restored.view.destroy();
 await s.listeners.get('click')({target:s.button({tab:'matrix'})});assert.match(s.content.innerHTML,/4人/);
 await s.listeners.get('click')({target:s.button({export:'html'})});assert.equal(filters.categories,undefined);
 await s.listeners.get('click')({target:s.button({tab:'summary'})});assert.match(s.content.innerHTML,/3人/);
 s.listeners.get('change')({target:{dataset:{column:'白班'},checked:true,hasAttribute:()=>false}});assert.match(s.content.innerHTML,/4人/);
 await s.listeners.get('click')({target:s.button({export:'xlsx'})});assert.equal(filters.categories,undefined);s.view.destroy();
 const many=setup({data:{...data,people:Array.from({length:65},(_,i)=>({...people[i%4],personId:String(i)}))},initialState:{page:3}});
 assert.equal(many.view.getState().page,3);many.listeners.get('change')({target:{dataset:{column:'白班'},checked:false,hasAttribute:()=>false}});assert.equal(many.view.getState().page,1);many.view.destroy();
});
test('category predicate combines with personnel filters without treating absent or zero counts as positive',async()=>{
 const {attendanceCategorySelection,attendanceMatchesCategories}=await import('../public/attendance-presentation.mjs');
 assert.deepEqual(attendanceCategorySelection(['A','B'],new Set(['A','B'])),[]);assert.deepEqual(attendanceCategorySelection(['A','B'],new Set()),[]);
 for(const counts of [{},{A:0},{A:null},{B:0}])assert.equal(attendanceMatchesCategories({counts},['A','B']),false);
 assert.equal(attendanceMatchesCategories({counts:{A:0,B:1}},['A','B']),true);
 const s=setup({data:{people:[{personId:'a',name:'甲',employeeNo:'001',department:'一部',counts:{缺卡:1},days:[]},{personId:'b',name:'乙',employeeNo:'002',department:'二部',counts:{缺卡:1},days:[]}],categories:['缺卡','白班'],dates:[],month:'2026-09'},initialState:{columns:new Set(['缺卡']),department:'一部'}});
 assert.match(s.content.innerHTML,/甲/);assert.ok(!s.content.innerHTML.includes('乙'));s.view.destroy();
});
test('zero catalog columns show all people when fully selected and no people when selecting an unused leave',async()=>{
 const data={people:[{personId:'a',name:'甲',employeeNo:'001',days:[],counts:{白班:1},overtimeSeconds:null}],dates:[],month:'2026-09',categories:['白班','病假','事假'],historyWarning:'历史覆盖示例',overtimeNote:'累计算法示例',leaveTypes:{names:['病假','事假'],status:'ready',lastSyncedAt:'2026-10-01T00:00:00Z'}};
 const s=setup({data});assert.match(s.content.innerHTML,/甲/);assert.match(s.content.innerHTML,/病假/);assert.match(s.content.innerHTML,/事假/);assert.ok(!s.host.innerHTML.includes('按钉钉企业目录固定展示'));
 await s.listeners.get('click')({target:s.button({tab:'sync'})});assert.doesNotMatch(s.host.innerHTML,/按钉钉企业目录固定展示|历史覆盖示例|累计算法示例/);assert.match(s.host.innerHTML,/本次读取/);assert.match(s.host.innerHTML,/假期目录最近更新/);
 await s.listeners.get('click')({target:s.button({tab:'summary'})});assert.ok(!s.host.innerHTML.includes('按钉钉企业目录固定展示'));
 await s.listeners.get('click')({target:s.button({columnsAction:'none'})});s.listeners.get('change')({target:{dataset:{column:'病假'},checked:true,hasAttribute:()=>false}});assert.match(s.content.innerHTML,/当前条件没有数据/);assert.match(s.content.innerHTML,/0人/);s.view.destroy();
 const missing=setup({data:{...data,leaveTypes:{names:['事假'],status:'unavailable',error:'缺少权限'}}});assert.ok(!missing.host.innerHTML.includes('完整假期目录尚未读取'));await missing.listeners.get('click')({target:missing.button({tab:'sync'})});assert.match(missing.host.innerHTML,/完整假期目录尚未读取/);missing.view.destroy();
});
test('summary page size supports 20/50/100, resets page and leaves matrix at 30 with full-scope cards',async()=>{
 const people=Array.from({length:105},(_,i)=>({personId:String(i),name:'人'+i,employeeNo:String(i),days:[],counts:{},overtimeSeconds:60}));
 const s=setup({data:{people,categories:['白班'],dates:[],displaySettings:{categoryOrder:[],pageSize:20},month:'2026-09'}});
 assert.match(s.content.innerHTML,/1 \/ 6 · 105人/);assert.match(s.host.innerHTML,/1小时45分/);
 await s.listeners.get('click')({target:s.button({page:'1'})});assert.match(s.content.innerHTML,/2 \/ 6/);
 s.listeners.get('change')({target:{value:'50',hasAttribute:n=>n==='data-page-size'}});assert.match(s.content.innerHTML,/1 \/ 3 · 105人/);assert.equal(s.view.getState().pageSize,50);
 s.listeners.get('change')({target:{value:'100',hasAttribute:n=>n==='data-page-size'}});assert.match(s.content.innerHTML,/1 \/ 2 · 105人/);
 await s.listeners.get('click')({target:s.button({page:'1'})});assert.match(s.content.innerHTML,/人104/);assert.ok(!s.content.innerHTML.includes('>人99<'));
 await s.listeners.get('click')({target:s.button({tab:'matrix'})});assert.match(s.content.innerHTML,/1 \/ 4 · 105人/);assert.ok(!s.content.innerHTML.includes('data-page-size'));s.view.destroy();
});
test('fixed order removes all movement controls and only admin can save default rows; failure retains row size',async()=>{
 const data={people:[{personId:'1',name:'测试',counts:{白班:1},days:[],overtimeSeconds:null}],categories:['缺卡','病假','白班'],dates:[],month:'2026-09',displaySettings:{categoryOrder:['缺卡','病假','白班'],pageSize:20,canManage:true}};
 let saved;const s=setup({data,onSaveDisplaySettings:async v=>{saved=v;return {...v,canManage:true};}});s.details.open=true;
 assert.ok(!/data-order-action|data-move-column|att-order-list/.test(s.content.innerHTML));assert.ok(s.content.innerHTML.indexOf('data-column="白班"')<s.content.innerHTML.indexOf('data-column="缺卡"'));assert.ok(s.content.innerHTML.indexOf('data-save-page-size')>s.content.innerHTML.indexOf('att-pagination'));
 s.listeners.get('change')({target:{value:'50',hasAttribute:n=>n==='data-page-size'}});
 const saveButton={dataset:{},hasAttribute:n=>n==='data-save-page-size',closest(){return this;}};
 await s.listeners.get('click')({target:saveButton});assert.deepEqual(saved,{pageSize:50});assert.match(s.content.innerHTML,/默认行数已保存/);s.view.destroy();
 const f=setup({data,onSaveDisplaySettings:async()=>{throw Error('网络中断');}});f.listeners.get('change')({target:{value:'100',hasAttribute:n=>n==='data-page-size'}});await f.listeners.get('click')({target:saveButton});assert.equal(f.view.getState().pageSize,100);assert.match(f.content.innerHTML,/保存失败.*当前行数已保留/);f.view.destroy();
 const r=setup({data:{...data,displaySettings:{pageSize:20,canManage:false}}});assert.ok(!r.content.innerHTML.includes('data-save-page-size'));r.view.destroy();
});
test('fixed order ignores legacy preferences, unknown names sort before final neutral states and new categories start selected',async()=>{
 const {attendanceOrderedCategories,attendanceFixedCategoryOrder,attendanceRefreshColumns}=await import('../public/attendance-presentation.mjs');
 assert.deepEqual(attendanceOrderedCategories([...attendanceFixedCategoryOrder].reverse(),['夜班','白班']),attendanceFixedCategoryOrder);
 const extra=['新乙','新甲'];const sorted=attendanceOrderedCategories(['无记录',...extra,'未来日期','夜班','白班','休息']);assert.deepEqual(sorted.slice(0,3),['白班','休息','夜班']);assert.deepEqual(sorted.slice(-2),['无记录','未来日期']);assert.deepEqual(sorted.slice(3,-2),[...extra].sort((a,b)=>a.localeCompare(b,'zh-CN')));
 const refreshed=attendanceRefreshColumns(['白班','缺卡','新增假种'],new Set(['白班','缺卡']),new Set(['缺卡']));assert.deepEqual([...refreshed],['缺卡','新增假种']);assert.equal(attendanceRefreshColumns(['白班','缺卡'],new Set(['白班','缺卡']),new Set(),true).size,2);
});
test('all and only positive category counts get color labels including normal, leave, abnormal and neutral',()=>{
 const categories=['白班','缺卡','病假','无记录','未来日期','新类别'];const data={people:[{personId:'a',name:'甲',counts:Object.fromEntries(categories.map(c=>[c,1])),days:[],overtimeSeconds:null},{personId:'b',name:'乙',counts:{},days:[],overtimeSeconds:null}],categories,dates:[],month:'2026-09',leaveTypes:{names:['病假'],status:'ready'}};
 const s=setup({data});assert.equal((s.content.innerHTML.match(/class="att-link att-count-positive"/g)||[]).length,categories.length);assert.equal((s.content.innerHTML.match(/class="att-link "/g)||[]).length,categories.length);assert.match(s.content.innerHTML,/天数合计/);assert.match(s.content.innerHTML,/已计算／无法计算/);s.view.destroy();
});
test('positive headings use all filtered people across pages and reset when the positive person is filtered out',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const data={people:Array.from({length:21},(_,i)=>({personId:String(i),name:'人员'+i,employeeNo:'P'+i,department:i===20?'B':'A',days:[],counts:i===20?{'白班':1,'缺卡':2,'病假':1}:{},overtimeSeconds:null})),categories:['白班','缺卡','病假','夜班'],dates:[],month:'2026-10',leaveTypes:{names:['病假']}};
 const s=setup({data});const headings=()=>s.content.innerHTML.match(/<thead>([\s\S]*?)<\/thead>/)[1];
 for(const c of ['白班','缺卡','病假'])assert.match(headings(),new RegExp('class="att-positive-heading"[^>]*>'+c+'</span>'));
 assert.match(headings(),/<th>夜班<\/th>/);assert.ok(!headings().includes('att-abnormal-heading'));
 const first=headings();await s.listeners.get('click')({target:s.button({page:'1'})});assert.equal(headings(),first);
 s.input('P0');t.mock.timers.tick(300);assert.ok(!headings().includes('att-positive-heading'));assert.match(headings(),/<th>缺卡<\/th>/);
 s.input('不存在');t.mock.timers.tick(300);assert.ok(!headings().includes('att-positive-heading'));
 s.input('');t.mock.timers.tick(300);assert.equal(headings(),first);s.view.destroy();
});

test('summary folds separated zero leave columns into one narrow column and restores original order',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const people=Array.from({length:21},(_,i)=>({personId:String(i),name:'人员'+i,employeeNo:'P'+i,days:[],counts:i===20?{病假:1}:{事假:null},pendingCounts:{陪产假:1},overtimeSeconds:3600}));
 const names=['调休','公休假','婚假','病假','事假','陪产假','探亲假'];
 const data={month:'2026-10',dates:[],people,categories:['出差','派驻',...names],leaveTypes:{names}};
 const s=setup({data});
 const headings=()=>s.content.innerHTML.match(/<thead>([\s\S]*?)<\/thead>/)[1];
 assert.match(headings(),/<th>出差<\/th><th>累计时间<\/th><th>派驻<\/th>/);
 assert.match(s.content.innerHTML,/<td>1小时0分<\/td>/);
 assert.match(headings(),/<th class="att-folded-leave-column"><button[^>]* aria-expanded="false" aria-label="展开 4 个零值假期列"[^>]*>▸ 4<\/button><\/th>/);
 assert.equal((headings().match(/data-leave-fold/g)||[]).length,1);
 assert.match(s.content.innerHTML,/<td class="att-folded-leave-column"><\/td>/);
 assert.match(headings(),/>病假<\/span>/);
 assert.doesNotMatch(headings(),/<th>探亲假<\/th>/);
 assert.match(headings(),/<th>事假<\/th><th>陪产假<\/th>/);
 await s.listeners.get('click')({target:s.button({leaveFold:''})});
 assert.match(headings(),/调休<br>.*aria-expanded="true"[^>]*>▾ 收起.*<th>公休假<\/th><th>婚假<\/th>.*病假.*<th>事假<\/th><th>陪产假<\/th><th>探亲假<\/th>/);
 assert.doesNotMatch(headings(),/att-folded-leave-column/);
 await s.listeners.get('click')({target:s.button({page:'1'})});
 assert.match(headings(),/aria-expanded="true"/);
 const nextMonth=setup({data:{...data,month:'2026-11'},initialState:s.view.getState()});
 assert.match(nextMonth.content.innerHTML,/aria-expanded="false" aria-label="展开 4 个零值假期列"/);
 nextMonth.view.destroy();
 await s.listeners.get('click')({target:s.button({leaveFold:''})});
 s.input('P0');t.mock.timers.tick(300);
 assert.match(headings(),/aria-label="展开 5 个零值假期列"[^>]*>▸ 5<\/button>/);
 assert.doesNotMatch(headings(),/>病假<\//);
 assert.match(s.content.innerHTML,/<td>—<\/td>/);
 s.view.destroy();
});

test('permanently excluded leave cannot return through fixed order, unknown categories, refreshed selections or catalog descriptions',async()=>{const {attendanceFixedCategoryOrder,attendanceOrderedCategories,attendanceRefreshColumns,attendanceLeaveCatalogText}=await import('../public/attendance-presentation.mjs');assert.ok(!attendanceFixedCategoryOrder.includes('新冠关爱假'));assert.deepEqual(attendanceOrderedCategories(['新冠关爱假','外出','跟班','出差']),['外出','跟班','出差']);assert.ok(!attendanceRefreshColumns(['新冠关爱假','婚假'],new Set(),new Set(),true).has('新冠关爱假'));assert.ok(!attendanceLeaveCatalogText({names:['新冠关爱假','婚假'],status:'ready'}).includes('新冠关爱假'));});

test('pending approval count preserves layout, colors and actual total; click splits actual and pending dates',async()=>{
 const s=setup({data:{people:[{personId:'a',name:'张三',employeeNo:'001',days:[{date:'2026-10-30',category:'未来日期',pendingCategories:['外出'],input:{},purposes:[],punchDetails:[],overtime:{seconds:null},reason:'未来',issues:[]}],counts:{未来日期:1},pendingCounts:{外出:1},displayCounts:{未来日期:1,外出:1},approvalPlans:[{id:'a',category:'外出',state:'approved',dates:['2026-10-30'],reason:'safe'}],overtimeSeconds:null}],dates:['2026-10-30'],categories:['外出','未来日期'],month:'2026-10',approvalPlanStatus:{enabled:true}}});
 assert.match(s.content.innerHTML,/带圆点的数字含已批准待复核记录/);assert.match(s.content.innerHTML,/data-count="a\|外出">1<span class="att-plan-dot"/);
 await s.listeners.get('click')({target:s.button({count:'a|外出'})});assert.match(s.modal.innerHTML,/已核实／当前考勤结果 0天/);assert.match(s.modal.innerHTML,/已批准待复核 1天/);assert.match(s.modal.innerHTML,/2026-10-30/);s.view.destroy();
});
import {attendanceDirectoryExcludedHtml} from '../public/attendance-view.mjs';
test('directory exclusions have a separate escaped informational section, not a success or identity error',()=>{
 assert.equal(attendanceDirectoryExcludedHtml([]),'');
 const html=attendanceDirectoryExcludedHtml([{topic:'attendance_check_record',count:12},{topic:'<script>',count:1}]);
 assert.match(html,/未在当前授权目录内/);assert.match(html,/不计入考勤或同步失败/);assert.match(html,/员工打卡：12条/);assert.doesNotMatch(html,/<script>/);
});

test('extended 2025 public leave is permanently excluded from discovery and choices',async()=>{const {attendanceCategoryAllowed,attendanceFixedCategoryOrder,attendanceOrderedCategories}=await import('../public/attendance-presentation.mjs');const {leaveGroup}=await import('../public/attendance-leave-model.mjs');const name='公休假（2025年度延长）';assert.equal(attendanceCategoryAllowed(name),false);assert.equal(attendanceFixedCategoryOrder.includes(name),false);assert.deepEqual(attendanceOrderedCategories([name,'公休假','新冠关爱假']),['公休假']);assert.equal(leaveGroup(name),null);assert.equal(leaveGroup('固定班制公休假'),'公休假');});

test('unverified single schedule point is displayed only as actual attendance in personal detail',async()=>{
 const {classifyDay}=await import('../attendance-rules.mjs');
 const {scheduleDisplay}=await import('../attendance-schedule-display.mjs');
 const date='2026-12-02',now=Date.parse(date+'T23:30:00+08:00');
 const on=Date.parse(date+'T11:45:25+08:00'),off=Date.parse(date+'T21:39:15+08:00');
 const input={date,covered:true,rest:false,scheduleRestFlags:['N'],points:[{type:'OnDuty',planned:on,planId:'pseudo',shiftId:'',shiftVersion:''}],punches:[
  {type:'OnDuty',planId:'pseudo',planned:on,actual:on,source:'USER',timeResult:'Normal'},
  {type:'OffDuty',planned:off,actual:off,source:'USER',timeResult:'Normal'}
 ]};
 const day={...classifyDay(input,now),input};
 day.scheduleDisplay=scheduleDisplay(day,new Map());
 assert.equal(day.category,'待核对');assert.equal(day.overtime.seconds,null);
 const data={people:[{personId:'p',name:'测试',days:[day],counts:{待核对:1},overtimeSeconds:null}],dates:[date],categories:['待核对'],month:'2026-12',generatedAt:new Date(now).toISOString()};
 const s=setup({data,initialState:{tab:'person'}});
 const cells=html=>[...html.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match=>match[1]);
 const list=cells(s.content.innerHTML);
 assert.equal(list[2],'排班待核对');assert.equal(list[4],'—');assert.equal(list[6],'—');
 assert.match(list[5],/11:45:25/);assert.match(list[7],/21:39:15/);
 await s.listeners.get('click')({target:s.button({day:`p|${date}`})});
 assert.match(s.modal.innerHTML,/<h3>排班<\/h3>排班待核对<h3>上下班打卡<\/h3>/);
 const current=s.modal.innerHTML.match(/<tr[^>]*aria-current="date"[^>]*>(.*?)<\/tr>/s)[1];
 assert.equal(cells(current)[2],'排班待核对');
 assert.match(cells(current)[3],/11:45:25.*21:39:15/);
 s.view.destroy();
});

test('conflicting rest and work schedules preserve distinct valid punches in personal details',async()=>{
 const {classifyDay}=await import('../attendance-rules.mjs');
 const {scheduleDisplay}=await import('../attendance-schedule-display.mjs');
 const date='2026-11-13',at=time=>Date.parse(date+'T'+time+'+08:00'),now=at('23:00:00');
 const points=[{type:'OnDuty',planned:at('09:19:05'),planId:'on'},{type:'OffDuty',planned:at('10:28:31'),planId:'off'}];
 const valid=points.map(p=>({...p,actual:p.planned,source:'USER',timeResult:'Normal'}));
 const input={date,covered:true,rest:true,scheduleConflict:true,scheduleRestFlags:['Y','N','N'],points,punches:[
  ...valid,...valid.map(p=>({...p,planned:p.planned-5000})),
  {type:'OnDuty',actual:at('08:15:00'),source:'SYSTEM',timeResult:'Normal'},
  {type:'OffDuty',actual:at('22:15:00'),source:'USER',timeResult:'NotSigned'},
  {type:'OnDuty',actual:at('08:16:00'),source:'USER',valid:false,timeResult:'Normal'}
 ]};
 const day={...classifyDay(input,now),input};
 day.scheduleDisplay=scheduleDisplay(day,new Map());
 assert.equal(day.category,'待核对');
 assert.equal(day.overtime.seconds,null);
 assert.deepEqual(day.missingPunchPoints,[]);
 assert.ok(day.punchDetails.every(p=>p.actual===null||p.status==='未配对'));
 assert.deepEqual(day.scheduleDisplay.points,[]);
 assert.deepEqual(day.scheduleDisplay.actualPunches.map(p=>[p.type,p.planned,p.actual,p.rawStatus]),[
  ['OnDuty',null,at('09:19:05'),['Normal']],['OffDuty',null,at('10:28:31'),['Normal']]
 ]);
 assert.equal(scheduleDisplay({...day,category:'未来日期'},new Map()).actualPunches,undefined);
 assert.equal(scheduleDisplay({...day,input:{...input,covered:false}},new Map()).actualPunches,undefined);
 const data={people:[{personId:'p',name:'测试',days:[day],counts:{待核对:1},overtimeSeconds:null}],dates:[date],categories:['待核对'],month:'2026-11',generatedAt:new Date(now).toISOString()};
 const s=setup({data,initialState:{tab:'person'}});
 const cells=html=>[...html.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match=>match[1]);
 const list=cells(s.content.innerHTML);
 assert.equal(list[2],'排班待核对');assert.equal(list[4],'—');assert.equal(list[6],'—');
 assert.match(list[5],/09:19:05<small>有效打卡（排班待核对）/);
 assert.match(list[7],/10:28:31<small>有效打卡（排班待核对）/);
 await s.listeners.get('click')({target:s.button({day:`p|${date}`})});
 const detail=s.modal.innerHTML.split('<h3>上下班打卡</h3>')[1].split('<h3>加班时间')[0];
 assert.match(detail,/<td>上班<\/td><td>—<\/td><td>2026-11-13 09:19:05<\/td><td>有效打卡（排班待核对）<\/td><td>正常<\/td>/);
 assert.match(detail,/<td>下班<\/td><td>—<\/td><td>2026-11-13 10:28:31<\/td><td>有效打卡（排班待核对）<\/td><td>正常<\/td>/);
 const current=s.modal.innerHTML.match(/<tr[^>]*aria-current="date"[^>]*>(.*?)<\/tr>/s)[1];
 assert.equal(cells(current)[2],'排班待核对');
 assert.match(cells(current)[3],/09:19:05.*10:28:31/);
 assert.doesNotMatch(s.modal.innerHTML,/08:15:00|08:16:00|22:15:00/);
 s.view.destroy();
});

test('a confirmed rest-day punch appears in the personal list and day details without a plan',async()=>{
 const {classifyDay}=await import('../attendance-rules.mjs');
 const date='2026-11-09',actual=Date.parse(date+'T08:51:16+08:00'),now=Date.parse('2026-11-19T12:00:00+08:00');
 const input={date,covered:true,rest:true,scheduleConflict:true,scheduleRestFlags:['N','Y'],points:[{type:'OnDuty',planned:actual,shiftId:'',shiftVersion:''}],punches:[{type:'OnDuty',actual,source:'USER'}],approvals:[]};
 const previous={date:'2026-11-08',covered:true,points:[{type:'OnDuty',planned:Date.parse('2026-11-08T19:40:00+08:00')},{type:'OffDuty',planned:Date.parse(date+'T08:30:00+08:00')}]};
 const day={...classifyDay(input,now,null,{previousWorkDays:[previous]}),input,scheduledShift:'休息'};
 const data={people:[{personId:'p',name:'测试',employeeNo:'001',days:[day],counts:{休息:1},overtimeSeconds:null}],dates:[date],categories:['休息'],month:'2026-11',generatedAt:new Date(now).toISOString()};
 const s=setup({data,initialState:{tab:'person'}});
 assert.match(s.content.innerHTML,/<th>班次<\/th><th>当日加班<\/th><th>计划上班<\/th>.*<th>有效实际下班<\/th><th>出差用途<\/th><th>计算状态<\/th>/);
 const listRow=s.content.innerHTML.match(/<tbody><tr[^>]*>(.*?)<\/tr>/s)?.[1];
 const listCells=[...(listRow||'').matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match=>match[1]);
 assert.match(listCells[1],/休息/);
 assert.equal(listCells[2],'休息');
 assert.equal(listCells[4],'—');
 assert.match(listCells[5],/2026-11-09 08:51:16<small>有效打卡（无排班）<\/small>/);
 assert.equal(listCells[7],'—<small>无排班</small>');
 assert.equal(listCells[8],'—');
 await s.listeners.get('click')({target:s.button({day:`p|${date}`})});
 assert.match(s.modal.innerHTML,/班次：休息/);
 const row=s.modal.innerHTML.match(/<tr[^>]*aria-current="date"[^>]*>(.*?)<\/tr>/s)?.[1];
 const cells=[...(row||'').matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match=>match[1]);
 assert.equal(cells[2],'休息');
 assert.match(cells[3],/上班 2026-11-09 08:51:16<small>有效打卡（无排班）/);
 s.view.destroy();
});

test('personal list and dated detail show the scheduled shift alongside missing punches',async()=>{
 const date='2026-10-16',day={date,category:'缺卡',shift:null,scheduledShift:'夜班',input:{},purposes:[],issues:[],punchDetails:[],overtime:{seconds:null}};
 const data={people:[{personId:'p',name:'测试',days:[day],counts:{缺卡:1},overtimeSeconds:null}],dates:[date],categories:['缺卡'],month:'2026-10'};
 const s=setup({data,initialState:{tab:'person'}});
 assert.match(s.content.innerHTML,/缺卡.*?<\/td><td>夜班<\/td>/s);
 await s.listeners.get('click')({target:s.button({day:`p|${date}`})});
 assert.match(s.modal.innerHTML,/缺卡.*?班次：夜班/s);
 s.view.destroy();
});

test('a duplicate punch on two consecutive rest days is visible while the schedule remains under review',async()=>{
 const {classifyDay}=await import('../attendance-rules.mjs');
 const date='2026-10-29',actual=Date.parse(date+'T08:22:20+08:00');
 const input={date,covered:true,rest:true,scheduleConflict:true,scheduleRestFlags:['N','Y'],points:[{type:'OnDuty',planned:actual,shiftId:'',shiftVersion:''}],punches:[{type:'OnDuty',actual,planned:actual,source:'USER',timeResult:'Normal',valid:true},{type:'OnDuty',actual,planned:actual-20000,source:'USER',timeResult:'Normal',valid:true}],approvals:[]};
 const original=structuredClone(input);
 const day={...classifyDay(input,Date.parse('2026-11-20T12:00:00+08:00'),null,{previousWorkDays:[{date:'2026-10-28',covered:true,rest:true,points:[]}]}),input};
 assert.equal(day.category,'待核对');assert.equal(day.overtime.seconds,null);
 assert.equal(day.punchDetails.length,1);assert.deepEqual(input,original);
 const s=setup({initialState:{tab:'person'},data:{month:'2026-10',dates:[date],categories:['待核对'],people:[{personId:'p',name:'测试',employeeNo:'001',days:[day],counts:{待核对:1},overtimeSeconds:null}]}});
 const row=s.content.innerHTML.match(/<tbody><tr[^>]*>(.*?)<\/tr>/s)?.[1];
 const cells=[...(row||'').matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match=>match[1]);
 assert.match(cells[1],/待核对/);assert.equal(cells[4],'—');
 assert.equal(cells[5],'2026-10-29 08:22:20<small>有效打卡（排班待核对）</small>');
 assert.equal(cells[7],'—<small>无排班</small>');assert.equal(cells[8],'—');
 s.view.destroy();
});

test('missing punch columns sit between review and outings and open the matching point details',async()=>{
 const data=summarySeed();
 data.categories=['休息','待核对','外出','缺卡'];
 data.people[0].missingPunchCounts={original:2,offset:1,remaining:1};
 data.people[0].dayCount=7;
 const day='2026-10-01',point=(type,hour,offset,approverName)=>({type,planned:Date.parse(day+'T'+hour+':00:00+08:00'),offset,approverName});
 const morning=point('OnDuty','08',false),evening=point('OffDuty','19',true,'测试审批人');
 const valid=(type,hour)=>{const punch=point(type,hour,false);return {...punch,actual:punch.planned,status:'有效打卡'};};
 const full={...data.people[0],days:[{date:day,category:'缺卡',missingPunchDetails:[morning,evening],
  punchDetails:[morning,valid('OffDuty','12'),valid('OnDuty','13'),evening]}]};
 let loads=0;
 const s=setup({data,onLoadPerson:async()=>{loads++;return full;}});
 const headers=[...s.content.innerHTML.matchAll(/<th>(.*?)<\/th>/g)].map(match=>match[1].replace(/<[^>]+>/g,''));
 assert.deepEqual(headers.slice(headers.indexOf('待核对'),headers.indexOf('外出')+1),['待核对','原始缺卡（次）','抵消缺卡（次）','剩余缺卡（次）','外出']);
 assert.match(s.content.innerHTML,/att-table att-compact-identity/);
 assert.match(s.content.innerHTML,/data-missing-count="p\|original"[^>]*>2<\/button>/);
 assert.match(s.content.innerHTML,/<td>7<\/td>/);
 for(const [key,expected,excluded] of [['original',/08:00:00.*12:00:00.*13:00:00.*19:00:00/s,null],['offset',/13:00:00.*有效打卡.*19:00:00.*下班缺卡 · 已抵消.*审批人：测试审批人/s,/08:00:00/],['remaining',/08:00:00.*12:00:00.*有效打卡.*上班缺卡 · 未抵消/s,/19:00:00/]]){
  await s.listeners.get('click')({target:s.button({missingCount:'p|'+key})});
  assert.deepEqual([...s.modal.innerHTML.matchAll(/<th>(.*?)<\/th>/g)].map(m=>m[1]),['日期','类别','计划上班','有效实际上班','计划下班','有效实际下班','依据']);
  assert.match(s.modal.innerHTML,expected);
  if(excluded)assert.doesNotMatch(s.modal.innerHTML,excluded);
 }
 assert.equal(loads,1);
 s.view.destroy();
});

test('missing punch dialog distinguishes an older detail response from zero and can retry',async()=>{
 const data=summarySeed();
 data.categories.push('缺卡');
 data.people[0].missingPunchCounts={original:1,offset:0,remaining:1};
 let reads=0;
 const s=setup({data,onLoadPerson:async()=>({...data.people[0],days:[{date:'2026-10-01',...(++reads===1?{}:{missingPunchDetails:[{type:'OnDuty',planned:Date.parse('2026-10-01T08:30:00+08:00'),offset:false}]})}]})});
 await s.listeners.get('click')({target:s.button({missingCount:'p|remaining'})});
 assert.match(s.modal.innerHTML,/未取得打卡点明细/);assert.doesNotMatch(s.modal.innerHTML,/共 0 次/);
 await s.listeners.get('click')({target:s.button({missingCount:'p|remaining'})});
 assert.match(s.modal.innerHTML,/08:30:00/);assert.equal(reads,2);
 s.view.destroy();
});
