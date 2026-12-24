import {nonroutineCategoryLabel,ACTIVE_NONROUTINE_CATEGORIES,SINGLE_ROLE_CATEGORY,NONROUTINE_ROLES,isActiveNonroutineCategory} from './maintenance-allocation-categories.mjs';
const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();

// The project picker receives the full eligible catalog. Keep the original version objects for registration.
export function filterReviewedStandards(items,search,chapter,category=''){
  const term=normalize(search),ata=normalize(chapter);
  const matches=items.filter(item=>(!category||item.category===category)&&(!ata||normalize(item.chapter)===ata)&&
    (!term||normalize(item.title).includes(term)||normalize(item.workScope).includes(term)));
  return term?matches.sort((a,b)=>Number(normalize(b.title).includes(term))-Number(normalize(a.title).includes(term))):matches;
}

function reviewedRows(items,escape,showAircraft){
  return items.map((item,index)=>`<label class="maintenance-standard-candidate reviewed-row">
    <input type="checkbox" name="standard-candidate" value="${index}" ${item.referenceAllowed===false?'disabled':''}>
    <span class="reviewed-content"><strong>${escape(item.title)}</strong>
      <span class="reviewed-meta"><span>${escape(nonroutineCategoryLabel(item.category))} · ATA ${escape(item.chapter)}${showAircraft?' · '+escape(item.aircraftScopeLabel||item.aircraftCodes?.join(' / ')||'通用机型'):''}</span><b>${Number.isInteger(item.standardHours)?item.standardHours.toFixed(1):escape(item.standardHours)} h</b></span>
      <span class="maintenance-standard-scope"><b>工作描述</b>${escape(item.workScope||'暂无描述')}</span>
      ${item.referenceAllowed===false?'<small>当前维修机会暂不可引用</small>':''}
    </span></label>`).join('');
}

export function bindReviewedSearch(dialog,picker,items,showScope){
  const search=dialog.querySelector('[data-standard-search]');
  const chapter=dialog.querySelector('[data-standard-ata]');
  const category=dialog.querySelector('[data-standard-category]');
  const list=dialog.querySelector('.maintenance-standard-candidates');
  let timer,composing=false;
  function update(){
    clearTimeout(timer);
    if(!dialog.open||composing)return;
    const matches=filterReviewedStandards(items,search.value,chapter.value,category.value);
    if(!picker.setCandidates(matches))return;
    list.inert=false;
    picker.setFiltering?.(false);
    list.scrollTop=0;
    showScope({items:matches},Boolean(search.value.trim()||chapter.value.trim()||category.value));
  }
  function schedule(event){
    clearTimeout(timer);
    picker.clearSelection();
    list.inert=true;
    picker.setFiltering?.(true);
    if(composing||event.isComposing)return;
    if(!search.value&&!chapter.value)return update();
    timer=setTimeout(update,300);
  }
  category.addEventListener('change',update);
  for(const field of [search,chapter]){
    field.addEventListener('compositionstart',event=>{composing=true;schedule(event)});
    field.addEventListener('compositionend',event=>{composing=false;schedule(event)});
    field.addEventListener('input',schedule);
    field.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!composing&&!event.isComposing&&event.keyCode!==229){event.preventDefault();update()}
    });
  }
  dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
}

