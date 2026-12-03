import {stamp,validPunch} from './attendance-rules.mjs';

export const scheduleShiftKey = point => JSON.stringify([point.shiftId,point.shiftVersion]);
export const versionedSchedulePoint = point => [point.shiftId,point.shiftVersion].every(value => /^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>0);

export function scheduleDisplay(day,names){
 const result=(status,label,points=[])=>({status,label,points});
 const input=day.input;
 if(!input?.covered||input.identityIssue||day.syncError)return result('unsynced','未同步');
 if(day.scheduleInterpretation?.kind==='rest_punch_not_work_schedule')return result('rest','休息');
 const raw=input.points||[];
 if(input.rest&&!input.scheduleConflict&&!raw.length)return result('rest','休息');
 const plans=raw.filter(point=>['OnDuty','OffDuty'].includes(point.type)&&stamp(point.planned));
 const oneDirection=new Set(plans.map(point=>point.type)).size===1;
 const actuals=new Set((input.punches||[]).filter(validPunch).map(punch=>punch.type+'|'+stamp(punch.actual)));
 const points=plans.filter(point=>{
  if(input.scheduleConflict)return !!point.shiftId;
  return !(oneDirection&&!point.shiftId&&!point.shiftVersion&&actuals.has(point.type+'|'+stamp(point.planned)));
 }).sort((a,b)=>a.planned-b.planned);
 const visible=points.map(({type,planned,planId})=>({type,planned,planId}));
 if(input.scheduleConflict){
  const review=result('review','排班待核对',visible);
  if(day.category==='未来日期')return review;
  const punches=new Map();
  for(const punch of input.punches||[]){
   const actual=stamp(punch.actual);
   if(!['OnDuty','OffDuty'].includes(punch.type)||!actual||!validPunch(punch))continue;
   const key=punch.type+'|'+actual;
   if(!punches.has(key))punches.set(key,{type:punch.type,planned:null,actual,status:'有效打卡（排班待核对）',rawStatus:[],reason:'钉钉返回有效实际打卡，排班冲突，未关联计划点'});
   const row=punches.get(key);
   if(punch.timeResult&&!row.rawStatus.includes(punch.timeResult))row.rawStatus.push(punch.timeResult);
  }
  if(punches.size)review.actualPunches=[...punches.values()].sort((a,b)=>a.actual-b.actual);
  return review;
 }
 if(raw.length!==points.length)return result('review','排班待核对',visible);
 if(!points.length){
  if(input.scheduleRestFlags?.length)return result('review','排班待核对');
  if(!Array.isArray(input.scheduleRestFlags))return result('unsynced','未同步');
  return result('unassigned','未排班');
 }
 if(oneDirection&&!points.some(point=>point.shiftId))return result('review','排班待核对');
 const labels=[...new Set(points.map(point=>names.get(scheduleShiftKey(point))||'班次名称未取得'))];
 return result('scheduled',labels.join('／'),visible);
}
