import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status})};
const valid=m=>typeof m==='string'&&/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(m);
const later=(a,b)=>a>b?a:b;
// Audit metadata may grow between releases. Only a posting fact can create a revision.
const attribution=['person','role','team','date','owner','type','flight'];
const sameAttribution=(a,b)=>attribution.every(key=>(a[key]??'')===(b[key]??''));
export function destination(start,current,closed){
  if(!valid(start)||!valid(current))fail('作业月份无效');
  for(let m=start;m<=current;){
    if(!closed.has(m))return m;
    const [y,n]=m.split('-').map(Number);
    m=n===12?(y+1)+'-01':y+'-'+String(n+1).padStart(2,'0');
  }
  return '';
}

// Writers share the maintenance transaction lock, including closing and automatic retry.
export function createLedger({db,clock,current,qualify}){
  const all=(q,...p)=>db.prepare(q).all(...p);
  const one=(q,...p)=>db.prepare(q).get(...p);
  const run=(q,...p)=>db.prepare(q).run(...p);
  const enabled=()=>Boolean(one("select seq from performance_events where kind='启用' limit 1"));
  const closed=()=>new Set(all("select month from maintenance_hour_periods where state='CLOSED'").map(r=>r.month));
  function log(kind,month,actor,reason,detail){
    const seq=Number(one('select max(seq) n from performance_events').n||0)+1;
    run('insert into performance_events(seq,kind,month,actor,stamp,reason,detail) values(?,?,?,?,?,?,?)',seq,kind,month,actor,clock(),reason,JSON.stringify(detail));
    return seq;
  }
  function sources(){
    const rows=all(`select h.*,f.date,f.flight_no,f.aircraft_no,f.work_kind,s.title,a.review_case_id,a.report_batch_id,
      coalesce(c.handling_month,p.handling_month) as historical_month,d.correction_id,c.reason as correction_reason
      from maintenance_effective_hour_results h left join maintenance_flights f on f.id=h.flight_id
      left join maintenance_subtasks s on h.owner_type='subtask' and s.id=h.owner_id
      left join maintenance_nonroutine_assessments a on a.subtask_id=s.id
      left join maintenance_nonroutine_posting_receipts p on p.case_id=a.review_case_id
      left join maintenance_nonroutine_correction_deltas d on d.id=h.id
      left join maintenance_nonroutine_corrections c on c.id=d.correction_id
      where h.status='已确认' order by h.id`);
    const result=new Map();
    for(const r of rows){
      const amount=Number(r.adjusted_hours??r.hours)*100;
      if(!Number.isSafeInteger(Math.round(amount))||Math.abs(Math.round(amount)-amount)>0.00001||!valid(r.date?.slice(0,7))||!r.person_id||!r.id||result.has(r.id))fail('已确认工时来源不完整或重复，请核对 '+r.id);
      result.set(r.id,{id:r.id,owner:r.owner_id,flight:r.flight_id,date:r.date,number:r.flight_no,aircraft:r.aircraft_no,
        title:r.title||r.work_kind||'例行',type:r.owner_type,person:r.person_id,name:r.user_name,team:r.team,role:r.role,
        source:r.source,assignment:r.assignment_id,review:r.review_case_id,batch:r.report_batch_id,correction:r.correction_id,correctionReason:r.correction_reason,
        historical:r.historical_month,confirmedBy:r.confirmed_by,confirmedAt:r.confirmed_at,amount:Math.round(amount)});
    }
    return result;
  }
  function plan(initial=false,evidence=null){
    const facts=sources(), heads=new Map(),anchors=new Map(),frozen=closed(),today=current();
    if(!initial)for(const r of all(`select l.* from performance_lines l join
      (select source_id,max(revision) rev from performance_lines group by source_id) m
      on l.source_id=m.source_id and l.revision=m.rev order by l.source_id`)){
      heads.set(r.source_id,r);
      anchors.set(r.owner_id,later(anchors.get(r.owner_id)||'',r.settlement_month));
    }
    const changes=[],waiting=[];
    for(const id of new Set([...facts.keys(),...heads.keys()])){
      const prior=heads.get(id),before=prior?JSON.parse(prior.after_json):null,after=facts.get(id)||null;
      if(!before&&!after?.amount)continue;
      if(!after&&!before?.amount)continue;
      if(before&&after&&before.amount===after.amount&&sameAttribution(before,after))continue;
      if(before&&after&&!sameAttribution(before,after)){
        // A row reused for another person must reverse the original attribution first.
        add(before,null,1);add(null,after,2);
      }else add(before,after,1);
      function add(old,next,offset){
        const row=next||old, work=row.date.slice(0,7);
        const start=later(work,prior?.settlement_month||(row.correction?anchors.get(row.owner):null)||'');
        const target=initial?(row.historical||work):destination(start,today,frozen);
        const change={id,revision:Number(prior?.revision||0)+offset,work,target,delta:(next?.amount||0)-(old?.amount||0),before:old,after:next};
        if(!target)waiting.push(change);
        else if(!valid(target)||target<work||target>today)fail('请核对历史结算月 '+id);
        else changes.push(change);
      }
    }
    // Never apply half of a reallocation.
    const blocked=new Set(waiting.map(x=>(x.after||x.before).owner));
    if(!initial){
      const sums=all('select source_id,sum(amount) as amount from performance_lines group by source_id');
      for(const r of sums){
        const last=JSON.parse(heads.get(r.source_id).after_json);
        if(Number(r.amount)!==(last?.amount||0))fail('结算明细与来源余额不一致，请核对 '+r.source_id);
      }
    }
    if(evidence)Object.assign(evidence,{facts,heads,blocked});
    return {changes:changes.filter(x=>!blocked.has((x.after||x.before).owner)),waiting};
  }
  function apply(changes,actor,reason,initial=false){
    if(!changes.length)return;
    const cross=changes.filter(c=>c.work!==c.target);
    const related=cross.length?cross:changes;
    const seq=log(initial?'历史核对':cross.length?'跨期调整':'工时变更','',actor,reason,
      {count:related.length,delta:related.reduce((s,c)=>s+c.delta,0)});
    for(const c of changes){
      const row=c.after||c.before;
      run('insert into performance_lines(source_id,revision,event_no,work_month,settlement_month,owner_id,person_id,amount,before_json,after_json) values(?,?,?,?,?,?,?,?,?,?)',
        c.id,c.revision,seq,c.work,c.target,row.owner,row.person,c.delta,JSON.stringify(c.before),JSON.stringify(c.after));
    }
  }
  function issue(message){
    const last=one("select kind,reason from performance_events where kind in ('待处理','已恢复') order by seq desc limit 1");
    if(message&&(last?.kind!=='待处理'||last.reason!==message))log('待处理','','系统',message,{});
    if(!message&&last?.kind==='待处理')log('已恢复','','系统','待处理工时已完成核对',{});
  }
  function reconcile(actor='系统',reason='同步已确认工时'){
    const {changes,waiting}=plan();
    apply(changes,actor,reason);
    issue(waiting.length?waiting.length+' 条尚无可用结算月份':'');
    return changes.length;
  }
  function lines(month=''){
    return all('select l.*,e.actor,e.stamp,e.reason from performance_lines l join performance_events e on e.seq=l.event_no '+(month?'where l.settlement_month=? ':'')+'order by l.event_no,l.source_id,l.revision',...(month?[month]:[])).map(r=>{
      const {before_json,after_json,...fields}=r;
      return {...fields,before:JSON.parse(before_json),after:JSON.parse(after_json)};
    });
  }
  function snapshot(month){
    const rows=lines(month),totals={routine:0,nonroutine:0,cross:0,total:0};
    for(const r of rows){
      const key=r.work_month!==month?'cross':(r.after||r.before).type==='subtask'?'nonroutine':'routine';
      totals[key]+=Number(r.amount);totals.total+=Number(r.amount);
    }
    return {rows,totals};
  }
  function pending(month){
    return all(`select distinct f.id,f.flight_no,f.date,h.owner_id as item,h.status from maintenance_flights f
      join maintenance_effective_hour_results h on h.flight_id=f.id where f.date like ? and h.status in ('已提报','待复核')
      union all select f.id,f.flight_no,f.date,r.subtask_id,r.state from maintenance_nonroutine_review_cases r
      join maintenance_flights f on f.id=r.flight_id join maintenance_nonroutine_review_channels ch on ch.case_id=r.id
      where f.date like ? and ch.state in ('WAITING_REVIEW','APPROVED_PENDING_SYNC','NEEDS_ATTENTION')
      union all select f.id,f.flight_no,f.date,c.subtask_id,c.state from maintenance_nonroutine_corrections c
      join maintenance_flights f on f.id=c.flight_id where f.date like ? and c.state='APPROVED_PENDING_PERIOD'
      order by 3,1,4,5`,month+'%',month+'%',month+'%');
  }
  function rights(user){
    const allowed=key=>qualify(user.id,'maintenance.hours.period.'+key);
    if(!allowed('view')||!allowed('ledger'))fail('无全维修范围绩效查看权限',403);
    return {close:!!allowed('close'),reopen:!!allowed('reopen')};
  }
  // A read-only projection of the SAME planner; not a settlement command.
  // Callers must scope correction rows before requesting aggregate status.
  function correctionStatuses(rows){
    const result=new Map(),posted=rows.filter(row=>row.state==='POSTED');
    for(const row of rows)result.set(row.id,{status:row.state==='POSTED'?'UNVERIFIED':'NOT_POSTED'});
    if(!posted.length)return result;
    try{
      if(!enabled()){for(const row of posted)result.set(row.id,{status:'DISABLED'});return result;}
      const evidence={},issues=plan(false,evidence),changes=new Set(issues.changes.map(x=>x.id));
      const deltas=new Map(),booked=new Map();
      const batches=(items,cb)=>{for(let i=0;i<items.length;i+=200)cb(items.slice(i,i+200));};
      batches(posted.map(row=>row.id),ids=>{
        for(const d of all('select * from maintenance_nonroutine_correction_deltas where correction_id in ('+ids.map(()=>'?').join(',')+')',...ids)){
          if(!deltas.has(d.correction_id))deltas.set(d.correction_id,[]);
          deltas.get(d.correction_id).push(d);
        }
      });
      batches([...deltas.values()].flat().map(d=>d.id),ids=>{
        for(const l of all('select l.source_id,l.revision,l.amount,l.settlement_month,e.stamp from performance_lines l join performance_events e on e.seq=l.event_no where l.source_id in ('+ids.map(()=>'?').join(',')+') order by l.source_id,l.revision',...ids)){
          if(!booked.has(l.source_id))booked.set(l.source_id,[]);
          booked.get(l.source_id).push(l);
        }
      });
      for(const row of posted){
        const entries=deltas.get(row.id)||[];
        // A POSTED correction always has at least one nonzero signed row.
        // Net zero role reallocations still have distinct signed entries.
        if(!entries.length||!row.posted_at)continue;
        if(entries.some(d=>{
          const f=evidence.facts.get(d.id);
          return !f||f.correction!==row.id||f.owner!==row.subtask_id||f.flight!==row.flight_id||
            f.person!==d.person_id||f.role!==d.role||(f.team||'')!==(d.team||'')||f.date.slice(0,7)!==row.work_month||
            f.amount!==Math.round(Number(d.hours)*100);
        }))continue;
        if(evidence.blocked.has(row.subtask_id)&&entries.some(d=>!evidence.heads.has(d.id)||changes.has(d.id)||issues.waiting.some(x=>x.id===d.id)||!sameAttribution(JSON.parse(evidence.heads.get(d.id).after_json)||{},evidence.facts.get(d.id))||JSON.parse(evidence.heads.get(d.id).after_json)?.amount!==evidence.facts.get(d.id).amount)){
          result.set(row.id,{status:'NO_OPEN_PERIOD'});continue;
        }
        if(entries.some(d=>changes.has(d.id))){result.set(row.id,{status:'PENDING_SYNC'});continue;}
        const months=new Set(),stamps=[];
        let complete=true;
        for(const d of entries){
          const head=evidence.heads.get(d.id),fact=evidence.facts.get(d.id),history=booked.get(d.id)||[],last=history.at(-1),after=head&&JSON.parse(head.after_json);
          if(!head||!after||!last||Number(last.revision)!==Number(head.revision)||!sameAttribution(after,fact)||after.amount!==fact.amount||!last.stamp){complete=false;break;}
          const totals=new Map();
          for(const l of history)totals.set(l.settlement_month,(totals.get(l.settlement_month)||0)+Number(l.amount));
          for(const [month,amount] of totals)if(amount)months.add(month);
          stamps.push(last.stamp);
        }
        if(complete&&months.size)result.set(row.id,{status:'SYNCED',months:[...months].sort(),syncedAt:stamps.sort().at(-1)});
      }
    }catch{/* no ledger evidence is safer than claiming success; never writes/retries */}
    return result;
  }
  function correctionStatus(row,user){
    try{rights(user);}catch{return {status:'NO_ACCESS'};}
    return {...(correctionStatuses([row]).get(row.id)||{status:'UNVERIFIED'}),checkedAt:clock()};
  }
  function inbox(user){
    rights(user);
    const read=Number(one('select last_seq from performance_reads where account_id=?',user.id)?.last_seq||0);
    const notices=all("select seq,kind,month,stamp,reason,detail from performance_events where seq>? and kind in ('跨期调整','重新开放','封账','待处理','已恢复') order by seq desc",read)
      .map(({detail,...e})=>({...e,delta:JSON.parse(detail).delta??0}));
    return {notices};
  }
  function view(user,month){
    const permissions=rights(user);
    if(!valid(month)||month>current())fail('请选择截至当前的有效月份',400);
    const active=enabled();
    const period=one('select * from maintenance_hour_periods where month=?',month);
    const state=period?.state==='CLOSED'?'CLOSED':'OPEN';
    const history=all("select seq,kind,stamp,actor,reason,detail from performance_events where month=? and kind in ('封账','重新开放','历史封账') order by seq desc",month)
      .map(({detail,...e})=>({...e,...JSON.parse(detail)}));
    const legacy=all('select revision,action,actor_id,reason,created_at from maintenance_hour_period_history where month=? order by revision desc',month);
    const review=pending(month),data=snapshot(month);
    const initial=active?[]:plan(true).changes;
    const oldPeriods=active?[]:all('select * from maintenance_hour_periods order by month');
    let issues={changes:[],waiting:[]};
    if(active){
      try{issues=plan();}
      catch(error){
        if(error.status!==409)throw error;
        issues.error=error.message;
      }
    }
    const cross=active?lines().filter(r=>r.work_month!==r.settlement_month):[];
    const periods=all("select month,state,revision,confirmed_at from maintenance_hour_periods order by month desc");
    const token=digest({month,active,period,data,review,initial,oldPeriods,issues,periods,cross:cross.filter(r=>r.work_month===month)});
    return {active,month,state,permissions,history,legacy,review,...data,initial,oldPeriods,issues,token,...inbox(user),
      cross,periods};
  }
  function change(user,month,action,payload){
    const permissions=rights(user);
    if(action==='read'){
      if(!inbox(user).notices.some(n=>Number(n.seq)===payload.seq))fail('通知已变化');
      run('insert into performance_reads(account_id,last_seq) values(?,?) on conflict(account_id) do update set last_seq=excluded.last_seq',user.id,payload.seq);
      return;
    }
    if(!['activate','close','reopen','transfer'].includes(action)||!(action==='reopen'?permissions.reopen:permissions.close))fail('没有该账期操作权限',403);
    const v=view(user,month),reason=String(payload.reason||'').trim();
    if(payload.token!==v.token)fail('账目发生变化，请刷新后重新核对');
    if(reason.length>2000||(!reason&&action!=='close'))fail('请填写操作依据，最多2000字',400);
    if(action==='transfer'){
      if(!permissions.reopen)fail('归属更正须同时具备封账及重新开放权限',403);
      if(!v.active||v.state!=='OPEN'||v.issues.error||v.issues.changes.length||v.issues.waiting.length)fail('请先核对原作业月及待处理记录');
      const entry=v.cross.find(r=>r.source_id===payload.sourceId&&Number(r.revision)===payload.revision);
      if(!entry||entry.work_month!==month||closed().has(entry.settlement_month))fail('原作业月及现结算月均须开放');
      if(v.cross.some(x=>x.owner_id===entry.owner_id&&(x.after||x.before).correction))fail('该工作已发生独立更正，须核对全部差额，不允许单独迁回原记录');
      const head=one('select * from performance_lines where source_id=? order by revision desc limit 1',entry.source_id);
      const booked=one('select sum(amount) n from performance_lines where source_id=? and settlement_month=?',entry.source_id,entry.settlement_month);
      if(Number(head.revision)!==payload.revision||!entry.after||!entry.after.amount||Number(booked.n)!==entry.after.amount)fail('已有后续结算或多期差额，须逐笔核对');
      const base={id:entry.source_id,work:month};
      apply([{...base,revision:payload.revision+1,target:entry.settlement_month,before:entry.after,after:null,delta:-entry.after.amount},
        {...base,revision:payload.revision+2,target:month,before:null,after:entry.after,delta:entry.after.amount}],user.id,'归属更正 · '+reason);
      return;
    }
    if(action==='activate'){
      if(v.active||payload.checked!==true)fail('请先核对线下结算、历史归属及封账月份');
      log('启用','',user.id,reason,{periods:v.oldPeriods});
      apply(v.initial,user.id,reason,true);
      for(const key of closed())log('历史封账',key,user.id,reason,snapshot(key));
      return;
    }
    if(!v.active||(action==='close')!==(v.state==='OPEN'))fail('账期状态已经改变');
    if(action==='close'){
      if(v.issues.error)fail(v.issues.error);
      if(v.issues.changes.length)fail('存在未同步的有效工时，请先核对');
      if(v.review.length&&payload.checked!==true)fail('请确认未完成事项将按后续账期办理');
    }
    const next=action==='close'?'CLOSED':'OPEN',stamp=clock();
    run(`insert into maintenance_hour_periods(month,responsible_account_id,responsible_person_id,state,revision,confirmed_by,confirmed_at,updated_at)
      values(?,?,?,?,1,?,?,?) on conflict(month) do update set state=excluded.state,revision=maintenance_hour_periods.revision+1,
      confirmed_by=excluded.confirmed_by,confirmed_at=excluded.confirmed_at,updated_at=excluded.updated_at`,month,'','',next,user.id,stamp,stamp);
    const prior=v.history.find(e=>e.kind!=='重新开放'&&e.totals);
    log(action==='close'?'封账':'重新开放',month,user.id,reason,{rows:v.rows,totals:v.totals,review:v.review,
      delta:v.totals.total-(prior?.totals.total||0),previous:prior?.seq||null});
  }
  return {enabled,view,change,inbox,reconcile,issue,rights,correctionStatuses,correctionStatus};
}

