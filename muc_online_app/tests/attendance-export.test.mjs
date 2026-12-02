import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const outputDir=await fs.mkdtemp(path.join(os.tmpdir(),'attendance-export-'));
after(()=>fs.rm(outputDir,{recursive:true,force:true}));
import {exportTables,exportXlsx,exportHtml} from '../attendance-export.mjs';
import {classifyDay,monthDates} from '../attendance-rules.mjs';
export function sample(){
 const dates=monthDates('2026-09'),people=[{personId:'p1',name:'测试人员 <script>',employeeNo:'05400001',department:'航线',team:'一组',days:[],counts:{'夜班':2,'未同步':28},overtimeSeconds:100000,computedDays:2,uncomputableDays:0}];
 people[0].days=dates.map(date=>{const input={date,covered:false};return {...classifyDay(input,Date.parse('2026-10-22T00:00:00+08:00')),input,updatedAt:null};});
 for(const d of people[0].days.slice(0,2)){d.category='夜班';d.input.covered=true;d.overtime={seconds:50000,status:'已计算',planned:Date.parse(d.date+'T19:40:00+08:00'),actual:Date.parse(d.date+'T19:40:00+08:00')+50000000,reason:'末次计划点差额'};}
 people[0].days[0].purposes=[{id:'approval',start:1,end:2,reason:'培训 </script><img onerror=alert(1)>',keywords:['培训'],category:'培训',status:'ok'}];
 return {month:'2026-09',dates,people,categories:['夜班','未同步'],generatedAt:'2026-10-22T01:00:00Z',lastSyncedAt:null,ruleVersion:'test',historyWarning:'历史覆盖待核实',overtimeNote:'下班后差额',exportScope:'当前筛选人员'};
}
export function unzip(buf){let pos=0;const files={};while(buf.readUInt32LE(pos)===0x04034b50){const length=buf.readUInt32LE(pos+18),nl=buf.readUInt16LE(pos+26),el=buf.readUInt16LE(pos+28),name=buf.subarray(pos+30,pos+30+nl).toString();files[name]=inflateRawSync(buf.subarray(pos+30+nl+el,pos+30+nl+el+length)).toString();pos+=30+nl+el+length;}return files;}
test('all eleven workbooks preserve totals, actual zeros, missing data and night allowance',()=>{const s=sample(),tables=exportTables(s);assert.equal(tables.length,11);const summary=tables[0][1];assert.equal(summary[1][4],2);assert.equal(tables.find(t=>t[0]==='夜班值班统计表')[1][1].at(-2),50);assert.ok(!JSON.stringify(tables).includes('60分钟次数'));const overtime=tables.find(t=>t[0]==='加班明细')[1];assert.equal(overtime[3][5],null);});
test('xlsx is complete XML archive, numeric elapsed time exceeds 24h, source text never executes',async()=>{const b=exportXlsx(sample()),files=unzip(b);assert.equal(Object.keys(files).length,16);assert.match(files['xl/styles.xml'],/\[h\]:mm:ss/);assert.match(files['xl/worksheets/sheet1.xml'],/05400001/);assert.match(files['xl/worksheets/sheet1.xml'],/1\.157407/);assert.ok(!files['xl/worksheets/sheet3.xml'].includes('<script>'));assert.ok(!Object.entries(files).some(([name,value])=>name!=='xl/worksheets/sheet6.xml'&&value.includes('<f>')));await fs.writeFile(path.join(outputDir,'attendance-test.xlsx'),b);});
test('HTML is self-contained read-only snapshot with escaped embedded data',async()=>{const html=exportHtml(sample());assert.ok(!html.includes('<img onerror=alert(1)>'));assert.ok(html.includes('\\u003c/script>'));assert.ok(!html.includes('<script src='));assert.ok(!html.includes('<link rel='));assert.ok(html.includes('offline:true'));await fs.writeFile(path.join(outputDir,'attendance-test.html'),html);});
test('export keeps all start/end points, summaries and semantic colors with approved leave kept normal',async()=>{
 const {attendanceTone}=await import('../public/attendance-presentation.mjs');const s=sample(),day=s.people[0].days[0];
 day.punchDetails=[{type:'OnDuty',planned:100000,actual:99000,status:'有效打卡',rawStatus:['Normal'],reason:'配对'},{type:'OffDuty',planned:200000,actual:null,status:'缺卡',rawStatus:[],reason:'没有打卡'}];
 const tables=exportTables(s),detail=tables.find(([n])=>n==='逐日明细')[1];assert.equal(detail[1][detail[0].indexOf('上班状态')],'有效打卡');assert.match(detail[1].at(-1),/上班.*计划/);assert.match(detail[1].at(-1),/下班.*缺卡/);
 const files=unzip(exportXlsx(s));assert.ok(files['xl/styles.xml'].includes(attendanceTone('缺卡').background.slice(1)));assert.ok(!exportHtml(s).includes("import {attendanceTone"));
 assert.match(attendanceTone('婚假',['婚假']).key,/^leave/);assert.equal(attendanceTone('新未知状态').key,'neutral');assert.equal(attendanceTone('早退').key,'early');
});
test('unused catalog leave types remain zero columns in all eleven sheets export and offline HTML carries catalog status',async()=>{
 const s=sample();s.leaveTypes={names:['病假','事假'],status:'ready',lastSyncedAt:'2026-10-23T00:00:00Z'};s.categories.push(...s.leaveTypes.names);
 const tables=exportTables(s),summary=tables[0][1];assert.equal(tables.length,11);for(const name of s.leaveTypes.names)assert.equal(summary[1][summary[0].indexOf(name)],0);
 assert.match(tables.find(([n])=>n==='统计规则')[1].find(r=>r[0]==='假期目录')[1],/病假、事假/);
 const html=exportHtml(s);assert.ok(html.includes('leaveTypes'));assert.ok(html.includes('病假'));assert.ok(!html.includes('import {'));
 const {legalLeaveCategories,attendanceTone}=await import('../public/attendance-presentation.mjs');assert.match(attendanceTone('病假',legalLeaveCategories(s)).key,/^leave/);
});