const candidateRows=(candidates,escape,showAircraft=true)=>candidates.map((item, index) => `<label class="maintenance-standard-candidate"><input type="radio" name="standard-candidate" value="${index}" ${item.referenceAllowed===false?"disabled":""}><span><strong>${escape(nonroutineCategoryLabel(item.category))} · ATA ${escape(item.chapter)} · ${escape(item.title)}</strong><small>${showAircraft?`${escape(item.aircraftScopeLabel || item.aircraftCodes?.join(" / ") || "通用机型")} · `:""}${escape(item.standardHours)}小时 · V${escape(item.version)}</small><span class="maintenance-standard-scope">${escape(item.workScope)}</span><small>${escape(item.id)}</small>${item.referenceAllowed===false?'<small>当前维修机会暂不可引用</small>':''}</span></label>`).join("");
export function standardCandidatePickerHtml({ title, original, candidates, escapeHtml: escape, showAircraft = true, allowUnlistedRegistration = false }) {
  return `<div class="dialog-body maintenance-standard-picker-body"><div class="dialog-head"><h2>${escape(title)}</h2><button type="button" class="icon-btn" data-standard-picker-close aria-label="关闭">×</button></div>
    ${Object.values(original).some(Boolean) ? `<p>原工作 · ${escape(nonroutineCategoryLabel(original.category || "类别待填"))} · ATA ${escape(original.chapter || "待填")} · ${escape(original.title || "名称待填")}</p>
    <p class="maintenance-standard-scope">${escape(original.reportExplanation || original.workScope || "范围待完善")}</p>` : ''}
    ${allowUnlistedRegistration ? '<div class="maintenance-standard-source-actions"><button type="button" class="btn secondary" data-standard-unlisted>新增未收录非例行工作</button></div>' : ''}
    <div class="maintenance-standard-candidates">${(allowUnlistedRegistration?reviewedRows:candidateRows)(candidates,escape,showAircraft)}</div>
    <p data-standard-picker-message role="status" aria-live="polite"></p><div class="form-actions">${allowUnlistedRegistration?'<button type="button" class="btn secondary" data-picked-only aria-pressed="false" disabled>已选 0 项</button>':''}<button type="button" class="btn secondary" data-standard-picker-close>返回</button><button type="button" class="btn" data-standard-picker-confirm disabled>${allowUnlistedRegistration?"确认选用":"确认引用所选版本"}</button></div></div>`;
}

export function openStandardCandidatePicker({ parent, dispatchBatch=false, title = "选择适用标准", original, candidates, escapeHtml, onSelect, onDismiss, opener = document.activeElement, focusFallback, showAircraft = true, allowUnlistedRegistration = false }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'maintenance-standard-picker';
  dialog.setAttribute('data-maintenance-light-dismiss', '');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = standardCandidatePickerHtml({ title, original, candidates, escapeHtml, showAircraft, allowUnlistedRegistration });
  document.body.append(dialog);
  let busy = false;
  let accepted = false;
  let selected = null;
  const confirm = dialog.querySelector('[data-standard-picker-confirm]');
  const picked=new Map();
  const count=allowUnlistedRegistration&&dialog.querySelector('[data-picked-only]');
  let only=false,filtered=candidates;
  function syncPicked(){
    if(!count)return;
    const last=[...picked.keys()].at(-1);
    const checks=dialog.querySelectorAll('input[name="standard-candidate"]');
    checks.forEach((input,i)=>{
      const id=candidates[i].id;
      input.checked=picked.has(id);
      input.closest('label').classList.toggle('expanded',last===id);
    });
    selected=picked.size?[...picked.values()]:null;
    count.disabled=!selected;
    count.textContent=only?'全部项目':`已选 ${picked.size} 项`;
    count.setAttribute('aria-pressed',String(only));
    dialog.querySelector('[data-standard-unlisted]').disabled=!!selected;
    confirm.disabled=!selected;
    confirm.textContent=dispatchBatch&&picked.size>1?`确认添加 ${picked.size} 项`:'确认选用';
  }
  function renderPicked(){
    candidates=only?[...picked.values()]:filtered;
    dialog.querySelector('.maintenance-standard-candidates').innerHTML=reviewedRows(candidates,escapeHtml,showAircraft);
    syncPicked();
  }
  function close() { if (!busy) dialog.close(); }
  function accept() { accepted = true; dialog.close(); }
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!accepted) onDismiss?.();
    if (parent.open) (focusFallback?.(accepted) || (opener?.isConnected ? opener : parent)).focus?.();
  });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('change', event => {
    if (busy || event.target.name !== 'standard-candidate') return;
    const candidate = candidates[Number(event.target.value)];
    if(count){
      if(!candidate||candidate.referenceAllowed===false)return;
      if(event.target.checked)picked.set(candidate.id,candidate);
      else picked.delete(candidate.id);
      dialog.querySelector('[data-standard-picker-message]').textContent='';
      if(only){only=picked.size>0;renderPicked();dialog.querySelector('[data-standard-applicability]').hidden=only}
      else syncPicked();
      return;
    }
    selected = candidate?.referenceAllowed === false ? null : candidate || null;
    confirm.disabled = !selected;
  });
  dialog.addEventListener('click', async event => {
    if(count&&!busy&&event.target.closest('[data-picked-only]')){
      only=!only;
      renderPicked();
      dialog.querySelector('.maintenance-standard-candidates').scrollTop=0;
      dialog.querySelector('[data-standard-applicability]').hidden=only;
      return;
    }
    if (event.target.closest('[data-standard-picker-close]')) return close();
    if (!event.target.closest('[data-standard-picker-confirm]') || busy || !selected) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    dialog.querySelectorAll('button,input,select').forEach(control => { control.disabled = true; });
    try {
      if (await onSelect(selected) === false) throw new Error('选择未保存，请返回预览重新核对标准版本。');
      busy = false; accept();
    } catch (error) {
      dialog.querySelector('[data-standard-picker-message]').textContent = error.message;
      busy = false;
      dialog.querySelectorAll('button,input,select').forEach(control => {
        control.disabled = control.name === "standard-candidate" && candidates[Number(control.value)]?.referenceAllowed === false;
      });
      confirm.disabled = !selected;
      syncPicked();
    } finally {
      dialog.removeAttribute('aria-busy');
    }
  });
  dialog.showModal();
  function clearSelection(){
    if(busy)return;
    if(count){
      dialog.querySelector('[data-standard-picker-message]').textContent='';
      return;
    }
    selected=null;
    confirm.disabled=true;
    const checked=dialog.querySelector('input[name="standard-candidate"]:checked');
    if(checked)checked.checked=false;
    dialog.querySelector('[data-standard-picker-message]').textContent='';
  }
  return {close,accept,dialog,clearSelection,setFiltering(active){
    if(!count||busy)return;
    count.disabled=confirm.disabled=active||!selected;
  },setCandidates(next){
    if(busy)return false;
    if(count){
      only=false;
      filtered=next;
      dialog.querySelector('[data-standard-applicability]').hidden=false;
      dialog.querySelector('[data-standard-picker-message]').textContent='';
      renderPicked();
    }else{
      candidates=next;selected=null;confirm.disabled=true;
      dialog.querySelector('.maintenance-standard-candidates').innerHTML=candidateRows(next,escapeHtml,showAircraft);
    }
    return true;
  }};
}

