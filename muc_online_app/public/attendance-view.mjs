import {accumulationExplanation,missingPunchColumns,missingPunchTones,attendanceOffsetResult,attendanceRemainingIssueDay,missingRecordFilters} from './attendance-presentation.mjs';
import {approvalDisplayCount,approvalPlanDot,approvalPlansHtml,approvalDayPlansHtml} from './attendance-approval-plan-view.mjs';
import {attendanceCategoryAllowed,attendanceCategoryBadge,ensureAttendanceBadgeStyles,attendanceIssueDay,attendanceProcessingCells,attendanceTone,attendanceAbnormal,legalLeaveCategories,punchSummary,attendanceRawStatus,attendanceNeighborDays,attendanceCategorySelection,attendanceMatchesCategories,attendanceLeaveCatalogText,attendanceOrderedCategories} from './attendance-presentation.mjs';
export const attendanceEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=attendanceEscape;
const time=v=>v?new Date(v).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}):'—';
const duration=s=>s===null||s===undefined?'—':`${Math.floor(s/3600)}小时${Math.floor(s%3600/60)}分`;
const toneStyle=t=>`--att-tone-bg:${t.background};--att-tone-fg:${t.foreground};--att-tone-border:${t.border||t.background}`;
const reasonStatusText={ok:'已读取',empty:'事由为空',field_missing:'未找到指定事由字段',ambiguous:'事由字段不唯一，待核实',unsupported:'事由字段格式待适配',permission_denied:'事由读取权限不足',detail_missing:'事由尚未读取',stale:'保留上次事由，更新未完成'};
export function attendanceDirectoryExcludedHtml(rows){
 if(!rows?.length)return '';
 const topics={attendance_check_record:'员工打卡',attendance_schedule_change:'排班变更',attendance_approve_status_change:'考勤审批',bpms_instance_change:'审批实例'};
 return '<h2>未在当前授权目录内的事件</h2><p class="att-detail-note">保留审计，不计入考勤或同步失败；目录更新后重新核对，不代表已查明人员归属。</p><ul>'+rows.map(r=>`<li>${esc(topics[r.topic]||r.topic)}：${esc(r.count)}条</li>`).join('')+'</ul>';
}
export function attendanceApprovalReasonHtml(a){
 if(a.kind==='请假'&&!attendanceCategoryAllowed(a.subType))return '';
 const label=a.kind==='外出'&&a.reason?.includes('跟班')?'跟班（外出审批）':a.subType||a.kind;
 return `<div class="att-note"><strong>${esc(label)}</strong> · ${a.revoked?'已撤销':a.approved?'已批准':'未生效'}<small>${esc(time(a.start))} 至 ${esc(time(a.end))}</small><p class="att-pre">${esc(a.reason??'未取得事由')}</p><small>${esc(reasonStatusText[a.reasonStatus]||'事由尚未读取')}</small></div>`;
}
function tripPurposeDetailsHtml(purposes,badge){
 const statuses={conflict:'培训与派驻用途冲突',reason_missing:'事由为空或未找到'};
 return '<h3>出差事由</h3>'+((purposes||[]).map(p=>`<section class="att-note att-approval-summary">${badge(p.category||'待核对')}${p.status!=='ok'?` <span class="att-warning">${esc(statuses[p.status]||reasonStatusText[p.status]||'事由待核对')}</span>`:''}<p class="att-approval-text">${esc(p.reason?.trim()||'未取得事由')}</p><small>${esc(time(p.start))} 至 ${esc(time(p.end))}</small><details><summary>判定依据</summary><small>审批编号 ${esc(p.id||'—')} · 命中关键词 ${esc(p.keywords?.join('、')||'无')}</small></details></section>`).join('')||'<p class="att-detail-note">无关联有效出差审批</p>');
}
export function mountAttendanceView(host,data,options={}){
 ensureAttendanceBadgeStyles(host.ownerDocument);
 host.addEventListener('click',offsetSettingsClick);
 function offsetSettingsClick(event){if(event.target.closest('[data-offset-settings]'))options.onOffsetSettings?.();}
 let savedDisplay=data.displaySettings||{pageSize:20};
 let ui={pageSize:savedDisplay.pageSize,displayMessage:'',showResolved:false,tab:options.canStats===false?'matrix':'summary',query:'',department:'',team:'',personId:'',page:1,columns:new Set(data.categories),columnsOpen:false,queryDraft:'',...(options.initialState||{})},destroyed=false,queryTimer=null,composing=false,restoreQuery=options.initialState?.focusQuery||false,scrollLock=null;
 let leaveColumnsExpanded=ui.leaveFoldMonth===data.month&&ui.leaveColumnsExpanded===true;
 delete ui.categoryOrder;delete ui.ordering;
 let leaveView=null,renderedTab=null;
 const guardedDialogs=new WeakSet();
 let overviewPending=null,overviewError='',detailSequence=0;
 let missingRecords=null,missingPending=false,missingError='',shownMissing=[];
 const personDetails=new Map();
 ui.pageSize=[20,50,100].includes(ui.pageSize)?ui.pageSize:20;
 const canManage=!!savedDisplay.canManage&&!options.offline;
 let leaves=legalLeaveCategories(data);
 const orderedCategories=()=>attendanceOrderedCategories(data.categories);
 const badge=c=>attendanceCategoryBadge(c,leaves);
 ui.queryDraft=ui.queryDraft||ui.query;
 const legend='<div class="att-legend" aria-label="考勤颜色说明"><span class="att-legend-normal">正常出勤／休息／合法审批</span><span class="att-legend-abnormal">异常／待核对</span><span class="att-legend-neutral">未同步／无记录／未到时</span></div>';
 const punchHeaders=['日期','类别','计划上班','有效实际上班','计划下班','有效实际下班','依据'];
 const summaryCells=d=>{const {on,off,multiple}=punchSummary(d);return [esc(time(on.planned)),`${esc(time(on.actual))}<small>${esc(on.status)}</small>`,esc(time(off.planned)),`${esc(time(off.actual))}<small>${esc(off.status)}${multiple?' · 多段，详情查看全部':''}</small>`];};
 const direction=type=>type==='OnDuty'?'上班':type==='OffDuty'?'下班':type||'未知';
 const scheduleLabel=day=>day.scheduleDisplay?.label??day.scheduledShift??'—';
 const scheduleLines=day=>{
  const schedule=day.scheduleDisplay;
  return schedule?esc(schedule.label)+schedule.points.map(point=>`<div>${esc(direction(point.type))} ${esc(time(point.planned))}</div>`).join(''):'';
 };
 const personalPunchDetails=day=>{
  const schedule=day.scheduleDisplay;
  const details=day.punchDetails||[];
  if(!schedule)return details;
  const displayed=details.flatMap(punch=>{
   const assigned=punch.status!=='未配对'&&schedule.points.some(point=>point.type===punch.type&&point.planned===punch.planned&&(!point.planId||!punch.planId||point.planId===punch.planId));
   if(assigned)return [punch];
   if(!punch.actual)return punch.status==='未配对'?[{...punch,planned:null}]:[];
   const status=schedule.points.some(point=>point.type===punch.type)?'未配对':schedule.status==='review'?'有效打卡（排班待核对）':'有效打卡（无排班）';
   return [{...punch,planned:null,status,reason:'保留实际打卡，未关联可信计划点'}];
  });
  if(!schedule.actualPunches?.length)return displayed;
  const actualKeys=new Set(schedule.actualPunches.map(punch=>punch.type+'|'+punch.actual));
  return [...displayed.filter(punch=>punch.planned||!actualKeys.has(punch.type+'|'+punch.actual)),...schedule.actualPunches];
 };
 const personalSummaryCells=day=>{
  if(!day.scheduleDisplay)return summaryCells(day);
  const cells=summaryCells({...day,punchDetails:personalPunchDetails(day)});
  const points=day.scheduleDisplay.points;
  cells[0]=esc(time(points.find(point=>point.type==='OnDuty')?.planned));
  cells[2]=esc(time(points.findLast(point=>point.type==='OffDuty')?.planned));
  return cells;
 };
 const missingPunchCells=(day,point)=>{
  const plans=new Map();
  for(const p of day.punchDetails||[]){
   if(!p.planned||p.status==='未配对'||!['OnDuty','OffDuty'].includes(p.type))continue;
   const key=p.type+'|'+p.planned;
   if(!plans.has(key))plans.set(key,p);
   else if(plans.get(key).actual!==p.actual)plans.set(key,{...p,actual:null,status:'配对冲突'});
  }
  const selected={...point,actual:null,status:'缺卡'};
  plans.set(point.type+'|'+point.planned,selected);
  const ordered=[...plans.values()].sort((a,b)=>a.planned-b.planned);
  const index=ordered.indexOf(selected),isOn=point.type==='OnDuty';
  const neighbor=ordered[index+(isOn?1:-1)];
  const paired=neighbor&&neighbor.type!==point.type&&(isOn?neighbor.planned>point.planned:neighbor.planned<point.planned)?neighbor:null;
  return (isOn?[selected,paired]:[paired,selected]).flatMap(p=>[esc(time(p?.planned)),p?`${esc(time(p.actual))}<small>${esc(p.status)}</small>`:'—']);
 };
 if(options.canStats===false&&ui.tab==='summary')ui.tab='matrix';
 const activeCategories=()=>ui.tab==='summary'?attendanceCategorySelection(data.categories,ui.columns):[];
 const filtered=()=>data.people.filter(p=>(!ui.query||[p.name,p.employeeNo].some(v=>String(v).toLowerCase().includes(ui.query.toLowerCase())))&&(!ui.department||p.department===ui.department)&&(!ui.team||p.team===ui.team)&&attendanceMatchesCategories(p,activeCategories()));
 const select=(name,items,value,label)=>`<label><span class="att-sr-only">${label}</span><select data-filter="${name}"><option value="">${label}：全部</option>${items.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
 function rowsTable(headers,rows,{rowAttributes=()=>'',compactIdentity=false,narrowColumn=-1}={}){
  const cellClass=index=>index===narrowColumn?' class="att-folded-leave-column"':'';
  return `<div class="att-table${compactIdentity?' att-compact-identity':''}"><table><thead><tr>${headers.map((h,index)=>`<th${cellClass(index)}>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map((r,index)=>`<tr${rowAttributes(index)}>${r.map((c,column)=>`<td${cellClass(column)}>${c??''}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="att-empty">当前条件没有数据</td></tr>`}</tbody></table></div>`;
 }
 function personButton(p){return `<button class="att-link" data-person="${esc(p.personId)}">${esc(p.name)}</button><small>${esc(p.employeeNo)}</small>`;}
 function detailButton(p,d){return `<button class="att-cell" data-day="${esc(p.personId)}|${d.date}" title="${esc(d.reason)}">${badge(attendanceOffsetResult(d))}${d.missingPunchCounts?.offset&&attendanceOffsetResult(d)!=='缺卡已抵消'? '<small>缺卡已抵消 '+d.missingPunchCounts.offset+' 次</small>':d.offset?.label&&!d.missingPunchCounts?.offset?`<small>${esc(d.offset.label)}${d.offset.approved?`（${d.offset.approved}项）`:""}</small>`:""}${d.pendingCategories?.length?`<small class="att-plan-pending">${esc(d.pendingCategories.join('／'))} · 待当天复核${d.approvalConflict?' · 类别重叠':''}</small>`:''}${d.stale?'<small>保留上次数据</small>':''}</button>`;}
 const issueRows=(ps,all=false)=>ps.flatMap(p=>(p.days||[]).filter(all||ui.showResolved?attendanceIssueDay:attendanceRemainingIssueDay).map(d=>({p,d})));
 async function loadOverview(){
  if(overviewPending||destroyed)return;
  overviewError='';
  overviewPending=Promise.resolve().then(()=>options.onLoadOverview());
  try{const next=await overviewPending;if(destroyed)return;if(next.month!==data.month||next.detailLevel==='summary')throw Error('考勤明细响应无效，请刷新重试');data=next;leaves=legalLeaveCategories(data);}
  catch(e){if(destroyed)return;if(e.status===401)options.onAuthExpired?.(e);overviewError='明细读取失败：'+e.message;}
  finally{overviewPending=null;if(!destroyed)render();}
 }
 async function fullPerson(p){
  if(!options.onLoadPerson||!data.detailLevel)return p;
  if(!personDetails.has(p.personId))personDetails.set(p.personId,Promise.resolve().then(()=>options.onLoadPerson(p.personId)).then(value=>{if(!value)throw Error('人员已不在当前可查看范围，请刷新');return value;}).catch(e=>{personDetails.delete(p.personId);throw e;}));
  return personDetails.get(p.personId);
 }
 function render({preserveTableScroll=false,resultsOnly=false}={}){
  if(destroyed)return;
  closeDialog();leaveView?.destroy();leaveView=null;host.classList?.toggle('att-leave-active',ui.tab==='leave');host.classList?.toggle('att-issues-active',ui.tab==='issues');host.classList?.toggle('att-main-list-active',['summary','matrix','person','issues','leave','missing-records'].includes(ui.tab));
  const active=host.ownerDocument.activeElement,queryFocused=active?.matches('[data-filter="query"]')||restoreQuery,selection=restoreQuery?ui.querySelection:queryFocused?[active.selectionStart,active.selectionEnd]:null;restoreQuery=false;
  resultsOnly=ui.tab!=='leave'&&renderedTab===ui.tab&&!!host.querySelector('#attContent')&&(resultsOnly||queryFocused);
  const columnFocus=active?.dataset?.column, bulkFocus=active?.dataset?.columnsAction;
  const existingColumns=host.querySelector('.att-columns');if(existingColumns)ui.columnsOpen=existingColumns.open;
  const oldTable=host.querySelector('.att-table'),scroll=oldTable?{left:oldTable.scrollLeft,top:oldTable.scrollTop}:ui.tableScroll;
  const size=ui.tab==='summary'?ui.pageSize:30;
  const ps=filtered(),pageCount=Math.max(1,Math.ceil(ps.length/size));ui.page=Math.min(ui.page,ui.tab==='issues'?Math.max(1,Math.ceil(issueRows(ps).length/100)):pageCount);const paged=ps.slice((ui.page-1)*size,ui.page*size),issues=issueRows(ps),computed=ps.filter(p=>p.overtimeSeconds!==null&&p.overtimeSeconds!==undefined),total=computed.length?computed.reduce((s,p)=>s+p.overtimeSeconds,0):null;
  const status=options.status;
  const missingTab=ui.tab==='missing-records';
  const needsDetails=data.detailLevel==='summary'&&!['summary','sync','leave','missing-records'].includes(ui.tab);
  const catalog=data.leaveTypes||status?.leaveTypes;
  const tabs=[...(options.canStats===false?[]:[['summary','人员统计']]),['matrix','逐日总览'],['person','个人明细'],['issues','异常核对'],...(options.onLoadMissingRecords?[['missing-records','缺卡抵消记录']]:[]),...(options.onLeaves&&options.canStats!==false?[['leave','假期']]:[]),...(!options.offline?[['sync','同步状态']]:[])];
  // 数据口径与同步说明仅在线上版本的「同步状态」页签展示；只读快照无页签，保持完整可见。
  const showSyncNotes=options.offline||ui.tab==='sync';
  const catalogNote=options.offline||catalog?.status!=='ready'?attendanceLeaveCatalogText(catalog):'';
  const cardsMarkup=missingTab||options.canStats===false?'':`<div class="att-cards"><div><small>当前人员</small><strong>${ps.length}<em>人</em></strong></div><div><small>累计时间<span class="att-metric-context">（下班后）</span></small><strong>${duration(total)}</strong></div><div><small>无法计算</small><strong>${ps.reduce((n,p)=>n+(p.uncomputableDays||0),0)}<em>人日</em></strong></div><div><small>异常核对</small><strong>${data.detailLevel==='summary'?ps.reduce((n,p)=>n+(p.issueCount||0),0):issueRows(ps,true).length}<em>人日</em></strong></div></div>`;
  if(!resultsOnly){
  host.innerHTML=`<div class="att-head"><div class="att-title"><h1>考勤管理</h1><span class="att-month">${esc(data.month)}</span></div><div class="att-actions">${options.offline?'':`<div class="att-period-actions"><label><span class="att-sr-only">统计月份</span><input type="month" min="2026-09" value="${data.month}" data-month></label>${options.canSync?'<button data-sync class="att-primary">同步本月</button>':''}</div>`}<div class="att-export-actions">${options.canExport?'<button data-export="xlsx">导出Excel</button><button data-export="html">只读HTML</button>':''}${options.canOffsetSettings?'<button type="button" data-offset-settings>月兑换规则</button>':''}</div></div></div>
  ${showSyncNotes?`<div class="att-note">${options.offline?`${esc(data.historyWarning)}<br>${esc(data.overtimeNote)}<br>`:''}最近数据同步：${esc(time(data.lastSyncedAt))}；${options.offline?'快照生成':'本次读取'}：${esc(time(data.generatedAt))}${options.offline?`${data.exportedAt?`；本次导出：${esc(time(data.exportedAt))}`:''}；导出范围：${esc(data.exportScope)}，筛选：${esc(JSON.stringify(data.filters||{}))}`:''}</div>`:''}
  ${showSyncNotes&&(catalogNote||catalog?.lastSyncedAt)?`<div class="att-note">${esc(catalogNote)}${catalog?.lastSyncedAt?`${catalogNote?'<br>':''}假期目录最近更新：${esc(time(catalog.lastSyncedAt))}`:''}</div>`:''}
  ${showSyncNotes&&data.approvalReasonCoverage?.total?`<div class="att-note">审批事由：共${data.approvalReasonCoverage.total}个实例，尚未完整读取${data.approvalReasonCoverage.unresolved}个；未读取不代表未命中跟班。</div>`:''}
  ${!options.offline&&status&&!status.configuration.configured?'<div class="att-note att-warning">钉钉应用待配置，当前未启用真实数据同步。由管理员配置后，可回补2026年9月起数据。</div>':''}
  <div class="att-filters"><label><span class="att-sr-only">姓名／工号</span><input data-filter="query" type="search" value="${esc(ui.queryDraft)}" placeholder="搜索姓名／工号"></label>${select('department',[...new Set(data.people.map(p=>p.department))].filter(Boolean),ui.department,'部门')}${select('team',[...new Set(data.people.map(p=>p.team))].filter(Boolean),ui.team,'班组')}<button data-clear>清除筛选</button></div>
  ${cardsMarkup}
  <nav class="att-tabs" aria-label="考勤视图">${tabs.map(([k,l])=>`<button data-tab="${k}" class="${ui.tab===k?'active':''}" aria-current="${ui.tab===k?'page':'false'}">${l}</button>`).join('')}</nav>${missingTab?'':legend}<section class="att-panel" id="attContent"></section><div class="att-message" role="status" aria-live="polite"></div><dialog class="att-dialog"></dialog>`;
  renderedTab=ui.tab;
  }else{const cards=host.querySelector('.att-cards');if(cards)cards.outerHTML=cardsMarkup;}
  const content=host.querySelector('#attContent');
  if(missingTab)renderMissingRecords(content);
  else if(needsDetails)content.innerHTML=`<p role="status">${esc(overviewError||'正在读取考勤明细…')}</p>${overviewError?'<button data-retry-details>重试明细</button>':''}`;
  else if(ui.tab==='leave'){content.dataset.leaveRoot='true';leaveView=options.onLeaves(content,{...(ui.leaveState||{}),query:ui.queryDraft,department:ui.department,team:ui.team},state=>{ui.leaveState=state;ui.query=state.query;ui.queryDraft=state.query;ui.department=state.department;ui.team=state.team;const hidden=host.querySelector('[data-filter="query"]');if(hidden)hidden.value=state.query;},dialog);}
  else if(ui.tab==='summary'){
   const pointCounts=data.people.some(p=>p.missingPunchCounts)||data.offsetVersion!==undefined;
   const cats=orderedCategories().filter(c=>ui.columns.has(c)&&(!pointCounts||c!=='缺卡'));
   const showMissing=pointCounts&&(ui.columns.has('缺卡')||!orderedCategories().includes('缺卡'));
   const leaveNames=new Set([...leaves,'请假','调休']);
   const countFor=(p,label)=>{
    if(leaveNames.has(label)&&!(p.pendingCounts?.[label]>0)&&(!p.counts||p.counts[label]===null||p.displayCounts?.[label]===null))return null;
    return approvalDisplayCount(p,label);
   };
   const layout=attendanceOrderedCategories([...cats,'待核对','出差']).flatMap(label=>[
    ...(cats.includes(label)?[{label}]:[]),
    ...(label==='待核对'&&showMissing?missingPunchColumns.map(([label,key])=>({label,key})):[]),
    ...(label==='出差'?[{label:'累计时间',accumulation:true}]:[])
   ]);
   const zeroLeaves=new Set(layout.filter(({label,key,accumulation})=>!key&&!accumulation&&leaveNames.has(label)&&ps.length>0&&ps.every(p=>countFor(p,label)===0&&!p.pendingCounts?.[label])));
   const firstZeroLeave=zeroLeaves.values().next().value;
   const foldLabel=`${leaveColumnsExpanded?'收起':'展开'} ${zeroLeaves.size} 个零值假期列`;
   const toggle=`<button type="button" class="att-leave-fold" data-leave-fold aria-expanded="${leaveColumnsExpanded}" aria-label="${foldLabel}" title="${foldLabel}">${leaveColumnsExpanded?'▾ 收起':`▸ ${zeroLeaves.size}`}</button>`;
   const columns=layout.flatMap(column=>{
    if(column===firstZeroLeave)return [leaveColumnsExpanded?{...column,toggle}:{toggle,collapsed:true}];
    return leaveColumnsExpanded||!zeroLeaves.has(column)?[column]:[];
   });
   const narrowColumn=leaveColumnsExpanded||!firstZeroLeave?-1:columns.findIndex(column=>column.collapsed)+2;
   const headings=columns.map(({label,key,toggle,collapsed,accumulation})=>{
    if(collapsed)return toggle;
    const tone=key?missingPunchTones[key]:attendanceTone(label,leaves);
    const title=key||!accumulation&&ps.some(p=>countFor(p,label)>0)?`<span class="att-positive-heading" style="${toneStyle(tone)}">${esc(label)}</span>`:esc(label);
    return toggle?`${title}<br>${toggle}`:title;
   });
   content.innerHTML=(data.approvalPlanStatus?.enabled?'<p class="att-detail-note">带圆点的数字含已批准待复核记录；天数合计仍按实际考勤计算。</p>':'')+`<details class="att-columns" ${ui.columnsOpen?'open':''}><summary>选择统计类别列（${cats.length+Number(showMissing&&orderedCategories().includes('缺卡'))}）</summary><div class="att-columns-actions"><button data-columns-action="all">全选</button><button data-columns-action="none">全不选</button></div><p class="att-detail-note">全选或全不选显示全部人员；部分选择时，任一所选类别数量大于0即显示。</p>${orderedCategories().map(c=>`<label><input type="checkbox" data-column="${esc(c)}" ${ui.columns.has(c)?'checked':''}>${esc(c)}</label>`).join('')}</details>`+rowsTable(['姓名／工号','部门／班组',...headings,'天数合计','已计算／无法计算'],paged.map(p=>[personButton(p),`${esc(p.department)}<small>${esc(p.team)}</small>`,...columns.map(({label,key,collapsed,accumulation})=>{
    if(collapsed)return '';
    if(accumulation)return duration(p.overtimeSeconds);
    const count=key?p.missingPunchCounts?.[key]:countFor(p,label);
    if(count==null)return '—';
    return `<button type="button" class="att-link ${count>0?'att-count-positive':''}" style="${toneStyle(key?missingPunchTones[key]:attendanceTone(label,leaves))}" ${key?`data-missing-count="${esc(p.personId)}|${key}" aria-label="${esc(label)}：${count}"`:`data-count="${esc(p.personId)}|${esc(label)}"`}>${count}${key?'':approvalPlanDot(p,label)+(p.offsetCounts?.[label]?`<small>抵${p.offsetCounts[label]}项</small>`:'')}</button>`;
   }),p.dayCount??p.days.length,`${p.computedDays}／${p.uncomputableDays}`]),{compactIdentity:true,narrowColumn});
  }else if(ui.tab==='matrix')content.innerHTML=rowsTable(['姓名／工号',...data.dates.map(d=>`${Number(d.slice(8))}<small>${new Date(d+'T00:00:00Z').toLocaleDateString('zh-CN',{weekday:'short',timeZone:'UTC'})}</small>`)],paged.map(p=>[personButton(p),...p.days.map(d=>detailButton(p,d))]),{compactIdentity:true});
  else if(ui.tab==='person'){
   const p=ps.find(p=>p.personId===ui.personId)||ps[0];
   content.innerHTML=p?rowsTable(['日期','类别','班次','当日加班','计划上班','有效实际上班','计划下班','有效实际下班','出差用途','计算状态'],p.days.map(d=>[d.date,detailButton(p,d),esc(scheduleLabel(d)),duration(d.overtime.seconds),...personalSummaryCells(d),esc(d.purposes.map(a=>a.category||a.status).join('；')||'—'),esc(d.overtime.status)])):'<p class="att-empty">暂无人员</p>';
  }else if(ui.tab==='issues')content.innerHTML=`<button type="button" data-toggle-resolved aria-pressed="${ui.showResolved}">${ui.showResolved?'仅看剩余异常':'包括已抵消'}</button>`+rowsTable(['姓名／工号','日期','类别','原因','问题','处理结果','审批人'],issues.slice((ui.page-1)*100,ui.page*100).map(({p,d})=>[personButton(p),d.date,detailButton(p,d),esc(d.reason),esc([...d.issues,d.syncError].filter(Boolean).join('；')),...attendanceProcessingCells(d,esc)]));
  else if(ui.tab==='sync'&&!status)content.innerHTML=`<p role="status">${esc(options.statusError||'正在读取同步状态…')}</p>`;
  else if(ui.tab==='sync'){
   const names={directory:'正在读取通讯录',running:'同步中',completed:'已完成',partial:'部分未完成',blocked:'额度不足暂停',failed:'失败'};
   content.innerHTML=`<h2>假期类型目录</h2>${catalogNote?`<p>${esc(catalogNote)}</p>`:''}${options.canSync?'<button data-refresh-leaves>刷新假期目录</button>':''}<p>仅查询假期目录，不重新同步人员考勤。自动同步启用后，目录每天更新一次；失败保留上次目录。</p>${canManage&&options.canSync?'<button data-reason-backfill>补齐本月审批事由</button>':''}${status?.approvalReasonBackfill?`<p>审批事由补齐：${esc(({pending:'等待',running:'处理中',completed:'完成',partial:'部分未完成'})[status.approvalReasonBackfill.status]||status.approvalReasonBackfill.status)}；${status.approvalReasonBackfill.processed}／${status.approvalReasonBackfill.total}，成功${status.approvalReasonBackfill.success}，未完整${status.approvalReasonBackfill.failed}。</p>`:''}${status?.approvalPlans?`<h2>审批计划同步</h2><p>${esc(status.approvalPlans.coverage?.note||status.approvalPlans.coverage?.coverage||'首次核对中')}；待处理${status.approvalPlans.queue?.pending||0}单，读取问题${status.approvalPlans.queue?.errors||0}单；到期复核${status.approvalPlans.dueEnabled?'已启用':'未启用'}。</p>${options.canSync?'<button data-plan-refresh>按审批标识补充核对</button><button data-plan-inventory>重试初始审批清单</button>':''}`:''}<h2>自动同步</h2>${status?.hybrid?.validation?.enabled?`<p class="att-detail-note">隔离验收：仅${status.hybrid.validation.people}名人员，${esc(status.hybrid.validation.from)}至${esc(status.hybrid.validation.to)}；仅执行范围内事件、初始同步及断线当日补查；周期及全量历史补偿暂停。</p>`:''}${status?.hybrid?.recoveryPending?'<p class="att-detail-note">连接恢复的补偿范围尚未执行；暂停或隔离验收期间不会自动执行全面补偿。</p>':''}${status?.hybrid?.requestWarning?'<p class="att-warning">本月请求达到4万提醒线，请核查事件、重试和历史补偿用量。</p>':''}${status?.configuration.eventsEnabled&&!status?.configuration.eventScopeConfigured?'<p class="att-warning">事件企业及应用范围待配置，尚未建立Stream连接。</p>':''}${status?.configuration.missing?.length?`<p>缺少服务器配置：${status.configuration.missing.map(esc).join('、')}</p>`:''}`+rowsTable(['期间','来源','状态','任务数（完成／未完整／失败）','复用','更新时间','说明'],(status?.runs||[]).map(r=>[`${r.from} 至 ${r.to}`,esc(({event:'事件',validation_initial:'验收初始同步',validation_recovery:'验收断线补查',daily:'每日',weekly:'每周',monthly:'每月',manual:'手动',recovery:'补偿',initial:'首次回补',directory:'通讯录'})[r.source]||r.source||'手动'),esc(names[r.status]||r.status),`${r.counts.done||0}／${r.counts.incomplete||0}／${r.counts.failed||0}`,r.reused||0,esc(time(r.updatedAt)),esc(r.error||'')]))+(status?.hybrid?.missing?.length?'<h2>待核对或未完整范围</h2>'+rowsTable(['归属工作日','人员日数量'],status.hybrid.missing.map(r=>[esc(r.date),r.people])):'')+(status?.hybrid?.eventIssues?.length?'<h2>事件适配与范围问题</h2>'+rowsTable(['事件','状态','说明'],status.hybrid.eventIssues.map(e=>[esc(e.topic),esc(e.status),esc(e.error||'未支持，周期核对兜底')])):'')+(status?.hybrid?.apiCounts?.length?'<h2>接口请求统计</h2>'+rowsTable(['来源','接口','请求数','其中重试'],status.hybrid.apiCounts.map(r=>[esc(r.source),esc(r.endpoint),r.requests,r.retries])):'')+(status?.identityIssues?.length?'<h2>人员身份待匹配</h2>'+rowsTable(['姓名','工号','问题'],status.identityIssues.map(p=>[esc(p.name),esc(p.employeeNo),esc(p.issue)])):'');
  }
  if(ui.tab==='sync')content.insertAdjacentHTML('beforeend',attendanceDirectoryExcludedHtml(status?.hybrid?.directoryExcluded));
  if(!needsDetails&&['matrix','summary'].includes(ui.tab))content.insertAdjacentHTML('beforeend',`<div class="att-pagination"><div class="att-pagination-info">${ui.tab==='summary'?`<label class="att-page-size">每页<select data-page-size aria-label="每页显示行数">${[20,50,100].map(n=>`<option value="${n}" ${ui.pageSize===n?'selected':''}>${n}行</option>`).join('')}</select></label>${canManage?'<button data-save-page-size>保存默认行数</button>':''}`:''}<span>${ui.page} / ${pageCount} · ${ps.length}人</span></div><div class="att-pagination-actions"><button data-page="-1" ${ui.page===1?'disabled':''}>上一页</button><button data-page="1" ${ui.page>=pageCount?'disabled':''}>下一页</button></div></div>`);
  if(ui.tab==='summary')content.insertAdjacentHTML('beforeend',`<p class="att-detail-note" role="status">${esc(ui.displayMessage)}</p>`);
  if(ui.tab==='issues'&&issues.length>100)content.insertAdjacentHTML('beforeend',`<div class="att-pagination"><div class="att-pagination-info"><span>${ui.page} / ${Math.ceil(issues.length/100)}</span></div><div class="att-pagination-actions"><button data-page="-1" ${ui.page===1?'disabled':''}>上一页</button><button data-page="1" ${ui.page>=Math.ceil(issues.length/100)?'disabled':''}>下一页</button></div></div>`);
  if(preserveTableScroll&&scroll){const table=host.querySelector('.att-table');if(table){table.scrollLeft=scroll.left;table.scrollTop=scroll.top;}}
  if(queryFocused&&!resultsOnly){const input=host.querySelector('[data-filter="query"]');input.focus({preventScroll:true});if(selection&&selection[0]!==null)input.setSelectionRange(...selection);}
  if(columnFocus){const target=[...host.querySelectorAll('[data-column]')].find(el=>el.dataset.column===columnFocus);target?.focus({preventScroll:true});}
  if(bulkFocus)host.querySelector(`[data-columns-action="${bulkFocus}"]`)?.focus({preventScroll:true});
  if(needsDetails&&!overviewPending&&!overviewError&&options.onLoadOverview)void loadOverview();
 }
 async function loadMissingRecords(){
  if(missingPending||destroyed)return;
  missingPending=true;missingError='';
  try{missingRecords=await options.onLoadMissingRecords();}
  catch(error){missingError=error.message;if(error.status===401)options.onAuthExpired?.(error);}
  finally{missingPending=false;if(!destroyed&&ui.tab==='missing-records')render({resultsOnly:true});}
 }
 function renderMissingRecords(content){
  if(!missingRecords){
   content.innerHTML=missingError?`<p role="status">${esc(missingError)}</p><button data-missing-retry>重新读取</button>`:'<p role="status">正在读取缺卡抵消记录…</p>';
   if(!missingError&&!missingPending)void loadMissingRecords();
   return;
  }
  const {rows,statuses}=missingRecords;
  for(const [field,label] of [['department','部门'],['team','班组']]){
   const control=host.querySelector(`[data-filter="${field}"]`);
   const values=[...new Set([...rows.map(row=>row[field]),ui[field]].filter(Boolean))];
   if(control&&(control.value!==ui[field]||JSON.stringify([...control.options].slice(1).map(option=>option.value))!==JSON.stringify(values))){
    control.innerHTML=`<option value="">${label}：全部</option>`+values.map(value=>`<option value="${esc(value)}">${esc(value)}</option>`).join('');
    control.value=ui[field];
   }
  }
  const scoped=missingRecordFilters(rows,{query:ui.query,department:ui.department,team:ui.team});
  const totals={original:0,offset:0,remaining:0};
  for(const row of scoped)if(row.current){totals.original++;totals[row.status==='offset'?'offset':'remaining']++;}
  shownMissing=missingRecordFilters(scoped,{status:ui.missingStatus,count:ui.missingCount});
  const entries=shownMissing.map((row,index)=>({row,index}));
  const groups=[['followUp','待跟进',entries.filter(({row})=>['pending','unrequested'].includes(row.status))],
   ['history','处理记录',entries.filter(({row})=>!['pending','unrequested'].includes(row.status))]];
  const table=(group,label,records)=>{
   const totalPages=Math.max(1,Math.ceil(records.length/ui.pageSize));
   const pages=ui.missingPages||={},page=pages[group]=Math.min(pages[group]||1,totalPages);
   const body=records.slice((page-1)*ui.pageSize,page*ui.pageSize).map(({row,index})=>{
    const tone=row.status==='offset'?'休息':row.status==='pending'?'待核对':row.status==='unrequested'?'缺卡':'未同步';
    return [esc(row.date),`${esc(row.name)}<small>${esc(row.employeeNo)} · ${esc(row.team||'—')}</small>`,
     `${row.type==='OnDuty'?'上班缺卡':'下班缺卡'}<small>${esc(row.shift||'—')} · ${esc(time(row.planned))}</small>`,
     `<span class="att-tag att-tone" style="${toneStyle(attendanceTone(tone,leaves))}">${esc(statuses[row.status])}</span>${row.followUp?`<small>${esc(row.followUp)}</small>`:''}`,
     `${esc(row.approver||'—')}${row.submittedAt?`<small>${esc(time(row.status==='pending'?row.submittedAt:row.updatedAt))}</small>`:''}`,
     `<button data-missing-detail="${index}" aria-label="${esc('查看'+row.name+' '+row.date+'缺卡详情')}">查看</button>`];
   });
   const pageControls=totalPages===1?'':`<div class="att-pagination"><span>${page} / ${totalPages}</span><div class="att-pagination-actions">
    <button data-missing-page="${group}" data-direction="-1" ${page===1?'disabled':''}>上一页</button><button data-missing-page="${group}" data-direction="1" ${page===totalPages?'disabled':''}>下一页</button></div></div>`;
   return `<section class="att-missing-group"><h3>${label} <small>${records.length} 条</small></h3>${records.length?rowsTable(['归属工作日','姓名／工号','缺卡事项','处理状态','审批人／时间','详情'],body)+pageControls:'<p>暂无符合条件的记录</p>'}</section>`;
  };
  content.innerHTML=`<div class="att-missing-counts" aria-label="月度缺卡统计">${missingPunchColumns.map(([label,count])=>
   `<button data-missing-metric="${count}" aria-pressed="${ui.missingCount===count}">${label.replace('（次）','')} <strong>${totals[count]}</strong> 次</button>`).join('')}</div>
   <div class="att-missing-tools"><label>处理状态 <select data-missing-status><option value="">全部</option>${Object.entries(statuses).map(([key,label])=>
    `<option value="${key}" ${ui.missingStatus===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label>
   ${ui.missingCount?'<button data-missing-metric="">清除次数筛选</button>':''}${options.onMissingExport?'<button data-missing-export>导出缺卡抵消记录</button>':''}</div>
   ${groups.map(group=>table(...group)).join('')}`;
 }
 async function showMissingRecord(row){
  if(!row)return;
  const caption=`${row.name} · ${row.date} · ${row.type==='OnDuty'?'上班缺卡':'下班缺卡'}`;
  const base=`<p>${esc(missingRecords.statuses[row.status])} · 计划打卡 ${esc(time(row.planned))}</p>${row.actual?`<p>有效实际打卡 · ${esc(time(row.actual))}</p>`:''}${row.followUp?`<p>${esc(row.followUp)}</p>`:''}`;
  const correction=row.status==='corrected'&&row.updatedAt?`<p>源记录已更正 · ${esc(time(row.updatedAt))}</p>`:'';
  dialog(caption,base+(row.hasHistory?'<p role="status">正在读取处理记录…</p>':'<p>暂无申请记录</p>'+correction));
  if(!row.hasHistory)return;
  const seq=++detailSequence;
  try{
   const {attempts}=await options.onMissingHistory(row);
   if(destroyed||seq!==detailSequence||!host.querySelector('dialog')?.open)return;
   const history=attempts.map(attempt=>`<section class="att-missing-attempt"><h3>${esc(attempt.status==='approved'?'审批通过':missingRecords.statuses[attempt.status])} · ${esc(time(attempt.submittedAt))}</h3>
    ${attempt.approver?`<p>审批人：${esc(attempt.approver)}</p>`:''}
    ${attempt.note?`<p>申请说明：${esc(attempt.note)}</p>`:''}${attempt.reason?`<p>审批意见：${esc(attempt.reason)}</p>`:''}
    ${attempt.activity.length?`<ul>${attempt.activity.map(entry=>`<li>${esc(time(entry.at))} · ${esc(entry.label)}${entry.actor?' · '+esc(entry.actor):''}</li>`).join('')}</ul>`:''}</section>`).join('');
   dialog(caption,base+history+correction);
  }catch(error){
   if(destroyed||seq!==detailSequence||!host.querySelector('dialog')?.open)return;
   if(error.status===401)options.onAuthExpired?.(error);
   else dialog(caption,base+`<p role="status">${esc(error.message)}</p>`);
  }
 }
 function releaseBackground(){
  if(!scrollLock)return;
  const lock=scrollLock;scrollLock=null;
  for(const [key,value] of Object.entries(lock.bodyStyle))lock.body.style[key]=value;
  lock.root.style.overflow=lock.rootOverflow;
  lock.window.scrollTo(lock.x,lock.y);
 }
 function closeDialog(){detailSequence++;const el=host.querySelector('dialog');if(el?.open)el.close();releaseBackground();}
 function dialog(title,html){
  const el=host.querySelector('dialog');
  el.innerHTML=`<div class="att-dialog-head"><h2>${esc(title)}</h2><button data-close aria-label="关闭详情">关闭</button></div>${html}`;
  if(el.open){el.scrollTop=0;return;}
  if(!guardedDialogs.has(el)){el.addEventListener('close',()=>{if(!el.open&&scrollLock?.element===el)releaseBackground();});guardedDialogs.add(el);}
  const doc=host.ownerDocument,body=doc.body,root=doc.documentElement,win=doc.defaultView;
  if(body&&root&&win){
   const bodyStyle=Object.fromEntries(['position','top','left','width','overflow'].map(key=>[key,body.style[key]]));
   scrollLock={element:el,body,root,window:win,x:win.scrollX,y:win.scrollY,bodyStyle,rootOverflow:root.style.overflow};
   root.style.overflow='hidden';body.style.position='fixed';body.style.top=`-${scrollLock.y}px`;body.style.left=`-${scrollLock.x}px`;body.style.width='100%';body.style.overflow='hidden';
  }
  try{el.showModal();el.scrollTop=0;}catch(error){releaseBackground();throw error;}
 }
 function neighborContext(p,current){
  const today=new Date(data.generatedAt||Date.now()).toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  const days=attendanceNeighborDays(p,current.date,{offline:options.offline,today});
  const extraLeaves=legalLeaveCategories({people:[{days}]});
  const contextBadge=day=>attendanceCategoryBadge(day.category,[...leaves,...extraLeaves]);
  const lines=(day,actual)=>{
   if(day.contextMissing||!day.input?.covered)return esc(day.category==='未来日期'?'未来日期':day.category==='不在同步范围'?'不在同步范围':day.category==='快照未包含'?'快照未包含':'未同步');
   if(!actual&&day.scheduleDisplay)return scheduleLines(day);
   const points=personalPunchDetails(day).filter(v=>actual||v.planned&&v.status!=='未配对');
   if(!points.length)return actual?(day.category==='休息'?'—':'无打卡记录'):(day.category==='休息'?'休息':'无排班');
   return points.map(v=>`<div>${esc(v.type==='OnDuty'?'上班':v.type==='OffDuty'?'下班':v.type||'未知')} ${esc(time(actual?v.actual:v.planned))}${actual?`<small>${esc(v.status)}${v.rawStatus?.length?' · '+esc(v.rawStatus.map(attendanceRawStatus).join('、')):''}</small>`:''}</div>`).join('');
  };
  const approvalText=day=>{
   if(day.contextMissing||!day.input?.covered)return '资料未取得';
   const start=Date.parse(day.date+'T00:00:00+08:00');
   const approvals=(day.input.approvals||[]).filter(a=>(a.kind!=='请假'||attendanceCategoryAllowed(a.subType))&&a.start&&a.end&&a.start<start+86400000&&a.end>start);
   const content=approvals.length?approvals.map(a=>`<div>${esc(a.subType||a.kind||'审批')} · ${a.revoked?'已撤销':a.approved?'已批准':'未生效'}<small>${esc(time(a.start))} 至 ${esc(time(a.end))}</small>${['出差','外出','请假'].includes(a.kind)?`<small>${esc(a.kind==='请假'?'请假事由':a.kind+'事由')}：${esc(a.reason??'未取得事由')} ${a.kind==='出差'?'':esc(reasonStatusText[a.reasonStatus]||'事由尚未读取')}</small>`:''}</div>`).join(''):'无关联审批';
   return content+(day.syncError?`<small class="att-warning">${esc(day.syncError)}</small>`:'');
  };
  return `<section class="att-neighbor-context" aria-label="前后3天考勤对照"><h3>前后3天考勤对照</h3><p class="att-detail-note">${days[0].date} 至 ${days.at(-1).date} · 共7天，当前日已标记</p>${rowsTable(['日期','考勤结果','排班','有效打卡／状态','审批情况'],days.map(day=>[`${esc(day.date)}<small>${new Date(day.date+'T00:00:00Z').toLocaleDateString('zh-CN',{weekday:'short',timeZone:'UTC'})}${day.date===current.date?' · 当前日':''}</small>`,contextBadge(day),lines(day,false),lines(day,true),approvalText(day)]),{rowAttributes:index=>days[index].date===current.date?' class="att-context-current" aria-current="date"':''})}<p class="att-detail-note">跨夜打卡按归属工作日展示；未同步、快照未包含或无记录不代表缺勤。</p></section>`;
 }
 function showDay(p,d){
  const o=d.overtime;
  dialog(`${p.name} / ${p.employeeNo} · ${d.date}`,`<p>${badge(d.category)} 班次：${esc(scheduleLabel(d))}</p><p>${esc(d.reason)}</p><h3>抵消处理</h3>${rowsTable(['处理结果','审批人'],[attendanceProcessingCells(d,esc)])}${d.issues.length?`<p class="att-warning">${esc(d.issues.join('；'))}</p>`:''}${approvalDayPlansHtml(d.approvalPlans,d.purposes)}${d.approvalConflict?'<p class="att-warning">同日存在不同类别审批，待实际考勤核对。</p>':''}${tripPurposeDetailsHtml(d.purposes,badge)}${d.scheduleDisplay?'<h3>排班</h3>'+scheduleLines(d):''}<h3>上下班打卡</h3>${rowsTable(['方向','计划时间','有效实际时间','配对状态','原始状态','说明'],personalPunchDetails(d).map(v=>[esc(direction(v.type)),esc(time(v.planned)),esc(time(v.actual)),esc(v.status),esc((v.rawStatus||[]).map(attendanceRawStatus).join('；')||'—'),esc(v.reason)]))}<p class="att-detail-note">按归属工作日列出全部计划点；未配对记录不参与首个上班／末次下班摘要。跨夜显示实际日期。</p><h3>加班时间（下班后）</h3><p>计划：${esc(time(o.planned))}<br>实际：${esc(time(o.actual))}<br>${duration(o.seconds)}${o.seconds===null?'':`（${o.seconds}秒）`} · ${esc(o.status)}</p><p>${esc(o.reason)} ${esc(accumulationExplanation(o))}</p>${(d.input?.approvals||[]).some(a=>['外出','请假'].includes(a.kind)&&(a.kind!=='请假'||attendanceCategoryAllowed(a.subType)))?'<h3>外出／请假事由</h3>'+(d.input.approvals||[]).filter(a=>['外出','请假'].includes(a.kind)&&(a.kind!=='请假'||attendanceCategoryAllowed(a.subType))).map(attendanceApprovalReasonHtml).join(''):''}<p>最近成功同步：${esc(time(d.updatedAt))}${d.syncError?`；最新同步问题：${esc(d.syncError)}`:''}</p>${neighborContext(p,d)}`);
 }
 const onClick=async event=>{
  if(event.target.closest('[data-leave-root]')?.dataset?.leaveRoot==='true')return;
  const b=event.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-plan-inventory')){b.disabled=true;try{await options.onRetryPlanInventory?.();}catch(e){dialog('初始清单未启动',`<p>${esc(e.message)}</p>`);}return;}
  if(b.hasAttribute('data-plan-refresh')){dialog('按审批标识补充核对','<label>审批标识<input data-plan-id autocomplete="off"></label><p>仅核对这一份审批，不重新同步整月考勤。</p><button data-plan-submit>加入核对</button>');return;}
  if(b.hasAttribute('data-plan-submit')){b.disabled=true;try{await options.onRefreshPlan?.(host.querySelector('[data-plan-id]').value);closeDialog();}catch(e){dialog('审批核对未启动',`<p>${esc(e.message)}</p>`);}return;}
  if(b.hasAttribute('data-reason-backfill')){b.disabled=true;try{await options.onBackfillReasons?.();}catch(e){b.disabled=false;dialog('事由补齐未启动',`<p>${esc(e.message)}</p>`);}return;}
  if(b.hasAttribute('data-save-page-size')&&canManage){
   b.disabled=true;
   try{const result=await options.onSaveDisplaySettings({pageSize:ui.pageSize});if(destroyed)return;savedDisplay=result;ui.displayMessage='默认行数已保存，其他账户刷新后生效。';}
   catch(e){if(destroyed)return;ui.displayMessage='保存失败：'+e.message+'；当前行数已保留。';}
   if(!destroyed){render({preserveTableScroll:true});host.querySelector('[data-save-page-size]')?.focus({preventScroll:true});}return;
  }
  if(b.dataset.columnsAction){ui.columns=new Set(b.dataset.columnsAction==='all'?data.categories:[]);ui.page=1;render({preserveTableScroll:true});return;}
  if(b.dataset.leaveFold!==undefined){
   leaveColumnsExpanded=!leaveColumnsExpanded;
   render({preserveTableScroll:true,resultsOnly:true});
   host.querySelector('[data-leave-fold]')?.focus({preventScroll:true});
   return;
  }
  if(b.hasAttribute('data-close')){closeDialog();return;}
  if(b.hasAttribute('data-missing-retry')){b.disabled=true;await loadMissingRecords();return;}
  if(b.dataset.missingDetail!==undefined){await showMissingRecord(shownMissing[Number(b.dataset.missingDetail)]);return;}
  if(b.dataset.missingMetric!==undefined){
   ui.missingCount=ui.missingCount===b.dataset.missingMetric?'':b.dataset.missingMetric;
   ui.missingStatus='';ui.missingPages={};
   render({resultsOnly:true});
   host.querySelector(`[data-missing-metric="${b.dataset.missingMetric||'original'}"]`)?.focus({preventScroll:true});
   return;
  }
  if(b.dataset.missingPage){
   const group=b.dataset.missingPage,direction=Number(b.dataset.direction);
   ui.missingPages[group]=Math.max(1,(ui.missingPages[group]||1)+direction);
   render({resultsOnly:true});
   const next=host.querySelector(`[data-missing-page="${group}"][data-direction="${direction}"]:not(:disabled)`)
    ||host.querySelector(`[data-missing-page="${group}"]:not(:disabled)`);
   next?.focus({preventScroll:true});return;
  }
  if(b.hasAttribute('data-missing-export')){
   b.disabled=true;
   try{await options.onMissingExport({query:ui.queryDraft,department:ui.department,team:ui.team,status:ui.missingStatus||'',count:ui.missingCount||''});}
   catch(error){if(error.status===401)options.onAuthExpired?.(error);else if(!destroyed)dialog('导出失败',`<p>${esc(error.message)}</p>`);}
   finally{if(b.isConnected)b.disabled=false;}
   return;
  }
  if(b.hasAttribute('data-retry-details')){await loadOverview();return;}
  if(b.dataset.tab){ui.tab=b.dataset.tab;ui.page=1;render();return;}
  if(b.dataset.person){ui.personId=b.dataset.person;ui.tab='person';render();return;}
  if(b.dataset.page){ui.page=Math.max(1,ui.page+Number(b.dataset.page));render();return;}
  if(b.hasAttribute('data-clear')){clearTimeout(queryTimer);composing=false;ui={...ui,query:'',queryDraft:'',department:'',team:'',personId:'',page:1,missingPages:{},missingStatus:'',missingCount:''};const query=host.querySelector('[data-filter="query"]');if(query)query.value='';for(const el of host.querySelectorAll('[data-filter]'))el.value='';render({resultsOnly:true});return;}
  if(b.dataset.toggleResolved!==undefined){ui.showResolved=!ui.showResolved;ui.page=1;render();return;}
  if(b.dataset.day||b.dataset.count||b.dataset.missingCount){
   const [id,value]=(b.dataset.day||b.dataset.count||b.dataset.missingCount).split('|'),base=data.people.find(p=>p.personId===id);if(!base)return;
   const seq=++detailSequence;b.disabled=true;
   try{const p=await fullPerson(base);if(destroyed||seq!==detailSequence)return;
    if(b.dataset.day){const d=p.days.find(d=>d.date===value);if(d)showDay(p,d);}
    else if(b.dataset.missingCount){
     const column=missingPunchColumns.find(([,key])=>key===value);if(!column)return;
     if(!p.days?.some(d=>Array.isArray(d.missingPunchDetails))){
      personDetails.delete(p.personId);
      dialog(`${p.name} · ${column[0]}`,'<p role="status">未取得打卡点明细，请刷新页面后重试。本地测试若仍出现此提示，请重启服务。</p>');
      return;
     }
     const rows=p.days.flatMap(d=>(d.missingPunchDetails||[]).filter(point=>value==='original'||point.offset===(value==='offset')).map(point=>[
      esc(d.date),detailButton(p,d),...missingPunchCells(d,point),
      `${point.type==='OnDuty'?'上班':'下班'}缺卡 · ${point.offset?'已抵消':'未抵消'}${point.offset&&point.approverName?`<small>审批人：${esc(point.approverName)}</small>`:''}`
     ]));
     dialog(`${p.name} · ${column[0]}`,`<p>共 ${rows.length} 次</p>`+rowsTable(punchHeaders,rows));
    }
    else {const category=value;dialog(`${p.name} · ${category}`,`<h3>已核实／当前考勤结果 ${p.days.filter(d=>d.category===category&&!d.pendingCategories?.includes(category)).length}天</h3>`+rowsTable(['日期','类别','计划上班','有效实际上班','计划下班','有效实际下班','依据'],p.days.filter(d=>d.category===category&&!d.pendingCategories?.includes(category)).map(d=>[d.date,detailButton(p,d),...summaryCells(d),esc(d.reason)]))+((p.pendingCounts?.[category]||0)>0?`<h3>已批准待复核 ${p.pendingCounts[category]}天</h3>`+approvalPlansHtml((p.approvalPlans||[]).filter(a=>a.category===category).map(a=>({...a,dates:a.dates.filter(date=>p.days.some(d=>d.date===date&&d.pendingCategories?.includes(category)))})).filter(a=>a.dates.length),data.month):''));}
   }catch(e){if(!destroyed&&seq===detailSequence){if(e.status===401)options.onAuthExpired?.(e);const message=host.querySelector('.att-message');if(message)message.textContent='明细读取失败：'+e.message;}}
   finally{if(b.isConnected)b.disabled=false;}return;
  }
  b.disabled=true;
  try{
   if(b.hasAttribute('data-sync'))await options.onSync?.();
   if(b.hasAttribute('data-refresh-leaves'))await options.onRefreshLeaveTypes?.();
   if(b.dataset.export)await options.onExport?.(b.dataset.export,'filtered',{query:host.querySelector('[data-filter="query"]').value,department:ui.department,team:ui.team,personId:ui.tab==='person'&&ui.query===ui.queryDraft?ui.personId:'',...(activeCategories().length?{categories:activeCategories()}: {})});
  }catch(e){host.querySelector('.att-message').textContent=e.message;}
  finally{if(b.isConnected)b.disabled=false;}
 };
 const onChange=event=>{
  const el=event.target;
  if(el.hasAttribute('data-page-size')){const size=Number(el.value);if([20,50,100].includes(size)){ui.pageSize=size;ui.page=1;render({preserveTableScroll:true});host.querySelector('[data-page-size]')?.focus({preventScroll:true});}return;}
  if(el.hasAttribute('data-month')){options.onMonth?.(el.value);return;}
  if(el.hasAttribute('data-missing-status')){ui.missingStatus=el.value;ui.missingPages={};render({resultsOnly:true});host.querySelector('[data-missing-status]')?.focus({preventScroll:true});return;}
  if(el.dataset.filter==='query')return;
  if(el.dataset.filter){ui[el.dataset.filter]=el.value;ui.personId='';ui.page=1;ui.missingPages={};render({resultsOnly:true});return;}
  if(el.dataset.column){el.checked?ui.columns.add(el.dataset.column):ui.columns.delete(el.dataset.column);ui.page=1;render({preserveTableScroll:true});return;}
 };
 const applyQuery=()=>{clearTimeout(queryTimer);queryTimer=null;if(destroyed||composing)return;const value=ui.queryDraft;if(value===ui.query)return;ui.query=value;ui.personId='';ui.page=1;ui.missingPages={};render({resultsOnly:true});};
 const onInput=event=>{if(event.target.dataset.filter!=='query')return;ui.queryDraft=event.target.value;clearTimeout(queryTimer);if(composing||event.isComposing)return;if(!ui.queryDraft)applyQuery();else queryTimer=setTimeout(applyQuery,300);};
 const onCompositionStart=event=>{if(event.target.dataset.filter==='query'){composing=true;clearTimeout(queryTimer);}};
 const onCompositionEnd=event=>{if(event.target.dataset.filter==='query'){composing=false;onInput(event);}};
 const onToggle=event=>{if(event.target.isConnected&&event.target.matches('.att-columns'))ui.columnsOpen=event.target.open;};
 const listeners=[['click',onClick],['change',onChange],['input',onInput],['compositionstart',onCompositionStart],['compositionend',onCompositionEnd],['toggle',onToggle,true]];
 for(const [name,fn,capture] of listeners)host.addEventListener(name,fn,capture);render({preserveTableScroll:true});
 return {async openPersonDay({personId,date}){const seq=++detailSequence,base=data.people.find(p=>p.personId===personId);if(!base)throw Error('人员不在当前可查看范围');const p=data.detailLevel==='full'||!data.detailLevel?base:await fullPerson(base);if(destroyed||seq!==detailSequence)return false;const day=p.days?.find(d=>d.date===date);if(!day)throw Error('对应日期记录未取得，请重试');ui={...ui,tab:'person',personId,query:'',queryDraft:'',department:'',team:'',page:1};render();showDay(p,day);return true;},setStatus(status){if(destroyed)return;options.status=status;if(ui.tab==='sync')render();},setStatusError(message){if(destroyed)return;options.statusError=message;const el=host.querySelector('.att-message');if(el)el.textContent=message;},getState(){const input=host.querySelector('[data-filter="query"]');const table=host.querySelector('.att-table');return {...ui,leaveFoldMonth:data.month,leaveColumnsExpanded,focusQuery:input===host.ownerDocument.activeElement,querySelection:input?[input.selectionStart,input.selectionEnd]:null,tableScroll:table?{left:table.scrollLeft,top:table.scrollTop}:null,query:input?.value??ui.queryDraft,queryDraft:input?.value??ui.queryDraft,columns:new Set(ui.columns),columnsOpen:host.querySelector('.att-columns')?.open??ui.columnsOpen};},destroy(){host.removeEventListener('click',offsetSettingsClick);leaveView?.destroy();host.classList?.remove('att-leave-active','att-issues-active','att-main-list-active');closeDialog();destroyed=true;personDetails.clear();clearTimeout(queryTimer);for(const [name,fn,capture] of listeners)host.removeEventListener(name,fn,capture);host.innerHTML='';}};
}
