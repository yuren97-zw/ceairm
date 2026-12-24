// Stable category identifiers; the historical tow identifier survives only for
// matching existing sources, snapshots and reports. It is not a monetary rule.
export const SINGLE_ROLE_CATEGORY='拖机';
export const NONROUTINE_CATEGORY_STRATEGIES=Object.freeze({
 '工卡指令':'ROLE_COMBINATION','单项工作':'ROLE_COMBINATION',[SINGLE_ROLE_CATEGORY]:'EQUAL',
 '三方附加':'EQUAL','试车':'EQUAL','人工除冰':'UNDECIDED','联合除冰':'UNDECIDED','其他':'UNDECIDED'
});
export const NONROUTINE_CATEGORIES=Object.freeze(Object.keys(NONROUTINE_CATEGORY_STRATEGIES));
export const ACTIVE_NONROUTINE_CATEGORIES=Object.freeze(['工卡指令','单项工作',SINGLE_ROLE_CATEGORY,'试车']);
export function isActiveNonroutineCategory(category){return ACTIVE_NONROUTINE_CATEGORIES.includes(normalizeNonroutineCategory(category));}
export function assertActiveNonroutineCategory(category,{previousCategory}={}){
 const key=normalizeNonroutineCategory(category);
 if(!isActiveNonroutineCategory(key)&&(!Object.hasOwn(NONROUTINE_CATEGORY_STRATEGIES,key)||key!==normalizeNonroutineCategory(previousCategory)))
  throw Object.assign(Error('此类别暂不开放新增、选用、导入或派工，仅保留历史及原在途工作'),{status:409});
 return key;
}
export function singleRoleFields(category,value){
 const allocationRole=normalizeSingleRole(normalizeNonroutineCategory(category),value);
 return allocationRole?{allocationRole}:{};
}
export const NONROUTINE_COMBINATION_CATEGORIES=Object.freeze(['工卡指令','单项工作']);
export const NONROUTINE_ROLES=Object.freeze(['主做','检验','辅助']);
export function normalizeNonroutineCategory(value){
 const name=String(value??'').normalize('NFKC').trim();
 return name==='工时平均分配'||name==='周检'?SINGLE_ROLE_CATEGORY:name;
}
export const nonroutineCategoryLabel=category=>category===SINGLE_ROLE_CATEGORY?'工时平均分配':category;
export function normalizeSingleRole(category,value=''){
 const role=String(value??'').trim();
 if(category!==SINGLE_ROLE_CATEGORY){if(role)throw Error('仅工时平均分配类可以指定单一工种');return null;}
 if(role&&!NONROUTINE_ROLES.includes(role))throw Error('请选择有效的单一工种');
 return role||'主做';
}
export function nonroutineRolesForCategory(category,singleRole,{testRunSorties=false}={}){
 if(category==='试车'&&testRunSorties)return ['辅助'];
 if(category===SINGLE_ROLE_CATEGORY)return [normalizeSingleRole(category,singleRole)];
 return NONROUTINE_ROLES;
}

export function assertManagedSingleRoleSource(category,{existingCategory=null,managed=false}={}){
 if(normalizeNonroutineCategory(category)===SINGLE_ROLE_CATEGORY&&!managed&&normalizeNonroutineCategory(existingCategory)!==SINGLE_ROLE_CATEGORY)
  throw Object.assign(Error('新均分工作请从标准库选择适用项目，或新增未收录工作进入评议；不能直接填写工时'),{status:409});
}
export function rejectRetiredTowAmount(rows){
 if(rows.some(row=>String(row?.rule_type||row?.ruleType||'').trim()==='nonroutineCategoryHours'))
  throw Object.assign(Error('旧默认金额入口已停用，请使用非例行工作库'),{status:409});
}
