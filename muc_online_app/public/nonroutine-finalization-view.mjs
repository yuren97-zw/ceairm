import {NONROUTINE_CATEGORIES as categories,nonroutineCategoryLabel} from './maintenance-allocation-categories.mjs';
const mobileInputStyle="input,select,textarea{font-size:16px}";
const labels={category:'类别',chapter:'ATA',title:'工作名称',workScope:'工作描述',recognizedHours:'认定工时'};
const channelLabels={WAITING_REVIEW:'待评议',APPROVED_PENDING_SYNC:'已认定待同步',NEEDS_ATTENTION:'已认定，待处理',MERGED_CLOSED:'已合并到原阶段结果',ADJUSTED_CLOSED:'已追加确认补记',CANCELLED_CLOSED:'通道已取消'};
export function finalizationStatus(finalization){return channelLabels[finalization?.channel?.state]||'尚未认定';}
export function initialFinalDraft(review){return {decision:{category:review.application.category,chapter:review.application.chapter,title:review.application.title,workScope:review.application.workScope,...(review.application.ruleBasedHours?{}:{recognizedHours:''})},reason:'',admissionDecision:'',sourceFactsReviewed:false};}
export function renderFinalOriginal(review,escape){
  const app=review.application;
  const fields=[['工作类别',nonroutineCategoryLabel(app.category)],...(app.category==='拖机'?[['冻结分配工种',app.allocationRole||'主做（历史默认）']]:[]),['ATA 章节',app.chapter],['建议工时',app.requestedHours==null?(app.ruleBasedHours?'按规则计算':'未填写'):app.requestedHours+' 小时'],['工作标题',app.title],['工作描述',app.workScope],...(app.aircraftGroupName?[['提报机型组',app.aircraftGroupName]]:[])];
  return `<article class="nr-review-card"><div class="nr-final-head mw-subhead-row"><h4 class="mw-subhead">原始提报信息</h4><span class="mw-status mw-status--good">已评审 · ${escape(review.submittedCount)}/12</span></div>
    <dl class="nr-final-original">${fields.map(([label,value])=>`<div><dt>${label}</dt><dd class="nr-scope">${escape(value||'—')}</dd></div>`).join('')}</dl></article>`;
}
function readOnlyRoles(review,escape){
  const people=review.sourceParticipants||[];
  return `<details class="mw-subsection" data-mw-disclosure="roles-${escape(review.id)}"><summary>参与人员及核算角色</summary>
    <p class="mw-note">按原提报记录及冻结规则核算</p>${people.map(p=>`<p>${escape(p.personName||p.personId)} · ${escape(p.role)}</p>`).join('')}</details>`;
}
function allocationNotice(finalization){
  if(finalization.channel?.state!=='NEEDS_ATTENTION')return '';
  const code=finalization.attempts?.at(-1)?.detail?.code;
  const message={PERIOD_STATUS_UNKNOWN:'原账期状态未确认，请核对账期。',ALLOCATION_INPUTS_UNRESOLVED:'原提报分配规则无法匹配，请核对角色及冻结比例。',SOURCE_FACTS_UNAVAILABLE:'原工作记录不可读取，请核对来源。'}[code];
  return `<p role="status" class="nr-final-alert">${message||'工时尚未入账，请核对原报工、分配规则和账期。'}</p>`;
}
export function renderSourceFacts(facts,escape,approved=false){
 if(!facts)return '';
 if(!facts.available)return `<section class="nr-review-card" role="status"><h4 class="mw-subhead">原评议依据待核对</h4><p>${escape(facts.reason||'原工作事实不可读取')}。原申请和意见保留，不能据此入账。</p></section>`;
 if(facts.detached)return '<section class="nr-review-card"><p>原报工已撤销，继续依据原提报快照评议。</p></section>';
 if(!facts.changed)return '';
 const names={category:'类别',chapter:'ATA',title:'工作名称',workScope:'工作描述',date:'作业日期',aircraftNo:'机号',aircraftType:'机型'};
 return `<section class="nr-review-card" data-nr-source-facts><h4 class="mw-subhead">原评议依据已变化</h4><p>原提报快照和12人意见保留。${approved?'以上差异已在本轮记录核实；终审已锁定，后续变化须另行处理。':'本轮终审须核对变化并记录裁定依据，不开启第二轮。'}</p>${(facts.differences||[]).map(row=>row.field==='assignmentSources'?'<p>实际派工来源已变化，须核对来源关联。</p>':`<p>${escape(names[row.field]||row.field)}：<span class="nr-scope">${escape(row.field==='category'?nonroutineCategoryLabel(row.previous):row.previous)}</span> → <span class="nr-scope">${escape(row.field==='category'?nonroutineCategoryLabel(row.current):row.current)}</span></p>`).join('')}${facts.participantsChanged?`<p>${facts.participantIdentityChanged?'实际参与人已变化；终审不能增删原参与人，认定后仍须核对授权来源，不能直接入账。':'施工角色已变化，仍按原提报角色核算，请先核对报工记录。'}</p>`:''}</section>`;
}
function renderStandardProgress(finalization,escape){
  const admission={INCLUDE:finalization.standardProgress?.state==='PUBLISHED'?'纳入并发布':'拟纳入',EXCLUDE:'不纳入',PENDING:'待定'};
  const states={NOT_PREPARED:finalization.admissionDecision==='EXCLUDE'?'已归档':'尚未转标准',DRAFT:'已建立标准草稿，待独立准入',ADMISSION_PENDING:'独立准入待定',NOT_ADMITTED:'独立准入未通过',AWAITING_PUBLICATION:'已准入，待正式发布',SCHEDULED:'已发布，待生效',PUBLISHED:'已正式发布',INACTIVE:'关联标准已停用或撤回'};
  const progress=finalization.standardProgress;
  return `<p>标准库准入决定 · ${escape(admission[finalization.admissionDecision]||'—')}</p>${progress&&states[progress.state]?`<p>标准库办理进度 · ${states[progress.state]}</p>`:''}`;
}
export function renderFinalizationSection(review,draft,finalization,escape,preview=null,suggestionSummary=''){
  if (!review?.capabilities?.readAllOpinions) {
    if (!finalization) return '';
    const {decision,postingReceipt}=finalization;
    return `<section class="nr-review-card"><h4 class="mw-subhead">最终认定</h4>${Object.entries(labels).map(([key,label])=>`<p>${label} · ${escape((key==='category'?nonroutineCategoryLabel(decision[key]):decision[key])??'—')}</p>`).join('')}${decision.category==="拖机"?`<p>冻结分配工种 · ${escape(decision.allocationRole||"主做（历史默认）")}</p>`:""}<p>工时状态 · ${escape(finalizationStatus(finalization))}</p>${allocationNotice(finalization)}${renderStandardProgress(finalization,escape)}${postingReceipt?`<p>统计归属 ${escape(postingReceipt.statisticalMonth)}</p>`:''}</section>`;
  }
  const facts=preview?.sourceFacts||finalization?.sourceFacts||review.sourceFacts;
  const privateSection=renderHourSummary(review,escape);
  if(finalization){const receipt=finalization.postingReceipt;return privateSection+suggestionSummary+renderSourceFacts(facts,escape,finalization.sourceFactsAttestation?.token===facts?.token)+`<section class="nr-review-card"><h4 class="mw-subhead">${finalization.sourceFacts?.detached?'已锁定评议（原报工已撤销）':finalization.channel?.state==='CANCELLED_CLOSED'?'历史终审认定（评议已取消，未入账）':'已锁定终审'}</h4>${Object.entries(labels).map(([key,label])=>`<p>${label}：<span class="nr-scope">${escape((key==="category"?nonroutineCategoryLabel(finalization.decision[key]):finalization.decision[key])??"—")}</span></p>`).join('')}${finalization.decision.category==="拖机"?`<p>冻结分配工种 · ${escape(finalization.decision.allocationRole||"主做（历史默认）")}</p>`:""}<p>${escape(finalizationStatus(finalization))}</p>${allocationNotice(finalization)}${renderStandardProgress(finalization,escape)}${['SOURCE_FACTS_CHANGED_AFTER_FINALIZATION','SOURCE_FACTS_REQUIRE_VERIFICATION','SOURCE_FACTS_UNAVAILABLE'].includes(finalization.attempts?.at(-1)?.detail?.code)?'<p>原工作事实与已核实版本不同或不可读取，入账已挂起；本轮认定及原意见保留，不能以重试代替重新核对。</p>':''}${receipt?`<p>统计归属 ${escape(receipt.statisticalMonth)} · 办理账期 ${escape(receipt.handlingMonth)}</p>`:''}${finalization.reason?`<p class="nr-scope">裁定依据：${escape(finalization.reason)}</p>`:''}${review.capabilities.sync&&finalization.channel?.state!=='CANCELLED_CLOSED'?'<button type="button" data-nr-sync>核对并重试同步</button>':''}</section>`;}
  if(!review.capabilities.finalize||!draft)return privateSection+suggestionSummary;
  const invalidRoles=!review.sourceParticipants?.length||review.sourceParticipants.some(p=>!p.personId||!['主做','检验','辅助'].includes(p.role));
  const changed=facts?.changed;
  const issue=preview?.allocation && (!preview.allocation.available||preview.allocation.deliveryCompatible===false||['UNKNOWN','CLOSED'].includes(preview.allocation.period?.state));
  const fields={category:'最终工作类别',chapter:'最终 ATA 章节',title:'最终工作标题',workScope:'最终工作描述',recognizedHours:'最终认定工时（小时）'};
  const inputs=Object.entries(fields).filter(([key])=>key!=='recognizedHours'||!review.application.ruleBasedHours).map(([key,label])=>{
    const value=draft.decision[key]??'';
    const original=key==='recognizedHours'?review.application.requestedHours:review.application[key];
    const different=key==='recognizedHours'?value!==''&&Number(value)!==Number(original):value!==original;
    const attrs=`name="final_${key}" required class="${different?'nr-changed':''}"`;
    const control=key==='category'?`<select ${attrs}>${(review.reviewCategories||categories).map(v=>`<option value="${escape(v)}" ${value===v?'selected':''}>${escape(nonroutineCategoryLabel(v))}</option>`).join('')}</select>`
      :key==='recognizedHours'?`<input ${attrs} type="number" inputmode="decimal" min="0" max="10000" step="0.1" value="${escape(value)}" placeholder="请明确填写认定工时">`
      :`<textarea ${attrs} rows="${key==='workScope'?3:1}" maxlength="${key==='chapter'?200:key==='title'?500:4000}">${escape(value)}</textarea>`;
    return `<label>${label}${control}</label>`;
  }).join('');
  return privateSection+suggestionSummary+renderSourceFacts(facts,escape)+`<form data-nr-finalize class="nr-work-final mw-subform"><fieldset><legend>最终认定</legend>
    <div class="nr-final-inputs">${inputs}</div>
    ${review.application.ruleBasedHours?`<label>评议结论<select name="final_workAccepted" required><option value="">请选择</option><option value="true" ${draft.workAccepted===true?'selected':''}>通过</option><option value="false" ${draft.workAccepted===false?'selected':''}>未通过</option></select></label>`:''}
    <label>终审裁定依据${review.statistics?.validCount===0?"（必填）":""}<textarea name="final_reason" ${review.statistics?.validCount===0?"required":""} rows="2" maxlength="4000" placeholder="按需填写判定原因">${escape(draft.reason)}</textarea></label>
    ${review.capabilities.libraryEnabled===false?`<label>标准库准入意向<select name="final_admissionDecision" required><option value="">请选择</option>${[['INCLUDE','拟纳入'],['EXCLUDE','不纳入'],['PENDING','待定']].map(([key,text])=>`<option value="${key}" ${draft.admissionDecision===key?'selected':''}>${text}</option>`).join('')}</select></label>`:`<h4 class="mw-subhead">标准库准入决定</h4><div class="nr-decisions">${[['INCLUDE','纳入并发布'],['EXCLUDE','不纳入']].map(([value,label])=>`<label><input type="radio" name="final_admissionDecision" value="${value}" ${draft.admissionDecision===value?'checked':''} required>${label}<small>${value==='INCLUDE'?'立即生效，供后续同类工作选用。':'仅用于本次核算，保留评议及终审记录。'}</small></label>`).join('')}</div><p data-zero-note hidden>零工时保留有效工作记录，不增加工时，请填写裁定依据。</p>`}
    ${invalidRoles?'<p class="nr-final-alert" role="alert">原提报人员或角色不完整，请核对报工记录。</p>':readOnlyRoles(review,escape)}
    <details data-mw-disclosure="preview-${escape(review.id)}" ${changed||issue||preview?'open':''}><summary>工时分配及差异预览</summary>
      <button type="button" data-nr-final-preview>只读预览分配与差异</button><div data-nr-preview-result>${preview?renderAllocationPreview(preview,escape):'预览不写入认定或工时。'}</div></details>
    ${changed?`<label><input name="final_sourceFactsReviewed" type="checkbox" ${draft.sourceFactsReviewed?'checked':''} required> 已核对以上原工作事实变化，本轮裁定依据已说明</label>`:''}
    <p role="status" data-nr-final-status></p>
    <p class="mw-note">锁定后不可修改。分配异常将保留认定并提示待处理。</p>
    <div class="form-actions mw-form-actions"><button class="btn" type="submit" data-final-action data-blocked="${Boolean(invalidRoles||facts?.available===false)}" disabled>确认终审</button></div></fieldset></form>`;
}
export function renderAllocationPreview(preview,escape){
  const allocation=preview.allocation;
  return `<section class="nr-review-card"><h4 class="mw-subhead">只读预览，尚未入账</h4><p>分配版本沿用正式提报快照；后台新比例仅用于新提报。</p>${preview.configDrift?'<p>配置版本已独立变化（只读提示）：分配仍按原提报冻结比例执行；启用新版本须按制度另行批准。</p>':''}<p>策略 ${escape(preview.policy.strategy)} · 版本 ${escape(preview.policy.version??'未决')}</p><p>完整策略${preview.policyChanged?'有变化':'无变化'}；参与角色${preview.rolesChanged?'有变化':'无变化'}</p>${preview.differences.map(item=>`<p>${escape(labels[item.field]||item.field)}：${escape(item.originalValue)} → ${escape(item.proposedValue)}</p>`).join('')}
    ${allocation.available?allocation.allocations.map(item=>`<p>${escape(item.personName||item.personId)} · 核算角色 ${escape(item.role)} · ${escape(item.hours)} 小时</p>`).join(''):`<p>暂无法分配：${escape(allocation.reason)}</p>`}${allocation.deliveryCompatible===false?'<p>当前角色数量与原结果结构不兼容：此处只读计算可用，正式认定后仍须待处理，不会据此直接入账。</p>':''}${allocation.period?`<p>原账期 ${escape(allocation.period.month)} · ${escape({OPEN:'开放',CLOSED:'封账',UNKNOWN:'未确认'}[allocation.period.state]||allocation.period.state)}</p>`:''}<p>输入或策略变化后须重新核对，预览不是入账凭据。</p></section>`;
}

