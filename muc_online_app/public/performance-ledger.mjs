const hours=n=>Number(n)/100+'h';
const months=()=>new Date(Date.now()+28800000).toISOString().slice(0,7);
const time=t=>new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const states={SEALED:'待终审',IN_REVIEW:'评议中',PENDING_ACCEPTANCE:'待受理',FINALIZED:'认定待处理',APPROVED_PENDING_PERIOD:'已批准待处理'};
export function createPerformanceWorkbench({root,api,escapeHtml:e,onRead}){
  let month=months(),tab='月度账期',busy=false,dead=false,data=null,dirty=false,queued=false;
  const url=()=>'/maintenance/performance/'+month;
  const rows=(items,allowTransfer=false)=>items.map(r=>{
    const a=r.after||r.before;
    return `<details class="perf-line mw-subsection"><summary>${e(a.name)} · ${e(a.role)}　${e(a.title)}　<b>${r.amount>0?'+':''}${hours(r.amount)}</b>　${e(r.work_month)} → ${e(r.settlement_month)}</summary>
      <p>${e([a.date,a.number,a.aircraft,a.team,a.source].filter(Boolean).join(' · '))}</p>
      <p>工时 ${hours(r.before?.amount||0)} → ${hours(r.after?.amount||0)}　${e(r.actor)} · ${time(r.stamp)}　${e(a.correctionReason||r.reason)}</p>
      <p>机会 ${e(a.flight)} · 工时 ${e(a.id)}${a.batch?' · 报工 '+e(a.batch):''}${a.review?' · 评议 '+e(a.review):''}${a.correction?' · 更正 '+e(a.correction):''}</p>
      ${allowTransfer&&r.after?.amount&&r.work_month===month&&data.state==='OPEN'&&data.permissions.close&&data.permissions.reopen&&!data.periods.some(p=>p.month===r.settlement_month&&p.state==='CLOSED')&&!data.cross.some(other=>other.source_id===r.source_id&&other.revision>r.revision)?`<button class="chip" data-op="transfer" data-source="${e(r.source_id)}" data-revision="${r.revision}">更正至原作业月</button>`:''}</details>`;
  }).join('')||'<p>暂无对应记录</p>';
  function render(){
    const adjacent = offset => {
      const [year,number]=month.split('-').map(Number);
      return new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);
    };
    const d=data,t=d.totals,closed=d.state==='CLOSED',op=!d.active?'activate':closed?'reopen':'close';
    const label={activate:'核对后启用',close:'封账',reopen:'重新开放'}[op];
    const prev=d.history.find(h=>h.kind!=='重新开放');
    const since=prev?d.rows.filter(r=>r.event_no>prev.seq):[];
    const can=closed&&d.active?d.permissions.reopen:d.permissions.close;
    const cross=d.cross.filter(r=>r.work_month===month||r.settlement_month===month);
    const issues=[...d.issues.waiting,...d.issues.changes];
    const alerts=d.notices.map(n=>`<details><summary>${e(n.kind)}　${e(n.month)}　${hours(n.delta)} · ${time(n.stamp)}</summary>${e(n.reason)}${n.kind==='跨期调整'?rows(d.cross.filter(r=>r.event_no===n.seq)):''}</details>`).join('');
    root.innerHTML=`<div class="perf-panel">
      <header class="mw-workbench-heading"><div><h3>工时账期</h3><p>按结算月核对绩效账、跨期补记与封账记录。</p></div></header><div class="perf-tools mw-filter"><div class="perf-month-control"><button type="button" class="chip" data-month="${adjacent(-1)}" ${month==='1900-01'?'disabled':''}>上月</button><input type="month" data-settlement-month placeholder="YYYY-MM" min="1900-01" value="${month}" max="${months()}" aria-label="结算月份"><button type="button" class="chip" data-month="${adjacent(1)}" ${month>=months()?'disabled':''}>下月</button></div><button class="chip" data-op="reload">刷新</button><button class="chip" data-op="export">导出 Excel</button></div>
      ${alerts?`<details class="perf-notices"><summary>绩效通知 · ${d.notices.length} 条未读</summary>${alerts}<button class="chip" data-op="read">以上标记已读</button></details>`:''}
      <nav class="maintenance-tabs" aria-label="工时账期视图">${['月度账期','跨期补记','操作记录'].map(name=>`<button class="chip ${name===tab?'active':''}" data-tab="${name}" aria-pressed="${name===tab}">${name}</button>`).join('')}</nav>
      <div role="status"></div>
      ${tab==='跨期补记'?`<p>原作业月或结算月为 ${month} · 共 ${cross.length} 笔</p>
        <div class="mw-filter mw-subfilter"><label>查询跨期补记<input type="search" placeholder="人员、工种、工作、月份或航班" aria-label="查询跨期补记"></label></div><div data-cross>${rows(cross,true)}</div>`:
      tab==='操作记录'?d.history.map(h=>`<details class="perf-line mw-subsection"><summary>${e(h.kind)} · 版本 ${h.seq} · ${time(h.stamp)} · ${hours(h.totals.total)}</summary>
        <p>${e(h.actor)}　${e(h.reason)}　净变化 ${hours(h.delta??0)}</p><button class="chip" data-op="export" data-version="${h.seq}">导出该版本</button>${rows(h.rows)}</details>`).join('')+
        d.legacy.map(h=>`<p>历史记录 · ${time(h.created_at)} · ${e(h.actor_id)} · ${e(h.reason)}</p>`).join('')||'<p>暂无操作记录</p>':
      `${d.active?`<div class="perf-total"><div><strong>${month}</strong> <span class="mw-badge ${closed?'is-closed':'is-open'}">${closed?'已封账':'开放'}</span></div><div class="mw-metric"><small>结算合计</small><b>${hours(t.total)}</b></div></div>
        <p class="perf-totals-note">例行 ${hours(t.routine)}　非例行 ${hours(t.nonroutine)}　跨期净额 ${hours(t.cross)}</p>
        <details class="mw-section"><summary>结算明细 · ${d.rows.length} 笔</summary>${rows(d.rows)}</details>
        ${prev?`<details><summary>上次封账 ${hours(prev.totals.total)} · 本次变化 ${hours(t.total-prev.totals.total)} · ${new Set(since.map(r=>r.person_id)).size} 人</summary><p>${time(prev.stamp)}　${e(prev.actor)}</p>${rows(since)}</details>`:''}
        <details class="mw-section"><summary>未完成事项 · ${d.review.length} 项</summary>${d.review.map(r=>`<p>${e(r.date)} · ${e(r.flight_no)} · ${e(states[r.status]||r.status)} · ${e(r.item)}</p>`).join('')}</details>
        ${d.issues.error?'<p role="alert">'+e(d.issues.error)+'</p>':''}
        ${issues.length?`<details class="mw-section" open><summary>需处理 · ${issues.length} 条</summary>${issues.map(x=>`<p>${e((x.after||x.before).name)}　${e(x.work)} · ${hours(x.delta)} · ${x.target?'尚未同步':'暂无开放月份'}</p>`).join('')}</details>`:''}
        ${cross.length?`<details><summary>关联跨期记录 · ${cross.length} 笔</summary>${rows(cross)}</details>`:''}`:
        `<strong>首次启用前核对全部历史月份</strong><p>共 ${d.initial.length} 条已确认工时。请先导出，与线下已结算记录逐笔核对。历史封账月将保留，其他月份默认开放。若有差异请先更正，切勿重复启用。</p>
        <p>历史封账月　${e(d.oldPeriods.filter(p=>p.state==='CLOSED').map(p=>p.month).join('、')||'无')}</p>`}
        ${can?`<div class="mw-action-row perf-period-action"><textarea aria-label="操作依据" maxlength="2000" placeholder="操作依据（${op==='close'?'选填':'必填'}）"></textarea><button class="chip active" data-op="${op}" ${op==='close'&&(d.issues.error||d.issues.changes.length)?'disabled':''}>${label}</button></div>`:''}
        <details class="mw-subsection"><summary>年度账期 · ${month.slice(0,4)}</summary><div class="mw-month-grid">${Array.from({length:12},(_,i)=>month.slice(0,5)+String(i+1).padStart(2,'0')).filter(m=>m<=months()).map(m=>`<button class="chip" data-month="${m}">${m} · ${d.periods.some(p=>p.month===m&&p.state==='CLOSED')?'已封账':'开放'}</button>`).join('')}</div></details>`}
    </div>`;
    dirty=false;
  }
  async function load(op='',version='',extra={}){
    if(dead)return;
    if(busy){queued=true;return;}
    if(!op&&dirty){
      try{await api('/maintenance/performance/inbox');}
      catch(error){if([401,403].includes(error.status)){dirty=false;data=null;root.textContent=error.message;return;}}
      if(!dead&&dirty)root.querySelector('[role=status]').textContent='账目可能已更新，请刷新后重新核对。';
      return;
    }
    busy=true;
    const reason=root.querySelector('textarea')?.value.trim()||'';
    root.inert=true;
    if(!data)root.textContent='正在核对账期…';
    try{
      if(op==='export'){
        const blob=await api(url()+'/export'+(version?'?version='+version:''));
        if(dead)return;
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download='绩效结算-'+month+(version?'-V'+version:'')+'.xlsx';link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),3000);return;
      }
      if(op){
        await api(url()+'/'+op,{method:'POST',body:{reason,...extra,checked:true,token:data.token,seq:data.notices[0]?.seq}});
        if(dead)return;
        dirty=false;
        onRead?.();
      }
      const next=await api(url());
      if(!dead){data=next;render();}
    }catch(error){
      if(dead)return;
      const status=root.querySelector('[role=status]');
      if(status&&![401,403].includes(error.status))status.textContent=error.message;
      else{data=null;dirty=false;root.textContent=error.message;}
    }finally{
      busy=false;root.inert=false;
      if(queued){queued=false;void load();}
    }
  }
  const discard=()=>!dirty||confirm('放弃尚未保存的操作依据？');
  function click(event){
    const b=event.target.closest('button');if(!b||!data||busy)return;
    const {tab:next,month:target,op,version}=b.dataset;
    if(next||target||op==='reload'){
      if(!discard())return;
      dirty=false;
      if(next){tab=next;render();return;}
      if(target){month=target;data=null;}
      void load();return;
    }
    if(op==='export'){void load(op,version);return;}
    if(op==='transfer'){
      const reason=prompt('从当前结算月冲减并补入原作业月 '+month+'。请填写归属更正依据');
      if(reason?.trim()&&confirm('确认更正该笔绩效归属？两个月均会留下记录。'))void load(op,'',{reason,sourceId:b.dataset.source,revision:Number(b.dataset.revision)});
      return;
    }
    if(op==='read'){if(discard())void load(op);return;}
    if(!['close','reopen','activate'].includes(op))return;
    const prompts={activate:'已逐笔核对全部历史数据和线下封账月份，确认启用自动结算？',close:month+' 共 '+hours(data.totals.total)+'，未完成 '+data.review.length+' 项，后续符合条件的工时将自动跨期。确认封账？',reopen:'确认重新开放 '+month+'？已跨期的记录不会自动迁回。'};
    if(confirm(prompts[op]))void load(op);
  }
  function input(event){
    if(event.target.matches('textarea'))dirty=true;
    if(event.target.type==='search'){
      const q=event.target.value.trim().toLowerCase();
      root.querySelectorAll('[data-cross] details').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(q));
    }
  }
  function change(event){
    const input=event.target;
    if(!input.matches('input[data-settlement-month]'))return;
    // Browsers without a native month picker report input.type as text.
    const value=input.value;
    if(!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value)||value<'1900-01'||value>months()||!discard()){
      input.value=month;
      return;
    }
    month=value;data=null;dirty=false;void load();
  }
  root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('change',change);
  void load();
  return {refresh:()=>load(),hasUnsaved:()=>dirty,isBusy:()=>busy,destroy(){dead=true;root.replaceChildren();root.removeEventListener('click',click);root.removeEventListener('input',input);root.removeEventListener('change',change);}};
}
