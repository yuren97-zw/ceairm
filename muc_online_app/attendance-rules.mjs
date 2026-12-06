import {attendanceCategoryAllowed} from './public/attendance-presentation.mjs';
// Canonical attendance model: timestamps are milliseconds, work dates are Asia/Shanghai.
export const RULE_VERSION = 'attendance-api-1.12';
const workDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'});
export const dayOf=value=>{const date=new Date(value);return Number.isNaN(date.getTime())?'Invalid Date':workDateFormatter.format(date);};
export const stamp = value => {
  if (value === null || value === undefined || value === '') return null;
  const n = /^\d+$/.test(String(value)) ? Number(value) : Date.parse(/^[\d-]+[ T][\d:.]+$/.test(String(value)) ? String(value).replace(' ', 'T') + '+08:00' : value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
export function datesBetween(from, to) {
  const a = Date.parse(from + 'T00:00:00Z'), b = Date.parse(to + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(a + b) || new Date(a).toISOString().slice(0,10) !== from || new Date(b).toISOString().slice(0,10) !== to || b < a || b-a > 366*86400000) throw Object.assign(new Error('日期范围无效（最多366天）'), {status:400});
  return Array.from({length:1+(b-a)/86400000}, (_,i) => new Date(a+i*86400000).toISOString().slice(0,10));
}
export function monthDates(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw Object.assign(new Error('月份无效'), {status:400});
  const [y,m] = month.split('-').map(Number);
  if (m<1 || m>12 || y<2026 || y>2100) throw Object.assign(new Error('月份超出支持范围'), {status:400});
  return datesBetween(month+'-01', new Date(Date.UTC(y,m,0)).toISOString().slice(0,10));
}
const unique = values => [...new Set(values)];
export function tripPurpose(reason, detailStatus = 'ok') {
  if (detailStatus !== 'ok') return {category:null, status:detailStatus, keywords:[], reason:reason ?? null};
  if (typeof reason !== 'string' || !reason.trim()) return {category:null,status:'reason_missing',keywords:[],reason:reason??null};
  const trainingKeywords = ['培训','实作','实做'].filter(k => reason.includes(k));
  const deployed = reason.includes('派驻');
  const keywords = deployed ? [...trainingKeywords,'派驻'] : trainingKeywords;
  const training = trainingKeywords.length > 0;
  const conflict = training && deployed;
  return {category:conflict?null:training?'培训':deployed?'派驻':'出差', status:conflict?'conflict':'ok', keywords, reason};
}
export function plannedShift(points=[]){
 const on=points.filter(p=>p.type==='OnDuty'&&p.planned),off=points.filter(p=>p.type==='OffDuty'&&p.planned);
 if(!on.length||!off.length)return null;
 const first=Math.min(...on.map(p=>p.planned)),last=Math.max(...off.map(p=>p.planned));
 return last-first===86400000?'24小时班':dayOf(last)>dayOf(first)?'夜班':'白班';
}
export function validPunch(p) {
  return !!p.actual && p.timeResult !== 'NotSigned' && !['SYSTEM','AUTO_CHECK'].includes(p.source) && p.valid !== false && (!!p.recordId || p.source === 'USER');
}
function matchPoint(point, punches) {
  const candidates = punches.filter(p => p.type === point.type && (point.planId && p.planId ? String(point.planId) === String(p.planId) : p.planned === point.planned));
  const actual = unique(candidates.filter(validPunch).map(p => p.actual));
  return {candidates, actual:actual.length===1?actual[0]:null, conflict:actual.length>1};
}
export function earlyDepartureApproval(point, actual, approvals) {
  if(point.type!=='OffDuty'||!actual||actual>=point.planned)return null;
  return approvals.find(a=>a.approved&&!a.revoked&&['出差','外出','请假'].includes(a.kind)
    &&a.start&&a.end&&a.start<=actual&&a.end>=point.planned)||null;
}
export function crossNightOffPoint(input){
 const points=input.points||[];
 if(!input.covered||input.rest||input.identityIssue||input.scheduleConflict||points.length!==2||plannedShift(points)!=='夜班')return null;
 const point=points.find(p=>p.type==='OffDuty');
 const on=points.find(p=>p.type==='OnDuty');
 if(!point?.planId||dayOf(on.planned)!==input.date||dayOf(point.planned)!==dayOf(Date.parse(input.date+'T00:00:00+08:00')+86400000))return null;
 const match=matchPoint(point,input.punches||[]);
 return !match.actual&&!match.conflict?point:null;
}
function crossNightReportStatus(input,point,now){
 const report=input.crossNightReport;
 if(!report||report.date!==input.date||report.downMissing!==0||report.planned>now)return null;
 const off=crossNightOffPoint(input);
 if(!off||off!==point||report.planId!==point.planId||report.planned!==point.planned)return null;
 return ['出差','正常','免打卡','审批免打卡'].includes(report.pointResult)?'confirmed':'review';
}
export function describePunches(input, now=Date.now(), overnightExemption=null) {
  const points=input.points||[], punches=input.punches||[], approvals=input.approvals||[];
  const future=input.date>dayOf(now);
  const rows=points.map(point=>{
    const match=matchPoint(point,punches), rawStatus=unique(match.candidates.map(p=>p.timeResult).filter(Boolean));
    const workStart=Date.parse(input.date+'T00:00:00+08:00');
    const exempt=approvals.some(a=>a.approved&&!a.revoked&&['出差','外出','请假'].includes(a.kind)&&a.start&&a.end&&a.start<workStart+86400000&&a.end>workStart&&a.start<=point.planned&&a.end>=point.planned);
    let status,reason;
    if(future){status='未来日期';reason='日期尚未发生';}
    else if(!input.covered){status='未同步';reason='接口尚未完整覆盖';}
    else if(input.scheduleConflict||match.conflict){status='配对冲突';reason=input.scheduleConflict?'同日工作与休息排班冲突':'同一计划点存在多个有效实际打卡';}
    else if(match.actual){
      status='有效打卡';reason='按计划点关联有效实际记录';
      if(match.candidates.some(p=>validPunch(p)&&p.timeResult==='Early')){
        const approval=earlyDepartureApproval(point,match.actual,approvals);
        if(approval)reason=`钉钉原始状态：早退；${approval.kind}审批覆盖实际下班至计划下班时段`;
      }
    }
    else if(point.planned>now){status='尚未到时';reason='尚未到计划打卡时间';}
    else if(overnightExemption?.point===point){
      status='审批免打卡';
      const {start,end}=overnightExemption.approval;
      const local=value=>new Date(value).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'});
      reason='次日上午有已批准出差（'+local(start)+' 至 '+local(end)+'），夜班下班免打卡';
    }
    else if(crossNightReportStatus(input,point,now)==='confirmed'){status='钉钉报表确认';reason='钉钉考勤报表下班1结果：'+input.crossNightReport.pointResult+'；下班缺卡次数为0';}
    else if(exempt){status='审批免打卡';reason='有效审批覆盖该计划打卡点';}
    else if(crossNightReportStatus(input,point,now)==='review'){status='与钉钉结果待核对';reason='钉钉报表下班缺卡次数为0，未取得可确认的下班卡点结果';}
    else if(match.candidates.length){status='无有效打卡';reason='仅有系统占位、未打卡或无效记录';}
    else{status='缺卡';reason='计划点没有对应有效打卡';}
    return {type:point.type,planId:point.planId||null,planned:point.planned||null,actual:status==='有效打卡'?match.actual:null,status,rawStatus,reason};
  });
  const seen=new Set();
  for(const p of punches){
    if(points.some(point=>matchPoint(point,[p]).candidates.length))continue;
    const key=JSON.stringify([p.type,p.planId,p.planned,p.actual,p.recordId,p.timeResult,p.source,p.valid]);if(seen.has(key))continue;seen.add(key);
    rows.push({type:p.type,planId:p.planId||null,planned:p.planned||null,actual:!future&&input.covered&&validPunch(p)?p.actual:null,status:future?'未来日期':!input.covered?'未同步':'未配对',rawStatus:p.timeResult?[p.timeResult]:[],reason:validPunch(p)?'无对应排班计划点，不参与上下班摘要':'无对应排班计划点，原始记录无效或为系统占位'});
  }
  return rows.sort((a,b)=>(a.planned||a.actual||Infinity)-(b.planned||b.actual||Infinity));
}
export function calculateOvertime(input, now=Date.now()) {
  const off = input.points.filter(p => p.type==='OffDuty' && p.planned);
  if (!off.length) return {seconds:null,status:'无法计算',reason:input.rest?'休息日无明确排班':'缺少计划下班点',planned:null,actual:null};
  const planned = Math.max(...off.map(p=>p.planned));
  if (planned>now) return {seconds:null,status:'尚未到下班时间',reason:'计划下班时间尚未到达',planned,actual:null};
  const endpoints = off.filter(p=>p.planned===planned);
  const matched = endpoints.map(p=>matchPoint(p,input.punches));
  const actuals = unique(matched.map(m=>m.actual).filter(Boolean));
  if (matched.some(m=>m.conflict) || actuals.length>1 || matched.some(m=>!m.actual)) return {seconds:null,status:'无法计算',reason:'末次计划下班点缺少有效打卡或存在配对冲突',planned,actual:null};
  const actual = actuals[0];
  return {seconds:Math.max(0,Math.floor((actual-planned)/1000)),status:'已计算',reason:'归属工作日末次计划下班点与对应有效实际打卡的差额',planned,actual};
}
function restAfterNightMorning(input,context){
  const start=Date.parse(input.date+'T00:00:00+08:00'),valid=(input.punches||[]).filter(validPunch);
  const previous=(context.previousWorkDays||[]).find(d=>d.date===dayOf(start-86400000));
  return input.covered&&input.rest&&!input.identityIssue&&valid.length>0
    &&valid.every(p=>p.type==='OnDuty'&&stamp(p.actual)>=start&&stamp(p.actual)<start+12*3600000)
    &&previous?.covered&&!previous.rest&&!previous.scheduleConflict&&!previous.identityIssue&&plannedShift(previous.points)==='夜班';
}
function restPunchPlanEvidence(input){
  if(!input.covered||!input.rest||!input.scheduleConflict||input.identityIssue)return null;
  const points=input.points||[],flags=input.scheduleRestFlags||[],valid=(input.punches||[]).filter(p=>p.type==='OnDuty'&&validPunch(p)&&dayOf(stamp(p.actual))===input.date);
  // Require explicit rest plus complete, shiftless start rows matching real punches exactly.
  // A real shift, an off-duty plan, or an unrepresented work row remains a conflict.
  if(!points.length||!flags.includes('Y')||flags.some(f=>!['Y','N'].includes(f))||flags.filter(f=>f==='N').length!==points.length)return null;
  if(!points.every(p=>p.type==='OnDuty'&&Object.hasOwn(p,'shiftId')&&Object.hasOwn(p,'shiftVersion')&&!p.shiftId&&!p.shiftVersion
    &&valid.some(v=>stamp(v.actual)===stamp(p.planned))))return null;
  return {kind:'rest_punch_not_work_schedule',reason:'明确休息排班中的无班次上班点与实际打卡完全一致，按打卡依据保留，不作为工作排班',ignoredPlanPoints:points.map(p=>({...p}))};
}
export function classifyDay(input, now=Date.now(), sourceReadAt=null, context={}) {
  const scheduleInterpretation=input.date<=dayOf(now)?restPunchPlanEvidence(input):null;
  // Recognizing a duplicated punch is enough to fix the display, but only the
  // existing night-shift exception can clear the conflict for classification.
  if(scheduleInterpretation)input={...input,points:[],scheduleConflict:!restAfterNightMorning(input,context)};
  const {date, points=[], punches=[], approvals=[]} = input;
  input = {...input,points,punches,approvals};
  const issues=[];
  const next=context.nextWorkDay;
  const overnightPoint=next?.covered&&!next.identityIssue?crossNightOffPoint(input):null;
  const morningStart=overnightPoint?Date.parse(next.date+'T00:00:00+08:00'):NaN;
  const noon=morningStart+12*3600000;
  const overnightApproval=overnightPoint&&overnightPoint.planned>=morningStart&&overnightPoint.planned<noon&&overnightPoint.planned<=now
    ?(next.approvals||[]).find(a=>a.kind==='出差'&&a.approved&&!a.revoked&&a.start&&a.end>a.start&&a.start<noon&&a.end>morningStart)
    :null;
  const overnightExemption=overnightApproval?{point:overnightPoint,approval:overnightApproval}:null;
  const result={date,category:'待核对',shift:null,purposes:[],issues,reason:'',punchDetails:context.includePunchDetails===false?[]:describePunches(input,now,overnightExemption),overtime:calculateOvertime(input,now),ruleVersion:RULE_VERSION};
  if(input.crossNightReport?.pointResult==='出差'){
    const point=points.find(p=>p.type==='OffDuty'&&p.planned===result.overtime.planned);
    if(point&&crossNightReportStatus(input,point,now)==='confirmed'){
      result.overtime={...result.overtime,seconds:0,status:'钉钉报表确认 · 出差',reason:'钉钉报表确认下班卡点为出差，下班缺卡次数为0；按计划下班时间记0，实际下班打卡为空'};
    }
  }
  if(scheduleInterpretation){
    result.scheduleInterpretation=scheduleInterpretation;
    const status=input.scheduleConflict?'有效打卡（排班待核对）':'有效打卡（无排班）';
    const displayed=new Map();
    result.punchDetails=result.punchDetails.flatMap(p=>{
      if(!p.actual||dayOf(p.actual)!==date)return [{...p,planned:null}];
      const key=p.type+'|'+p.actual,existing=displayed.get(key);
      if(existing){existing.rawStatus=unique([...existing.rawStatus,...p.rawStatus]);return [];}
      const row={...p,planned:null,status,reason:scheduleInterpretation.reason};
      displayed.set(key,row);return [row];
    });
  }
  const missingPunchPoints=[];
  if(input.covered&&!input.identityIssue&&!input.scheduleConflict&&!input.rest&&date<=dayOf(now)){
    const queriedAt=stamp(sourceReadAt),start=Date.parse(date+'T00:00:00+08:00'),end=start+86400000;
    const excused=approvals.filter(a=>a.approved&&!a.revoked&&['请假','外出','出差'].includes(a.kind)&&a.start&&a.end&&a.start<end&&a.end>start);
    const pointsByTime=new Map();
    for(const p of points){
      if(!['OnDuty','OffDuty'].includes(p.type)||!p.planned||p.planned>now||!queriedAt||p.planned>queriedAt||overnightExemption?.point===p||crossNightReportStatus(input,p,now)||excused.some(a=>a.start<=p.planned&&a.end>=p.planned))continue;
      const key=p.type+'|'+p.planned;
      if(!pointsByTime.has(key))pointsByTime.set(key,{type:p.type,planned:p.planned,unresolved:false});
      const match=matchPoint(p,punches);
      if(match.actual||match.conflict)pointsByTime.get(key).unresolved=true;
    }
    for(const {type,planned,unresolved} of pointsByTime.values())if(!unresolved)missingPunchPoints.push({type,planned});
  }
  result.missingPunchPoints=missingPunchPoints;
  const finish=(category,reason)=>({...result,category:attendanceCategoryAllowed(category)?category:'待核对',reason:attendanceCategoryAllowed(category)?reason:'关联已忽略的假种，不归入该类别；原始依据保留，考勤待核对'});
  if (date>dayOf(now)) return finish('未来日期','日期尚未发生');
  if (!input.covered) return finish('未同步',input.syncError || '接口尚未成功完整覆盖该日');
  if(input.scheduleConflict){issues.push('钉钉同日排班同时返回工作与休息标记');result.overtime={seconds:null,status:'无法计算',reason:'同日排班工作／休息标记冲突',planned:null,actual:null};return finish('待核对','排班来源冲突，请在钉钉核实后重新同步');}
  if (input.identityIssue) issues.push(input.identityIssue);
  const start=Date.parse(date+'T00:00:00+08:00'), end=start+86400000;
  const plannedOn=points.filter(p=>p.type==='OnDuty'&&p.planned).map(p=>p.planned),plannedOff=points.filter(p=>p.type==='OffDuty'&&p.planned).map(p=>p.planned);
  if(plannedOn.length&&plannedOff.length&&Math.max(...plannedOff)-Math.min(...plannedOn)===86400000)result.shift='24小时班';
  const active=approvals.filter(a=>a.approved && !a.revoked && a.start && a.end && a.start<end && a.end>start);
  // An outing continuing into a rest date may belong to the previous overnight
  // workday. Require that workday's explicit schedule AND the same approval ID.
  const carry=new Set(),ambiguous=[];
  if(active.some(a=>a.kind==='外出'))result.approvalAttributions=[];
  for(const a of active.filter(a=>a.kind==='外出')){
    let previous=null;
    if(input.rest&&!points.length&&a.start<start&&a.end<end){
      const history=context.previousWorkDays||[];
      const covering=history.filter(d=>d.covered&&!d.scheduleConflict&&!d.identityIssue&&d.date<date).filter(d=>{
        const on=(d.points||[]).filter(p=>p.type==='OnDuty'&&p.planned).map(p=>p.planned),off=(d.points||[]).filter(p=>p.type==='OffDuty'&&p.planned).map(p=>p.planned);
        return on.length&&off.length&&Math.min(...on)<start&&Math.max(...off)>start&&a.end<=Math.max(...off)&&a.end>Math.min(...on);
      });
      const candidates=covering.filter(d=>(d.approvals||[]).some(p=>p.id&&p.id===a.id&&p.approved&&!p.revoked));
      const previousDate=dayOf(start-86400000);
      const preceding=history.find(d=>d.date===previousDate);
      if(candidates.length===1){previous=candidates[0].date;carry.add(a);}
      else if(covering.length||!preceding?.covered||preceding.scheduleConflict||preceding.identityIssue)ambiguous.push(a);
    }
    result.approvalAttributions.push({id:a.id,kind:a.kind,status:previous?'previous_workday':ambiguous.includes(a)?'unresolved':'current_workday',workDate:previous||date,reason:previous?'同一外出审批延续于前一归属工作日的跨夜排班，不重复计入本休息日':ambiguous.includes(a)?'跨日外出与休息并存，前序排班或审批关联不足，需核实':'保留本工作日外出审批依据；完整有效打卡可优先确定班次'});
  }

  const trip=active.filter(a=>a.kind==='出差');
  result.purposes=trip.map(a=>({id:a.id,start:a.start,end:a.end,...tripPurpose(a.reason,a.detailStatus)}));
  for(const p of result.purposes) if(p.status!=='ok') issues.push(`出差事由${({conflict:'同时命中培训和派驻',permission_denied:'读取权限不足',reason_missing:'字段为空或未找到',detail_missing:'详情缺失'})[p.status]||'未能读取'}`);
  const exempt = p => overnightExemption?.point===p||active.some(a => ['出差','外出','请假'].includes(a.kind) && a.start<=p.planned && a.end>=p.planned);
  const due=points.filter(p=>p.planned && p.planned<=now);
  const matched=due.map(p=>({point:p,...matchPoint(p,punches)}));
  const reportConfirmed=matched.some(m=>crossNightReportStatus(input,m.point,now)==='confirmed');
  const reportReview=matched.some(m=>!exempt(m.point)&&crossNightReportStatus(input,m.point,now)==='review');
  const missing=matched.filter(m=>!m.actual && !exempt(m.point)&&!crossNightReportStatus(input,m.point,now));
  const conflicts=matched.some(m=>m.conflict);
  const notDue=points.some(p=>p.planned>now);
  const leaves=active.filter(a=>a.kind==='请假');
  const outs=active.filter(a=>a.kind==='外出'&&!carry.has(a));
  const on=points.filter(p=>p.type==='OnDuty' && p.planned), off=points.filter(p=>p.type==='OffDuty' && p.planned);
  if(on.length && off.length && !notDue && matched.length===points.length && matched.every(m=>m.actual||overnightExemption?.point===m.point||crossNightReportStatus(input,m.point,now)==='confirmed') && !conflicts && !leaves.length && !input.identityIssue && !input.rest){
    result.shift=plannedShift(points);
    const coveredEarly=new Map();
    const uncoveredEarly=new Set();
    for(const {point,actual,candidates} of matched){
      const approval=earlyDepartureApproval(point,actual,approvals);
      for(const p of candidates.filter(p=>validPunch(p)&&p.timeResult==='Early')){
        if(approval)coveredEarly.set(p,approval.kind);
        else uncoveredEarly.add(p);
      }
    }
    const explained=p=>coveredEarly.has(p)&&!uncoveredEarly.has(p);
    const abnormal=unique(punches.filter(p=>validPunch(p)&&!explained(p)).map(p=>({Late:'迟到',SeriousLate:'严重迟到',Early:'早退',Absenteeism:'旷工迟到'})[p.timeResult]).filter(Boolean));
    if(abnormal.length>1) {issues.push('不同打卡异常并存');return finish('待核对','多个异常状态无法唯一归类');}
    if(abnormal.length===1) return finish(abnormal[0],'有效打卡返回异常；班次单独保留');
    const approvedKinds=unique([...coveredEarly.keys()].filter(explained).map(p=>coveredEarly.get(p)));
    if(approvedKinds.length)return finish(result.shift,`${approvedKinds.join('、')}审批覆盖实际下班至计划下班时段，早退已由审批解释`);
    return finish(result.shift,overnightExemption?'次日上午有已批准出差，夜班下班免打卡':reportConfirmed?'跨夜下班点按钉钉考勤报表复核，当班无未解释异常':outs.length?'排班及有效上下班打卡完整，班次优先于外出审批；审批保留为依据':'排班及有效上下班打卡完整，班次优先于出差用途');
  }
  if(conflicts || input.identityIssue){issues.push('打卡配对或人员身份冲突');return finish('待核对','存在无法自动解决的冲突');}
  const queriedAt=stamp(sourceReadAt);
  const unverified=queriedAt?missing.filter(m=>m.point.planned>queriedAt):[];
  if(unverified.length){
    const planned=new Set(unverified.map(m=>m.point.planned));
    result.punchDetails=result.punchDetails.map(p=>p.status==='缺卡'&&planned.has(p.planned)?{...p,status:'待核实',reason:'源数据查询早于计划打卡时间，尚未重新核实'}:p);
    if(result.overtime.seconds===null&&planned.has(result.overtime.planned))result.overtime={...result.overtime,status:'待核实',reason:'下班时间已到，但此前查询不能证明下班缺卡，等待重新核实'};
    return finish('待核实','计划打卡时间已到，但源数据查询早于该时间，等待重新核实');
  }
  if(missing.length){issues.push('计划打卡点未被有效打卡或审批解释');return finish(notDue?'尚未到下班时间':'缺卡',notDue?'当日班次尚未完成，已有未解释打卡点':'存在未被审批解释的缺卡');}
  if(notDue) return finish('尚未到下班时间','当日班次尚未完成');
  if(reportReview){issues.push('跨夜下班卡点与钉钉报表结果待核对');return finish('待核对','钉钉报表下班缺卡次数为0，未取得可确认的下班卡点结果');}
  if(ambiguous.length){issues.push('跨日外出缺少可靠归属工作日依据');return finish('待核对','跨日外出与休息排班并存，需核实前一归属工作日排班及审批关联');}
  const candidates=[];
  if(leaves.length) candidates.push(...leaves.map(a=>a.subType || '请假'));
  if(outs.length)candidates.push(outs.some(a=>a.reason?.includes('跟班'))?'跟班':'外出');
  if(trip.length){
    if(result.purposes.some(p=>p.status!=='ok')) return finish('待核对','出差事由尚不完整或用途存在冲突');
    candidates.push(...result.purposes.map(p=>p.category));
  }
  const kinds=unique(candidates);
  if(kinds.length>1) {issues.push('多个审批考勤类别并存');return finish('待核对','同日审批产生多个类别');}
  if(kinds.length===1)return finish(kinds[0],kinds[0]==='跟班'?'有效外出审批的外出事由命中跟班；本日只计跟班，不重复计外出':'根据有效审批及出差事由确定类别');
  if(input.rest && !punches.some(validPunch)) return finish('休息',carry.size?'排班明确休息；外出审批跨夜部分归前一工作日，不重复计入本日':'排班明确标记休息');
  if(restAfterNightMorning(input,context))return finish('休息','当日排班休息，仅有12:00前的有效上班打卡，前一日排班为夜班，按休息处理');
  if(input.rest && punches.some(validPunch)){issues.push('休息日存在有效打卡');return finish('待核对','休息与打卡并存，不能推断为出勤');}
  if(!points.length && !punches.length) return finish('无记录','接口查询成功，但未返回排班、打卡或有效审批');
  issues.push('数据不足以确定唯一类别');
  return finish('待核对','排班或打卡资料不完整');
}
export const durationText = seconds => seconds===null || seconds===undefined ? '—' : `${Math.floor(seconds/3600)}小时${Math.floor(seconds%3600/60)}分`;
