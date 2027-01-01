// Isolated synthetic PostgreSQL test worker only. Never run on an app database.
import {createDatabase} from '../../db.mjs';
import {initializeAdministrativeAttribution,previewAdministrativeAttribution} from '../../maintenance-administrative-attribution.mjs';
import {setTimeout as wait} from 'node:timers/promises';
const db=await createDatabase({databaseUrl:process.env.DATABASE_URL});
try{
 db.exec('select pg_advisory_lock(54002010,31)');
 process.send({ready:true});
 const until=Date.now()+6000;
 while(!db.prepare("select 1 from pg_locks where locktype='advisory' and classid=54002010 and objid=31 and not granted").get()){
  if(Date.now()>until)throw Error('No real organization transaction waiting on lock');await wait(10);
 }
 const effectiveDate='2199-01-01';
 const preview=previewAdministrativeAttribution({db,effectiveDate});
 const capture=initializeAdministrativeAttribution({db,effectiveDate,actor:'isolated-pg-qa',reason:'actual two-transaction lock test',expectedPreviewSha256:preview.sha256});
 await wait(40);
 process.send({capture:capture.capturedAt,waiterObserved:true});
}finally{
 db.exec('select pg_advisory_unlock(54002010,31)');await db.close?.();
}
