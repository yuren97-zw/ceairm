import test from 'node:test';
import assert from 'node:assert/strict';
import {renderManagementDashboard,renderManagementDetail,maintenanceAttributionPolicyText,maintenanceAttributionRowText} from '../public/maintenance-management-dashboard-ui.mjs';
const ui={sort:'confirmed',order:'asc',role:'',search:''};
const number=(html,metric,value)=>assert.match(html,new RegExp('data-mgmt-detail="'+metric+'"[^>]+><strong>'+value+'</strong>'));
const fixture=(view='group',team='')=>{
 const values={confirmed:18.5,routine:8.5,nonroutine:10,rate:9.25,release:3,trial:1.5,pending:2.5,effectiveShifts:2,outstanding:777};
 const groups=[{...values,id:'a',name:'一组',team:'一组'},{...values,id:'b',name:'二组',team:'二组'}];
 const people=[{...values,id:'p-a',personId:'p-a',name:'合成人员',role:'维修',team:'一组',attention:'核对'}];
 return {view,team,month:'2026-09',cutoff:'2026-09-30',departmentId:'d',departments:[{id:'d',name:'车间'}],teams:['一组','二组'],location:'',summary:values,groups:team?groups.filter(g=>g.team===team):groups,
 rows:team||view==='team'?people:groups,shift:{date:'2026-09-30',counts:{opportunities:60,dispatch:28,executing:12,reviewing:10,completed:10,preflight:15,postflight:15,turnaround:30,other:0,shiftUnknown:5}},
 pending:{opportunities:35,support:444,unassigned:555,reviews:2,corrections:3,handover:4},exportAllowed:true,coverageReason:'合成依据',periodState:'已封账',page:1,pageSize:20,total:2,teamAttributionFallbackCount:2,teamAttributionLegacyCount:0,teamAttributionUnresolvedCount:2,administrativeAttributionEffectiveDate:'2026-09-01',administrativeAttributionRangeBasis:'ADMINISTRATIVE'};
};
const noOwnerUi=html=>{
 assert.doesNotMatch(html,/责任未核实|责任归属|跨组支援|未归属|待处理机会|按计划时刻归属当班|data-mgmt-detail="(?:support|unassigned|dispatch|executing|reviewing|completed|preflight|postflight|turnaround|shiftUnknown)"/);
 assert.doesNotMatch(html,/444|555|777|data-mgmt-sort="outstanding"|value="outstanding"/);
};
test('full workshop retains global once-counted opportunity/outstanding drills and independent credit metrics, no owner or group counts',()=>{
 const html=renderManagementDashboard(fixture(),ui);
 noOwnerUi(html);
 number(html,'opportunities',60);number(html,'outstanding',35);number(html,'confirmed',18.5);number(html,'release',3);number(html,'trial',1.5);
 assert.match(html,/统计班组/);assert.match(html,/行政归属待核实 2 条，不推断班组/);
 assert.match(html,/data-mgmt-team="二组"/);assert.match(html,/mgmt-mobile-list/);
 assert.match(html,/aria-sort="ascending"><button[^>]+data-mgmt-sort="confirmed"/);assert.match(html,/data-mgmt-export/);assert.match(html,/data-mgmt-detail="handover"/);
});
test('team and workshop filtered administrative-group views keep participation, pending credit and handover but no opportunity attribution/counts',()=>{
 for(const view of ['team','group']){
   const html=renderManagementDashboard(fixture(view,'一组'),ui);
   noOwnerUi(html);assert.doesNotMatch(html,/当前班次运行|data-mgmt-detail="(?:opportunities|outstanding)"/);
   number(html,'confirmed',18.5);number(html,'release',3);number(html,'trial',1.5);number(html,'pending',2.5);number(html,'handover',4);number(html,'reviews',2);number(html,'corrections',3);
   assert.match(html,/data-mgmt-detail="person" data-mgmt-person="p-a"/);
   assert.match(html,/id="mgmtRole"/);assert.match(html,/id="mgmtSort"/);assert.match(html,/data-mgmt-export/);
 }
});
test('unknown or unavailable opportunity total never displayed as zero or a clickable unauthorized metric',()=>{
 const d=fixture();d.shift={counts:{opportunities:null}};d.pending.opportunities=undefined;d.teamAttributionFallbackCount=0;d.teamAttributionUnresolvedCount=0;
 const html=renderManagementDashboard(d,ui);
 assert.doesNotMatch(html,/data-mgmt-detail="(?:opportunities|outstanding)"|行政归属待核实 2 条/);
 assert.match(html,/按作业日行政班组统计/);
 d.shift.counts.opportunities=0;d.pending.opportunities=0;
 const zero=renderManagementDashboard(d,ui);number(zero,'opportunities',0);number(zero,'outstanding',0);
});
test('opportunity details omit any legacy responsibility team fields, actual credit/participant details retain administrative team and fallback note',()=>{
 const d={metric:'opportunities',month:'2026-09',team:'',total:1,page:1,pageSize:20,sum:1,items:[{id:'flight-1',title:'短停',date:'2026-09-02',flightNo:'QATEST',aircraftNo:'BQA02',status:'待复核',team:'错误主责班组',amount:1}]};
 for(const metric of ['opportunities','outstanding']){
   const html=renderManagementDetail({...d,metric});
   assert.match(html,/QATEST/);assert.match(html,/BQA02/);assert.match(html,/待复核/);assert.doesNotMatch(html,/错误主责班组/);assert.match(html,/汇总 1 项/);
 }
 for(const [metric,amount] of [['person',2],['confirmed',2],['release',1],['trial',0.5]]){
   const html=renderManagementDetail({...d,metric,team:'一组',sum:amount,items:[{id:'r1',title:'合成记录',name:'合成人员',team:'一组',role:'维修',amount,teamAttributionFallback:true,teamAttributionBasis:'UNRESOLVED'}]});
   assert.match(html,/合成人员/);assert.match(html,/一组/);assert.match(html,/行政归属待核实 · 不推断班组/);assert.match(html,/记录：r1/);
 }
});

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const appSource=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function reportContext(){
 const context=vm.createContext({escapeHtml:v=>String(v??''),maintenanceHoursLabel:Number,maintenanceReportPagination:()=>'',state:{maintenanceReportStatus:'已确认',maintenanceTab:'report'},maintenanceReportSignatureBlock:()=>'',hasRbac:()=>true,personalTestRunDataHtml:()=>'<OWN-UNCHANGED>'});
 vm.runInContext(appSource.slice(appSource.indexOf('function maintenanceAttributionPolicyText(data={})'),appSource.indexOf('function maintenanceReportFilterOptions()')),context);
 for(const [start,end] of [['function maintenanceReportDashboard(data)','function maintenanceReportPeople(data)'],['function maintenanceReportPeople(data)','function maintenanceReportOpportunities(data)'],['function testRunReportDataHtml(which,target)','function testRunReportPanel(manage=false)']]){
   vm.runInContext(appSource.slice(appSource.indexOf(start),appSource.indexOf(end)),context);
 }
 return context;
}
test('comprehensive report continues to count participation, distinguishes statistical team without changing totals/filters',()=>{
 const c=reportContext(),data={rows:[{userId:'p',name:'合成甲',team:'一组、二组',teamAttributionFallbackCount:2,teamAttributionLegacyCount:2,routineHours:2,nonroutineHours:3,totalHours:5,sorties:1,opportunityCount:4}]};
 const html=c.maintenanceReportPeople(data);
 assert.match(html,/姓名 \/ 统计班组/);assert.match(html,/一组、二组（历史原口径）/);assert.match(html,/参与维修机会/);assert.match(html,/4 项/);assert.match(html,/5h/);assert.match(html,/data-maint-report-person="p"/);
 const overview=c.maintenanceReportDashboard({summary:{opportunityCount:4}});
 assert.match(overview,/报工涉及维修机会/);
 assert.match(appSource,/<span>统计班组<\/span><select data-maint-report-filter="team">/);
 assert.match(appSource,/\["teams", "统计班组汇总"\]/);
});
test('management trial summary and actual date detail label historical statistical team; personal trial path is unchanged',()=>{
 const c=reportContext();
 const html=c.testRunReportDataHtml('manage',{data:{confirmedSorties:0.5,pendingSorties:0.5,teamAttributionFallbackCount:1,teamAttributionLegacyCount:1,teamAttributionUnresolvedCount:0,administrativeAttributionRangeBasis:'LEGACY',administrativeAttributionEffectiveDate:'2026-10-01',people:[{name:'合成甲',team:'一组、二组',confirmedSorties:0.5,pendingSorties:0.5,teamAttributionFallbackCount:1,teamAttributionLegacyCount:1}],rows:[{date:'2026-09-01',aircraftNo:'QA',title:'合成试车',name:'合成甲',team:'一组',teamAttributionFallback:true,teamAttributionBasis:'LEGACY',sorties:0.5,status:'CONFIRMED',subtaskId:'s'}]}});
 assert.match(html,/统计班组/);assert.match(html,/历史原口径 1 条，保留原记录/);
 assert.match(html,/一组、二组（历史原口径）/);assert.match(html,/一组（历史原口径 · 保留原记录）/);assert.match(html,/已确认 <strong>0.5<\/strong>/);assert.match(html,/待确认 <strong>0.5<\/strong>/);assert.match(html,/data-test-run-correct="s"/);
 assert.equal(c.testRunReportDataHtml('own',{}),'<OWN-UNCHANGED>');
});

