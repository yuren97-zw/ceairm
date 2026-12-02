export const nightDutySheetName='夜班值班统计表';

const merges=['A1:AI1','A2:B2','C2:H2','I2:J2','O2:P2','Q2:T2','U2:V2','W2:Z2','AA2:AB2','AC2:AI2','C4:AG4','A3:A4','B3:B4','AH3:AH4','AI3:AI4'];
const widths=[[1,1,18],[2,2,14],[3,33,5.203125],[34,34,9],[35,35,12]];
const fonts=[
 ['Arial',11],['宋体-简',11],['Microsoft YaHei',11,true],
 ['Microsoft YaHei',18,true],['Arial',11,true,'991B1B'],['Arial',11,false,'9A3412']
];
const fills=['DDEBFF','FEE2E2','FFE8D9','BAD8ED','BFE7DA','CCE5E8','D9E8CD'];
const markStyles=new Map([
 ['缺卡','missing'],['旷工','absent'],['派驻','deployed'],['培训','training'],
 ['出差','trip'],['外出','outing'],['跟班','outing']
]);

export function nightDutyValue(category){
 if(category==='夜班'||category==='24小时班')return 25;
 return markStyles.has(category)?category:null;
}
const thin=side=>`<${side} style="thin"><color rgb="FF000000"/></${side}>`;
const borders=[
 `<border>${['left','right','top','bottom'].map(thin).join('')}</border>`,
 `<border><left/>${thin('right')}<top/>${thin('bottom')}</border>`,
 `<border><left/><right/><top/>${thin('bottom')}</border>`
];

export function appendNightDutyStyles(styles){
 const ids={};
 const append=(tag,items)=>{
  styles=styles.replace(new RegExp(`<${tag} count="(\\d+)">(.*?)</${tag}>`),
   (_,count,content)=>{
    ids[tag]=Number(count);
    const extra=typeof items==='function'?items():items;
    return `<${tag} count="${ids[tag]+extra.length}">${content}${extra.join('')}</${tag}>`;
   });
 };
 append('fonts',fonts.map(([name,size,bold,color])=>`<font>${bold?'<b/>':''}<sz val="${size}"/>${color?`<color rgb="FF${color}"/>`:''}<name val="${name}"/></font>`));
 append('fills',fills.map(color=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/></patternFill></fill>`));
 append('borders',borders);
 const variants={
  basic:[0],unit:[1],heading:[2,null,'center',true],note:[0,null,'center',true],
  name:[0,null,'left'],amount:[2,0],total:[2],absent:[4,1,'center',true],
  missing:[5,2,'center',true],deployed:[0,3,'center',true],
  training:[0,4,'center',true],trip:[0,5,'center',true],outing:[0,6,'center',true],
  title:[3,null,'left',false,1],titleMiddle:[3,null,'left',false,2]
 };
 const indices={};
 append('cellXfs',()=>Object.entries(variants).map(([key,[font,fill,horizontal='center',wrap=false,border=0]],index)=>{
  indices[key]=ids.cellXfs+index;
  return `<xf numFmtId="0" fontId="${ids.fonts+font}" fillId="${fill==null?0:ids.fills+fill}" borderId="${ids.borders+border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
 }));
 return {styles,indices};
}

export function nightDutyWorksheet(rows,month,{ns,xml,column,styles}){
 const [year,monthNumber]=month.split('-').map(Number);
 const [headers,...people]=rows;
 const dateColumns=new Map(headers.slice(2,-2).map((date,index)=>[Number(date.slice(-2)),index+2]));
 const dayNumbers=Array.from({length:31},(_,i)=>i+1);
 const cell=(r,c,value,style='basic')=>{
  const start=`<c r="${column(c)}${r}" s="${styles[style]}"`;
  if(value==null||value==='')return start+'/>';
  if(typeof value==='number')return `${start}><v>${value}</v></c>`;
  return `${start} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
 };
 const row=(number,height,contents)=>`<row r="${number}" ht="${height}" customHeight="1">${contents.join('')}</row>`;
 const metadata=new Map([
  [0,'填报单位：'],[2,'青岛航线维修车间'],[8,'填报月份：'],[10,year],[11,'年'],[12,monthNumber],
  [13,'月'],[14,'填表人：'],[20,'审批：'],[26,'日期：']
 ]);
 const body=people.map((person,index)=>{
  const r=index+5;
  const values=dayNumbers.map(day=>person[dateColumns.get(day)]??null);
  const total=values.filter(value=>value===25).length*25;
  return row(r,22,[
   cell(r,0,person[0],'name'),cell(r,1,String(person[1]??'')),
   ...values.map((value,i)=>cell(r,i+2,value,value===25?'amount':markStyles.get(value))),
   `<c r="AH${r}" s="${styles.total}"><f>SUMIF(C${r}:AG${r},25,C${r}:AG${r})</f><v>${total}</v></c>`,
   cell(r,34,person.at(-1))
  ]);
 });
 const sheetRows=[
  row(1,32,Array.from({length:35},(_,c)=>cell(1,c,c===0?nightDutySheetName:null,c===0||c===34?'title':'titleMiddle'))),
  row(2,25,Array.from({length:35},(_,c)=>cell(2,c,metadata.get(c),c===2?'unit':'basic'))),
  row(3,23,['姓名','工号',...dayNumbers,'合计','班组'].map((label,c)=>cell(3,c,label,'heading'))),
  row(4,23,Array.from({length:35},(_,c)=>cell(4,c,c===2?'夜班、24小时班每次 25 元；文字状态仅作标识，不计入合计':null,'note'))),
  ...body
 ];
 const columns=widths.map(([min,max,width])=>`<col min="${min}" max="${max}" width="${width}" customWidth="1"/>`).join('');
 return `<worksheet xmlns="${ns}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:AI${sheetRows.length}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="2" ySplit="4" topLeftCell="C5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${sheetRows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
