import {NONROUTINE_CATEGORIES as categories,nonroutineCategoryLabel} from './maintenance-allocation-categories.mjs';
import {createWorkspaceNavigation,workspaceHeading,workspaceStatus,workspaceBack} from './maintenance-workspace-ui.mjs?v=20261204-workspace-r3';
import {initialFinalDraft,renderFinalizationSection,finalizationStatus,renderFinalOriginal} from './nonroutine-finalization-view.mjs?v=20261222-category-display';
import {initialStandardFinalDraft,renderStandardSource,renderStandardFinalization,standardFinalizationStatus} from './maintenance-standard-finalization-view.mjs?v=20261222-category-display';
import {renderReviewNotifications} from './nonroutine-notification-view.mjs?v=20261204-workspace-r3';
const states={PENDING_ACCEPTANCE:'待受理',IN_REVIEW:'评议中',SEALED:'待终审',FINALIZED:'已认定',CANCELLED:'已取消'};
const suggestionFields={category:'类别',chapter:'ATA',title:'工作名称',workScope:'工作描述'};
const reviewFieldLabels={category:'工作类别',chapter:'ATA 章节',title:'工作标题',workScope:'工作描述',hours:'建议工时'};
function reviewedStatus(count,escape){
  return workspaceStatus(`已评审 · ${escape(count)}/12`,'good');
}
function submissionTime(value){
  if(!value||!Number.isFinite(Date.parse(value)))return '未记录';
  return new Date(value).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false});
}
function previousSuggestions(review,accountId,field,entry,escape){
  return (review.suggestions||[]).filter(item=>item.accountId===accountId && item.field===field &&
    !(entry?.choice==='change' && entry.clientId && entry.clientId===item.clientId))
    .map(item=>`<div class="nr-scope mw-note">曾建议修改为 ${escape(item.field==="category"?nonroutineCategoryLabel(item.proposedValue):item.proposedValue)}${item.reason&&item.reason!=='逐项评审提出修改'?`（${escape(item.reason)}）`:''}</div>`).join('');
}
function renderSubmittedReview(review,own,escape){
  const rows=Object.entries(reviewFieldLabels).map(([field,label])=>{
    const entry=own.fieldChoices?.[field];
    const hours=field==='hours';
    const original=hours?review.application.requestedHours:review.application[field];
    const format=value=>value==null?'未填写':escape(field==='category'?nonroutineCategoryLabel(value):value)+(hours?' 小时':'');
    const result=hours&&entry?.choice==='unable'?'<div class="nr-review-change">无法判断</div>':entry?.choice==='change'
      ? `<div class="nr-review-change"><span>建议修改为</span><div class="nr-scope">${format(entry.value)}</div></div>`
      : !entry&&hours ? `<div class="nr-scope">${own.hours==null?'按规则计算':`本人评议 ${format(own.hours)}`}</div>` : '';
    return `<section class="nr-field-row"><h4 class="mw-subhead">${label}</h4><p class="nr-field-original nr-scope">${format(original)}</p>
      ${result}${entry?.choice==='accept'?'':previousSuggestions(review,own.accountId,field,entry,escape)}</section>`;
  }).join('');
  return `<article class="nr-review-card" data-nr-submitted><div class="mw-actions"><strong>本人评审</strong>${reviewedStatus(review.submittedCount,escape)}${review.state==='IN_REVIEW'?'':workspaceStatus(escape(states[review.state]||review.state))}</div>${rows}
    <section class="nr-field-row"><h4 class="mw-subhead">评审依据</h4><p class="nr-scope">${escape(own.basis||'未填写')}</p></section>
    <small class="mw-note">提交时间 ${escape(submissionTime(own.submittedAt))}</small></article>`;
}
function renderFieldReview(review,choices,basis,escape,accountId){
  const original=review.application;
  const unable=choices.hours?.choice==='unable';
  return `<form data-nr-field-review class="nr-field-review mw-subform"><fieldset><legend>非例行工作评审 · ${escape(review.submittedCount)}/12</legend>
    ${Object.entries(reviewFieldLabels).map(([field,label])=>{
      const {choice=field==='hours'&&!original.ruleBasedHours?'':'accept',value=''}=choices[field]||{};
      const name='fieldValue_'+field;
      const current=field==='hours'?(original.requestedHours==null?'历史记录未填写':`${escape(original.requestedHours)} 小时`):escape(original[field]??'未填写');
      const input=field==='category'?`<select name="${name}" required><option value="">请选择建议类别</option>${review.reviewCategories.map(category=>`<option value="${escape(category)}" ${category===value?'selected':''}>${escape(nonroutineCategoryLabel(category))}</option>`).join('')}</select>`:
        field==='workScope'?`<textarea name="${name}" required rows="3" maxlength="4000">${escape(value)}</textarea>`:
        `<input name="${name}" ${field==='hours'?'type="number" inputmode="decimal" min="0" max="10000" step="0.1"':`maxlength="${field==='chapter'?200:500}"`} value="${escape(value)}" required>`;
      return `<section class="nr-field-row" aria-label="${label}"><h4 class="mw-subhead">${label}</h4><p class="nr-scope nr-field-original">${current}</p>${previousSuggestions(review,accountId,field,null,escape)}
        <div class="nr-hour-choice" role="group" aria-label="${label}评审选择">
          <label><input type="radio" name="fieldChoice_${field}" value="accept" required ${choice==='accept'?'checked':''}>认可</label>
          <label><input type="radio" name="fieldChoice_${field}" value="change" ${choice==='change'?'checked':''}>建议修改</label>
          ${field==='hours'&&!original.ruleBasedHours?`<label><input type="radio" name="fieldChoice_hours" value="unable" ${unable?'checked':''}>无法判断</label>`:''}
        </div>${choice==='change'?`<label class="nr-field-editor">${field==='hours'?'修改为（小时）':'建议修改内容'}${input}</label>`:''}</section>`;
    }).join('')}
    <label class="nr-field-basis">${unable?'无法判断的原因（必填）':'评审依据（选填）'}<textarea name="basis" rows="2" maxlength="4000" ${unable?'required':''} placeholder="${unable?'请说明无法判断工时的原因':'按需填写判定原因'}">${escape(basis)}</textarea></label>
    <div class="form-actions mw-form-actions"><button class="btn" type="submit">提交评审</button></div>
  </fieldset></form>`;
}
export function renderReviewWorkbench({items=[],review=null,accountId='',hours='',basis='',message='',history=[],historyCursor=null,nextCursor=null,candidates=[],finalizers=[],nominees=[],finalizer='',candidateSearch='',truncated=false,suggestionField='title',suggestionValue='',suggestionReason='',privacyAcknowledged=false,replacePersonId='',replacementAccountId='',replaceReason='',finalDraft=null,finalization=null,finalPreview=null,notifications=null,retry=null,purpose='WORK',notificationsEnabled=false,cancelCause='',cancelReason='',cancelConfirmed=false,cancelRequest=null,filterQuery="",filterState="",filterDuty='',hourChoice='',detailOpen=false,fieldChoices={}},escape){
  const own=review?.opinions?.find(item=>item.accountId===accountId);
  const query=filterQuery.trim().toLocaleLowerCase();
  const duties = {mine:'本人提报', pending:'待我评议', reviewed:'我已评议', finalizing:'待终审', finalized:'已完成终审'};
  const dutyMatches = {mine:item=>item.mySubmission, pending:item=>item.canReview&&!item.myOpinion,
    reviewed:item=>item.myOpinion, finalizing:item=>item.canFinalize&&item.state==='SEALED',
    finalized:item=>item.canFinalize&&item.state==='FINALIZED'};
  const visible=items.filter(item=>(!filterDuty||dutyMatches[filterDuty]?.(item))&&(!filterState||item.state===filterState)&&(!query||[item.title,item.category,nonroutineCategoryLabel(item.category),item.chapter].some(value=>String(value??'').toLocaleLowerCase().includes(query))));
  const suggestions=review?.suggestions||[];
  const suggestionDetail=item=>isWorkReview?`<article class="nr-final-suggestion"><div class="nr-final-head"><small>${escape(review.seats?.find(seat=>seat.personId===item.personId)?.personName||item.personId)} · ${escape(String(item.createdAt||'').slice(0,10))}</small>
    ${review.capabilities?.finalize&&finalDraft&&!finalization?`<button type="button" data-nr-apply="${escape(item.id)}">采用建议</button>`:''}</div>
    <strong class="nr-scope">${escape(item.field==="category"?nonroutineCategoryLabel(item.proposedValue):item.proposedValue)}</strong>${item.reason&&item.reason!=='逐项评审提出修改'?`<p>${escape(item.reason)}</p>`:''}</article>`:`<article class="nr-review-card"><span class="nr-scope">${escape(item.field==="category"?nonroutineCategoryLabel(item.originalValue):item.originalValue)} → ${escape(item.field==="category"?nonroutineCategoryLabel(item.proposedValue):item.proposedValue)}</span><p>${escape(item.reason)}</p><small>${escape(review?.seats?.find(seat=>seat.personId===item.personId)?.personName||item.personId)} · ${escape(item.createdAt)}</small></article>`;
  const revisionRound=review?.id?.startsWith('nrrev-');
  const isWorkReview=purpose==='WORK'||revisionRound;
  const fieldReview=isWorkReview&&!own&&review?.capabilities?.submitOpinion&&Array.isArray(review.reviewCategories);
  const canReadAll=review?.capabilities?.readAllOpinions;
  const finalPage=purpose==='WORK'&&canReadAll&&['SEALED','FINALIZED'].includes(review?.state);
  const personalReview=isWorkReview&&(fieldReview||own)&&!canReadAll;
  const suggestionGroups=Object.entries(suggestionFields).map(([field,name])=>{
    const label=finalPage?reviewFieldLabels[field]:name;
    const entries=suggestions.filter(item=>item.field===field);
    if(entries.length) return `<details class="mw-subsection" data-mw-disclosure="suggestion-group-${escape(review.id)}-${field}"><summary>${label} · ${entries.length} 条建议</summary>${entries.map(suggestionDetail).join('')}</details>`;
    return isWorkReview&&canReadAll?`<p>${label} · 无修改建议</p>`:'';
  }).join('');
  const opinionButtonLabel=own?'更新本人意见':'提交本人意见';
  const finalSuggestionSummary=isWorkReview&&canReadAll
    ? `<section class="nr-review-card" data-nr-suggestion-summary><h4 class="mw-subhead">工作信息修改建议</h4>${suggestionGroups}</section>` : '';
  const action=isWorkReview
    ? (retry?'<button type="button" class="btn secondary" data-nr-retry>重新加载</button>':'')
    : '<button type="button" class="btn secondary" data-nr-refresh>刷新事项</button>';
  const title=purpose==='STANDARD'?'标准评议':finalPage&&detailOpen?'非例行工作终审':'工时评议';
  return `<div class="nr-review-workbench mw-surface ${detailOpen&&review?'mw-detail-open':''}">
    ${workspaceHeading(title,action,`<p data-nr-status role="status">${escape(message)}</p>`)}
    ${!isWorkReview&&notificationsEnabled?`<details class="mw-panel mw-list-only mw-subsection" data-mw-disclosure="notifications"><summary>本人评议通知</summary>${renderReviewNotifications(notifications,escape)}</details>`:''}
    <div class="mw-filter">${purpose==='WORK'?`<label>事项<select name="nrFilterDuty" data-mw-filter><option value="">全部可见事项</option>${Object.entries(duties).map(([value,label])=>`<option value="${value}" ${filterDuty===value?'selected':''}>${label}</option>`).join('')}</select></label>`:''}<label class="mw-query">关键词<input type="search" name="nrFilterQuery" data-mw-filter value="${escape(filterQuery)}" maxlength="100" placeholder="标题 / 类别 / ATA"></label><label>状态<select name="nrFilterState" data-mw-filter><option value="">全部状态</option>${Object.entries(states).map(([key,label])=>`<option value="${key}" ${filterState===key?'selected':''}>${label}</option>`).join('')}</select></label><p class="mw-hint">仅筛选已加载事项。${nextCursor?'可加载更多。':''}</p></div>
    <div class="mw-grid">
    <section class="mw-list" aria-label="评议事项">
      <p class="mw-list-title">评议事项 <span class="mw-note" aria-live="polite">${visible.length} 项</span></p>
      ${visible.map(item=>`<button class="mw-item" type="button" data-nr-open="${escape(item.id)}" aria-current="${review?.id===item.id}"><strong>${escape(item.title)}</strong><small class="mw-note">${escape(nonroutineCategoryLabel(item.category))} · ATA ${escape(item.chapter)}</small><span class="mw-actions">${workspaceStatus(escape(states[item.state]||item.state),item.state==='FINALIZED'?'good':item.state==='SEALED'?'warning':'active')}${isWorkReview&&item.myOpinion?reviewedStatus(item.submittedCount,escape):`<small>${escape(item.submittedCount)}/12 份意见</small>`}</span></button>`).join('')||`<p class="mw-empty">${message==='正在加载…'?'正在加载评议事项…':items.length?'没有符合当前筛选条件的事项。':'当前没有可访问的评议事项。'}</p>`}
      ${nextCursor?'<div class="mw-more"><button type="button" class="btn secondary" data-nr-more>加载更多</button></div>':''}
    </section>
    <section class="mw-detail" aria-label="事项详情">${review?`${workspaceBack}${finalPage?renderFinalOriginal(review,escape):personalReview?'':`<article class="nr-review-card">${isWorkReview&&(canReadAll||review.capabilities?.submitOpinion)?'<h4 class="mw-subhead">原始提报信息</h4>':''}<h3>${escape(review.application.title)}</h3><p>${escape(nonroutineCategoryLabel(review.application.category))} · ATA ${escape(review.application.chapter)} · ${escape(states[review.state]||review.state)} · ${escape(review.submittedCount)}/12</p>${review.application.category==="拖机"?`<p>冻结分配工种 · ${escape(review.application.allocationRole||"主做（历史默认）")}</p>`:""}<p class="nr-scope">${escape(review.application.workScope)}</p>${review.application.aircraftGroupName?`<p>提报机型组 ${escape(review.application.aircraftGroupName)}</p>`:""}${review.application.requestedHours==null?"":`<p>${purpose==='STANDARD'?'待评标准工时':'申请总工时'} ${escape(review.application.requestedHours)} 小时，仅供参考</p>`}</article>`}
      ${purpose==='STANDARD'?renderStandardSource(review,escape,finalization):!finalPage&&review.sourceFacts?.changed?'<p role="status">原评议依据已变化或待核对。原提报快照仍保留，终审需核实变化后处理。</p>':''}

      ${review.capabilities?.assign?`<form data-nr-accept class="mw-subform"><fieldset><legend>人工受理与指定人员</legend><p>请明确指定12名不同人员及终审负责人。${notificationsEnabled?'受理成功才开始计时和提醒。':'受理成功才开始计时；本页暂不提供站内提醒。'}</p><label>查找候选<input name="candidateSearch" value="${escape(candidateSearch)}" placeholder="姓名 / 工号 / 账户标识"></label><button type="button" data-nr-candidates>查询合资格人员</button>${truncated?'<p>候选超过100项，请输入姓名或工号缩小范围。</p>':''}<p data-nr-nominee-count>已选 ${nominees.length}/12 人</p><div style="max-height:280px;overflow:auto">${candidates.map(person=>`<label><input type="checkbox" name="nominee" value="${escape(person.accountId)}" ${nominees.includes(person.accountId)?'checked':''}> ${escape(person.name)} · ${escape(person.employeeNo)} · ${escape(person.accountId)}</label>`).join('')}</div><label>终审负责人<select name="finalizer" required><option value="">请明确选择</option>${finalizers.map(person=>`<option value="${escape(person.accountId)}" ${finalizer===person.accountId?'selected':''}>${escape(person.name)} · ${escape(person.employeeNo)} · ${escape(person.accountId)}</option>`).join('')}</select></label><button type="submit">受理并指定12人</button></fieldset></form>`:''}
      ${!finalPage&&!personalReview&&review.seats?.length?`<details class="mw-subsection"><summary>${!isWorkReview?'指定人员及提交进度':'评议人员及提交进度'}</summary>${review.seats.map(seat=>`<p>${escape(seat.personName||seat.personId)} · ${escape(seat.employeeNo||seat.accountId)} · ${seat.submitted?'已提交':'未提交'}</p>`).join('')}</details>`:''}
      ${review.capabilities?.replaceSeat?`<form data-nr-replace class="mw-subform"><fieldset><legend>人工替换未提交席位</legend><p>已提交意见的席位不能替换；原受理时间 ${escape(review.acceptedAt)} 保持不变。</p><label>原席位<select name="replacePersonId" required><option value="">请选择未提交席位</option>${(review.seats||[]).filter(seat=>!seat.submitted).map(seat=>`<option value="${escape(seat.personId)}" ${replacePersonId===seat.personId?'selected':''}>${escape(seat.personName||seat.personId)} · ${escape(seat.employeeNo||seat.accountId)}</option>`).join('')}</select></label><label>查找新人员<input name="candidateSearch" value="${escape(candidateSearch)}" placeholder="姓名 / 工号 / 账户标识"></label><button type="button" data-nr-candidates>查询合资格人员</button>${truncated?'<p>候选超过100项，请缩小搜索范围。</p>':''}<label>新人员<select name="replacementAccountId" required><option value="">请明确选择新人员</option>${candidates.filter(person=>!(review.seats||[]).some(seat=>seat.accountId===person.accountId || seat.personId!==replacePersonId && seat.personId===person.personId)).map(person=>`<option value="${escape(person.accountId)}" ${replacementAccountId===person.accountId?'selected':''}>${escape(person.name)} · ${escape(person.employeeNo)} · ${escape(person.accountId)}</option>`).join('')}</select></label><label>替换原因<textarea name="replaceReason" rows="2" maxlength="1000" required>${escape(replaceReason)}</textarea></label><button type="submit">保存席位替换</button></fieldset></form>`:''}
      ${purpose==='STANDARD'?finalSuggestionSummary+renderStandardFinalization(review,finalDraft,finalization,escape):renderFinalizationSection(review,finalDraft,finalization,escape,finalPreview,finalSuggestionSummary)}
       ${isWorkReview&&own&&!finalPage?renderSubmittedReview(review,own,escape):''}
       ${fieldReview?renderFieldReview(review,fieldChoices,basis,escape,accountId):''}
       ${!fieldReview&&(!isWorkReview||review.capabilities?.submitOpinion)?`<form class="mw-subform" data-nr-opinion ${isWorkReview?'id="nonroutine-work-opinion"':''}><fieldset ${review.capabilities?.submitOpinion?'':'disabled'}><legend>${isWorkReview?'工时合理性评审':'本人评议意见'}</legend><p class="mw-note">第12份意见提交后本轮封闭。</p>${isWorkReview?`<p class="nr-submitted-hours">${review.application.requestedHours==null?'按规则计算':`<small>提报工时</small><strong>${escape(review.application.requestedHours)} 小时</strong>`}</p>`:''}${review.application.ruleBasedHours?"":`${purpose==='WORK'?`<div class="nr-hour-choice" role="group" aria-label="工时意见">
          ${review.application.requestedHours!=null?`<label><input type="radio" name="hourChoice" value="accept" ${hourChoice==='accept'?'checked':''} required>认可原工时</label>`:''}
          <label><input type="radio" name="hourChoice" value="change" ${hourChoice==='change'?'checked':''} required>建议修改</label>
        </div>`:''}${purpose==='STANDARD'||hourChoice==='change'||(hourChoice===''&&own?.hours!=null&&own.hours!==review.application.requestedHours)?`<label>评议工时（小时）<input name="hours" type="number" min="0" max="10000" step="0.1" value="${escape(hours)}" required></label>`:''}`}<label>${isWorkReview?'工时评审依据':'评价依据'}<textarea name="basis" rows="4" maxlength="4000" ${isWorkReview?'placeholder="按现有规则填写工时评审依据"':''} required>${escape(basis)}</textarea></label>${isWorkReview?'':`<button type="submit">${opinionButtonLabel}</button>`}</fieldset></form>`:''}
      ${!isWorkReview?`<details class="mw-disclosure mw-subsection" data-mw-disclosure="history-${escape(review.id)}"><summary>本人意见修订历史</summary>      <button type="button" data-nr-history>查看本人修订历史</button>${history.map(item=>`<article class="nr-review-card">版本 ${escape(item.revision)}${item.hours==null?"":` · ${escape(item.hours)} 小时`}<p class="nr-scope">${escape(item.basis)}</p></article>`).join('')}
      ${historyCursor?'<button type="button" data-nr-history-more>更早的本人修订</button>':''}</details>`:''}
      ${!isWorkReview||isWorkReview&&!fieldReview&&!own&&(review.capabilities?.submitOpinion||!canReadAll&&suggestions.length)?`<section class="nr-review-card"><h4 class="mw-subhead">${isWorkReview?'工作信息符合性评议':'工作信息修改建议'}</h4>${isWorkReview&&!fieldReview&&review.capabilities?.submitOpinion? `<dl class="nr-review-original">${Object.entries(suggestionFields).map(([field,label])=>`<div><dt>${label}</dt><dd class="nr-scope">${escape(review.application[field]||'—')}</dd><dd><button class="btn secondary" type="button" data-nr-suggest-field="${field}" aria-label="建议修改${label}">建议修改</button></dd></div>`).join('')}</dl>`:''}${(isWorkReview&&canReadAll?'':suggestionGroups)||(!isWorkReview?'<p>暂无建议。</p>':'')}`:''}
      ${!fieldReview&&(review.capabilities?.submitOpinion||suggestionValue||suggestionReason)?`${purpose==='WORK'?`<details class="mw-disclosure" data-mw-disclosure="suggestion-${escape(review.id)}" ${suggestionValue||suggestionReason?'open':''}><summary>建议修改工作信息</summary>`:''}<form data-nr-suggestion><fieldset ${review.capabilities?.submitOpinion?'':'disabled'}><legend>${purpose==='WORK'?'新增修改建议':'新增共享建议'}</legend><p>${purpose==='WORK'?'本人及有完整评议读取权限的人员可查看。':''}建议只追加留痕，不修改原申请。${isWorkReview?'':'请勿在此填写工时数值或工时评价依据。'}</p><label>建议字段<select name="suggestionField">${Object.entries(suggestionFields).map(([key,label])=>`<option value="${key}" ${key===suggestionField?'selected':''}>${label}</option>`).join('')}</select></label><label>建议值${suggestionField==='category'?`<select name="suggestionValue" required><option value="">请选择类别</option>${categories.map(category=>`<option value="${escape(category)}" ${category===suggestionValue?'selected':''}>${escape(nonroutineCategoryLabel(category))}</option>`).join('')}</select>`:`<textarea name="suggestionValue" rows="3" maxlength="${suggestionField==='chapter'?200:suggestionField==='title'?500:4000}" required>${escape(suggestionValue)}</textarea>`}</label><label>非工时修改理由<textarea name="suggestionReason" rows="2" maxlength="1000" required>${escape(suggestionReason)}</textarea></label>${isWorkReview?'':`<label><input type="checkbox" name="privacyAcknowledged" ${privacyAcknowledged?'checked':''} required> 我确认未填写本人或他人的工时数值及评价依据</label>`}<button type="submit">${purpose==='WORK'?'提交修改建议':'提交共享建议'}</button></fieldset></form>${purpose==='WORK'?'</details>':''}`:''}${!isWorkReview||isWorkReview&&!fieldReview&&!own&&(review.capabilities?.submitOpinion||!canReadAll&&suggestions.length)?'</section>':''}
      ${isWorkReview&&!fieldReview&&review.capabilities?.submitOpinion?`<div class="form-actions mw-form-actions"><button class="btn" type="submit" form="nonroutine-work-opinion">${opinionButtonLabel}</button></div>`:''}
      ${purpose==='WORK'&&review.capabilities?.cancel&&!finalization?.postingReceipt?`<details class="mw-panel mw-danger mw-subsection" data-mw-disclosure="cancel-${escape(review.id)}" ${cancelCause||cancelReason||cancelConfirmed||cancelRequest?'open':''}><summary>${review.capabilities.libraryEnabled?'作废本次非例行报工':'取消尚未入账的评议'}</summary><form data-nr-cancel><fieldset>
      ${review.capabilities.libraryEnabled?`<p>原报工保留并标记作废，终止评议，不计入有效工作量和工时。已入账请走授权更正。</p>
      <label>作废原因<select name="cancelCause" required ${cancelRequest?'disabled':''}><option value="">请选择原因</option>${['重复提报','错误提报','工作未实际实施','原工作已撤销','测试数据','其他'].map(v=>`<option ${cancelCause===v?'selected':''}>${v}</option>`).join('')}</select></label>`:''}
      <label>${review.capabilities.libraryEnabled?'补充说明（选择其他时必填）':'取消原因'}<textarea name="cancelReason" maxlength="3980" ${cancelRequest?'readonly':''}>${escape(cancelReason)}</textarea></label>
      <label><input name="cancelConfirmed" type="checkbox" ${cancelConfirmed?'checked':''} ${cancelRequest?'disabled':''} required>已核对事项及关闭影响</label>
      <button type="submit">${cancelRequest?'重试原请求':review.capabilities.libraryEnabled?'确认作废':'确认取消评议'}</button></fieldset></form></details>`:''}`:(visible.length?'<p class="mw-panel mw-empty">选择事项查看详情。</p>':'')}</section></div></div>`;
}
export function createReviewWorkbench({root,api:request,escapeHtml,accountId,purpose='WORK',initialReviewId=null,notificationsEnabled=false,confirmSubmission=()=>globalThis.confirm('提交后将无法修改，是否确认提交？')}){
  if(!['WORK','STANDARD'].includes(purpose))throw new Error('评议类型无效');
  const api=async(path,options)=>{try{return await request(purpose==='STANDARD'?path.replace(/^\/maintenance\/nonroutine-reviews(?=\/|\?|$)/,'/maintenance/standard-reviews').replace(/^\/maintenance\/nonroutine-review-notifications(?=\/|$)/,'/maintenance/standard-review-notifications'):path,options);}catch(error){if([401,403,404].includes(error.status))clearDeniedAccess();throw error;}};
  notificationsEnabled=purpose==='STANDARD'&&notificationsEnabled;
  const navigation=createWorkspaceNavigation(root);
  const statusOf=purpose==='STANDARD'?standardFinalizationStatus:finalizationStatus;
  const state={fieldChoices:{},purpose,notificationsEnabled,items:[],review:null,accountId,hours:'',basis:'',message:'正在加载…',history:[],historyCursor:null,nextCursor:null,candidates:[],finalizers:[],nominees:[],finalizer:'',candidateSearch:'',truncated:false,suggestionField:'title',suggestionValue:'',suggestionReason:'',privacyAcknowledged:false,replacePersonId:'',replacementAccountId:'',replaceReason:'',cancelCause:'',cancelReason:'',cancelConfirmed:false,cancelRequest:null,filterQuery:'',filterState:''};
  let dirty=false,busy=false,disposed=false,sequence=0,accessDenied=false,refreshQueued=false;
  let cancelDirty=false,opinionDirty=false,nominationDirty=false,suggestionDirty=false,finalDirty=false,pendingSuggestion=null;
  const syncDirty=()=>{dirty=cancelDirty||opinionDirty||nominationDirty||suggestionDirty||finalDirty;};
  const status=message=>{if(accessDenied)message='当前操作资格或范围已变化，事项内容已清除，未提交私有输入也已清除。请重新查询。';state.message=message;const node=root.querySelector('[data-nr-status]');if(node)node.textContent=message;const local=root.querySelector('[data-nr-final-status]');if(local)local.textContent=message;};
  const render=()=>{if(accessDenied)state.message='当前操作资格或范围已变化，事项内容已清除，未提交私有输入也已清除。请重新查询。';if(!disposed)navigation.render(renderReviewWorkbench({...state,detailOpen:navigation.open},escapeHtml));syncDecision();};
  function syncDecision(){
    const btn=root.querySelector('[data-final-action]'),draft=state.finalDraft;
    if(!btn||!draft||!root.querySelectorAll)return;
    const amount=draft.decision.recognizedHours;
    if(purpose==='WORK'&&state.review?.capabilities?.libraryEnabled===false){
      btn.disabled=btn.dataset.blocked==='true'||!draft.admissionDecision||amount==='';
      return;
    }
    const zero=amount!==''&&Number(amount)===0;
    const note=root.querySelector('[data-zero-note]');
    if(zero)draft.admissionDecision='EXCLUDE';
    else if(note&&!note.hidden)draft.admissionDecision='';
    if(note)note.hidden=!zero;
    for(const option of root.querySelectorAll('[name="final_admissionDecision"]')){
      option.disabled=zero&&option.value==='INCLUDE';
      option.checked=draft.admissionDecision===option.value;
    }
    btn.textContent=({INCLUDE:'确认终审并发布',EXCLUDE:'确认终审并归档'})[draft.admissionDecision]||'确认终审';
    btn.disabled=btn.dataset.blocked==='true'||!draft.admissionDecision||amount===''||(zero||state.review?.statistics?.validCount===0)&&!draft.reason.trim();
  }
  function clearDeniedAccess(){
    navigation.reset();state.filterQuery='';state.filterState='';
    state.retry=null;accessDenied=true;refreshQueued=false;sequence++;initialReviewId=null;pendingSuggestion=null;
    Object.assign(state,{review:null,items:[],nextCursor:null,hours:'',basis:'',history:[],historyCursor:null,candidates:[],finalizers:[],nominees:[],finalizer:'',candidateSearch:'',cancelCause:'',cancelReason:'',cancelConfirmed:false,cancelRequest:null,finalDraft:null,finalization:null,finalPreview:null,finalPolicyToken:null,notifications:null,suggestionValue:'',suggestionReason:'',privacyAcknowledged:false,replacePersonId:'',replacementAccountId:'',replaceReason:''});
    state.fieldChoices={};state.hourChoice="";state.filterDuty="";
    opinionDirty=nominationDirty=suggestionDirty=finalDirty=cancelDirty=false;syncDirty();render();
  }
  function adopt(review,{preserveOpinion=false,preserveSuggestion=false,preserveNomination=false}={}){
    if(purpose==='STANDARD'&&review.purpose!=='STANDARD')throw new Error('评议来源类型不匹配');
    state.retry=null;accessDenied=false;
    state.cancelCause='';state.cancelReason='';state.cancelConfirmed=false;state.cancelRequest=null;cancelDirty=false;
    state.review=review;initialReviewId=null;state.items=state.items.map(item=>item.id===review.id?{...item,state:review.state,submittedCount:review.submittedCount,myOpinion:review.opinions.some(opinion=>opinion.accountId===accountId),canReview:review.capabilities?.submitOpinion}:item);
    if(!preserveOpinion){const own=review.opinions.find(item=>item.accountId===accountId);state.fieldChoices=Object.fromEntries(Object.entries(own?.fieldChoices||{}).map(([key,value])=>[key,{...value}]));if(own?.hours!=null&&!state.fieldChoices.hours&&own.hours!==review.application.requestedHours)state.fieldChoices.hours={choice:'change',value:own.hours};
      state.hours=own?.hours??'';state.hourChoice=own?.hours!=null&&own.hours!==review.application.requestedHours?'change':'';state.basis=own?.basis||'';opinionDirty=false;}
    if(!preserveSuggestion){state.suggestionField='title';state.suggestionValue='';state.suggestionReason='';state.privacyAcknowledged=false;suggestionDirty=false;pendingSuggestion=null;}
    if(!preserveNomination){state.candidates=[];state.finalizers=[];state.nominees=[];state.finalizer='';state.candidateSearch='';state.truncated=false;state.replacePersonId='';state.replacementAccountId='';state.replaceReason='';nominationDirty=false;}
    state.history=[];state.historyCursor=null;syncDirty();
    state.finalDraft=review.capabilities?.finalize?(purpose==='STANDARD'?initialStandardFinalDraft(review):initialFinalDraft(review)):null;state.finalization=null;state.finalPreview=null;state.finalPolicyToken=null;finalDirty=false;syncDirty();
  }
  async function loadFinalization(){if(state.review?.capabilities?.finalizationView){const result=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/finalization`);if(result.finalization?.canReadPrivate===false&&state.review?.capabilities?.readAllOpinions){clearDeniedAccess();return;}state.finalization=result.finalization;}}
  function finishBusy(){
    busy=false;
    if(refreshQueued&&!disposed&&!accessDenied){refreshQueued=false;queueMicrotask(()=>{if(!disposed)refresh();});}
  }
  function loadFailed(error,retry,message){
    if(disposed||accessDenied)return;
    if(purpose==='STANDARD'){status(message||error.message);return;}
    state.retry=retry;
    status(message||`加载失败，${error.message}`);
    render();
  }
  async function openReview(id,button){
    if(dirty&&!globalThis.confirm('切换事项会放弃尚未提交的内容，是否继续？'))return;
    busy=true;
    try{
      const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(id)}`);
      if(disposed)return;
      adopt(review);navigation.show(button);state.message='正在核对终审状态…';render();
      await loadFinalization();state.message='';render();
    }catch(error){loadFailed(error,{id});}finally{finishBusy();}
  }
  async function refresh(more=false){
    if(disposed)return;
    if(busy){refreshQueued=true;return;}
    if(dirty){
      // Preserve draft/version facts, but do not let unsaved input prevent a
      // current access check when an automatic refresh arrives.
      if(!state.review){status('有未提交的内容，保留当前输入和选择；提交后再更新。');return;}
      const token=++sequence,id=state.review.id;busy=true;
      try{
        const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(id)}`);
        if(disposed||token!==sequence)return;
        if(!review||review.id!==id)throw new Error('事项资格核对响应不完整');
        if(state.review.capabilities?.readAllOpinions&&!review.capabilities?.readAllOpinions){clearDeniedAccess();return;}
        const retried=state.retry;
        state.retry=null;
        status('已核对事项查看资格；有未提交的内容，保留当前输入和选择，提交后再更新。');
        if(retried)render();
      }catch(error){loadFailed(error,{},`资格核对失败：${error.message}；当前输入已保留。`);}finally{finishBusy();}
      return;
    }
    const token=++sequence;busy=true;
    let retry={more};
    try{const params=new URLSearchParams();
      if(more&&state.nextCursor)params.set('cursor',state.nextCursor);
      if(purpose==='WORK'&&state.filterDuty)params.set('duty',state.filterDuty);
      const query=params.size?`?${params}`:'';const result=await api(`/maintenance/nonroutine-reviews${query}`);if(disposed||token!==sequence)return;
      state.retry=null;accessDenied=false;state.items=more?[...state.items,...result.items]:result.items;state.nextCursor=result.nextCursor;state.message='';
      if(state.review||initialReviewId){
        retry={};
        const linked=Boolean(initialReviewId);
        const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review?.id||initialReviewId)}`);
        if(disposed||token!==sequence)return;
        if(dirty){
          if(state.review?.capabilities?.readAllOpinions&&!review.capabilities?.readAllOpinions){clearDeniedAccess();return;}
          status('已保留未提交的输入。');return;
        }
        adopt(review);if(linked)navigation.show(null,false);
        render();await loadFinalization();
      }render();
    }catch(error){loadFailed(error,retry);}finally{finishBusy();}
  }
  const click=async event=>{
    const button=event.target.closest('button');if(!button||busy)return;
    if(button.hasAttribute('data-nr-suggest-field')&&purpose==='WORK'&&state.review?.capabilities?.submitOpinion){
      const field=button.dataset.nrSuggestField;
      if(!Object.hasOwn(suggestionFields,field))return;
      if(state.suggestionField!==field&&(state.suggestionValue||state.suggestionReason||state.privacyAcknowledged)){
        status('请先处理当前未提交的修改建议，或在建议表单中切换字段。');
      }else if(state.suggestionField!==field){
        state.suggestionField=field;render();
      }
      const editor=root.querySelector('form[data-nr-suggestion]');
      if(editor){editor.closest('details').open=true;editor.querySelector('[name="suggestionValue"]')?.focus();}
      return;
    }
    if(button.hasAttribute('data-mw-back')){navigation.back();render();return;}
    if(notificationsEnabled&&button.hasAttribute('data-nr-notifications')){
      busy=true;try{const result=await api('/maintenance/nonroutine-review-notifications');if(!disposed){state.notifications=result.notifications;state.message='通知已按当前资格和进度更新。';render();}}catch(error){status(`通知查询失败：${error.message}；当前事项和输入已保留。`);}finally{finishBusy();}return;
    }
    if(notificationsEnabled&&(button.hasAttribute('data-nr-notification-read')||button.hasAttribute('data-nr-notification-open'))){
      const open=button.hasAttribute('data-nr-notification-open');const id=open?button.dataset.nrNotificationOpen:button.dataset.nrNotificationRead;
      const notice=state.notifications?.find(item=>item.id===id);if(!notice)return;
      if(open&&dirty&&!globalThis.confirm('切换到通知事项会放弃尚未提交的内容，是否继续？'))return;
      busy=true;try{
        if(open){const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(notice.caseId)}`);if(disposed)return;adopt(review);navigation.show(button);state.message='正在核对终审状态…';render();await loadFinalization();}
        if(!notice.readAt){const result=await api(`/maintenance/nonroutine-review-notifications/${encodeURIComponent(id)}/read`,{method:'POST',body:{}});notice.readAt=result.readAt;}
        if(!disposed){state.message=open?'已打开通知事项。':'通知已标为已读；事项状态未改变。';render();}
      }catch(error){status(`${error.message}；可重新查询通知核对当前任务。`);}finally{finishBusy();}return;
    }
    if(button.hasAttribute('data-nr-retry')&&state.retry){
      const {id,more}=state.retry;
      return id?openReview(id,button):refresh(more);
    }
    if(purpose==='STANDARD'&&button.hasAttribute('data-nr-refresh')){if(dirty&&!globalThis.confirm('刷新会放弃尚未提交的内容，是否继续？'))return;dirty=false;return refresh();}
    if(button.hasAttribute('data-nr-more'))return refresh(true);
    if(button.hasAttribute('data-nr-candidates')&&(state.review?.capabilities?.assign||state.review?.capabilities?.replaceSeat)){
      busy=true;try{const base=`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/candidates?search=${encodeURIComponent(state.candidateSearch)}`;
        const [members,owners]=await Promise.all([api(`${base}&role=opinion`),state.review.capabilities.assign?api(`${base}&role=finalize`):Promise.resolve({items:[],truncated:false})]);
        state.candidates=[...new Map([...state.candidates.filter(person=>state.nominees.includes(person.accountId)||person.accountId===state.replacementAccountId),...members.items].map(person=>[person.accountId,person])).values()];
        state.finalizers=[...new Map([...state.finalizers.filter(person=>person.accountId===state.finalizer),...owners.items].map(person=>[person.accountId,person])).values()];state.truncated=members.truncated||owners.truncated;render();
      }catch(error){status(error.message);}finally{finishBusy();}return;
    }
    if(button.hasAttribute('data-nr-open')){
      if(state.review?.id===button.dataset.nrOpen){navigation.show(button);render();return;}
      return openReview(button.dataset.nrOpen,button);
    }
    if(purpose==='STANDARD'&&(button.hasAttribute('data-nr-history')||button.hasAttribute('data-nr-history-more'))&&state.review){busy=true;try{const more=button.hasAttribute('data-nr-history-more');const suffix=more&&state.historyCursor?`?beforeRevision=${encodeURIComponent(state.historyCursor)}`:'';const {history}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/opinion-history${suffix}`);state.history=more?[...state.history,...history.entries]:history.entries;state.historyCursor=history.nextBeforeRevision;render();}catch(error){status(error.message);}finally{finishBusy();}}
    if(button.hasAttribute('data-nr-apply')&&state.finalDraft&&state.review?.capabilities?.finalize){
      const entry=state.review.suggestions.find(item=>item.id===button.dataset.nrApply);
      if(!entry||!Object.hasOwn(suggestionFields,entry.field))return;
      const control=root.querySelector(`[name="final_${entry.field}"]`);
      if(!control)return;
      if(entry.field==='category'&&![...control.options].some(option=>option.value===entry.proposedValue)){status('该类别已不可用，请手动选择。');return;}
      control.value=entry.proposedValue;input({target:control});control.focus();
      status('已填入最终认定，仍可修改。');return;
    }
    if(purpose==='WORK'&&button.hasAttribute('data-nr-final-preview')&&state.review?.capabilities?.finalize&&state.finalDraft){const draftKey=JSON.stringify(state.finalDraft);busy=true;try{const result=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/preview`,{method:'POST',body:{revision:state.review.revision,...state.finalDraft}});if(disposed)return;if(draftKey!==JSON.stringify(state.finalDraft)){status('预览期间输入已变化，请重新预览；当前输入已保留。');return;}state.finalPreview=result.preview;state.finalPolicyToken=result.preview.policyToken;if(result.preview.sourceFacts){if(state.finalDraft.sourceFactsToken!==result.preview.sourceFacts.token)state.finalDraft.sourceFactsReviewed=false;state.review.sourceFacts=result.preview.sourceFacts;if(result.preview.sourceFacts.token)state.finalDraft.sourceFactsToken=result.preview.sourceFacts.token;}state.message=result.preview.allocation?.available===false?'暂无法分配，请查看预览提示。':'只读分配预览已更新，尚未入账。';render();}catch(error){status(`${error.message}；终审输入已保留。`);}finally{finishBusy();}}
    if(purpose==='WORK'&&button.hasAttribute('data-nr-sync')&&state.review?.capabilities?.sync){busy=true;try{const result=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/sync`,{method:'POST',body:{}});state.finalization=result.finalization;state.message=statusOf(result.finalization);render();}catch(error){status(error.message);}finally{finishBusy();}}
  };
  const input=event=>{
    const field=event.target;
    if(field.name==='nrFilterDuty'){
      if(state.filterDuty===field.value)return;
      if(dirty||busy){
        field.value=state.filterDuty||'';
        status(dirty?'请先处理未提交内容，再切换事项范围。':'正在读取事项，请稍后切换。');
        return;
      }
      state.filterDuty=field.value;
      state.items=[];state.nextCursor=null;
      render();
      void refresh();
      return;
    }
    if(['nrFilterQuery','nrFilterState'].includes(field.name)){
      state[field.name==='nrFilterQuery'?'filterQuery':'filterState']=field.value;render();return;
    }
    if(['cancelCause','cancelReason','cancelConfirmed'].includes(field.name)&&!state.cancelRequest){state[field.name]=field.name==='cancelConfirmed'?field.checked:field.value;cancelDirty=true;syncDirty();}

    if(state.finalDraft && field.name.startsWith('final_')){
      const key=field.name.slice(6);
      if(key==='workAccepted')state.finalDraft.workAccepted=field.value===''?undefined:field.value==='true';
      else if(Object.hasOwn(state.finalDraft.decision,key)){
        state.finalDraft.decision[key]=field.value;
        if(purpose==='WORK'||state.review.id.startsWith('nrrev-'))field.classList?.toggle('nr-changed',key==='recognizedHours'
          ?field.value!==''&&Number(field.value)!==Number(state.review.application.requestedHours)
          :field.value!==state.review.application[key]);
      }else if(['reason','admissionDecision','sourceFactsReviewed'].includes(key)){
        state.finalDraft[key]=key==='sourceFactsReviewed'?field.checked:field.value;
      }else return;
      if(Object.hasOwn(state.finalDraft.decision,key)||key==='workAccepted'){
        state.finalPreview=null;state.finalPolicyToken=null;
        if(purpose==='WORK'&&state.review.sourceFacts?.changed){
          delete state.finalDraft.sourceFactsToken;state.finalDraft.sourceFactsReviewed=false;
          const checkbox=root.querySelector('[name="final_sourceFactsReviewed"]');
          if(checkbox)checkbox.checked=false;
        }
        const previewNode=root.querySelector('[data-nr-preview-result]');
        if(previewNode)previewNode.textContent='终审输入已变化，可重新预览。';
      }
      finalDirty=true;syncDirty();syncDecision();
    }
    const reviewField=field.name.match(/^field(Choice|Value)_(.+)$/);
    if(reviewField&&Object.hasOwn(reviewFieldLabels,reviewField[2])){
      const [,kind,key]=reviewField;
      const draft=state.fieldChoices[key]??={choice:key==='hours'?'':'accept'};
      if(kind==='Choice'&&draft.choice!==field.value){
        draft.choice=field.value;
        if(key==='hours'&&field.value!=='change')delete draft.value;
        opinionDirty=true;syncDirty();render();
        root.querySelector(field.value==='change'?`[name="fieldValue_${key}"]`:`[name="fieldChoice_${key}"]:checked`)?.focus?.();
      }else if(kind==='Value'&&draft.value!==field.value){
        draft.value=field.value;delete draft.clientId;opinionDirty=true;syncDirty();
      }
      return;
    }
    if(field.name==='hourChoice'&&state.hourChoice!==field.value){
      state.hourChoice=field.value;opinionDirty=true;syncDirty();render();
      root.querySelector('[name="hourChoice"]:checked')?.focus?.({preventScroll:true});
      return;
    }
    if(field.name==='hours'||field.name==='basis'){if(field.name==='hours'&&purpose==='WORK')state.hourChoice='change';state[field.name]=field.value;opinionDirty=true;syncDirty();}
    if(field.name==='suggestionField'&&state.suggestionField!==field.value){state.suggestionField=field.value;state.suggestionValue='';suggestionDirty=true;syncDirty();render();}
    if(['suggestionValue','suggestionReason','privacyAcknowledged'].includes(field.name)){state[field.name]=field.name==='privacyAcknowledged'?field.checked:field.value;suggestionDirty=true;syncDirty();}
    if(field.name==='candidateSearch')state.candidateSearch=field.value;
    if(field.name==='finalizer'){state.finalizer=field.value;nominationDirty=true;syncDirty();}
    if(['replacePersonId','replacementAccountId','replaceReason'].includes(field.name)){
      const changed=state[field.name]!==field.value;state[field.name]=field.value;nominationDirty=true;syncDirty();
      if(field.name==='replacePersonId'&&changed){state.replacementAccountId='';render();}
    }
    if(field.name==='nominee'){
      const selected=new Set(state.nominees);if(field.checked)selected.add(field.value);else selected.delete(field.value);
      const people=[...selected].map(id=>state.candidates.find(person=>person.accountId===id)?.personId);
      if(selected.size>12||new Set(people).size!==people.length){field.checked=false;status('须指定12名不同人员，同一人员的多个账户不能重复占席。');return;}
      state.nominees=[...selected];nominationDirty=true;syncDirty();const count=root.querySelector('[data-nr-nominee-count]');if(count)count.textContent=`已选 ${selected.size}/12 人`;
    }
  };
  const submit=async event=>{
    if(event.target.matches('[data-nr-cancel]')){
      event.preventDefault();if(busy||purpose!=='WORK'||!state.review?.capabilities?.cancel)return;
      const voiding=state.review.capabilities.libraryEnabled;
      const reason=[state.cancelCause,state.cancelReason.trim()].filter(Boolean).join(' · ');
      if(!reason||voiding&&(!state.cancelCause||state.cancelCause==='其他'&&!state.cancelReason.trim())||!state.cancelConfirmed){status('请填写原因并确认关闭影响。');return;}
      if(!state.cancelRequest)state.cancelRequest={clientId:`cancel_${globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random().toString(36).slice(2)}`}`,revision:state.review.revision,reason};
      busy=true;render();const fieldset=root.querySelector('[data-nr-cancel] fieldset');fieldset.disabled=true;status('正在核对授权、版本及入账证据…');
      try{
        await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/cancel`,{method:'POST',body:state.cancelRequest});
        const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}`);
        if(!disposed){adopt(review);state.message=voiding?'报工已作废，历史记录保留。':'本轮评议已取消。';render();}
      }catch(error){if(!disposed){
        if([401,403,404].includes(error.status)){
          Object.assign(state,{review:null,items:[],hours:'',basis:'',history:[],candidates:[],finalizers:[],nominees:[],cancelCause:'',cancelReason:'',cancelConfirmed:false,cancelRequest:null,finalDraft:null,finalization:null,finalPreview:null,notifications:null,suggestionValue:'',suggestionReason:'',replaceReason:''});
          opinionDirty=nominationDirty=suggestionDirty=finalDirty=cancelDirty=false;syncDirty();state.message='当前访问资格已变化，事项内容已清除，请重新查询。';
        }else state.message=`${error.message}；取消请求已保留，可原样重试。`;
        render();}}finally{finishBusy();}return;
    }
    if(event.target.matches('[data-nr-finalize]')){
      event.preventDefault();if(busy||!state.review?.capabilities?.finalize||!state.finalDraft)return;
      if(!state.finalDraft.admissionDecision||(state.review.application.ruleBasedHours?typeof state.finalDraft.workAccepted!=='boolean':String(state.finalDraft.decision.recognizedHours).trim()==='')){status(purpose==='STANDARD'?'请明确认定工时并选择准入决定。':'请完成工时认定或评议结论，并选择准入意向。');return;}
      if(purpose==='WORK'&&state.review.sourceFacts?.changed&&(!state.finalDraft.sourceFactsToken||!state.finalDraft.sourceFactsReviewed||!state.finalDraft.reason.trim())){status('须先预览原工作事实差异，明确核实并说明本轮裁定依据。');return;}
      busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status(purpose==='STANDARD'?'正在办理标准终审…':'正在锁定本轮认定并核对入账条件…');
      try{const {finalization}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/finalize`,{method:'POST',body:{revision:state.review.revision,...state.finalDraft,...(purpose==='WORK'&&state.finalPolicyToken?{expectedPolicyToken:state.finalPolicyToken}:{})}});
        const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}`);if(!disposed){adopt(review,{preserveOpinion:true,preserveSuggestion:true,preserveNomination:true});state.finalization=finalization;state.message=`认定已锁定：${statusOf(finalization)}`;render();}
      }catch(error){status(`${error.message}；终审输入已保留，可用同内容重试。`);fieldset.disabled=false;}finally{finishBusy();}return;
    }
    if(event.target.matches('[data-nr-replace]')){
      event.preventDefault();if(busy||!state.review?.capabilities?.replaceSeat)return;
      const seat=state.review.seats.find(seat=>seat.personId===state.replacePersonId && !seat.submitted);
      if(!seat||!state.replacementAccountId||!state.replaceReason.trim()){status('请明确选择未提交席位、新人员，并填写替换原因。');return;}
      busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status('正在重新核对席位和资格…');
      try{const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/seats`,{method:'POST',body:{revision:state.review.revision,personId:state.replacePersonId,accountId:state.replacementAccountId,reason:state.replaceReason}});
        if(!disposed){adopt(review,{preserveOpinion:true,preserveSuggestion:true});state.message='席位已替换，原受理时间保持不变。';render();}
      }catch(error){status(`${error.message}；替换选择及其他草稿已保留。`);fieldset.disabled=false;}finally{finishBusy();}return;
    }
    if(event.target.matches('[data-nr-suggestion]')){
      event.preventDefault();if(busy||!state.review?.capabilities?.submitOpinion)return;
      if(!state.suggestionValue.trim()||!state.suggestionReason.trim()){status('请填写建议值和理由。');return;}
      if(purpose==='STANDARD'&&!state.privacyAcknowledged){status('请勾选保密确认。');return;}
      const key=JSON.stringify([state.suggestionField,state.suggestionValue,state.suggestionReason,state.privacyAcknowledged]);
      if(!pendingSuggestion||pendingSuggestion.key!==key)pendingSuggestion={key,clientId:`suggest_${globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random().toString(36).slice(2)}`}`};
      busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status('正在保存建议…');
      try{const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/suggestions`,{method:'POST',body:{clientId:pendingSuggestion.clientId,field:state.suggestionField,proposedValue:state.suggestionValue,reason:state.suggestionReason,...(purpose==='STANDARD'?{privacyAcknowledged:state.privacyAcknowledged}:{})}});
        if(!disposed){adopt(review,{preserveOpinion:true,preserveNomination:true});state.message='修改建议已记录。';render();}
      }catch(error){status(`${error.message}；建议草稿和本人意见均已保留。`);fieldset.disabled=false;}finally{finishBusy();}return;
    }
    if(event.target.matches('[data-nr-accept]')){
      event.preventDefault();if(busy||!state.review?.capabilities?.assign)return;
      if(state.nominees.length!==12||!state.finalizer){status('请明确选择12名不同人员和终审负责人。');return;}
      busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status('正在核对资格并受理…');
      try{const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/accept`,{method:'POST',body:{revision:state.review.revision,accountIds:state.nominees,finalizerAccountId:state.finalizer}});
        if(!disposed){adopt(review);state.message='受理成功，已记录指定人员和受理时间。';render();}
      }catch(error){status(`${error.message}；当前选择已保留。`);fieldset.disabled=false;}finally{finishBusy();}return;
    }
    if(event.target.matches('[data-nr-field-review]')){
      event.preventDefault();if(busy||!state.review?.capabilities?.submitOpinion)return;
      const choice=state.fieldChoices.hours?.choice;
      if(!state.review.application.ruleBasedHours&&!choice){status('请选择建议工时的评审意见');return}
      if(choice==='unable'&&!state.basis.trim()){status('请说明无法判断工时的原因');return}
      if(!confirmSubmission())return;
      const fieldChoices=Object.fromEntries(Object.keys(reviewFieldLabels).map(field=>{
        const draft=state.fieldChoices[field]??={choice:'accept'};
        if(field!=='hours'&&draft.choice==='change')draft.clientId??=`suggest_${globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random().toString(36).slice(2)}`}`;
        return [field,draft];
      }));
      const own=state.review.opinions.find(item=>item.accountId===accountId);
      const {requestedHours,ruleBasedHours}=state.review.application;
      const body={revision:own?.revision||0,fieldChoices,basis:state.basis};
      if(!ruleBasedHours&&choice!=='unable')body.hours=fieldChoices.hours.choice==='change'?fieldChoices.hours.value:requestedHours;
      busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status('正在提交评审…');
      try{
        const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/opinion`,{method:'POST',body});
        if(!disposed){adopt(review);state.message='';render();}
      }catch(error){status(error.message);fieldset.disabled=false;}finally{finishBusy();}
      return;
    }
    if(!event.target.matches('[data-nr-opinion]'))return;event.preventDefault();if(busy||!state.review?.capabilities?.submitOpinion)return;
    if(purpose==='WORK'&&suggestionDirty&&(state.suggestionValue.trim()||state.suggestionReason.trim())){
      status('请先提交字段修改建议，再提交本人意见。第12份意见将封闭本轮。');return;
    }
    if(purpose==='WORK'&&!state.review.application.ruleBasedHours&&!state.hourChoice){
      status('请明确选择认可原提报工时或建议修改工时。');return;
    }
    if(purpose==='WORK'&&!confirmSubmission())return;
    busy=true;const fieldset=event.target.querySelector('fieldset');fieldset.disabled=true;status('正在提交本人意见…');
    try{const own=state.review.opinions.find(item=>item.accountId===accountId);const {review}=await api(`/maintenance/nonroutine-reviews/${encodeURIComponent(state.review.id)}/opinion`,{method:'POST',body:{revision:own?.revision||0,...(state.review.application.ruleBasedHours?{}:{hours:purpose==='WORK'&&state.hourChoice==='accept'?state.review.application.requestedHours:state.hours}),basis:state.basis}});
      if(!disposed){adopt(review,{preserveSuggestion:true,preserveNomination:true});state.message='本人意见已保存。';render();}
    }catch(error){status(`${error.message}；当前输入已保留。`);fieldset.disabled=false;}finally{finishBusy();}
  };
  const unload=event=>{if(dirty){event.preventDefault();event.returnValue='';}};
  root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('change',input);root.addEventListener('submit',submit);globalThis.addEventListener('beforeunload',unload);render();refresh();
  return {refresh,hasUnsaved:()=>dirty,isBusy:()=>busy,destroy(){disposed=true;refreshQueued=false;sequence++;root.removeEventListener('click',click);root.removeEventListener('input',input);root.removeEventListener('change',input);root.removeEventListener('submit',submit);globalThis.removeEventListener('beforeunload',unload);}};
}
