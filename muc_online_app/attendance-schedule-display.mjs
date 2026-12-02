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
 if(input.scheduleConflict||raw.length!==points.length)return result('review','排班待核对',visible);
 if(!points.length){
  if(input.scheduleRestFlags?.length)return result('review','排班待核对');
  if(!Array.isArray(input.scheduleRestFlags))return result('unsynced','未同步');
  return result('unassigned','未排班');
 }
 if(oneDirection&&!points.some(point=>point.shiftId))return result('review','排班待核对');
 const labels=[...new Set(points.map(point=>names.get(scheduleShiftKey(point))||'班次名称未取得'))];
 return result('scheduled',labels.join('／'),visible);
}
