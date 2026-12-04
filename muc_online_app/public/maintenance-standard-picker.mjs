const candidateRows=(candidates,escape)=>candidates.map((item, index) => `<label class="maintenance-standard-candidate"><input type="radio" name="standard-candidate" value="${index}"><span><strong>${escape(item.category)} · ATA ${escape(item.chapter)} · ${escape(item.title)}</strong><small>${escape(item.aircraftCodes?.join(" / ") || "通用机型")} · ${escape(item.standardHours)}小时 · V${escape(item.version)}</small><span class="maintenance-standard-scope">${escape(item.workScope)}</span><small>${escape(item.id)}</small></span></label>`).join("");
export function standardCandidatePickerHtml({ title, original, candidates, escapeHtml: escape }) {
  return `<div class="dialog-body maintenance-standard-picker-body"><div class="dialog-head"><h2>${escape(title)}</h2><button type="button" class="icon-btn" data-standard-picker-close aria-label="关闭">×</button></div>
    ${Object.values(original).some(Boolean) ? `<p>原工作 · ${escape(original.category || "类别待填")} · ATA ${escape(original.chapter || "待填")} · ${escape(original.title || "名称待填")}</p>
    <p class="maintenance-standard-scope">${escape(original.reportExplanation || original.workScope || "范围待完善")}</p>` : ''}
    <div class="maintenance-standard-candidates">${candidateRows(candidates,escape)}</div>
    <p data-standard-picker-message role="status" aria-live="polite"></p><div class="form-actions"><button type="button" class="btn secondary" data-standard-picker-close>返回</button><button type="button" class="btn" data-standard-picker-confirm disabled>确认引用所选版本</button></div></div>`;
}

export function openStandardCandidatePicker({ parent, title = "选择适用标准", original, candidates, escapeHtml, onSelect, onDismiss, opener = document.activeElement, focusFallback }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'maintenance-standard-picker';
  dialog.setAttribute('data-maintenance-light-dismiss', '');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = standardCandidatePickerHtml({ title, original, candidates, escapeHtml });
  document.body.append(dialog);
  let busy = false;
  let accepted = false;
  let selected = null;
  const confirm = dialog.querySelector('[data-standard-picker-confirm]');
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
    selected = candidates[Number(event.target.value)] || null;
    confirm.disabled = !selected;
  });
  dialog.addEventListener('click', async event => {
    if (event.target.closest('[data-standard-picker-close]')) return close();
    if (!event.target.closest('[data-standard-picker-confirm]') || busy || !selected) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    dialog.querySelectorAll('button,input').forEach(control => { control.disabled = true; });
    try {
      if (await onSelect(selected) === false) throw new Error('选择未保存，请返回预览重新核对标准版本。');
      busy = false; accept();
    } catch (error) {
      dialog.querySelector('[data-standard-picker-message]').textContent = error.message;
      busy = false;
      dialog.querySelectorAll('button,input').forEach(control => { control.disabled = false; });
      confirm.disabled = !selected;
    } finally {
      dialog.removeAttribute('aria-busy');
    }
  });
  dialog.showModal();
  return {close,accept,dialog,setCandidates(next){if(busy)return false;candidates=next;selected=null;confirm.disabled=true;dialog.querySelector('.maintenance-standard-candidates').innerHTML=candidateRows(candidates,escapeHtml);return true;}};
}

// Browsing and choosing reuse the original candidate drawer; they do not save or submit work.
function selectionId(){
  return 'sel-'+Array.from(crypto.getRandomValues(new Uint8Array(18)),value=>value.toString(16).padStart(2,'0')).join('');
}

function openUnlistedRegistration({parent,categories,escape,onSave,onSaved}){
  const panel=document.createElement('dialog');
  panel.className='maintenance-standard-picker';
  panel.setAttribute('data-maintenance-light-dismiss', '');
  panel.setAttribute('aria-label','新增未收录非例行工作');
  panel.innerHTML=`<form class="dialog-body maintenance-standard-picker-body entry-grid">
    <div class="dialog-head"><h2>新增未收录非例行工作</h2><button type="button" class="icon-btn" data-registration-back aria-label="关闭">×</button></div>
    <label>类别<select name="category" required><option value="">请选择</option>${categories.map(category=>`<option value="${escape(category)}">${escape(category)}</option>`).join('')}</select></label>
    <label>章节（ATA）<input name="chapter" required maxlength="200"></label>
    <label>标题<input name="title" required maxlength="500"></label>
    <label>工作范围<textarea name="workScope" required maxlength="4000"></textarea></label>
    <label>申请工时<input name="requestedHours" type="number" min="0.1" max="10000" step="0.1" required></label>
    <p role="status" aria-live="polite" data-registration-message></p>
    <div class="form-actions"><button type="button" class="btn secondary" data-registration-back>返回</button><button type="submit" class="btn">保存并选用</button></div>
  </form>`;
  document.body.append(panel);
  let busy=false, previousInput='', id=selectionId();
  panel.addEventListener('close',()=>{
    panel.remove();
    if(parent.open)parent.querySelector('[data-standard-unlisted]')?.focus();
  },{once:true});
  panel.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  panel.querySelectorAll('[data-registration-back]').forEach(button=>{button.onclick=()=>{if(!busy)panel.close();};});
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
      controls.forEach(control=>{control.disabled=false;});
    }
  });
  panel.showModal();
}