// Browsing and choosing reuse the original candidate drawer; they do not save or submit work.
function selectionId(){
  return 'sel-'+Array.from(crypto.getRandomValues(new Uint8Array(18)),value=>value.toString(16).padStart(2,'0')).join('');
}

function openUnlistedRegistration({parent,categories,groups,suggestedGroupId,escape,onSave,onSaved}){
  const panel=document.createElement('dialog');
  panel.className='maintenance-standard-picker nr-registration-dialog';
  panel.setAttribute('data-maintenance-light-dismiss', '');
  panel.setAttribute('aria-label','新增未收录非例行工作');
  panel.innerHTML=`<form class="dialog-body maintenance-standard-picker-body entry-grid">
    <div class="dialog-head"><h2>新增未收录非例行工作</h2><button type="button" class="icon-btn" data-registration-back aria-label="关闭">×</button></div>
    <label>工作类别<select name="category" required><option value="">请选择工作类别</option>${categories.map(category=>`<option value="${escape(category)}">${escape(nonroutineCategoryLabel(category))}</option>`).join('')}</select></label>
    ${groups? `<label>适用机型组<select name="aircraftGroupId" required><option value="">请选择机型组</option>${groups.map(group=>`<option value="${escape(group.id)}">${escape(group.name)}</option>`).join('')}</select></label>
    <p data-group-advice role="status">${groups.length?(suggestedGroupId ? '维修机会识别组：'+escape(groups.find(group=>group.id===suggestedGroupId)?.name||'') : '当前维修机会未识别机型组。'):'没有可用机型组，请联系维护人员。'}</p>` : ''}
    <label data-allocation-role hidden>分配工种<select name="allocationRole" disabled>${NONROUTINE_ROLES.map(role=>`<option value="${escape(role)}">${escape(role)}</option>`).join('')}</select><small>同一工作只允许一种工种，实际参加人员平均分配。</small></label>
    <label>ATA章节<input name="chapter" required maxlength="200" placeholder="请输入ATA章节"></label>
    <label>工作标题<input name="title" required maxlength="500" placeholder="请输入工作标题"></label>
    <label>工作描述<textarea name="workScope" required maxlength="4000" placeholder="描述本项工作的具体内容和范围，作为标准核对及工时评议依据。"></textarea></label>
    <label>建议工时（小时）<input type="number" name="requestedHours" required min="0.1" max="10000" step="0.1" placeholder="请输入建议工时"></label>
    <p role="status" aria-live="polite" data-registration-message></p>
    <div class="form-actions"><button type="button" class="btn secondary" data-registration-back>返回已评议数据库</button><button type="submit" class="btn" ${groups?.length===0?"disabled":""}>保存并选用</button></div>
  </form>`;
  document.body.append(panel);
  let busy=false, previousInput='', id=selectionId();
  panel.addEventListener('close',()=>{
    panel.remove();
    if(parent.open)parent.querySelector('[data-standard-unlisted]')?.focus();
  },{once:true});
  panel.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  panel.querySelectorAll('[data-registration-back]').forEach(button=>{button.onclick=()=>{if(!busy)panel.close();};});
  panel.querySelector('[name="aircraftGroupId"]')?.addEventListener('change',event=>{
    const suggested=groups.find(group=>group.id===suggestedGroupId);
    if(!suggested)return;
    panel.querySelector('[data-group-advice]').textContent='维修机会识别组：'+suggested.name+
      (event.target.value && event.target.value!==suggested.id?'。所选组与机会识别组不同，请在评议时核对。':'');
  });
  const category=panel.querySelector('[name="category"]'),role=panel.querySelector('[name="allocationRole"]');
  const syncRole=()=>{const shown=category.value===SINGLE_ROLE_CATEGORY;role.disabled=!shown;role.closest('label').hidden=!shown;};
  category.addEventListener('change',syncRole);syncRole();
  panel.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy||!panel.open)return;
    const input=Object.fromEntries(new FormData(event.currentTarget));
    const signature=JSON.stringify(input);
    if(previousInput&&previousInput!==signature)id=selectionId();
    previousInput=signature;
    busy=true;
    panel.setAttribute('aria-busy','true');
    const controls=[...panel.querySelectorAll('button,input,select,textarea')];
    controls.forEach(control=>{control.disabled=true;});
    try{
      if(await onSave({...input,selectionId:id})===false)throw Error('原报工窗口已变化，请重新打开。');
      panel.close();
      onSaved();
    }catch(error){
      panel.querySelector('[data-registration-message]').textContent=error.message;
    }finally{
      busy=false;
      panel.removeAttribute('aria-busy');
      controls.forEach(control=>{control.disabled=false;});syncRole();
    }
  });
  panel.showModal();
  return panel;
}