test('fixed order drives all export columns regardless of legacy order and offline keeps page size',async()=>{
 const {attendanceOrderedCategories}=await import('../public/attendance-presentation.mjs');
 const s=sample();s.displaySettings={categoryOrder:[...s.categories].reverse(),pageSize:100,canManage:true};
 const order=attendanceOrderedCategories(s.categories);assert.deepEqual(exportTables(s)[0][1][0].slice(4,4+order.length),order);
 const html=exportHtml(s),seed=JSON.parse(html.match(/<script id="attendanceSeed" type="application\/json">(.*?)<\/script>/s)[1]);assert.deepEqual(seed.categories,order);assert.equal(seed.displaySettings.pageSize,100);
 const files=unzip(exportXlsx(s));assert.ok(files['xl/styles.xml'].includes('applyBorder="1"'));assert.equal(exportTables(s).length,11);
});
test('xlsx colors every positive category count and leaves zeros unfilled',()=>{
 const s=sample();s.categories.push('病假','新类别');s.leaveTypes={names:['病假'],status:'ready'};s.people[0].counts['病假']=0;s.people[0].counts['新类别']=1;
 const sheet=unzip(exportXlsx(s))['xl/worksheets/sheet1.xml'];const row=sheet.match(/<row r="2">(.*?)<\/row>/s)[1];const cells=[...row.matchAll(/<c r="([A-Z]+)2" s="(\d+)"[^>]*>(.*?)<\/c>/gs)];
 const summary=exportTables(s)[0][1],categories=summary[0].slice(4,4+s.categories.length);
 categories.forEach((c,i)=>{const style=Number(cells[i+4][2]);assert.equal(style>2,(s.people[0].counts[c]||0)>0,c);});
});
test('24-hour and night shifts each earn one 25 yuan allowance; new private approval text never enters XLSX',()=>{
 const s=sample();s.people[0].days[0].category='24小时班';s.people[0].counts={'24小时班':1,'夜班':1,'未同步':28};s.categories=['24小时班','夜班','未同步'];const a={kind:'请假',reason:'PRIVATE-HEALTH-CANARY'};s.people[0].days[0].input.approvals=[a];s.people[0].days[0].input.raw={approvals:[a]};const changes=[{person_id:'p1',before_json:JSON.stringify({approvals:[a]}),after_json:JSON.stringify({raw:{approvals:[a]}})}];assert.equal(exportTables(s).find(t=>t[0]==='夜班值班统计表')[1][1].at(-2),50);const xml=Object.values(unzip(exportXlsx(s,{changes}))).join('');assert.ok(!xml.includes('PRIVATE-HEALTH-CANARY'));assert.ok(exportHtml(s).includes('PRIVATE-HEALTH-CANARY'));
});

