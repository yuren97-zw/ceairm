import {monthDates, dayOf, plannedShift, stamp, describePunches} from './attendance-rules.mjs';
import {resolveOffsetFacts} from './attendance-offset-facts.mjs';

export const missingRecordStatuses = {
  pending:'待审批', unrequested:'未申请', offset:'已抵消', rejected:'已驳回',
  withdrawn:'已撤回', quota_released:'额度已释放', invalidated:'申请已失效',
  corrected:'源记录已更正', unverified:'来源待核实'
};

const key=(personId,date,planned)=>JSON.stringify([personId,date,planned]);
const attemptStatus=(row,active)=>row.decision==='approved'?(active&&row.is_claim&&row.effective?'offset':'invalidated')
  :row.decision==='pending'&&row.request_status!=='pending'?'invalidated'
  :Object.hasOwn(missingRecordStatuses,row.decision)?row.decision:'invalidated';
const historyLabels={submit:'提交申请',transfer:'转办',withdraw:'撤回申请',decide:'审批完成'};
const compare=(a,b)=>String(b??'').localeCompare(String(a??''));
const order={pending:0,unrequested:1};

export function missingRecordScope(actor,attendanceScope,{superAccount=false}={}) {
  const roles=new Set((actor.rbacRoles||[]).map(role=>role.code));
  if(superAccount||roles.has('system_admin'))return attendanceScope;
  const unit=roles.has('manager')?'department_id':roles.has('team_leader')?'administrative_team_id':null;
  const personId=actor.personId||'';
  if(!unit||!personId)return {sql:'p.id=?',params:[personId]};
  return {
    sql:`p.id=? or ((${attendanceScope.sql}) and p.${unit} in (select ${unit} from personnel where id=? and coalesce(${unit},'')<>''))`,
    params:[personId,...attendanceScope.params,personId]
  };
}

