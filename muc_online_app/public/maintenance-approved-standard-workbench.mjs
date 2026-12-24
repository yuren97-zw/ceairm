import {nonroutineCategoryLabel} from './maintenance-allocation-categories.mjs';
const endpoint='/maintenance/approved-standard-batches';
const template='操作,类别,ATA,标题,工作描述,标准工时,适用机型,通用适用,标准ID,分配工种\r\n新增,试车,71,更换为审定标题,更换为审定描述,1.5,"A320,A321",否,,\r\n';
const pageSize=25;

function confirmationIssues(items, selected) {
 const groups=new Map();
 for(const item of items){
  const reason=item.error||(item.action==='新增'
   ?(item.duplicates.length?'已有同 ATA、同标题且机型重叠的标准，请调整清单或按修订导入。':'')
   :(!selected.has(item.rowNumber)?'请选择对应的旧标准。':''));
  if(!reason)continue;
  if(!groups.has(reason))groups.set(reason,[]);
  groups.get(reason).push(item.rowNumber);
 }
 return [...groups].map(([reason,rows])=>({reason,rows}));
}

function download(name,text){
 const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));
 const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function csv(value){
 let text=String(value??'');
 if(/^[\s]*[=+\-@]/.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
async function fileData(file){
 const bytes=new Uint8Array(await file.arrayBuffer());let text='';
 for(let start=0;start<bytes.length;start+=16384)text+=String.fromCharCode(...bytes.subarray(start,start+16384));
 return btoa(text);
}

export function createApprovedStandardWorkbench({root,api,escapeHtml:escape}){
 let batch=null,recent=[],issue='',reference='',message='',busy=false,disposed=false,file=null,page=0;
 const selected=new Map(),expanded=new Set();
 const hasUnsaved=()=>Boolean(batch&&!batch.result||file||issue.trim()||reference.trim());
 function render(){
  if(disposed)return;
  const result=batch?.result;
  const catalog=new Map((batch?.catalog||[]).map(item=>[item.id,item]));
  const describe=item=>`ATA ${escape(item.chapter)} · ${escape(item.title)} · ${escape(nonroutineCategoryLabel(item.category))} · ${escape(item.standardHours)} 小时${item.allocationRole?" · "+escape(item.allocationRole):""} · ${escape(item.genericAircraft?'不区分机型':item.aircraftCodes.join('、'))}`;
  const rowHtml=item=>{
   if(item.error)return `<article class="sm-card"><strong>第 ${item.rowNumber} 行 · ${escape(item.title)}</strong><p role="alert">${escape(item.error)}</p></article>`;
   const target=catalog.get(selected.get(item.rowNumber));
   const ids=expanded.has(item.rowNumber)?[...new Set([...item.candidates,...[...catalog.values()].filter(entry=>item.action==='修订'||!entry.disabled).map(entry=>entry.id)])]:[...new Set([...item.candidates,item.sourceStandardId,target?.id])].filter(id=>catalog.has(id)&&(item.action==='修订'||!catalog.get(id).disabled));
   const duplicate=item.duplicates.map(id=>catalog.get(id)).filter(Boolean);
   return `<article class="sm-card"><strong>第 ${item.rowNumber} 行 · ${escape(item.action)} · ${escape(item.title)}</strong>
    ${item.definition?`<p>${describe(item.definition)}</p><p class="sm-scope">${escape(item.definition.workScope)}</p>`:''}
    ${duplicate.length&&item.action==='新增'?`<p role="alert">已有同 ATA、同标题且机型重叠的标准。请修订清单后重新上传。</p><ul>${duplicate.map(standard=>`<li>${describe(standard)} · ${escape(standard.id)}</li>`).join('')}</ul>`:''}
    ${item.action==='新增'?'':`<label>选择对应的旧标准<select data-approved-target="${item.rowNumber}"><option value="">请选择旧标准</option>${ids.map(id=>{const standard=catalog.get(id);return `<option value="${escape(id)}" ${id===target?.id?'selected':''}>ATA ${escape(standard.chapter)} · ${escape(standard.title)} · ${escape(standard.genericAircraft?'不限机型':standard.aircraftCodes.join('、'))} · V${standard.version}${standard.disabled?' · 停用，修订后恢复':''} · ${escape(id)}</option>`;}).join('')}</select></label>
     ${expanded.has(item.rowNumber)?'':`<button type="button" data-approved-expand="${item.rowNumber}">查看其他标准</button>`}
     ${target?.disabled?'<p>此修订生效后将恢复该标准。</p>':''}
     ${target?`<p>当前版本 V${target.version} · ${describe(target)}</p><p class="sm-scope">${escape(target.workScope)}</p>`:''}`}
   </article>`;
  };
  const items=batch?.items||[],issues=confirmationIssues(items,selected);
  const summary=batch?.summary||result?.summary;
  root.innerHTML=`<section class="sm-workbench"><h3>导入已审定清单</h3><p role="status" data-approved-status>${escape(message)}</p>
   <fieldset ${busy?'disabled':''}><button type="button" data-approved-template>下载 CSV 模板</button>
    <form data-approved-upload><label>已审定清单<input type="file" name="approvedFile" accept=".csv,.xlsx"></label>${file?`<small>${escape(file.name)}</small>`:''}
    <small>仅适用指定机型时，「通用适用」填「否」，并填写「适用机型」。不区分机型时填「是」，「适用机型」留空。</small>
    <label>清单期次<input name="approvedIssue" required maxlength="200" value="${escape(issue)}" placeholder="例如 2026 年 12 月第 1 批"></label>
    <label>原审核依据<textarea name="approvedReference" required maxlength="2000" rows="2" placeholder="审核文件名称、编号或受控链接">${escape(reference)}</textarea></label>
    <button type="submit">预览清单</button></form>
    ${recent.length?`<details><summary>最近导入批次</summary>${recent.map(item=>`<p><button type="button" data-approved-open="${escape(item.id)}">${escape(item.issue)} · ${escape(item.filename)} · ${item.published_at?'已生效':'待确认'}</button></p>`).join('')}</details>`:''}
    ${batch?`<h4>${escape(batch.issue)} · ${escape(batch.filename)}</h4><p>原审核依据 ${escape(batch.approval_reference)}</p><p>新增 ${summary.added} 项 · 修订 ${summary.revised} 项 · 停用 ${summary.stopped} 项</p>`:''}
    ${result?`<p>已生效 · ${escape(new Date(result.effectiveAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}))}</p><button type="button" data-approved-export="result">导出结果</button>
     <ul>${result.results.slice(page*pageSize,(page+1)*pageSize).map(item=>`<li>第 ${item.rowNumber} 行 · ${escape(item.action)} · ${escape(item.title)} · ${escape(item.standardId)} · V${item.version}</li>`).join('')}</ul>`:batch?`<button type="button" data-approved-export="preview">导出预览</button>
     <p>本批全部项目将在确认后立即生效。</p>${items.slice(page*pageSize,(page+1)*pageSize).map(rowHtml).join('')}
     ${issues.length?`<section role="alert" data-approved-blockers><strong>本批暂不能生效</strong><ul>${issues.map(({reason,rows})=>
      `<li>第 ${rows.slice(0,8).join('、')} 行${rows.length>8?`（共 ${rows.length} 行）`:''} · ${escape(reason)}</li>`).join('')}</ul></section>`:''}
     <button type="button" data-approved-commit ${issues.length?'disabled':''}>确认整批生效</button>`:''}
    ${page>0?'<button type="button" data-approved-page="-1">上一页</button>':''}
    ${(result?.results.length||items.length)>(page+1)*pageSize?'<button type="button" data-approved-page="1">下一页</button>':''}
   </fieldset></section>`;
 }
 function updateMessage(value){
  message=value;const node=root.querySelector('[data-approved-status]');if(node)node.textContent=value;
 }
 function adopt(next){
  batch=next;page=0;selected.clear();expanded.clear();file=null;issue='';reference='';
 }
 async function refresh(){
  try{recent=(await api(endpoint)).items;if(!hasUnsaved())render();}
  catch(error){if(!disposed)updateMessage(error.message);}
 }
 async function execute(task){
  busy=true;render();
  try{await task();}catch(error){message=error.message;}finally{busy=false;render();}
 }
 const input=event=>{
  const field=event.target;
  if(field.name==='approvedIssue')issue=field.value;
  if(field.name==='approvedReference')reference=field.value;
  if(field.name==='approvedFile')file=field.files?.[0]||file;
  if(field.dataset.approvedTarget){
   selected.set(Number(field.dataset.approvedTarget),field.value);
   if(!field.value)selected.delete(Number(field.dataset.approvedTarget));
   render();
  }
 };
 const submit=event=>{
  if(!event.target.matches('[data-approved-upload]'))return;
  event.preventDefault();
  if(busy||!file){updateMessage('请选择要导入的文件');return;}
  if(file.size>3*1024*1024){updateMessage('请选择不超过 3 MB 的清单文件');return;}
  const source=file,metadata={issue,approvalReference:reference};
  return execute(async()=>{
   adopt(await api(endpoint+'/preview',{method:'POST',body:{filename:source.name,contentBase64:await fileData(source),...metadata}}));
   message=batch.result?'该文件之前已导入，已读取生效结果。':
    confirmationIssues(batch.items,selected).length?'预览已生成，请处理阻止生效的项目。':'预览已生成，可以确认整批生效。';
   await refresh();
  });
 };
 const click=event=>{
  const button=event.target.closest('button');if(!button||busy)return;
  if(button.hasAttribute('data-approved-template'))download('已审定非例行标准导入模板.csv',template);
  if(button.dataset.approvedPage){page+=Number(button.dataset.approvedPage);render();}
  if(button.dataset.approvedExpand){expanded.add(Number(button.dataset.approvedExpand));render();}
  if(button.dataset.approvedOpen){
   if(hasUnsaved()&&!globalThis.confirm('打开其他批次会清除当前未保存的选择，继续吗？'))return;
   return execute(async()=>{adopt(await api(endpoint+'/'+encodeURIComponent(button.dataset.approvedOpen)));message='已读取导入批次。';});
  }
  if(button.dataset.approvedExport){
   const outcome=batch.result,rows=outcome?.results||batch.items;
   const lines=[['行号','操作','标题','标准ID','版本','说明'],...rows.map(item=>{
    const standard=batch.catalog?.find(entry=>entry.id===selected.get(item.rowNumber));
    return [item.rowNumber,item.action,item.title,item.standardId||standard?.id,item.version||standard?.version,item.error||''];
   })];
   download('已审定标准-'+(outcome?'导入结果':'导入预览')+'.csv',lines.map(row=>row.map(csv).join(',')).join('\r\n'));
  }
  if(button.hasAttribute('data-approved-commit')&&batch&&!batch.result){
   if(confirmationIssues(batch.items,selected).length)return;
   if(!globalThis.confirm('确认将整批已审定标准立即生效？'))return;
   const catalog=new Map(batch.catalog.map(item=>[item.id,item]));
   const rows=batch.items.map(item=>{
    const target=catalog.get(selected.get(item.rowNumber));
    return {rowNumber:item.rowNumber,digest:item.digest,...(target?{standardId:target.id,versionId:target.versionId,revision:target.revision}:{})};
   });
   return execute(async()=>{
    const path=endpoint+'/'+encodeURIComponent(batch.id);
    const result=await api(path+'/commit',{method:'POST',body:{issue:batch.issue,approvalReference:batch.approval_reference,rows}});
    batch={...batch,result};page=0;message='整批标准已生效。';await refresh();
   });
  }
 };
 root.addEventListener('input',input);root.addEventListener('change',input);root.addEventListener('submit',submit);root.addEventListener('click',click);
 render();refresh();
 return {refresh,hasUnsaved,isBusy:()=>busy,destroy(){disposed=true;root.removeEventListener('input',input);root.removeEventListener('change',input);root.removeEventListener('submit',submit);root.removeEventListener('click',click);}};
}