test('exports separate original classification from the post-offset result and count missing punches individually',()=>{
 const s=sample();s.offsetVersion=1;s.ledgerVersion=2;s.categories.push('缺卡');
 const p=s.people[0],first=p.days[0],second=p.days[1];
 first.category='缺卡';first.missingPunchCounts={original:2,offset:1,remaining:1};first.offset={label:'部分已抵消',approved:1,items:[]};
 second.category='缺卡';second.missingPunchCounts={original:1,offset:1,remaining:0};second.offset={label:'已抵消',approved:1,items:[]};
 p.counts={'缺卡':2,'未同步':28};p.missingPunchCounts={original:3,offset:2,remaining:1};p.offsetTotal=2;
 const before=JSON.stringify(p.days),tables=exportTables(s),summary=tables[0][1],detail=tables[2][1],matrix=tables[1][1],issues=tables[4][1];
 assert.deepEqual(['原始缺卡（次）','抵消缺卡（次）','剩余缺卡（次）','天数合计'].map(label=>summary[1][summary[0].indexOf(label)]),[3,2,1,p.days.length]);
 assert.equal(summary[0].includes('缺卡'),false);
 assert.equal(detail[1][detail[0].indexOf('原始分类')],'缺卡');assert.equal(detail[1][detail[0].indexOf('抵消后结果')],'部分抵消 · 仍有缺卡');
 assert.equal(matrix[1][4],'缺卡已抵消');assert.ok(issues.slice(1).some(r=>r[2]===first.date));assert.ok(!issues.slice(1).some(r=>r[2]===second.date));
 assert.match(unzip(exportXlsx(s))['xl/worksheets/sheet1.xml'],/剩余缺卡/);assert.match(exportHtml(s),/抵消缺卡/);assert.equal(JSON.stringify(p.days),before);
});