export function renderHourSummary(review,escape){
  const stats=review.statistics;
  const hourCounts=new Map();
  for (const opinion of review.opinions||[]) {
    if (opinion.hours!=null) hourCounts.set(opinion.hours,(hourCounts.get(opinion.hours)||0)+1);
  }
  const grouped=[...hourCounts].sort(([a],[b])=>a-b);
  const showHours=value=>value==null?'—':Number.isInteger(value)?value.toFixed(1):String(value);
  return `<section class="nr-review-card"><h4 class="mw-subhead">工时评议汇总</h4>${grouped.length&&review.application.requestedHours!=null?`<p class="mw-note">${hourCounts.get(Number(review.application.requestedHours))||0} 人与原建议工时一致</p>`:''}
    ${review.application.ruleBasedHours?'<p class="mw-note">工时按规则计算，个人建议详见评议明细。</p>':''}
    ${grouped.length||stats?`<dl class="nr-hour-summary">
      ${review.application.aircraftGroupName?`<div><dt>提报机型组</dt><dd>${escape(review.application.aircraftGroupName)}</dd></div>`:""}
      <div><dt>原建议工时</dt><dd>${escape(showHours(review.application.requestedHours))} 小时</dd></div>
      ${stats?.median!=null?`<div><dt>${stats.mean!=null?'平均值':'去极值均值'}</dt><dd>${escape(showHours(stats.mean??stats.trimmedMean))} 小时</dd></div><div><dt>中位数</dt><dd>${escape(showHours(stats.median))} 小时</dd></div>`:''}
    </dl>`:''}
    ${grouped.length?`<ul class="nr-hour-distribution" aria-label="工时意见分布">${grouped.map(([hours,count])=>`
      <li><span>${escape(showHours(hours))} 小时</span><progress value="${count}" max="${Math.max(review.submittedCount||0,review.opinions.length)}" aria-label="${escape(hours)} 小时，${count} 人"></progress><span>${count} 人</span></li>
    `).join('')}</ul>`:''}
    ${!stats&&review.submittedCount===12?'<p class="mw-note">12 人已评议，有效工时 '+(review.opinions||[]).filter(o=>o.hours!=null).length+' 份，未满 12 份不计算汇总指标。</p>':''}
    ${stats?.unableCount?`<p class="mw-note">有效工时意见 ${stats.validCount} 人 · 无法判断 ${stats.unableCount} 人</p>`:''}
    ${stats?`<p class="mw-note">${stats.validCount===0?'无人给出工时数值，请独立认定并填写裁定依据。':stats.validCount<3?'有效意见不足，仅展示个人意见。':stats.validCount<5?'样本较少，展示算术平均值和中位数。':'去最高、最低各1项，分母'+((stats.validCount??12)-2)}</p>`:''}
    <details class="mw-disclosure nr-original-opinions mw-subsection" data-mw-disclosure="opinions-${escape(review.id)}"><summary>评议明细及依据（${escape(review.opinions?.length||0)} 人）</summary>${(review.opinions||[]).map(opinion=>`<article><strong>${escape(review.seats?.find(seat=>seat.personId===opinion.personId)?.personName||opinion.personId)}</strong>${opinion.fieldChoices?.hours?.choice==="unable"?" · 无法判断":opinion.hours==null?"":` · ${escape(opinion.hours)} 小时`}${opinion.hours==null&&opinion.fieldChoices?.hours?.choice==='change'? `<p>评议员建议工时 ${escape(opinion.fieldChoices.hours.value)} 小时</p>`:''}<p class="nr-scope">${escape(opinion.basis)}</p></article>`).join('')}</details>
  </section>`;
}