const executionPickerSessions=new WeakMap();

// The parent opens the picker automatically in some flows. A queued second
// action must not open another child or apply a delayed response to a new draft.
export async function openExecutionStandardPicker(options){
  const {parent}=options;
  const requested=options.isCurrent||(()=>parent.open);
  if(!parent.isConnected||!parent.open||!requested())return null;
  const prior=executionPickerSessions.get(parent);
  if(prior?.current()&&(!prior.picker||prior.picker.dialog.open))return prior.picker||null;
  prior?.release();
  if(prior?.picker?.dialog.open)prior.picker.dialog.close();
  const session={picker:null,current:()=>executionPickerSessions.get(parent)===session&&parent.isConnected&&parent.open&&requested(),release(){
    if(executionPickerSessions.get(parent)===session)executionPickerSessions.delete(parent);
    parent.removeEventListener('close',parentClosed);
  }};
  // close events run asynchronously: don't clear a new session if the same
  // parent element has already been reopened for another work item.
  const parentClosed=()=>{if(!session.current()){session.release();if(session.picker?.dialog.open)session.picker.dialog.close();}};
  executionPickerSessions.set(parent,session);
  parent.addEventListener('close',parentClosed);
  try{
    const picker=await openExecutionStandardPickerSession({...options,isCurrent:session.current});
    if(!picker){session.release();return null;}
    session.picker=picker;
    picker.dialog.addEventListener('close',session.release,{once:true});
    if(!session.current()||!picker.dialog.open){if(picker.dialog.open)picker.dialog.close();session.release();return null;}
    return picker;
  }catch(error){
    const current=session.current();
    session.release();
    if(!current)return null;
    throw error;
  }
}