test('person summary groups offset counts after review and uses distinct fills only for positive counts',()=>{
 const s=sample(),p=s.people[0];
 const labels=['原始缺卡（次）','抵消缺卡（次）','剩余缺卡（次）','全部有效抵消（项）'];
 s.offsetVersion=1;
 s.categories.push('待核对','外出','出差','派驻');
 p.missingPunchCounts={original:3,offset:2,remaining:1};
 p.offsetTotal=2;
 p.counts={...p.counts,待核对:1,外出:1,出差:1,派驻:1};
 s.people.push({...p,personId:'p2',offsetTotal:0,missingPunchCounts:{original:0,offset:0,remaining:null}});
 const [headers,positive,empty]=exportTables(s)[0][1];
 const start=headers.indexOf('待核对')+1;
 assert.deepEqual(headers.slice(start,headers.indexOf('外出')),[...labels,'未同步']);
 assert.deepEqual(positive.slice(start,start+4),[3,2,1,2]);
 assert.deepEqual(empty.slice(start,start+4),[0,0,null,0]);
 const files=unzip(exportXlsx(s)),sheet=files['xl/worksheets/sheet1.xml'],styles=files['xl/styles.xml'];
 const fillIds=[...styles.match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/s)[1].matchAll(/<xf [^>]*fillId="(\d+)"/g)].map(m=>Number(m[1]));
 const fills=[...styles.matchAll(/<fill>(.*?)<\/fill>/gs)].map(m=>m[1].match(/fgColor rgb="([^"]+)"/)?.[1]);
 const rowStyles=n=>[...sheet.match(new RegExp(`<row r="${n}">(.*?)</row>`,'s'))[1].matchAll(/<c r="[A-Z]+\d+" s="(\d+)"/g)].map(m=>Number(m[1]));
 const positiveStyles=rowStyles(2),positiveFills=[...labels,'待核对','外出','出差','派驻'].map(label=>fills[fillIds[positiveStyles[headers.indexOf(label)]]]);
 assert.ok(positiveFills.every(Boolean));
 assert.equal(new Set(positiveFills).size,positiveFills.length);
 assert.deepEqual(rowStyles(3).slice(start,start+4),[0,0,0,0]);
});

test('night-duty sheet mirrors the fixed 31-day template across month lengths',()=>{
 for(const [month,dayCount] of [['2026-02',28],['2028-02',29],['2026-11',30],['2026-12',31]]){
  const s=sample(),p=s.people[0];
  s.month=month;s.dates=monthDates(month);
  const [base]=p.days;
  const marks=['夜班','24小时班','缺卡','旷工','派驻','培训','出差','外出','跟班','白班','休息'];
  p.days=s.dates.map((date,i)=>({...base,date,category:i===dayCount-1?'夜班':marks[i]||'休息'}));
  s.people.push({...p,employeeNo:'05400002',days:p.days.map(d=>({...d,category:'休息'}))});
  const files=unzip(exportXlsx(s)),sheet=files['xl/worksheets/sheet6.xml'];
  assert.match(files['xl/workbook.xml'],/localSheetId="5">'夜班值班统计表'!\$A\$1:\$AI\$6/);
  assert.match(sheet,/topLeftCell="C5"/);
  assert.match(sheet,/showGridLines="0"/);
  assert.match(sheet,/paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/);
  assert.match(sheet,/mergeCell ref="A1:AI1"/);
  assert.match(sheet,/mergeCell ref="C4:AG4"/);
  assert.match(sheet,/<c r="AG3" s="\d+"><v>31<\/v>/);
  assert.match(sheet,/<c r="B5" s="\d+" t="inlineStr"><is><t xml:space="preserve">05400001<\/t>/);
  for(const [column,label] of [['H','培训'],['I','出差'],['J','外出'],['K','跟班']]){
   assert.match(sheet,new RegExp(`<c r="${column}5" s="\\d+" t="inlineStr"><is><t xml:space="preserve">${label}</t>`));
  }
  assert.match(sheet,/<c r="L5" s="\d+"\/><c r="M5" s="\d+"\/>/);
  assert.match(sheet,/<f>SUMIF\(C5:AG5,25,C5:AG5\)<\/f><v>75<\/v>/);
  assert.match(sheet,/<f>SUMIF\(C6:AG6,25,C6:AG6\)<\/f><v>0<\/v>/);
  assert.match(sheet,dayCount===31?/<c r="AG5" s="\d+"><v>25<\/v>/:/<c r="AG5" s="\d+"\/>/);
  assert.equal(Object.values(files).filter(value=>value.includes('<f>')).length,1);
 }
 const empty=sample();empty.people=[];
 const files=unzip(exportXlsx(empty));
 assert.match(files['xl/worksheets/sheet6.xml'],/<dimension ref="A1:AI4"/);
 assert.match(files['xl/workbook.xml'],/\$A\$1:\$AI\$4/);
});
