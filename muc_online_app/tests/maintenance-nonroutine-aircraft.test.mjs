import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { aircraftScopeMatches, nonroutineAircraftGroup, sameAircraftScope } from '../maintenance-nonroutine-aircraft.mjs';
import { NONROUTINE_SELECTION_SCHEMA, createNonroutineSelections } from '../maintenance-nonroutine-selections.mjs';
import { STANDARD_EFFECTIVE_REFRESH_SCHEMA, createStandardEffectiveRefresh } from '../maintenance-standard-effective-refresh.mjs';

function configuration() {
  return {groups:[
    {id:'a320',name:'A320 系列',codes:['325','A321'],enabled:true},
    {id:'b737',name:'737 系列',codes:['B737'],enabled:true}
  ]};
}

test('exact and group scopes require unique configured membership without growing the frozen scope', () => {
  const config=configuration();
  const generic={genericAircraft:true,aircraftCodes:[]};
  const exact={genericAircraft:false,aircraftCodes:['325']};
  const group={genericAircraft:false,aircraftCodes:nonroutineAircraftGroup(config,'a320').aircraftGroupCodes};
  for(const [code,expected] of [['325',[true,true,true]],['A321',[true,false,true]],['B737',[true,false,false]],['XYZ',[true,false,false]],['',[true,false,false]]]){
    assert.deepEqual([generic,exact,group].map(scope=>aircraftScopeMatches(scope,code,config)),expected);
  }
  assert.equal(aircraftScopeMatches({genericAircraft:false,aircraftCodes:[]},'325',config),false);
  config.groups[0].codes.push('32N');
  config.groups[0].name='空客系列';
  assert.equal(aircraftScopeMatches(group,'32N',config),false);
  assert.equal(aircraftScopeMatches(group,'325',config),true);
  config.groups[1].codes.push('325');
  assert.equal(aircraftScopeMatches(group,'325',config),false);
  assert.equal(aircraftScopeMatches(exact,'325',config),false);
  assert.equal(sameAircraftScope(group,{...group,aircraftCodes:[...group.aircraftCodes].reverse()}),true);
  assert.equal(sameAircraftScope(group,exact),false);
});

test('unlisted selections freeze a real group and revalidate it before use', t => {
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(NONROUTINE_SELECTION_SCHEMA);
  const config=configuration();
  const service=createNonroutineSelections({db,clock:()=> '2026-12-20',match:()=>({status:'UNLISTED'}),
    requireGroup:id=>nonroutineAircraftGroup(config,id)});
  const actor={id:'tester'},flight={id:'synthetic',aircraft_type:'325'};
  const payload={selectionId:'sel-'+'a'.repeat(36),entryPoint:'dispatch',category:'单项工作',
    chapter:'12',title:'合成工作',workScope:'合成范围',requestedHours:2};
  for(const aircraftGroupId of ['', '325','不存在']){
    assert.throws(()=>service.register(flight,actor,{...payload,aircraftGroupId}),/可用的机型组/);
  }
  assert.equal(db.prepare('select count(*) as n from maintenance_nonroutine_selections').get().n,0);
  const saved=service.register(flight,actor,{...payload,aircraftGroupId:'b737'});
  assert.equal(saved.aircraftGroupName,'737 系列');
  config.groups[1].name='波音系列';
  const read=service.read(flight.id,{selectionId:payload.selectionId},actor,{dispatch:true});
  assert.equal(read.definition.aircraftGroupName,'737 系列');
  assert.equal(service.verify(read,flight),null);
  config.groups[1].enabled=false;
  assert.throws(()=>service.verify(read,flight),/可用的机型组/);
});

test('legacy refresh protects changed applicability and frozen accounts', t => {
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(STANDARD_EFFECTIVE_REFRESH_SCHEMA);
  db.exec(`create table maintenance_flights(id, status, aircraft_type, date);
    create table maintenance_subtasks(id, status, standard_hours, updated_at);
    create table maintenance_nonroutine_assessments(subtask_id,flight_id,standard_json,effective_hours,source_kind)`);
  const base={id:'work',version:1,category:'单项工作',chapter:'12',title:'合成工作',workScope:'合成范围',
    standardHours:1.5,genericAircraft:false,aircraftCodes:['325']};
  for(const [id,status] of [['open','已提报'],['confirmed','已确认'],['closed','已提报']]){
    db.prepare("insert into maintenance_flights values(? ,? ,'325','2026-12-20')").run(id,status);
    db.prepare("insert into maintenance_subtasks values(? ,?,1.5,'t')").run(id,status);
    db.prepare("insert into maintenance_nonroutine_assessments values(? ,? ,?,1.5,'STANDARD')").run(id,id,JSON.stringify(base));
  }
  let target={...base,version:2,standardHours:4.5,aircraftCodes:['325','A321']};
  const service=createStandardEffectiveRefresh({db,clock:()=> '2026-12-21',randomId:()=> 'refresh',
    aircraftConfig:configuration,isFrozen:row=>row.flight_id==='closed',publishedStandards:()=>[target]});
  assert.deepEqual(service.refresh({id:'tester'}),[]);
  target={...target,aircraftCodes:['325']};
  assert.deepEqual(service.refresh({id:'tester'}).map(action=>action.flightId),['open']);
  assert.deepEqual(db.prepare('select effective_hours from maintenance_nonroutine_assessments order by subtask_id').all()
    .map(row=>row.effective_hours),[1.5,1.5,4.5]);
  assert.deepEqual(service.refresh({id:'tester'}),[]);
});

test('unlisted equal-share registration fixes the role before picking participants', t => {
  const db=new DatabaseSync(':memory:'); t.after(()=>db.close());
  db.exec(NONROUTINE_SELECTION_SCHEMA);
  const service=createNonroutineSelections({db,clock:()=> '2026-12-20',match:()=>({status:'UNLISTED'})});
  const actor={id:'tester'},flight={id:'synthetic',aircraft_type:'325'};
  const payload={selectionId:'sel-'+'b'.repeat(36),entryPoint:'dispatch',category:'工时平均分配',
    chapter:'12',title:'合成均分工作',workScope:'合成范围',requestedHours:6};
  for(const allocationRole of ['辅助','检验']){
    assert.throws(()=>service.register(flight,actor,{...payload,allocationRole}),/统一使用主做/);
  }
  service.register(flight,actor,payload);
  service.register(flight,actor,payload);
  const read=service.read(flight.id,{selectionId:payload.selectionId},actor,{dispatch:true});
  assert.equal(read.definition.allocationRole,'主做');
  assert.equal(db.prepare('select count(*) as n from maintenance_nonroutine_selections').get().n,1);
});