test('V3 policy labels distinguish inactive, pre-effective legacy, mixed and post-effective unresolved; own test-run has no administrative claim',()=>{
 const c=reportContext();
 const cases=[
   [{administrativeAttributionRangeBasis:'LEGACY',administrativeAttributionEffectiveDate:'',teamAttributionLegacyCount:3,teamAttributionUnresolvedCount:0},/尚未启用.*历史原口径 3 条/],
   [{administrativeAttributionRangeBasis:'LEGACY',administrativeAttributionEffectiveDate:'2027-01-01',teamAttributionLegacyCount:2,teamAttributionUnresolvedCount:0},/早于 2027-01-01.*历史原口径 2 条/],
   [{administrativeAttributionRangeBasis:'MIXED',administrativeAttributionEffectiveDate:'2027-01-01',teamAttributionLegacyCount:2,teamAttributionUnresolvedCount:1},/跨生效日.*分列.*历史原口径 2 条.*行政归属待核实 1 条/],
   [{administrativeAttributionRangeBasis:'ADMINISTRATIVE',administrativeAttributionEffectiveDate:'2027-01-01',teamAttributionLegacyCount:0,teamAttributionUnresolvedCount:2},/自 2027-01-01 起生效.*按作业日行政班组统计.*行政归属待核实 2 条/]
 ];
 for(const [fields,expected] of cases){
   assert.match(maintenanceAttributionPolicyText(fields),expected);
   assert.equal(c.maintenanceAttributionPolicyText(fields),maintenanceAttributionPolicyText(fields));
   const html=renderManagementDashboard({...fixture(),...fields},ui);assert.match(html,expected);
 }
 assert.doesNotMatch(maintenanceAttributionPolicyText({administrativeAttributionRangeBasis:'LEGACY',teamAttributionLegacyCount:2}),/行政归属待核实/);
 assert.equal(maintenanceAttributionRowText({teamAttributionBasis:'LEGACY',teamAttributionFallback:true}),'历史原口径 · 保留原记录');
 assert.equal(maintenanceAttributionRowText({teamAttributionBasis:'UNRESOLVED',teamAttributionFallback:true}),'行政归属待核实 · 不推断班组');
 assert.equal(maintenanceAttributionRowText({teamAttributionBasis:'ADMINISTRATIVE',teamAttributionFallback:false}),'');
 assert.equal(c.maintenanceAttributionRowText({teamAttributionBasis:'LEGACY'}),maintenanceAttributionRowText({teamAttributionBasis:'LEGACY'}));
 const summary={teamAttributionFallbackCount:2};
 for(const [range,expected] of [['LEGACY','历史原口径'],['ADMINISTRATIVE','行政归属待核实'],['MIXED','含历史原口径/行政归属待核实'],['','归属口径待核实']]){
   const context={administrativeAttributionRangeBasis:range};
   assert.equal(maintenanceAttributionRowText(summary,context),expected);
   assert.equal(c.maintenanceAttributionRowText(summary,context),expected);
   assert.equal(maintenanceAttributionRowText({},context),'');
 }
 assert.equal(maintenanceAttributionRowText({teamAttributionBasis:'LEGACY'}, {administrativeAttributionRangeBasis:'MIXED'}),'历史原口径 · 保留原记录');
 assert.equal(maintenanceAttributionRowText({teamAttributionLegacyCount:1,teamAttributionUnresolvedCount:1}, {administrativeAttributionRangeBasis:'MIXED'}),'历史原口径 / 行政归属待核实');
 assert.doesNotMatch(maintenanceAttributionPolicyText({teamAttributionFallbackCount:2}),/行政班组口径自|按作业日行政班组统计/);
});
test('V3 distinct stable labels for same-named groups and mixed legacy/admin buckets remain separate selectable rows',()=>{
 const f=fixture();f.teams=['一组（部门甲）','一组（部门乙）','历史原口径｜一组'];f.groups=f.teams.map((team,i)=>({...f.groups[0],id:'stable-'+i,team,name:team,confirmed:i+1}));
 f.rows=f.groups;f.administrativeAttributionRangeBasis='MIXED';
 const html=renderManagementDashboard(f,ui);
 for(const name of f.teams){assert.ok(html.includes('value="'+name+'"'));assert.ok(html.includes('data-mgmt-team="'+name+'"'));}
});
