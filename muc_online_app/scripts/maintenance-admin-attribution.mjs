// Standalone opt-in tool. Not referenced by startup, package scripts or deployment.
// Default is read-only preflight. Never infer a database or expose credentials.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createDatabase} from '../db.mjs';
import {previewAdministrativeAttribution,initializeAdministrativeAttribution} from '../maintenance-administrative-attribution.mjs';

function usage(){return 'Use --sqlite <absolute-existing-path> OR --postgres (DATABASE_URL in environment), --effective-date YYYY-MM-DD; default read-only. Apply only with --apply-approved --maintenance-freeze-confirmed --expected-target <preview target> --expected-preview-sha256 <digest> --actor <approved operator> --reason <approval reference>.';}
function args(values){
 const out={};const flags=new Set(['--postgres','--apply-approved','--maintenance-freeze-confirmed']);const pairs=new Set(['--sqlite','--effective-date','--expected-target','--expected-preview-sha256','--actor','--reason']);
 for(let i=0;i<values.length;i++){
   const k=values[i];if(Object.hasOwn(out,k)||!flags.has(k)&&!pairs.has(k))throw Error(usage());
   if(flags.has(k))out[k]=true;else {const v=values[++i];if(!v||v.startsWith('--'))throw Error(usage());out[k]=v;}
 }
 return out;
}
const a=args(process.argv.slice(2)),apply=!!a['--apply-approved'],effectiveDate=a['--effective-date'];
if(Number(!!a['--sqlite'])+Number(!!a['--postgres'])!==1||!effectiveDate)throw Error(usage());
let target,db,sqlitePath,url;
if(a['--sqlite']){
 const selected=a['--sqlite'];
 if(!path.isAbsolute(selected)||!fs.existsSync(selected)||!fs.statSync(selected).isFile())throw Error('Choose one explicit existing SQLite file.');
 sqlitePath=fs.realpathSync(selected);target='sqlite:'+sqlitePath;
}else{
 url=process.env.DATABASE_URL;
 if(!url)throw Error('Explicit --postgres requires configured DATABASE_URL.');
 let parsed;try{parsed=new URL(url);}catch{throw Error('Invalid configured PostgreSQL URL.');}
 if(!['postgres:','postgresql:'].includes(parsed.protocol)||!parsed.hostname||!parsed.pathname.slice(1))throw Error('Select a specific configured PostgreSQL database.');
 target='postgres:'+parsed.hostname+':'+(parsed.port||'5432')+parsed.pathname;
}
if(apply&&(!a['--maintenance-freeze-confirmed']||!a['--actor']||!a['--reason']||a['--expected-target']!==target||!/^[a-f0-9]{64}$/.test(a['--expected-preview-sha256']||'')))throw Error('Explicit approved apply requires a maintenance freeze of organization writes, exact preview target, digest, actor and approval reference.');
if(!apply&&Object.keys(a).some(k=>['--maintenance-freeze-confirmed','--actor','--reason','--expected-target','--expected-preview-sha256'].includes(k)))throw Error('Preflight is read-only. Do not supply apply-only options.');
try{
 db=sqlitePath&&!apply?new DatabaseSync(sqlitePath,{readOnly:true}):await createDatabase({dbPath:sqlitePath,databaseUrl:url||''});
 if(!apply){
   if(url)db.exec('begin read only');
   try{const result=previewAdministrativeAttribution({db,effectiveDate});console.log(JSON.stringify({mode:'READ_ONLY_PREVIEW',target,...result}));}
   finally{if(url)db.exec('rollback');}
 }else{
   const result=initializeAdministrativeAttribution({db,effectiveDate,actor:a['--actor'],reason:a['--reason'],expectedPreviewSha256:a['--expected-preview-sha256']});
   console.log(JSON.stringify({mode:'APPROVED_FORWARD_ACTIVATION',target,...result}));
 }
}catch(error){
 console.error(JSON.stringify({mode:apply?'APPLY_REFUSED':'PREVIEW_UNAVAILABLE',error:error?.status===409?error.message:'Selected database could not be verified or schema is not ready; inspect locally. No default database was used.'}));
 process.exitCode=1;
}finally{db?.close?.();}
