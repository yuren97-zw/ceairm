const e=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const fmt=v=>v==null?'待核实':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2});
const rate=v=>v==null?'待核实':Number(v).toFixed(2);
const labels={confirmed:'已确认工时',routine:'例行工时',nonroutine:'非例行工时',rate:'人班均工时',release:'放行架次',trial:'试车架次',pending:'待复核工时',opportunities:'本月维修机会',handover:'待接收交接',reviews:'未完成评议',corrections:'更正与绩效同步待核实',outstanding:'待处理维修机会',person:'成员工作明细'};
const detail=(metric,value,unit='',extra='',personId='')=>'<button type="button" class="mgmt-number" data-mgmt-detail="'+e(metric)+'"'+(personId?' data-mgmt-person="'+e(personId)+'"':'')+' aria-label="'+e(labels[metric]||metric)+'，查看明细"><strong>'+e(value)+'</strong>'+(unit?'<small>'+e(unit)+'</small>':'')+extra+'</button>';
const card=(metric,value,unit,note)=>'<article class="mgmt-card"><span>'+e(labels[metric])+'</span>'+detail(metric,value,unit)+'<small>'+e(note)+'</small></article>';
const box=(name,body,extra='')=>'<section class="mgmt-box '+extra+'"><h3>'+e(name)+'</h3>'+body+'</section>';
const item=(key,value,unit='')=>'<div class="mgmt-kv"><span>'+e(labels[key])+'</span>'+detail(key,fmt(value),unit)+'</div>';
const opt=(v,l,chosen)=>'<option value="'+e(v)+'" '+(v===chosen?'selected':'')+'>'+e(l)+'</option>';
export function maintenanceAttributionPolicyText(data={}){
 const date=/^\d{4}-\d{2}-\d{2}$/.test(data.administrativeAttributionEffectiveDate||'')?data.administrativeAttributionEffectiveDate:'';
 const basis=data.administrativeAttributionRangeBasis;
 let policy='统计班组归属口径待核实。';
 if(basis==='LEGACY')policy=date?'本期早于 '+date+' 的行政班组生效日，沿用历史原口径。':'行政班组新口径尚未启用，沿用历史原口径。';
 else if(basis==='MIXED'&&date)policy='行政班组口径自 '+date+' 起生效；本期跨生效日，历史原口径与行政班组分列。';
 else if(basis==='ADMINISTRATIVE'&&date)policy='行政班组口径自 '+date+' 起生效；本期按作业日行政班组统计。';
 const legacy=Number(data.teamAttributionLegacyCount)||0,unresolved=Number(data.teamAttributionUnresolvedCount)||0;
 if(Number.isSafeInteger(legacy)&&legacy>0)policy+=' 历史原口径 '+legacy+' 条，保留原记录。';
 if(Number.isSafeInteger(unresolved)&&unresolved>0)policy+=' 行政归属待核实 '+unresolved+' 条，不推断班组。';
 if(!legacy&&!unresolved&&Number(data.teamAttributionFallbackCount)>0)policy+=' 部分记录归属口径待核实。';
 return policy;
}
export function maintenanceAttributionRowText(row={},context={}){
 if(row.teamAttributionBasis==='LEGACY')return '历史原口径 · 保留原记录';
 if(row.teamAttributionBasis==='UNRESOLVED')return '行政归属待核实 · 不推断班组';
 const notes=[];
 if(Number(row.teamAttributionLegacyCount)>0)notes.push('历史原口径');
 if(Number(row.teamAttributionUnresolvedCount)>0)notes.push('行政归属待核实');
 if(notes.length)return notes.join(' / ');
 if(row.teamAttributionFallback!==true&&!(Number(row.teamAttributionFallbackCount)>0))return '';
 if(context.administrativeAttributionRangeBasis==='LEGACY')return '历史原口径';
 if(context.administrativeAttributionRangeBasis==='ADMINISTRATIVE')return '行政归属待核实';
 if(context.administrativeAttributionRangeBasis==='MIXED')return '含历史原口径/行政归属待核实';
 return '归属口径待核实';
}
const sortColumns=[['name','人员 / 班组'],['role','岗位'],['effectiveShifts','有效人班'],['routine','例行 h'],['nonroutine','非例行 h'],['confirmed','合计 h'],['rate','人班均 h'],['release','放行'],['trial','试车'],['pending','待复核 h']];
function pageControls(data,attr='data-mgmt-page'){
 return '<div class="mgmt-page-control"><button type="button" '+attr+'="'+Math.max(1,data.page-1)+'" '+(data.page<=1?'disabled':'')+'>上一页</button><span>'+e(data.page)+' / '+Math.max(1,Math.ceil(data.total/data.pageSize))+' · 共 '+e(data.total)+' 项</span><button type="button" '+attr+'="'+(data.page+1)+'" '+(data.page*data.pageSize>=data.total?'disabled':'')+'>下一页</button></div>';
}
export function renderManagementDashboard(data,ui,locations=[]){
 if(!data)return '<div class="maintenance-data-placeholder" role="status"><strong>'+e(ui.loading?'正在读取管理看板':ui.error||'尚未读取数据')+'</strong>'+(ui.error?'<button type="button" data-mgmt-refresh>重新读取</button>':'')+'</div>';
 const team=data.view==='team'||!!data.team,n=data.summary,groupView=data.view==='group',workshopAll=groupView&&!data.team;
 const scopeOptions=(groupView?opt('','授权车间',data.team):'')+data.teams.map(x=>opt(x,x,data.team)).join('');
 const controls='<div class="mgmt-filters">'+(data.departments?.length>1?'<label>车间<select id="mgmtDepartment">'+data.departments.map(x=>opt(x.id,x.name,data.departmentId)).join('')+'</select></label>':'')+'<label>统计班组<select id="mgmtTeam">'+scopeOptions+'</select></label><label>地点<select id="mgmtLocation">'+opt('','全部',data.location)+locations.map(x=>opt(x.id,x.name,data.location)).join('')+'</select></label><button type="button" data-mgmt-export '+(!data.exportAllowed?'disabled':'')+'>导出明细</button></div><p class="mgmt-subtitle">统计截至 '+e(data.cutoff)+' · 仅当前授权范围 · 工时、放行和试车独立计量。</p>';
 const fallbackNote='<p class="mgmt-subtitle">'+e(maintenanceAttributionPolicyText(data))+'</p>';
 const header='<div class="mgmt-title"><strong>'+e(groupView?(data.team?'车间 · '+data.team+'明细':(data.departments?.find(x=>x.id===data.departmentId)?.name||'授权车间')+' · 运行管理看板'):(data.team||'班组')+' · 履职看板')+'</strong><span>'+e(data.month)+' · '+e(data.periodState||'账期状态待核实')+'</span></div>';
 const kpis='<div class="mgmt-kpis">'+card('confirmed',fmt(n.confirmed),'h','例行 '+fmt(n.routine)+' · 非例行 '+fmt(n.nonroutine))+card('rate',rate(n.rate),n.rate==null?'':'h',n.rate==null?'实际人班依据待核实':'按可核验有效人班归一')+card('release',fmt(n.release),'架次','独立计量')+card('trial',fmt(n.trial),'架次','独立于放行，辅助工时已计非例行')+'</div>';

 const composition='<div class="mgmt-composition"><div class="mgmt-stack" role="img" aria-label="已确认工时构成"><i style="width:'+Math.max(0,Math.min(100,n.confirmed>0?n.routine/n.confirmed*100:0))+'%"></i><b></b></div><div class="mgmt-composition-legend"><span>例行 '+detail('routine',fmt(n.routine),'h')+'</span><span>非例行 '+detail('nonroutine',fmt(n.nonroutine),'h')+'</span></div><div class="mgmt-alert">'+['pending','reviews','corrections'].map(k=>'<span>'+e(labels[k])+' '+detail(k,fmt(k==='pending'?n.pending:data.pending[k]),k==='pending'?'h':'项')+'</span>').join('')+'</div></div>';
 const comparable=data.groups.length>0&&data.groups.every(g=>g.rate!=null)&&n.rate!=null;
 const summaryChart='<div class="mgmt-bar-list"><p class="mgmt-subtitle">车间人班均 '+e(rate(n.rate))+'；缺少可核验依据不作相对排名。</p>'+data.groups.map(g=>'<button type="button" class="mgmt-bar-row" data-mgmt-team="'+e(g.team)+'"><span>'+e(g.team)+'</span><span class="mgmt-bar-track"><i style="width:'+Math.max(0,Math.min(100,comparable&&n.rate>0?g.rate/Math.max(n.rate*1.5,g.rate)*100:g.confirmed>0?g.confirmed/Math.max(1,...data.groups.map(x=>x.confirmed))*100:0))+'%"></i></span><span>'+e(!comparable?fmt(g.confirmed)+'h':rate(g.rate)+'h/班')+'</span></button>').join('')+'<small>人班均不可比时展示绝对确认工时，不据此评价。</small></div>';
 // Opportunities are counted only once for the authorized whole workshop.
 // A selected administrative team is a personnel/credit scope, not an opportunity owner.
 const workshopOpportunityItems=workshopAll?([
   ['opportunities',data.shift?.counts?.opportunities],['outstanding',data.pending.opportunities]
 ].filter(([,value])=>Number.isFinite(value)).map(([metric,value])=>item(metric,value,'项')).join('')):'';
 const supervision=workshopOpportunityItems+['pending','reviews','corrections','handover'].map(k=>item(k,k==='pending'?n.pending:data.pending[k],k==='pending'?'h':'项')).join('');
 const columns=team?sortColumns.concat([['attention','关注提示']]):sortColumns.filter(([k])=>k!=='role').map(([k,v])=>[k,k==='name'?'统计班组':v]);
 const head=columns.map(([key,label])=>key==='attention'?'<th scope="col">关注提示</th>':'<th scope="col" aria-sort="'+(ui.sort===key?(ui.order==='asc'?'ascending':'descending'):'none')+'"><button type="button" class="mgmt-sort" data-mgmt-sort="'+e(key)+'">'+e(label)+' <span aria-hidden="true">'+(ui.sort===key?(ui.order==='asc'?'▲':'▼'):'↕')+'</span></button></th>').join('');
 const personName=row=>team?'<button type="button" class="mgmt-link" data-mgmt-detail="person" data-mgmt-person="'+e(row.personId)+'">'+e(row.name)+'</button> <small>'+e(row.team)+'</small>':'<button type="button" class="mgmt-link" data-mgmt-team="'+e(row.team)+'">'+e(row.team)+'</button>';
 const cell=(row,key)=>key==='name'?personName(row):key==='role'?e(row.role):key==='attention'?e(row.rate==null?'人班依据待核实':row.attention):e(key==='rate'?rate(row.rate):fmt(row[key]));
 const table='<div class="mgmt-table-wrap"><table class="mgmt-table"><thead><tr>'+head+'</tr></thead><tbody>'+data.rows.map(row=>'<tr>'+columns.map(([k])=>'<td>'+cell(row,k)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const mobile='<div class="mgmt-mobile-list">'+data.rows.map(row=>'<article class="mgmt-member"><div>'+personName(row)+(team?'<small>'+e(row.role)+'</small>':'')+'</div><div><strong>确认 '+e(fmt(row.confirmed))+' h</strong><span>人班均 '+e(rate(row.rate))+'</span></div><div><span>例行 '+e(fmt(row.routine))+'h · 非例行 '+e(fmt(row.nonroutine))+'h</span><span>待复核 '+e(fmt(row.pending))+'h</span></div><div><span>放行 / 试车 '+e(fmt(row.release))+' / '+e(fmt(row.trial))+'</span>'+(team?'<span>有效人班 '+e(fmt(row.effectiveShifts))+'</span>':'')+'</div></article>').join('')+'</div>';
 const listControls='<div class="mgmt-list-controls"><label class="mgmt-mobile-sort"><select id="mgmtSort" aria-label="排序指标">'+columns.filter(([k])=>k!=='attention').map(([k,v])=>opt(k,v,ui.sort)).join('')+'</select></label><button type="button" class="mgmt-mobile-sort" data-mgmt-sort="'+e(ui.sort||'confirmed')+'">'+(ui.order==='asc'?'升序 ↑':'降序 ↓')+'</button>'+(team?'<select aria-label="岗位" id="mgmtRole">'+opt('','全部岗位',ui.role)+['放行','维修','未核实'].map(x=>opt(x,x,ui.role)).join('')+'</select>':'')+'<input id="mgmtSearch" aria-label="搜索" placeholder="搜索'+(team?'成员':'班组')+'" value="'+e(ui.search||'')+'"><button type="button" data-mgmt-search>查询</button><button type="button" class="mgmt-mobile-export" data-mgmt-export '+(!data.exportAllowed?'disabled':'')+'>导出明细</button></div>';
 const list=box(team?'成员工作量及公平性':'统计班组工作量对账',listControls+(data.rows.length?table+mobile: '<p class="mgmt-empty">没有对应记录</p>')+pageControls(data)+'<p class="mgmt-subtitle">'+e(data.coverageReason)+'。按同岗位、资格及实际参与核对，不自动排名或奖惩。</p>');
 const focus=box(groupView?'车间干部关注事项':'班组长关注事项','<div class="mgmt-kv"><span>工作量差异</span><small>核实同岗位、资格与实际参与</small></div>'+item('handover',data.pending.handover,'项')+item('reviews',data.pending.reviews,'项')+item('corrections',data.pending.corrections,'项'));
 return '<div class="mgmt-dashboard '+(groupView?'mgmt-workshop':'mgmt-team')+'">'+controls+fallbackNote+header+'<div class="mgmt-layout">'+kpis+(groupView?'<div class="mgmt-operation">'+box('班组工作量对比',summaryChart)+box('车间运行监督',supervision)+'</div>':'<div class="mgmt-operation">'+box('本月工时构成与待处理',composition)+'</div>')+'</div>'+list+focus+'</div>';
}
export function renderManagementDetail(data){
 const m=data.metric,label=labels[m]||'数据明细';
 const unit=['confirmed','routine','nonroutine','pending'].includes(m)?'小时':['trial','release'].includes(m)?'架次':m==='rate'?'小时/班':'项';
 const sum=m==='person'?'':(' · 汇总 '+fmt(data.sum)+' '+unit);
 const opportunity=m==='opportunities'||m==='outstanding';
 const content=data.items.map(x=>'<article class="mgmt-detail-row"><div><strong>'+e(x.title||label)+'</strong><strong>'+e(fmt(x.amount))+'</strong></div><p>'+[x.date,x.aircraftNo,x.flightNo,x.status].filter(Boolean).map(e).join(' · ')+'</p><p>'+[x.name,opportunity?'':x.team,x.role].filter(Boolean).map(e).join(' · ')+'</p>'+(!opportunity&&maintenanceAttributionRowText(x,data)?'<p class="mgmt-subtitle">'+e(maintenanceAttributionRowText(x,data))+'</p>':'')+'<small>记录：'+e(x.id)+'</small></article>').join('');
 return '<div class="mgmt-detail-title"><h2>'+e(label)+'</h2><button type="button" data-mgmt-close aria-label="关闭">×</button></div><p class="mgmt-subtitle">'+e(data.month)+' · '+e(data.team||'授权车间')+' · '+e(data.total)+' 条'+e(sum)+'</p>'+(data.note?'<p class="mgmt-subtitle">'+e(data.note)+'</p>':'')+'<div class="mgmt-detail-content">'+(content||'<p class="mgmt-empty">暂无对应明细</p>')+'</div>'+pageControls(data,'data-mgmt-detail-page');
}