export async function openExecutionStandardPicker({parent,api,flightId,original,escapeHtml:escape,onSelect,onUnlisted,unlistedLabel,entryPoint,onRegistered,onDismiss,isCurrent=()=>parent.open,opener=document.activeElement,focusFallback}){
  const base=`/maintenance/flights/${encodeURIComponent(flightId)}/standards`,initial=await api(base);
  if(!parent.isConnected||!parent.open||!isCurrent())return null;
  const requests=new Map();
  const register=input=>api(`/maintenance/flights/${encodeURIComponent(flightId)}/nonroutine-selections`,{method:'POST',body:{...input,entryPoint}});
  const picker=openStandardCandidatePicker({parent,title:'非例行数据库',original,candidates:initial.items,escapeHtml:escape,onDismiss,opener,focusFallback,
    onSelect:entryPoint?async selected=>{
      const key=JSON.stringify([selected.id,selected.version]);
      if(!requests.has(key))requests.set(key,selectionId());
      return onRegistered(await register({selectionId:requests.get(key),standardId:selected.id,standardVersion:selected.version}));
    }:onSelect});
  const {dialog}=picker;dialog.classList.add('maintenance-standard-browser');
  const codes=new Set([initial.aircraftCode,...initial.items.flatMap(item=>item.aircraftCodes||[])].filter(Boolean));
  dialog.querySelector('.dialog-head').insertAdjacentHTML('beforeend',`<div class="maintenance-standard-browser-tools"><label>搜索<input type="search" data-standard-search maxlength="100" placeholder="名称 / ATA / 范围"></label><label>筛选机型<select data-standard-aircraft><option value="">全部机型</option>${[...codes].sort().map(code=>`<option value="${escape(code)}" ${code===initial.aircraftCode?'selected':''}>${escape(code)}</option>`).join('')}</select></label><button type="button" class="btn secondary" data-standard-query>查询</button><p data-standard-applicability role="status"></p></div>`);
  dialog.querySelector('.form-actions').insertAdjacentHTML('afterbegin',`<button type="button" class="btn secondary" data-standard-unlisted>${escape(unlistedLabel||'+ 新增未收录非例行工作')}</button>`);
  const notice=()=>dialog.querySelector('[data-standard-applicability]');
  const showScope=result=>{
    const scope=result.fallback?'未匹配到机型，当前显示全部，请核对适用性；筛选不代表机型审批。':`正在筛选 ${result.aircraftCode}；最终提报仍核对原维修机会机型。`;
    notice().textContent=result.items.length?scope:'没有符合当前筛选条件的项目。'+scope;
  };
  showScope(initial);
  let loading=false;
  dialog.addEventListener('click',async event=>{
    if(event.target.closest('[data-standard-unlisted]')){
      if(entryPoint){
        openUnlistedRegistration({parent:dialog,categories:initial.categories||[],escape,
          onSave:async input=>onRegistered(await register(input)),onSaved:picker.accept});
        return;
      }
      try{if(await onUnlisted()!==false)picker.accept();}catch(error){dialog.querySelector('[data-standard-picker-message]').textContent=error.message;}return;}
    if(!event.target.closest('[data-standard-query]')||loading)return;
    const search=dialog.querySelector('[data-standard-search]').value,aircraftCode=dialog.querySelector('[data-standard-aircraft]').value;
    loading=true;picker.setCandidates([]);notice().textContent='正在查询…';
    try{const result=await api(`${base}?${new URLSearchParams({search,aircraftCode})}`);if(!dialog.isConnected)return;
      if(dialog.querySelector('[data-standard-search]').value!==search||dialog.querySelector('[data-standard-aircraft]').value!==aircraftCode){notice().textContent='筛选已变化，请重新查询。';return;}
      picker.setCandidates(result.items);showScope(result);
    }catch(error){if(dialog.isConnected)notice().textContent=`${error.message}；原工作内容已保留。`;}finally{loading=false;}
  });
  return picker;
}