export function createMissingRecords({db,readSource,scopeFor,hasPermission,activeMonth,writesEnabled,clock=Date.now}) {
  function scoped(actor) {
    if(!hasPermission(actor,'attendance.read'))throw Object.assign(Error('当前账号没有考勤查看权限'),{status:403});
    return scopeFor(actor);
  }
  function eventRows(actor,scope,from,to,point=null) {
    const canApprove=(actor.rbacRoles||[]).some(role=>role.code==='team_leader')&&hasPermission(actor,'attendance.offset.approve');
    const visibility=canApprove?`or r.assignee_user_id=? or i.decided_by=? or exists (
      select 1 from attendance_offset_candidates c where c.request_id=r.id and c.user_id=? and c.reachable=1 and c.route_kind='cadre_pool' and r.status='pending'
    )`:'';
    const params=canApprove?[actor.id,actor.id,actor.id]:[];
    return db.prepare(`select e.id,e.person_id,e.work_date,e.planned,e.active,e.updated_at as event_updated,
        i.id as item_id,i.decision,i.effective,i.decided_at,
        case when claim.item_id is null then 0 else 1 end as is_claim,
        case when e.active=1 and effective_item.effective=1 and effective_item.decision='approved' then 1 else 0 end as point_offset,
        r.id as request_id,r.status as request_status,r.created_at,r.updated_at,
        coalesce(decider.name,assignee.name) as approver,
        case when (${scope.sql}) then 1 else 0 end as direct
      from attendance_offset_events e join personnel p on p.id=e.person_id
      left join attendance_offset_items i on i.event_id=e.id
      left join attendance_offset_requests r on r.id=i.request_id and r.person_id=e.person_id
      left join attendance_offset_claims claim on claim.event_id=e.id and claim.item_id=i.id
      left join attendance_offset_claims effective_claim on effective_claim.event_id=e.id
      left join attendance_offset_items effective_item on effective_item.id=effective_claim.item_id
      left join users decider on decider.id=i.decided_by
      left join users assignee on assignee.id=r.assignee_user_id
      where e.kind='day_off_missing' and e.work_date>=? and e.work_date<=?
        and coalesce(p.data_status,'active')<>'deleted'
        and ((${scope.sql}) ${visibility})
        ${point?'and e.person_id=? and e.planned=?':''}
      order by r.created_at desc,r.id desc,e.id`).all(...scope.params,from,to,...scope.params,...params,...(point?[point.personId,String(point.planned)]:[]));
  }
  function list(actor,month) {
    const scope=scoped(actor), dates=monthDates(month);
    const saved=eventRows(actor,scope,dates[0],dates.at(-1));
    const events=new Map(), eventGroups=new Map(), extraPeople=new Set();
    for(const event of saved) {
      const pointKey=key(event.person_id,event.work_date,Number(event.planned));
      if(!events.has(pointKey))events.set(pointKey,[]);
      events.get(pointKey).push(event);
      const dayKey=JSON.stringify([event.person_id,event.work_date]);
      if(!eventGroups.has(dayKey))eventGroups.set(dayKey,new Set());
      eventGroups.get(dayKey).add(pointKey);
      if(!event.direct)extraPeople.add(event.person_id);
    }
    const extra=[...extraPeople], now=clock(), today=dayOf(now), usageMonth=activeMonth();
    const people=readSource(actor,month,scope);
    const directIds=new Set(people.map(person=>person.personId));
    if(extra.length)people.push(...readSource(actor,month,{sql:`p.id in (${extra.map(()=>'?').join(',')})`,params:extra}));
    const rows=[];
    for(const person of people) {
      const {personId,name,employeeNo,department,team}=person;
      for(const day of person.days) {
        const direct=directIds.has(personId);
        const known=eventGroups.get(JSON.stringify([personId,day.date]));
        if(!direct&&!known)continue;
        const points=new Map();
        for(const point of day.missingPunchPoints||[]) {
          const pointKey=key(personId,day.date,point.planned);
          if(direct||point.type==='OffDuty'&&events.has(pointKey))points.set(point.type+'|'+point.planned,point);
        }
        for(const pointKey of known||[]) {
          const planned=Number(events.get(pointKey)[0].planned), id='OffDuty|'+planned;
          if(!points.has(id))points.set(id,{type:'OffDuty',planned,historical:true});
        }
        if(!points.size)continue;
        const sourceReadAt=day.sourceQueriedAt||day.updatedAt;
        const facts=resolveOffsetFacts(personId,day.input,{now,sourceReadAt});
        const shift=day.input.scheduleConflict||day.input.identityIssue?null:plannedShift(day.input.points||[]);
        for(const point of points.values()) {
          const history=point.type==='OffDuty'?events.get(key(personId,day.date,point.planned))||[]:[];
          const latest=history.find(event=>event.is_claim&&event.active)||history.find(event=>event.request_id);
          const current=!point.historical;
          const corrected=!current&&!day.stale&&stamp(sourceReadAt)>=point.planned
            &&day.date<=today&&facts.eligibility!=='unresolved';
          const effective=history.some(event=>event.point_offset);
          const application=latest?attemptStatus(latest,latest.active):'unrequested';
          const status=current?(effective?'offset':application):corrected?'corrected':application==='pending'?'pending':'unverified';
          const eligible=facts.items.some(item=>item.type==='day_off_missing'&&item.planned===point.planned);
          const followUp=status==='pending'&&!current?'来源待核实':status!=='unrequested'?'':day.date.slice(0,7)!==usageMonth?'当前账期不可申请'
            :facts.eligibility==='unresolved'?'申请条件待核实':!eligible?'不适用抵消':writesEnabled?'符合抵消事项':'申请暂未开放';
          const actual=corrected?describePunches(day.input,now).find(punch=>punch.type===point.type
            &&punch.planned===point.planned&&punch.status==='有效打卡')?.actual:null;
          const visibleApprover=status!=='offset'||latest?.is_claim;
          rows.push({personId,name,employeeNo,department,team,date:day.date,type:point.type,planned:point.planned,shift,actual:actual??null,
            current,status,followUp,approver:visibleApprover?latest?.approver||null:null,submittedAt:visibleApprover?latest?.created_at||null:null,
            updatedAt:corrected?(day.updatedAt||history[0]?.event_updated):latest?.updated_at||history[0]?.event_updated||null,
            hasHistory:history.some(event=>event.request_id)});
        }
      }
    }
    return rows.sort((a,b)=>(order[a.status]??2)-(order[b.status]??2)
      ||(a.status==='pending'&&b.status==='pending'?compare(b.submittedAt,a.submittedAt)
        :a.status==='unrequested'&&b.status==='unrequested'?0:compare(a.updatedAt||a.date,b.updatedAt||b.date))
      ||compare(a.date,b.date)||a.planned-b.planned||a.employeeNo.localeCompare(b.employeeNo));
  }
  function history(actor,{personId,date,planned}) {
    const scope=scoped(actor);
    if(!personId||!monthDates(String(date).slice(0,7)).includes(date)||!Number.isSafeInteger(planned)||planned<=0)throw Object.assign(Error('缺卡记录参数无效'),{status:400});
    const allowed=eventRows(actor,scope,date,date,{personId,planned}).filter(event=>event.request_id);
    if(!allowed.length)throw Object.assign(Error('未找到可查看的申请记录'),{status:404});
    const requestIds=[...new Set(allowed.map(event=>event.request_id))];
    const placeholders=requestIds.map(()=>'?').join(',');
    const requests=new Map(db.prepare(`select id,note from attendance_offset_requests where id in (${placeholders})`).all(...requestIds).map(row=>[row.id,row]));
    const reasons=new Map(db.prepare(`select id,reason from attendance_offset_items where request_id in (${placeholders})`).all(...requestIds).map(row=>[row.id,row.reason]));
    const logs=db.prepare(`select a.reference_id,a.action,a.created_at,u.name from attendance_offset_audit a left join users u on u.id=a.actor_id
      where a.reference_id in (${placeholders}) and a.action in ('submit','transfer','withdraw','decide') order by a.created_at,a.id`).all(...requestIds);
    return allowed.map(row=>({
      id:row.request_id, note:requests.get(row.request_id)?.note||'', reason:reasons.get(row.item_id)||'',
      status:row.decision==='approved'?'approved':attemptStatus(row,row.active), approver:row.approver,
      submittedAt:row.created_at, decidedAt:row.decided_at, updatedAt:row.updated_at,
      activity:logs.filter(log=>log.reference_id===row.request_id).map(log=>({label:historyLabels[log.action],at:log.created_at,actor:log.name}))
    }));
  }
  return {list,history};
}
