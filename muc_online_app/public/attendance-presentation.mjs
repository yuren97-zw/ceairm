export const attendanceExcludedCategories=['新冠关爱假','公休假（2025年度延长）'];
export const attendanceCategoryAllowed=name=>!attendanceExcludedCategories.includes(String(name??'').trim());
export function missingRecordFilters(rows,{query='',department='',team='',status='',count=''}={}) {
 const keyword=query.trim().toLowerCase();
 return rows.filter(row=>(!keyword||[row.name,row.employeeNo].some(value=>String(value??'').toLowerCase().includes(keyword)))
  &&(!department||row.department===department)&&(!team||row.team===team)
  &&(!status||row.status===status)
  &&(!count||row.current&&(count==='original'||(count==='offset'?row.status==='offset':row.status!=='offset'))));
}
export const attendanceTones={
 day:{key:'day',foreground:'#15566c',background:'#cdeaf5'},
 night:{key:'night',foreground:'#344b82',background:'#d5dcf2'},
 rest:{key:'rest',foreground:'#376953',background:'#e2efdf'},
 training:{key:'training',foreground:'#166453',background:'#bfe7da'},
 deployed:{key:'deployed',foreground:'#215c79',background:'#bad8ed'},
 trip:{key:'trip',foreground:'#28636c',background:'#cce5e8'},
 outing:{key:'outing',foreground:'#3d685e',background:'#d9e8cd'},
 leave:{key:'leave',foreground:'#385e76',background:'#dce9f2'},
 late:{key:'late',foreground:'#785000',background:'#ffe0a3',border:'#c58a22'},
 seriousLate:{key:'seriousLate',foreground:'#793b08',background:'#ffc784',border:'#b97122'},
 early:{key:'early',foreground:'#8a4323',background:'#ffd3b6',border:'#c17c52'},
 absenteeismLate:{key:'absenteeismLate',foreground:'#812e20',background:'#f5b8a1',border:'#b65e43'},
 absent:{key:'absent',foreground:'#7c211f',background:'#ed9e97',border:'#ac4943'},
 missing:{key:'missing',foreground:'#8a322b',background:'#f8c5bd',border:'#bd7065'},
 review:{key:'review',foreground:'#785619',background:'#f6e4ad',border:'#b3974c'},
 neutral:{key:'neutral',foreground:'#5f6f80',background:'#edf0f3'}
};
// Stable name hash: the same leave keeps its color across people, months and exports.
const leavePalette=[['#234f69','#bfd9eb'],['#245e50','#c1e1ce'],['#305c74','#deedf5'],['#355c52','#deead2'],['#165d66','#b7dfe2'],['#3c5277','#d0d9ed'],['#30694f','#d5e9df'],['#385b6a','#d1e5e7']];
leavePalette.forEach(([foreground,background],i)=>{attendanceTones['leave'+i]={key:'leave'+i,foreground,background};});
export const attendanceAbnormal=['迟到','严重迟到','早退','旷工迟到','旷工','缺卡','待核对'];
export function legalLeaveCategories(data){return [...new Set([...(data.leaveTypes?.names||[]),...data.people.flatMap(p=>(p.days||[]).flatMap(d=>(d.input?.approvals||[]).filter(a=>a.kind==='请假'&&a.approved&&!a.revoked).map(a=>a.subType||'请假')))])].filter(attendanceCategoryAllowed);}
export function attendanceTone(category,leaves=[]){
 if(category==='缺卡已抵消')return attendanceTone('休息',leaves);
 if(category==='部分抵消 · 仍有缺卡')return attendanceTone('缺卡',leaves);
 const key=({'白班':'day','夜班':'night','24小时班':'night','休息':'rest','培训':'training','派驻':'deployed','出差':'trip','外出':'outing','跟班':'outing','迟到':'late','严重迟到':'seriousLate','旷工迟到':'absenteeismLate','早退':'early','缺卡':'missing','旷工':'absent','待核对':'review'})[category];
 if(key)return attendanceTones[key];
 if(leaves.includes(category)){let hash=0;for(const c of category)hash=(hash*31+c.codePointAt(0))>>>0;return attendanceTones['leave'+hash%leavePalette.length];}
 return attendanceTones.neutral;
}
export const attendanceFixedCategoryOrder=['白班','休息','夜班','24小时班','待核对','未同步','缺卡','外出','跟班','出差','派驻','培训','早退','迟到','调休','公休假','婚假','山东省育儿假','病假','事假','陪产假','探亲假','产假','丧假','例假','父母护理假','产检假','产前假','女工哺乳假','非固定班制公休假','固定班制公休假','工伤假','无记录','未来日期'];
export function attendanceOrderedCategories(categories){
 const available=new Set(categories.filter(attendanceCategoryAllowed)),known=new Set(attendanceFixedCategoryOrder);
 const extra=[...available].filter(c=>!known.has(c)).sort((a,b)=>a.localeCompare(b,'zh-CN')||(a<b?-1:a>b?1:0));
 return [...attendanceFixedCategoryOrder.slice(0,-2).filter(c=>available.has(c)),...extra,...attendanceFixedCategoryOrder.slice(-2).filter(c=>available.has(c))];
}
export function attendanceRefreshColumns(categories,previousCategories,selected,newMonth=false){
 return new Set(categories.filter(attendanceCategoryAllowed).filter(c=>newMonth||!previousCategories.has(c)||selected.has(c)));
}
export function punchSummary(day){
 const punches=day.punchDetails||[];
 const details=punches.filter(p=>p.planned&&p.status!=='未配对');
 const endpoint=(type,last)=>{
  const ps=details.filter(p=>p.type===type);
  if(!ps.length){
   // Only punches explicitly accepted by the attendance rules can appear without a plan.
   const unscheduled=punches.filter(p=>p.type===type&&!p.planned&&p.actual&&(p.status==='有效打卡（无排班）'||p.status==='有效打卡（排班待核对）'));
   if(!unscheduled.length)return {planned:null,actual:null,status:'无排班',reason:'没有对应计划打卡点'};
   const actual=(last?Math.max:Math.min)(...unscheduled.map(p=>p.actual));
   const punch=unscheduled.find(p=>p.actual===actual);
   return {planned:null,actual,status:punch.status,reason:punch.reason};
  }
  const planned=(last?Math.max:Math.min)(...ps.map(p=>p.planned)),rows=ps.filter(p=>p.planned===planned);
  const actuals=[...new Set(rows.map(p=>p.actual).filter(Boolean))];
  return {planned,actual:actuals.length===1&&rows.every(p=>p.actual)?actuals[0]:null,status:actuals.length>1?'配对冲突':[...new Set(rows.map(p=>p.status))].join('；'),reason:[...new Set(rows.map(p=>p.reason))].join('；')};
 };
 return {on:endpoint('OnDuty',false),off:endpoint('OffDuty',true),multiple:['OnDuty','OffDuty'].some(type=>new Set(details.filter(p=>p.type===type).map(p=>p.planned)).size>1)};
}
export const attendanceRawStatus=value=>({Normal:'正常',Late:'迟到',SeriousLate:'严重迟到',Early:'早退',Absenteeism:'旷工迟到',NotSigned:'未打卡'})[value]||value;
export function attendanceNeighborDays(person,date,{offline=false,today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'})}={}){
 const known=new Map([...(person.contextDays||[]),...person.days].map(d=>[d.date,d]));
 const center=Date.parse(date+'T00:00:00Z');
 return Array.from({length:7},(_,index)=>{
  const workDate=new Date(center+(index-3)*86400000).toISOString().slice(0,10);
  if(workDate<'2026-09-01')return {date:workDate,category:'不在同步范围',contextMissing:true,punchDetails:[],input:{covered:false},reason:'同步范围从2026-09-01开始'};
  if(known.has(workDate))return known.get(workDate);
  return {date:workDate,category:workDate>today?'未来日期':offline?'快照未包含':'未同步',contextMissing:true,punchDetails:[],input:{covered:false},reason:offline?'本快照未包含该日资料':'该日尚无成功同步数据'};
 });
}
// A full or empty column selection leaves the base personnel scope unchanged.
export function attendanceCategorySelection(categories,selected){
 const chosen=categories.filter(c=>selected.has(c));
 return chosen.length&&chosen.length<categories.length?chosen:[];
}
export function attendanceMatchesCategories(person,categories=[]){
 return !categories.length||categories.some(c=>((person.counts?.[c]??0)>0||(person.pendingCounts?.[c]??0)>0||(c==='缺卡'&&(person.missingPunchCounts?.original??Object.values(person.missingPointsByDate||{}).reduce((n,points)=>n+points.length,0))>0)));
}

export function attendanceLeaveCatalogText(catalog){
 if(!catalog)return '';
 const visibleNames=(catalog.names||[]).filter(attendanceCategoryAllowed);
 const names=visibleNames.length?visibleNames.join('、'):'暂无已知假种';
 if(catalog.status==='ready')return `假期列按钉钉企业目录固定展示（含历史审批假种）：${names}。0表示当月最终归入该类别的已知天数为0，不代表缺失日期已核实。`;
 if(catalog.status==='stale')return `假期目录本次未更新，保留上次成功目录及历史审批假种：${names}。${catalog.error||''}；目录完整性待刷新。`;
 return `完整假期目录尚未读取，暂展示已同步审批中出现过的假种：${names}。${catalog.error||'请在同步状态中刷新假期目录'}。`;
}

export function attendanceIssueDay(day){return !['未同步','未来日期','尚未到下班时间'].includes(day.category)&&(['迟到','严重迟到','早退','旷工迟到','旷工','缺卡','待核对','待核实'].includes(day.category)||day.issues?.length>0||!!day.syncError);}
export function attendanceProcessingLines(day){
 const items=(day.offset?.items||[]).filter(i=>i.requestId);if(!items.length)return [{result:'未申请',approver:'—'}];
 return items.map((i,n)=>{const effective=i.decision==='approved'&&i.effective&&i.active!==0;
 const result=i.requestStatus==='ambiguous'?'处理记录待核对':i.requestStatus==='withdrawn'?'已撤回':i.requestStatus==='source_invalid'?'抵消失效':effective?(day.offset?.label==='部分已抵消'?'部分已抵消':'已抵消'):i.decision==='approved'?'抵消失效':({pending:'申请中',rejected:'已拒绝',withdrawn:'已撤回',source_invalid:'抵消失效'})[i.decision]||({withdrawn:'已撤回',source_invalid:'抵消失效'})[i.requestStatus]||'未申请';
 const label=items.length>1?`${n+1}. ${i.type==='day_off_early'?'下班早退':'下班缺卡'} · `:'';
 return {result:label+result,approver:label+(i.decision==='pending'&&i.requestStatus==='pending'?`待审批：${i.assigneeName||'姓名未取得'}`:i.approverName||'—')};});
}
export function attendanceProcessingCells(day,escape){const lines=attendanceProcessingLines(day);return ['result','approver'].map(key=>lines.map(line=>`<div>${escape(line[key])}</div>`).join(''));}

const attendanceBadgeEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function attendanceCategoryBadge(category,leaves=[]){const tone=attendanceTone(category,leaves);return `<span class="att-tag att-tone" style="--att-tone-bg:${tone.background};--att-tone-fg:${tone.foreground};--att-tone-border:${tone.border||tone.background}">${attendanceBadgeEscape(category)}</span>`;}
export const attendanceBadgeStyles='.attendance .att-tag.att-tone,.offset-table-sheet .att-tag.att-tone{display:inline-block;padding:3px 8px;border-radius:5px;border:1px solid var(--att-tone-border);background:var(--att-tone-bg);color:var(--att-tone-fg);font-size:12px;font-weight:600;white-space:nowrap;line-height:1.55}';
export function ensureAttendanceBadgeStyles(doc){if(!doc?.getElementById||doc.getElementById('attendance-shared-badge-style'))return;const style=doc.createElement('style');style.id='attendance-shared-badge-style';style.textContent=attendanceBadgeStyles;doc.head.append(style);}

export function accumulationExplanation(o){
 if(o?.capSeconds==null)return '';
 const fmt=s=>s==null?'—':`${Math.floor(s/3600)}小时${Math.floor(s%3600/60)}分${s%60}秒`;
 return `原始差额：${fmt(o.rawSeconds)}；计入累计：${fmt(o.seconds)}；适用上限：${fmt(o.capSeconds)}；超出未计入：${fmt(o.excessSeconds)}`;
}

export const missingPunchColumns=[['原始缺卡（次）','original'],['抵消缺卡（次）','offset'],['剩余缺卡（次）','remaining']];
export const missingPunchTones={
 original:{background:'#F5E7D2',foreground:'#714514',border:'#C39760'},
 offset:{background:'#E3F1EA',foreground:'#255D48',border:'#79A891'},
 remaining:{background:'#F6E1DC',foreground:'#853E32',border:'#CB8B7F'},
};
export function attendanceOffsetResult(day){
 const c=day.missingPunchCounts;
 if(!c?.offset)return day.category;
 if(c.remaining)return '部分抵消 · 仍有缺卡';
 if(day.category!=='缺卡')return day.category;
 const abnormal=new Set((day.punchDetails||[]).filter(p=>p.actual&&p.status==='有效打卡').flatMap(p=>p.rawStatus||[]));
 const earlyCovered=new Set((day.offset?.items||[]).filter(i=>i.type==='day_off_early'&&i.active&&i.effective&&i.decision==='approved').map(i=>Number(i.planned)));
 const early=(day.punchDetails||[]).some(p=>p.actual&&p.status==='有效打卡'&&p.rawStatus?.includes('Early')&&(p.type!=='OffDuty'||!earlyCovered.has(Number(p.planned))));
 const remaining=[...['Late','SeriousLate','Absenteeism'].filter(s=>abnormal.has(s)).map(attendanceRawStatus),...(early?['早退']:[])];
 return remaining.length?remaining.join('／'):'缺卡已抵消';
}
export const attendanceRemainingIssueDay=day=>day.missingPunchCounts?.remaining>0||attendanceIssueDay(day)&&!(attendanceOffsetResult(day)==='缺卡已抵消'&&!day.syncError&&!(day.issues||[]).some(s=>s!=='计划打卡点未被有效打卡或审批解释'));