export function performanceTables(data,version){
  const snap=version?data.history.find(e=>String(e.seq)===version):data;
  if(!snap)fail('未找到该结算版本',404);
  const format=rows=>[['结算月','作业月','作业日','航班','机号','工作','人员','班组','工种','变动前','变动后','本笔增减','来源','工时ID','机会ID','评议ID','报工批次','更正ID','办理人','办理时间','依据'],...rows.map(r=>{
    const a=r.after||r.before;
    return [r.settlement_month,r.work_month,a.date,a.number,a.aircraft,a.title,a.name,a.team,a.role,(r.before?.amount||0)/100,(r.after?.amount||0)/100,r.amount/100,a.source,a.id,a.flight,a.review,a.batch,a.correction,r.actor,r.stamp,a.correctionReason||r.reason].map(v=>v??'');
  })];
  const entries=data.active?snap.rows:data.initial.map(r=>({work_month:r.work,settlement_month:r.target,amount:r.delta,after:r.after}));
  const byPerson=new Map();
  for(const r of entries){
    const a=r.after||r.before,key=JSON.stringify([r.settlement_month,a.person,a.team]);
    if(!byPerson.has(key))byPerson.set(key,[r.settlement_month,a.person,a.name,a.team||'',0,0,0,0]);
    const values=byPerson.get(key);
    values[r.work_month!==r.settlement_month?6:a.type==='subtask'?5:4]+=r.amount;
    values[7]+=r.amount;
  }
  const summary=[['结算月','人员ID','人员','作业班组','本期例行','本期非例行','跨期净额','合计小时'],...[...byPerson.values()].map(row=>row.map((val,i)=>i<4?val:val/100))];
  return [['绩效明细',format(entries)],['结算汇总',summary],['操作记录',[['月份','版本','操作','时间','操作人','原因','总小时'],...data.history.map(e=>[data.month,e.seq,e.kind,e.stamp,e.actor,e.reason,e.totals.total/100])]],
    ...(!version?[['跨期记录',format(data.cross)]]:[])];
}