async function openExecutionStandardPickerSession({parent,api,flightId,original,escapeHtml:escape,onSelect,onUnlisted,unlistedLabel,entryPoint,onRegistered,onBatchCreated,existingIds=[],onDismiss,isCurrent=()=>parent.open,opener=document.activeElement,focusFallback,startUnlisted=false}){
  const base=`/maintenance/flights/${encodeURIComponent(flightId)}/standards`,initial=await api(entryPoint?`${base}?projectPicker=1`:base);
  if(!parent.isConnected||!parent.open||!isCurrent())return null;
  const requests=new Map();
  const showAircraft=initial.aircraftFilterEnabled!==false;
  const register=input=>api(`/maintenance/flights/${encodeURIComponent(flightId)}/nonroutine-selections`,{method:'POST',body:{...input,entryPoint}});
  const picker=openStandardCandidatePicker({parent,title:entryPoint?'从已评议数据库选择':'非例行数据库',original,candidates:initial.items.filter(item=>isActiveNonroutineCategory(item.category)),escapeHtml:escape,onDismiss,opener,focusFallback,showAircraft,
    allowUnlistedRegistration:Boolean(entryPoint),dispatchBatch:entryPoint==='dispatch',
    onSelect:entryPoint?async selected=>{
      if(!isCurrent())return false;
      const items=selected.map(item=>{
        const key=JSON.stringify([item.id,item.version]);
        if(!requests.has(key))requests.set(key,selectionId());
        return {selectionId:requests.get(key),standardId:item.id,standardVersion:item.version};
      });
      const confirmedDuplicates=selected.filter(x=>existingIds.includes(x.id)).map(x=>x.id);
      const check=ids=>globalThis.confirm('以下工作已存在，仍要重复添加吗？\n'+selected.filter(x=>ids.includes(x.id)).map(x=>x.title).join('\n'));
      if(confirmedDuplicates.length&&!check(confirmedDuplicates))throw Error('已取消重复添加，可继续调整选择。');
      let result;
      try{result=await register({items,confirmedDuplicates})}
      catch(error){
        if(error.code!=='DUPLICATE_STANDARD'||!isCurrent()){
          const index=Number(error.message.match(/^第 (\d+) 项/)?.[1])-1;
          if(selected[index])throw Error(error.message.replace(/^第 \d+ 项/,selected[index].title));
          throw error;
        }
        if(!check(error.details))throw Error('已取消重复添加，可继续调整选择。');
        result=await register({items,confirmedDuplicates:[...confirmedDuplicates,...error.details]});
      }
      if(!isCurrent())return false;
      if(result.created)return onBatchCreated(result.projects);
      return onRegistered(result.projects.length===1?result.projects[0]:result.projects);
    }:onSelect});
  const {dialog}=picker;dialog.classList.add('maintenance-standard-browser');
  if(entryPoint)dialog.classList.add('reviewed-picker');
  const categories=ACTIVE_NONROUTINE_CATEGORIES;
  const codes=new Set([initial.aircraftCode,...initial.items.flatMap(item=>item.aircraftCodes||[])].filter(Boolean));
  dialog.querySelector('.dialog-head').insertAdjacentHTML('beforeend',`<div class="maintenance-standard-browser-tools"><label>搜索<input type="search" data-standard-search maxlength="100" placeholder="标题 / 工作描述" autocomplete="off" enterkeyhint="search"></label>${entryPoint?`<label>工作类别<select data-standard-category><option value="">全部类别</option>${categories.map(name=>`<option value="${escape(name)}">${escape(nonroutineCategoryLabel(name))}</option>`).join('')}</select></label><label>ATA 章节<input autocomplete="off" enterkeyhint="search" data-standard-ata maxlength="200" placeholder="精确章节"></label>`:''}${!showAircraft?"":entryPoint?`<span>适用机型 ${escape(initial.aircraftCode||"通用")}</span>`:`<label>筛选机型<select data-standard-aircraft><option value="">全部机型</option>${[...codes].sort().map(code=>`<option value="${escape(code)}" ${code===initial.aircraftCode?'selected':''}>${escape(code)}</option>`).join('')}</select></label>`}${entryPoint?'':'<button type="button" class="btn secondary" data-standard-query>查询</button>'}<p data-standard-applicability role="status"></p></div>`);
  if(!entryPoint)dialog.querySelector('.form-actions').insertAdjacentHTML('afterbegin',`<button type="button" class="btn secondary" data-standard-unlisted>${escape(unlistedLabel||'+ 新增未收录非例行工作')}</button>`);
  const notice=()=>dialog.querySelector('[data-standard-applicability]');
  const showScope=(result,filtered=false)=>{
    const scope=!showAircraft?'':entryPoint?'仅列出适用当前维修机会机型的标准。':result.fallback?'未匹配到机型，当前显示全部，请核对适用性；筛选不代表机型审批。':`正在筛选 ${result.aircraftCode}；最终提报仍核对原维修机会机型。`;
    const empty=entryPoint&&!filtered&&!result.aircraftFilterEnabled
      ? '已评议数据库当前没有可选用的生效标准。'
      : '没有符合当前筛选条件的项目。';
    notice().textContent=result.items.length?scope:empty+scope;
  };
  showScope(initial);
  if(entryPoint)bindReviewedSearch(dialog,picker,initial.items.filter(item=>isActiveNonroutineCategory(item.category)),showScope);
  let unlisted=null;
  const registerUnlisted=()=>{
    if(!isCurrent()||!dialog.open||unlisted?.open)return;
    unlisted=openUnlistedRegistration({parent:dialog,categories:ACTIVE_NONROUTINE_CATEGORIES,groups:initial.aircraftGroups,suggestedGroupId:initial.suggestedAircraftGroupId,escape,
      onSave:async input=>{if(!isCurrent()||!dialog.open)return false;const project=await register(input);if(!isCurrent()||!dialog.open)return false;return onRegistered(project);},onSaved:picker.accept});
  };
  dialog.addEventListener('close',()=>{if(unlisted?.open)unlisted.close();},{once:true});
  let loading=false;
  dialog.addEventListener('click',async event=>{
    if(event.target.closest('[data-standard-unlisted]')){
      if(entryPoint){
        registerUnlisted();
        return;
      }
      try{if(await onUnlisted()!==false)picker.accept();}catch(error){dialog.querySelector('[data-standard-picker-message]').textContent=error.message;}return;}
    if(entryPoint||!event.target.closest('[data-standard-query]')||loading||!isCurrent()||!dialog.open)return;
    const search=dialog.querySelector('[data-standard-search]').value,aircraftCode=dialog.querySelector('[data-standard-aircraft]')?.value;
    const chapter=dialog.querySelector('[data-standard-ata]')?.value ?? '';
    loading=true;picker.setCandidates([]);notice().textContent='正在查询…';
    try{const result=await api(`${base}?${new URLSearchParams({search,...(aircraftCode===undefined?{}:{aircraftCode}),...(entryPoint?{projectPicker:"1",chapter}:{})})}`);if(!dialog.isConnected||!dialog.open||!isCurrent())return;
      if(dialog.querySelector('[data-standard-search]').value!==search||dialog.querySelector('[data-standard-aircraft]')?.value!==aircraftCode||(dialog.querySelector('[data-standard-ata]')?.value ?? '')!==chapter){notice().textContent='筛选已变化，请重新查询。';return;}
      const items=result.items.filter(item=>isActiveNonroutineCategory(item.category));picker.setCandidates(items);showScope({...result,items},Boolean(search.trim()||chapter.trim()));
    }catch(error){if(dialog.isConnected&&dialog.open&&isCurrent())notice().textContent=`${error.message}；原工作内容已保留。`;}finally{loading=false;}
  });
  if(startUnlisted&&entryPoint)registerUnlisted();
  return picker;
}
