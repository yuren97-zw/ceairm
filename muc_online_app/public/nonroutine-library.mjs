import {nonroutineCategoryLabel,ACTIVE_NONROUTINE_CATEGORIES,NONROUTINE_ROLES} from './maintenance-allocation-categories.mjs';
export function mountLibrary({root,api,escapeHtml:e}){
 const url='/maintenance/nonroutine-library';
 let status='启用',offset=0,busy=false,disposed=false,editing=false,items=[],categories=[],seq=0;
 const query={search:'',from:'',to:'',actor:'',zero:''};
 const fields={category:'工作类别',chapter:'ATA 章节',title:'工作标题',workScope:'工作描述',standardHours:'标准工时（小时）',allocationRole:'分配工种'};
 const btn=(key,label,cls='')=>`<button type="button" class="btn ${cls}" data-do="${key}">${label}</button>`;
 const labels={enable:'启用',disable:'停用',reopen:'重新纳入',revise:'修订'};
 const facts=(row,hourLabel)=>`<div class="nr-library-facts">${row.aircraftScopeLabel?`<div><small>适用机型</small><b>${e(row.aircraftScopeLabel)}</b></div>`:''}${Object.entries(fields).map(([k,label])=>`<div><small>${k==='standardHours'?(hourLabel||(row.archive?'认定工时（小时）':label)):label}</small><b>${e(String(row[k]??'—'))}</b></div>`).join('')}</div>`;
 const note=text=>{const n=root.querySelector('[role=status]');if(n)n.textContent=text};
 async function refresh(message=''){
   if(disposed||editing||busy)return;
   const request=++seq;
   try{
     const data=await api(url+'?'+new URLSearchParams({...query,status:status==='全部'?'':status,offset}));
     if(disposed||seq!==request||editing)return;
     items=data.items;categories=data.categories;
     root.innerHTML=`<div class="nr-library"><form data-search><div class="mw-heading"><h3>非例行工作库</h3><small>${data.total} 项</small></div>
     <div class="nr-search"><input name="search" aria-label="搜索非例行工作库" placeholder="搜索标题、描述、类别或 ATA" value="${e(query.search)}"><button class="btn">查询</button></div>
     <details><summary>更多筛选</summary><label>终审账号<input name="actor" value="${e(query.actor)}"></label>
     <label>起始日期<input type="date" name="from" value="${e(query.from)}"></label><label>结束日期<input type="date" name="to" value="${e(query.to)}"></label>
     <label><input type="checkbox" name="zero" ${query.zero?'checked':''}> 仅零工时</label></details></form>
     <div class="mw-actions">${['全部','启用','停用','归档','已作废'].map(s=>btn(s,s,s===status?'':'secondary')).join('')}</div><p role=status></p>
     ${items.length?`<div class="mw-library-list" role="list" aria-label="非例行工作明细"><div class="mw-library-row mw-library-columns" aria-hidden="true"><span>工作名称 / ATA</span><span>适用范围</span><span>工时</span><span>状态 / 版本</span><span>操作</span></div>${items.map((r,i)=>`<article class="mw-library-row" role="listitem">
       <div><strong>${e(r.title)}</strong><small>${e(nonroutineCategoryLabel(r.category))} · ATA ${e(r.chapter)}</small></div>
       <div><small class="mw-library-mobile-label">适用范围</small>${r.aircraftScopeLabel?e(r.aircraftScopeLabel):'—'}</div>
       <div><small>${r.archive?'认定工时':'标准工时'}</small><b>${r.standardHours==null?'—':Number(r.standardHours).toFixed(1)+' 小时'}</b></div>
       <div><span class="nr-kind" data-state="${r.status}">${r.status}</span><small>${r.version?'V'+r.version:''} ${r.linked||''}${r.pending?' 修订中':''}</small></div>
       <div>${btn(i,'详情及操作 ›','secondary')}</div></article>`).join('')}</div>`:'<p class="mw-empty mw-panel">暂无符合条件的记录</p>'}
     ${offset?btn('prev','上一页'):''}${data.total>offset+30?btn('next','下一页'):''}</div>`;
     note(typeof message==='string'?message:'');
   }catch(err){if(!disposed&&seq===request)root.textContent=err.message}
 }
 let row,action;
 function detail(a=''){
   editing=true;action=a;const r=row;
   const controls=r.linked||r.pending||r.status==='已作废'?'':(r.archive?(r.standardHours>0?btn('reopen','重新纳入'):''):r.status==='启用'?btn('disable','停用','secondary'):btn('enable','启用'))+(r.standardRound?'':btn('revise',r.archive?'修订后纳入':'修订'));
   root.innerHTML=`<div class="nr-library mw-library-detail"><div class="mw-heading mw-subhead-row"><h3>${labels[a]||'工作详情'} ${r.version?'V'+r.version:''}</h3>${btn('back','返回列表','secondary')}</div>
   <article class="nr-review-card">${facts(r)}<small>${e([r.actor,r.date?.slice(0,10)].filter(Boolean).join(' · '))}</small>${r.reason?`<p>${r.status==='已作废'?'作废原因':'裁定依据'} · ${e(r.reason)}</p>`:''}</article>
   ${a?`<form data-change class="mw-subform">${a==='revise'?`<h4>拟修订内容</h4>${Object.entries(fields).map(([k,label])=>`<label>${label}${k==='allocationRole'?`<select name="allocationRole"><option value="">沿用已确定工种 / 新均分默认主做</option>${NONROUTINE_ROLES.map(role=>`<option value="${e(role)}" ${role===r.allocationRole?'selected':''}>${e(role)}</option>`).join('')}</select>`:k==='category'?`<select name="category" required>${ACTIVE_NONROUTINE_CATEGORIES.map(c=>`<option value="${e(c)}" ${c===r.category?'selected':''}>${e(nonroutineCategoryLabel(c))}</option>`).join('')}</select>`:k==='workScope'?`<textarea required rows="3" name="workScope">${e(String(r[k]))}</textarea>`:`<input required name="${k}" value="${e(String(r[k]))}" ${k==='standardHours'?'type=number min=0.1 max=10000 step=0.1':''}>`}</label>`).join('')}<p>修改任意一项均需 12 人重新评议，本次修订不增加个人工时。</p>`:''}
   <label>${labels[a]}原因<textarea rows=2 required maxlength=2000 name=reason></textarea></label>
   <div class="mw-actions">${btn('cancel','取消','secondary')}<button class="btn">${a==='revise'?'提交修订评议':a==='reopen'?'确认纳入并发布':'确认'+labels[a]}</button></div></form>`:`<div class="mw-actions">${controls}</div>`}
   ${r.history?.length?`<details class="mw-subsection"><summary>标准版本记录</summary>${r.history.map(h=>`<p>V${h.version} · ${e(h.date.slice(0,10))}</p>${facts(h)}`).join('')}</details>`:''}
   ${r.archive||r.caseId?'<details class="mw-subsection"><summary>原始提报及评议明细</summary><div data-origin>读取中…</div></details>':''}<p role=status></p></div>`;
   const origin=root.querySelector('[data-origin]');
   if(origin)api(r.standardRound?'/maintenance/standard-reviews/'+encodeURIComponent(r.standardRound):'/maintenance/nonroutine-reviews/'+encodeURIComponent(r.caseId||r.id)).then(({review:x})=>{
     const people=x.sourceParticipants||[];
     const reviewer=id=>e(x.seats?.find(s=>s.personId===id)?.personName||id);
     origin.innerHTML=facts({...x.application,standardHours:x.application.requestedHours},'建议工时（小时）')
       + (people.length?'<h4>参与人员及核算角色</h4>'+people.map(p=>`<p>${e(p.personName||p.personId)} · ${e(p.role)}</p>`).join(''):'')
       + `<h4>评议明细（${x.opinions.length} 人）</h4>`+x.opinions.map(o=>`<p>${reviewer(o.personId)} · ${o.fieldChoices?.hours?.choice==='unable'?'无法判断':o.hours==null?'无工时数值':e(o.hours)+' 小时'}${o.basis?' · '+e(o.basis):''}</p>`).join('')
       + (x.suggestions||[]).map(s=>`<p>${reviewer(s.personId)} · ${e(fields[s.field])}建议改为 ${e(s.proposedValue)}</p>`).join('');
   }).catch(err=>origin.textContent=err.message);
 }
 function click(event){
   const k=event.target.closest('[data-do]')?.dataset.do;if(!k||busy)return;
   if(k==='back'){editing=false;refresh();return}
   if(k==='cancel')return detail();
   if(labels[k])return detail(k);
   if(/^\d+$/.test(k)){row=items[Number(k)];return detail()}
   if(k==='next'||k==='prev')offset+=k==='next'?30:-30;
   else{status=k;offset=0}
   refresh();
 }
 function input({target:t}){if(action==='revise'&&fields[t.name])t.classList.toggle('nr-changed',t.value!==String(row[t.name]))}
 async function submit(event){
   event.preventDefault();if(busy)return;
   const values=Object.fromEntries(new FormData(event.target));
   if(event.target.hasAttribute('data-search')){Object.assign(query,{zero:''},values);offset=0;refresh();return}
   busy=true;
   try{
     const {id,archive,version,revision}=row,{reason,...definition}=values;
     if(definition.category!=="拖机")delete definition.allocationRole;
     const result=await api(url,{method:'POST',body:{id,archive,version,revision,action,reason,definition}});
     if(disposed)return;
     editing=false;busy=false;offset=0;
     if(action==='reopen'||action==='enable')status='启用';
     if(action==='disable')status='停用';
     await refresh(result.reviewId?'已提交至「标准评议」，由 12 人独立评议。':'操作成功');
   }catch(err){if([403,401].includes(err.status))root.textContent=err.message;else note(err.message)}
   finally{busy=false}
 }
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('input',input);refresh();
 return {refresh,isBusy:()=>busy,hasUnsaved:()=>editing&&!!action,destroy(){disposed=true;root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('input',input)}};
}
