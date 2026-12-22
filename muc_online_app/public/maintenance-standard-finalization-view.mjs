import {NONROUTINE_CATEGORIES as categories,nonroutineCategoryLabel} from './maintenance-allocation-categories.mjs';
import {renderHourSummary} from './nonroutine-finalization-view.mjs?v=20261217-hours';
import {workspaceFacts} from './maintenance-workspace-ui.mjs?v=20261204-workspace-r3';
const labels={category:'类别',chapter:'ATA',title:'工作名称',workScope:'工作范围',recognizedHours:'认定工时'};
export function initialStandardFinalDraft(review){return {decision:{category:review.application.category,chapter:review.application.chapter,title:review.application.title,workScope:review.application.workScope,recognizedHours:''},reason:'',admissionDecision:''};}
export function standardFinalizationStatus(finalization){return finalization?.published?'标准已发布':finalization?.archived?'未纳入 · 已归档':finalization?'标准认定已锁定，尚未发布':'尚未认定';}
export function renderStandardSource(review,escape,finalization=null){
  const source=review.source||{},aircraft=source.aircraft||{},base=source.baseDefinition;
  const application=review.application||{};
  const aircraftLabel=definition=>definition.genericAircraft?'通用':(definition.aircraftCodes||[]).join('、')||'—';
  const comparison=base?[
    ['类别',base.category,application.category],['ATA',base.chapter,application.chapter],
    ['工作名称',base.title,application.title],['工作范围',base.workScope,application.workScope],
    ['标准工时',base.standardHours,application.requestedHours],['适用机型',aircraftLabel(base),aircraftLabel(aircraft)]
  ].filter(([label,before,after])=>!(review.id?.startsWith('nrrev-')&&label==='适用机型')&&String(before??'')!==String(after??'')):[];
  const progress=review.state==='FINALIZED'?'已认定':review.state==='SEALED'?'待终审':review.state==='CANCELLED'?'已取消':review.state==='PENDING_ACCEPTANCE'?'待受理':'评议中';
  const revision=review.id?.startsWith('nrrev-');
  const admission=(revision?{INCLUDE:'纳入并发布',EXCLUDE:'不纳入 · 已归档'}:{PENDING:'待定',INCLUDE:'拟纳入',EXCLUDE:'不纳入'})[finalization?.admissionDecision];
  return `<section class="nr-review-card"><h4>待评版本与来源</h4>
    ${workspaceFacts([['待评版本',source.version==null?escape(source.versionId||'—'):'V'+escape(source.version)],...(review.id?.startsWith('nrrev-')?[]:[['适用机型',escape(aircraftLabel(aircraft))]]),['意见进度',escape(review.submittedCount??0)+'/12']])}
    ${base?`<details class="mw-disclosure" data-mw-disclosure="standard-diff-${escape(review.id)}"><summary>对照申请时的原标准版本 V${escape(base.version)}</summary>
      ${comparison.map(([name,before,after])=>`<div class="mw-panel"><strong>${name}</strong>${workspaceFacts([['原版本',escape(before??'—')],['待评版本',escape(after??'—')]])}</div>`).join('')||'<p>未发现定义变化。</p>'}</details>`:'<p class="mw-note">这是新增标准版本申请，无原已发布版本。</p>'}
    ${workspaceFacts([['评议认定',progress],[revision?'终审决定':'准入意向',admission||(review.state==='FINALIZED'?'待读取':'待认定')],['正式发布',finalization?.published?'已发布':review.state==='FINALIZED'&&!finalization?'待读取':'未发布']])}
    <details data-mw-disclosure="standard-source-${escape(review.id)}"><summary>查看申请依据与标识</summary><p class="nr-scope">${escape(source.requestReason||'—')}</p><p class="mw-note">标准 ${escape(source.standardId)} · 版本标识 ${escape(source.versionId)}</p></details>
  </section>`;
}
export function renderStandardFinalization(review,draft,finalization,escape){
  const revision=review.id?.startsWith('nrrev-');
  const privateArea=revision&&review.capabilities?.readAllOpinions?renderHourSummary(review,escape):review.capabilities?.readAllOpinions?`<section class="nr-review-card"><h4>授权审议区</h4>${(review.opinions||[]).map(opinion=>`<article>${escape(review.seats?.find(seat=>seat.personId===opinion.personId)?.personName||opinion.personId)} · ${escape(opinion.hours)} 小时<p class="nr-scope">${escape(opinion.basis)}</p></article>`).join('')}${review.statistics?`<p>参考均值 ${escape(review.statistics.trimmedMean)} 小时（去最高、最低各1项，分母10）；中位数 ${escape(review.statistics.median)} 小时。参考值不自动成为认定。</p>`:'<p>12份齐备后才显示参考统计。</p>'}</section>`:'';
  if(finalization)return privateArea+`<section class="nr-review-card"><h4>${escape(standardFinalizationStatus(finalization))}</h4>${Object.entries(labels).map(([key,label])=>`<p class="nr-scope">${label}：${escape(finalization.decision[key])}${key==='recognizedHours'?' 小时':''}</p>`).join('')}<p>${revision?(finalization.admissionDecision==='INCLUDE'?'纳入并发布':'不纳入 · 已归档'):'准入意向 · '+escape({PENDING:'待定',INCLUDE:'拟纳入',EXCLUDE:'不纳入'}[finalization.admissionDecision])}</p><p>标准认定不产生个人工时。</p>${finalization.reason?`<p class="nr-scope">裁定依据：${escape(finalization.reason)}</p>`:''}</section>`;
  if(!review.capabilities?.finalize||!draft)return privateArea;
  return privateArea+`<form data-nr-finalize><fieldset><legend>标准五项终审</legend><p>标准认定仅影响后续引用，不产生个人工时。</p>${Object.entries(labels).map(([key,label])=>`<label>${label}${key==='category'?`<select name="final_category">${categories.map(value=>`<option value="${value}" ${draft.decision[key]===value?'selected':''}>${value}</option>`).join('')}</select>`:key==='recognizedHours'?`<input name="final_recognizedHours" type="number" min="0" max="10000" step="0.1" value="${escape(draft.decision[key])}" required placeholder="明确输入，合法0可填写">`:`<textarea name="final_${key}" maxlength="${key==='chapter'?200:key==='title'?500:4000}" required>${escape(draft.decision[key])}</textarea>`}</label>`).join('')}<label>裁定依据${review.statistics?.validCount===0?'（必填）':'（改变申请定义时必填）'}<textarea name="final_reason" ${review.statistics?.validCount===0?"required":""} maxlength="4000">${escape(draft.reason)}</textarea></label> ${revision?`<h4>标准库准入决定</h4><div class="nr-decisions">${[['INCLUDE','纳入并发布'],['EXCLUDE','不纳入']].map(([value,label])=>`<label><input type="radio" name="final_admissionDecision" value="${value}" ${draft.admissionDecision===value?'checked':''} required>${label}<small>${value==='INCLUDE'?'发布本版，供后续引用':'归档本次认定，保留既有标准'}</small></label>`).join('')}</div><p data-zero-note hidden>零工时仅可归档，请填写裁定依据。</p><button class="btn" data-final-action type="submit" disabled>确认终审</button>`:`<label>终审决定<select name="final_admissionDecision" required><option value="">请明确选择</option>${([['PENDING','待定'],['INCLUDE','拟纳入'],['EXCLUDE','不纳入']]).map(([value,label])=>`<option value="${value}" ${draft.admissionDecision===value?'selected':''}>${label}</option>`).join('')}</select></label><button type="submit">确认标准终审</button>`}</fieldset></form>`;
}
