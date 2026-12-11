import * as C from './core.js?v=a101a13b47c5a2b6';
import * as K from './cases.js?v=a101a13b47c5a2b6';
import * as P from './pivot.js?v=a101a13b47c5a2b6';
import * as R from './reports.js?v=a101a13b47c5a2b6';
import {hasCampaignName,selectableCampaign} from './campaign-routing.js?v=a101a13b47c5a2b6';
import * as SA from './sa-core.js?v=a101a13b47c5a2b6';
import {monthLabel} from './months.js?v=a101a13b47c5a2b6';
import {coverageNotes,isFullMonth,monthCoverage,previousMonth,spansMultipleMonths} from './report-periods.js?v=a101a13b47c5a2b6';
import {listingNote,listingSummary} from './listing-status.js?v=a101a13b47c5a2b6';

export const sections=[['performance','数値実績'],['applicants','応募者分析'],['funnel','歩留まり'],['actions','対応メモ']];
export const defaultOptions=()=>({performance:true,applicants:true,funnel:true,actions:true,details:true,internal:false,mode:'jobs'});
export const performanceTabs=[['campaigns','キャンペーン別実績'],['jobs','求人別実績'],['pivot','項目別集計']];
const additionalTabs=sections.filter(([key])=>key!=='performance');
const inRangeJobsTitle='反応がよかった求人';
const applicantMeetingTitle='応募者確認メモ';
export const workbookSections=[...performanceTabs,['inRangeJobs',inRangeJobsTitle],['unapplied',R.unappliedTitle],['comparison','期間比較'],...additionalTabs,['applicantMeeting',applicantMeetingTitle+'（氏名あり）']];
export const defaultWorkbookOptions=()=>Object.fromEntries([...workbookSections.map(([key])=>[key,key!=='applicantMeeting']),['internal',false]]);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const optional=value=>value===null||value===undefined||value===''?null:Number(value);
export const columnName=index=>{let name='';for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;};
const text=value=>value===null||value===undefined?'':String(value);
const cell=(value,style='text')=>({value:value??null,style});
const number=(value,kind='number',total=false)=>cell(finite(value)?value:null,(total?'total':'')+(total?kind[0].toUpperCase()+kind.slice(1):kind));
const formula=(value,expression,kind='number')=>({...number(value,kind),formula:expression});
function postingCell(urls=[]){
 const joined=urls.join('\n'),value=joined.length>32767?joined.slice(0,32745).split('\n').slice(0,-1).join('\n')+'\n…':joined;
 return {...cell(value||null),...(urls.length===1?{url:urls[0]}:{})};
}
function excelTextWidth(value){
 let width=0;
 for(const character of value)width+=/[\u0000-\u007f\uff61-\uff9f]/u.test(character)?1:2;
 return width;
}
const period=dataset=>dataset?dataset.start+'〜'+dataset.end:'未選択';
const applicationColors=Object.values(R.applicationAppearances).filter(item=>item.label).map(({key,label})=>[label.replace('・','\n'),'grid_'+key+'_label']);
const noApplicationColors=[['２か月連続\n応募なし','grid_noApplicationsTwoMonths'],['３か月以上\n連続で応募なし','grid_noApplicationsThreeMonths']];
const monthlyTrendColors=[['２か月連続\n応募あり','grid_applicationsBothMonths'],...noApplicationColors];
const reportModes=new Set(['jobs','cases','pivot','campaigns']);
const funnelLabels={cost:'対象費用（円）',newPeople:'新規応募者の母数',people:'応募者',range:'設定範囲内応募者',contact:'コンタクト',newRegistered:'新規登録',interview:'面談',referred:'紹介',decided:'決定'};
const funnelStages=Object.keys(funnelLabels).slice(2);
const funnelParents={range:'people',contact:'people',newRegistered:'newPeople',interview:'contact',referred:'interview',decided:'referred'};
const applicantMetrics=[
 ['applications','Indeed応募数','number'],
 ['allApplications','全経路応募数','number'],
 ['allPeople','全経路応募者数（重複除外）','number'],
 ['allPeopleCvr','全経路応募率（重複除外）','percent'],
 ['allPeopleCpa','全経路応募単価（重複除外）','currency'],
 ['ageCount','設定範囲内の応募者数','number'],
 ['ageShare','設定範囲内の割合','percent'],
 ['ageCPA','設定範囲内の応募者単価','currency']
];
const ageDistributionNote='全経路の照合分を、期間内の最初の応募先に１人ずつ計上。割合の分母は年齢不明を含む全応募者です。';

function addApplicationLegend(sheet,applicationStatusOnly,extraColors=[],note=''){
 const base=applicationStatusOnly?[['応募なし','grid_label']]:[['小計','grid_case_label'],['内訳の基本色','grid_label']];
 const cells=[...base,...applicationColors,...extraColors].map(([label,style])=>cell(label,style));
 const explanation=['範囲は設定した年齢範囲です。',note].filter(Boolean).join(' ');
 const start=cells.length,end=sheet.widths.length,row=sheet.rows.length+1;
 const noteWidth=Math.max(16,sheet.widths.slice(start,end).reduce((sum,value)=>sum+value,0)-6);
 const height=Math.max(36,16*Math.ceil(excelTextWidth(explanation)/noteWidth)+8);
 if(end-start>1)sheet.merges.push(`${columnName(start)}${row}:${columnName(end-1)}${row}`);
 sheet.rows.push({cells:[...cells,cell(explanation,'note')],height});
}
function addCampaignMemo(sheet){
 sheet.rows.push({cells:[],height:10});
 const heading=sheet.rows.push({cells:[cell('メモ','section')],height:26});
 sheet.merges.push(`A${heading}:H${heading}`);
 for(let i=0;i<3;i++){
  const row=sheet.rows.push({cells:[cell(null,'inputText')],height:29});
  sheet.merges.push(`A${row}:H${row}`);
 }
}

function storedFunnelCounts(observation){
 return {people:optional(observation.people),contact:optional(observation.contacted),newRegistered:optional(observation.newRegistered),interview:optional(observation.registered),referred:optional(observation.proposed),decided:optional(observation.decided)};
}

function addFunnelTable(report,add,values,{aggregate}={}){
 const first=report.rows.length+1;
 const rowOf={cost:first,newPeople:first+1,...Object.fromEntries(funnelStages.map((key,index)=>[key,first+3+index]))};
 const amount=key=>{
  const value=values[key]??null,kind=key==='cost'?'Currency':'Number';
  if(!aggregate)return cell(value,'input'+kind);
  const labels=`$A$${aggregate.first}:$A$${aggregate.last}`,numbers=`$B$${aggregate.first}:$B$${aggregate.last}`,label='A'+rowOf[key];
  return {...cell(value,'total'+kind),formula:`IF(SUMPRODUCT(--(${labels}=${label}),--ISNUMBER(${numbers}))=${aggregate.count},SUMIF(${labels},${label},${numbers}),"")`};
 };
 add([cell(funnelLabels.cost,'label'),amount('cost')],29);
 add([cell(funnelLabels.newPeople,'label'),amount('newPeople')],29);
 add(['工程',aggregate?'人数（自動）':'人数（入力）','工程ごとの割合','応募者全体からの割合','設定範囲内人数を基準にした割合','１人あたり費用'].map(value=>cell(value,'header')),42);
 const rate=(value,base)=>finite(value)&&value>=0&&finite(base)&&base>0?value/base:null;
 const ratio=(r,base)=>`IF(AND(ISNUMBER(B${r}),B${r}>=0,ISNUMBER(${base}),${base}>0),B${r}/${base},"")`;
 for(const key of funnelStages){
  const r=rowOf[key],value=values[key]??null,parent=funnelParents[key],rateCell=base=>formula(rate(value,values[base]),ratio(r,'$B$'+rowOf[base]),'percent');
  const step=parent?rateCell(parent):number(null,'percent'),overall=rateCell('people'),ranged=key==='people'?number(null,'percent'):rateCell('range');
  const costCell='$B$'+rowOf.cost,unit=finite(values.cost)&&values.cost>=0&&value>0?values.cost/value:null;
  const unitFormula=`IF(AND(ISNUMBER(${costCell}),${costCell}>=0,ISNUMBER(B${r}),B${r}>0),${costCell}/B${r},"")`;
  add([cell(funnelLabels[key],'label'),amount(key),step,overall,ranged,formula(unit,unitFormula,'currency')],29);
 }
}

function campaignFunnelValues(state,period,campaign,metrics){
 const saved=SA.observationFor(state,period?.id,SA.scopeId(campaign)),counts=saved?storedFunnelCounts(saved):{};
 const people=counts.people??metrics.allPeople??null;
 return {...counts,people,range:finite(people)&&people===metrics.allPeople?metrics.ageCount??null:null,cost:saved?SA.observationCost(saved,metrics):metrics.spend,newPeople:optional(saved?.newPeople)};
}

function performanceModel(current,previous,state,names,mode,details,summarize){
 const limit=rows=>rows.filter(row=>hasCampaignName(row.campaign)&&(names===null||names.includes(row.campaign)));
 let rows=limit(current?.rows||[]),oldRows=limit(previous?.rows||[]),lines=[];
 if(mode==='pivot'&&current){
  const rule=P.settings(state),model=P.buildPivot({...current,rows},previous?{...previous,rows:oldRows}:null,rule,{summarize:(items,id)=>summarize(items,id)});
  rows=model.rows;oldRows=model.oldRows;
  const walk=(nodes,depth=0)=>{for(const node of nodes){const path=[];for(let part=node;part;part=model.nodes.get(part.parentId))path.unshift({id:part.id,field:part.field,label:part.label,status:part.status});lines.push({kind:node.children.length||node.field!=='title'?'group':'job',campaign:node.campaign||'',label:node.label,field:node.field,path,depth,rows:node.rows,urls:!node.children.length&&rule.axes.includes('title')?R.postingUrls(node.rows):[]});if(details)walk(node.children,depth+1);}};
  walk(model.roots);
 }else{
  const campaigns=[...new Set(rows.map(row=>row.campaign))].sort((a,b)=>a.localeCompare(b,'ja'));
  for(const campaign of campaigns){
   const items=rows.filter(row=>row.campaign===campaign);
   lines.push({kind:'campaign',campaign,label:campaign,depth:0,rows:items});
   if(!details)continue;
   if(mode==='cases'){
    const jobs=items.map(row=>({...row,jobKey:C.resolveKey(row.key,state.links)}));
    for(const group of K.groupCases(jobs,state.caseGrouping,state.overrides)){
     lines.push({kind:group.known?'case':'job',campaign,label:group.label,depth:1,rows:group.jobs});
     if(group.known)for(const row of group.jobs)lines.push({kind:'job',campaign,label:row.title,depth:2,rows:[row]});
    }
   }else if(mode!=='campaigns')for(const row of items)lines.push({kind:'job',campaign,label:row.title,depth:1,rows:[row]});
  }
 }
 return {rows,oldRows,lines:lines.map(line=>({...line,values:summarize(line.rows,current?.id)})),values:summarize(rows,current?.id),previous:previous?summarize(oldRows,previous.id):null};
}

function mergeIdentification(report,start,end,columns){
 for(const column of columns){let key='',first=0,last=0;
  const finish=()=>{if(key&&last>first)report.merges.push(`${columnName(column)}${first}:${columnName(column)}${last}`);};
  for(let index=start;index<=end;index++){const row=report.rows[index-1],next=row?.mergeKeys?.[column]||'';if(next&&next===key){last=index;row.cells[column].value=null;}else{finish();key=next;first=last=index;}}
  finish();
 }
}

export function buildReport({state,datasets=state.datasets,periods,place='',campaigns=null,summarize,snapshot=null,campaignSnapshot=null,applicationTrends=null,options={},createdAt=new Date().toISOString()}){
 const opt={...defaultOptions(),...options};
 if(!sections.some(([key])=>opt[key]))throw Error('出力する内容を１つ以上選んでください。');
 if(!reportModes.has(opt.mode))throw Error('実績のまとめ方を確認してください。');
 const {current,previous}=periods||{current:datasets.find(item=>item.id===state.current),previous:datasets.find(item=>item.id===state.previous)};
 const compare=!!previous&&(snapshot?.compare??true)&&opt.periodSummary!==false,paid=!!snapshot?.latestPaidOnly;
 campaigns=snapshot?.campaigns===undefined?campaigns:snapshot.campaigns;
 const missing={impressions:null,clicks:null,spend:null,applications:null};
 const sum=(rows,id)=>rows.length?summarize(rows,id):missing;
 const model=snapshot?{...snapshot,values:sum(snapshot.rows,current?.id),previous:previous?sum(snapshot.oldRows,previous.id):null}:performanceModel(current,previous,state,campaigns,opt.mode,opt.details,sum);
 const report={name:'運用レポート',rows:[],merges:[],sections:[],widths:[16,29,42,...R.metricColumns.map(()=>16)],createdAt,performance:model};
 const add=(cells,height=26,level=0)=>{report.rows.push({cells:cells.map(item=>item&&typeof item==='object'?item:cell(item)),height,level});return report.rows.length;};
 const addTableRow=(cells,height)=>{const row=add(cells,height);report.rows[row-1].grid=true;return row;};
 const wide=(label,style='note')=>{const height=style==='note'?Math.min(409,Math.max(32,Math.ceil(String(label).length/82)*17+10)):32,row=add([cell(label,style)],height);report.merges.push(`A${row}:H${row}`);return row;};
 const section=label=>{add([],12);const row=wide(label,'section');report.sections.push({label,row});};
 const pair=(label,value)=>{const chunks=typeof value==='string'&&value.length>330?value.match(/[\s\S]{1,330}/g):[value];let first=0;
  for(let i=0;i<chunks.length;i++){const caption=i?'続き':label,height=Math.min(409,Math.max(30,Math.ceil(String(caption).length/8)*16+8,Math.ceil(String(chunks[i]??'').length/82)*16+8)),row=add([cell(caption,'label'),cell(chunks[i])],height);report.merges.push(`B${row}:H${row}`);first||=row;}return first;};
 const coverage=coverageNotes(current,state.applicantFiles||[]);
 add([],12);
 if(opt.compactHeader){
  const caption=opt.performance?monthCoverage(current):[place,monthCoverage(current)].filter(Boolean).join('　');
  const title=add([cell('広告運用レポート','title'),cell(null),cell(null),cell(caption,'note')],32);
  report.merges.push(`A${title}:C${title}`,`D${title}:H${title}`);
 }else{
  wide('広告運用レポート','title');
  pair('会社・支店',place);pair('実績の基準期間',period(current));if(compare)pair('比較期間',period(previous));
  for(const note of coverage)pair('広告実績の収録状況',note);
  wide('未確認・未算出は空欄です。広告実績は出力時点の値です。'+(opt.funnel?'歩留まりは人数・費用を入力すると再計算されます。':''));
 }

 if(opt.performance){
  const tableNotes=['小計には配下の内訳が含まれます。対象全体の合計は、元の求人実績から１回だけ集計しています。'];
  if(opt.listingColumn)tableNotes.push(listingNote);
  if(opt.unapplied)tableNotes.push(R.unappliedCostNote);
  if(snapshot?.hasRepostMatches)tableNotes.push('新着更新でIDが変わった同名求人は、同じキャンペーン内で企業名・勤務地・雇用形態などが一致する実績を合算しています。');
  if(model.lines.some(line=>line.previousOnly))tableNotes.push('「比較期間のみ」の行は比較期間の数値です。集計期間の合計に含めません。');
  if(opt.compactHeader)report.sections.push({label:'数値実績',row:report.rows.length+1});
  else{
   section('数値実績');
   for(const note of tableNotes)wide(note);
  }
  const columns=[...(opt.unapplied?R.unappliedColumns:R.metricColumns),...(snapshot?.extraColumns||[])];
  const compact=!!opt.campaignCompact||opt.mode==='campaigns',compactJobs=!!opt.compactJobs,codeColumn=!!opt.caseColumn;
  const grid=compact||codeColumn;
  const showListing=!!opt.listingColumn;
  const pivot=opt.mode==='pivot'?P.settings(state):null,separateCampaigns=!pivot||(snapshot?.byCampaign??pivot.byCampaign);
  const campaignBlocks=!!opt.campaignBlocks&&!compact&&separateCampaigns;
  const axes=codeColumn&&pivot?(snapshot?.axes||pivot.axes):null;
  const jobCaseColumn=codeColumn&&compactJobs&&opt.mode==='cases';
  const lastAxis=axes?.at(-1),pivotHierarchy=axes?.length>1;
  const compactRows=compactJobs||pivotHierarchy;
  const codeRule=axes?(snapshot?.codeRule||pivot.code):K.grouping(state.caseGrouping);
  const extraCode=jobCaseColumn||(codeColumn&&!compactJobs&&!axes?.includes('caseCode'));
  const fields=compact?['campaign']:axes?[...axes,...(extraCode?['caseCode']:[])]:[...(extraCode?['caseCode']:[]),'title'];
  if(!compact&&!campaignBlocks&&separateCampaigns)fields.push('campaign');
  const headings=fields.map(field=>{
   if(field==='campaign')return 'キャンペーン';
   if(showListing&&field==='title')return pivotHierarchy?'集計項目／求人名':'求人名';
   if(showListing&&field==='caseCode'&&axes?.at(-1)==='caseCode')return '集計項目';
   if(pivotHierarchy&&field===lastAxis){
    const parent=axes.length===2&&axes[0]==='caseCode'?'案件':'集計項目';
    return parent+'／'+(field==='title'?'求人名':field==='caseCode'?'案件コード':P.dimensionLabel(field));
   }
   if(field==='caseCode'&&(extraCode||pivotHierarchy))return '案件コード';
   if(field==='title'&&jobCaseColumn)return '案件／求人名';
   if(field==='title'&&!axes)return compactJobs?'案件コード／求人名':'求人名';
   return P.dimensionLabel(field);
  });
  const comparisonColumn=axes?axes.length-1:Math.max(0,fields.indexOf('title'));
  // A case axis may also carry other subtotal labels when it is the last axis.
  const codeIndex=fields.indexOf('caseCode');
  const movedCode=codeIndex===comparisonColumn?-1:codeIndex;
  const projectIndex=index=>!showListing?index:index===movedCode?0:2+index-(movedCode>=0&&movedCode<index?1:0);
  const withListing=(cells,code=cell(null),status=cell(null))=>showListing?[code,status,...cells.filter((_,i)=>i!==movedCode)]:cells;
  const metricCell=(value,kind,total=false)=>kind==='text'?cell(value,total?'label':'text'):number(value,kind==='yen'?'currency':kind,total);
  const performanceCells=(values,total)=>columns.map(([key,,kind])=>{
   const metric=metricCell(values[key],kind,total);
   if(paid&&key==='ageShare'&&R.hasLowAgeShare(values))metric.style=total?'lowAgeShareTotal':'lowAgeShare';
   return metric;
  });
  const fieldWidths={campaign:36,company:pivotHierarchy?30:26,title:compactRows?49:42,caseCode:18};
  const identificationWidths=fields.map(field=>fieldWidths[field]||26);
  const visibleWidths=showListing?[16,21,...identificationWidths.filter((_,i)=>i!==movedCode)]:identificationWidths;
  report.widths=[...visibleWidths,...columns.map(([key,,kind])=>kind==='text'||key==='quietSpend'?22:16),...(!compact?[48]:[])];
  const legendColors=[],legendNotes=[];
  if(paid){
   legendColors.push(['最新月のみ\n応募なし','grid_label'],...noApplicationColors,['割合１／３以下','grid_lowAgeShare']);
   legendNotes.push(R.noApplicationNote,'範囲内の応募者がいて、年齢判明人数に占める割合が１／３以下の場合は割合のセルに色が付きます。');
  }else if(!compact){
   legendColors.push(...(applicationTrends?monthlyTrendColors:noApplicationColors));
   legendNotes.push(applicationTrends?.note||R.noApplicationNote);
  }
  if(!applicationTrends&&model.lines.some(line=>line.repeatApplications))legendColors.push(['前月・前々月\nともに応募あり','grid_repeat_label']);
  const monthlyJobLegend=showListing&&!!applicationTrends;
  if(!showListing||monthlyJobLegend)addApplicationLegend(report,compact||monthlyJobLegend,legendColors,legendNotes.join(' '));
  const titleCells=headings.map(label=>cell(label,'header'));
  add([...withListing(titleCells,cell('案件コード','header'),cell('掲載状況','header')),...columns.map(([,label])=>cell(label.replace('（','\n（'),'header')),...(!compact?[cell('求人URL','header')]:[])],compactRows?44:58);
  report.rows.at(-1).grid=grid;
  const firstRow=report.rows.length+1;
  const campaignRows=campaignBlocks?new Map(R.groupByCampaign(model.rows).map(({campaign,rows})=>[campaign,rows])):null;
  const lines=campaignBlocks?R.groupByCampaign(model.lines).flatMap(({campaign,rows},index)=>[
   {kind:'campaignBlock',campaign,spacer:index>0},...rows.filter(line=>line.kind!=='campaignHeading'&&line.kind!=='campaign')
  ]):model.lines;
  for(const line of lines){
   if(line.kind==='campaignBlock'){
    if(line.spacer)add([],compactRows?12:16);
    const values=sum(campaignRows.get(line.campaign)||[],current?.id);
    const labelStart=showListing?2:0,label='キャンペーン　'+line.campaign;
    const labels=visibleWidths.map((_,index)=>index===labelStart?cell(label,'label'):cell(null,'section'));
    const labelWidth=visibleWidths.slice(labelStart).reduce((sum,width)=>sum+width,0);
    const height=Math.min(180,Math.max(26,Math.ceil(excelTextWidth(label)/Math.max(16,labelWidth-3))*15+7));
    const heading=add([...labels,...performanceCells(values,true),cell(null,'section')],height);
    if(visibleWidths.length-1>labelStart)report.merges.push(`${columnName(labelStart)}${heading}:${columnName(visibleWidths.length-1)}${heading}`);
    Object.assign(report.rows.at(-1),{tone:'campaign',grid:true});
    continue;
   }
   const values=line.previousOnly?line.previous:line.values;
   const repeatApplications=!applicationTrends&&line.repeatApplications;
   const info=line.caseCode!==undefined?line:K.reportCaseInfo(line.rows||[],{rule:codeRule,links:state.links,overrides:state.overrides,useManual:opt.mode!=='pivot'}),known=!!info.caseId&&!!info.caseCode&&!['未設定','未判別','複数案件'].includes(info.caseCode);
   const subtotal=line.kind==='case'&&extraCode&&!jobCaseColumn&&known?'案件合計':line.label;
   const isDetail=pivotHierarchy?line.field===lastAxis:line.kind==='job';
   const labelStyle=isDetail?'text':line.kind==='jobId'?'section':'label',mergeKeys={};
   const labels=fields.map((field,index)=>{
    if(field==='campaign')return cell(line.campaign,compact?'label':'text');
    if(axes&&index<axes.length){
     const part=line.path?.[index];
     if(pivotHierarchy){
      if(field===lastAxis){
       const label=line.field==='title'?K.titleWithoutCode(line.label,codeRule,info.caseCode):line.label;
       return cell(label,labelStyle);
      }
      if(!part||field===line.field||field==='caseCode'&&part.status!=='known')return cell(null,'groupBlank');
      const label=field==='title'?K.titleWithoutCode(part.label,codeRule,info.caseCode):part.label;
      return cell(label,showListing?'text':'groupReference');
     }
     const label=part?.label??line.label,grouped=part&&field==='caseCode';
     if(grouped&&part.id)mergeKeys[projectIndex(index)]=part.id;
     return cell(field==='title'?K.titleWithoutCode(label,codeRule,info.caseCode):label,grouped?'caseCode':labelStyle);
    }
    if(field==='caseCode'){
     if(jobCaseColumn)return isDetail&&known?cell(info.caseCode,'groupReference'):cell(null,'groupBlank');
     if(pivotHierarchy)return cell(isDetail?info.caseCode:null,labelStyle);
     if(known)mergeKeys[projectIndex(index)]=info.caseId;
     return cell(info.caseCode||'',known?'caseCode':'text');
    }
    const label=codeColumn&&isDetail?K.titleWithoutCode(line.label,codeRule,info.caseCode):subtotal;
    const display=compactJobs?label:'　'.repeat(line.depth)+label;
    return cell(repeatApplications&&!showListing&&!compactJobs?display+'　［前月・前々月に応募あり］':display,labelStyle);
   });
   const latestTrend=!applicationTrends&&R.noApplicationLabels[line.latestApplication]?line.latestApplication:undefined;
   const trend=latestTrend??applicationTrends?.marks.get(line);
   const trendLabel=R.noApplicationLabels[trend];
   if(trend){
    const label=labels[comparisonColumn];
    if(!compact&&!showListing&&!compactJobs&&opt.mode!=='pivot'&&trendLabel)label.value=label.value+'　［'+trendLabel+'］';
    label.style=trend;
    delete mergeKeys[projectIndex(comparisonColumn)];
   }
   if(line.previousOnly){
    const label=labels[comparisonColumn];
    label.value=[label.value,'比較期間のみ'].filter(Boolean).join('\n');
    delete mergeKeys[projectIndex(comparisonColumn)];
   }
   const appearance=R.applicationAppearance(!paid||line.latestApplication==='applied'?values:undefined);
   const parentRow=pivotHierarchy?!isDetail:codeColumn&&['case','group','jobId'].includes(line.kind);
   const tone=repeatApplications?'repeat':parentRow?'case':(trendLabel?trend:undefined)||(appearance.key==='none'?undefined:appearance.key);
   const labelHeights=labels.map(({value},index)=>{
    const fitMixedWidth=compactRows||compact;
    const lineWidth=fitMixedWidth?identificationWidths[index]-3:Math.floor(identificationWidths[index]/2);
    const lines=String(value??'').split('\n').reduce((count,part)=>count+Math.max(1,Math.ceil((fitMixedWidth?excelTextWidth(part):part.length)/lineWidth)),0);
    return fitMixedWidth?lines*15+5:lines*16+8;
   });
   const urls=line.urls??(line.kind==='job'?R.postingUrls(line.rows||[]):[]);
   const height=Math.min(409,Math.max(compactRows?21:compact?30:38,urls.length>1?urls.length*15+5:0,...labelHeights));
   const status=showListing?(line.listingStatus??(isDetail?listingSummary(line.rows||[],state):'')):'';
   const caseLine=line.kind==='case'||axes&&line.field==='caseCode';
   const pathCode=line.path?.find(part=>part.field==='caseCode'&&part.status==='known')?.label;
   const displayedCode=pathCode||(known&&(caseLine||isDetail)?info.caseCode:null);
   const label=labels[comparisonColumn],caseSubtotal=showListing&&caseLine&&displayedCode===label.value;
   const caseCell=cell(displayedCode,caseSubtotal?label.style:'text');
   if(caseSubtotal){label.value=null;label.style='label';}
   const identityHeight=showListing?15*Math.max(Math.ceil(excelTextWidth(status)/18),Math.ceil(excelTextWidth(displayedCode||'')/13))+5:0;
   add([...withListing(labels,caseCell,cell(status||null)),...performanceCells(values,!compact&&!isDetail),...(!compact?[postingCell(urls)]:[])],Math.min(409,Math.max(height,identityHeight)),Math.min(line.depth,7));
   const accent=(showListing||compact)&&tone&&tone!=='case'?caseSubtotal?0:projectIndex(comparisonColumn):undefined;
   Object.assign(report.rows.at(-1),{tone,accent,caseId:info.caseId,mergeKeys,grid});
  }
  if(codeColumn&&!compactRows&&!showListing)mergeIdentification(report,firstRow,report.rows.length,[...fields.keys()]);
  const jobCount=model.jobCount??model.rows.length;
  const totalStart=showListing?2:0,totalLast=visibleWidths.length-1;
  const totalLabel=!compact&&totalStart===totalLast?`対象全体の合計（${jobCount}求人）`:'対象全体の合計';
  const totalLabels=visibleWidths.map((_,index)=>cell(index===totalStart?totalLabel:!compact&&index===totalLast?jobCount+'求人':null,compact?'totalLabel':'label'));
  add([...totalLabels,...performanceCells({...model.values,jobCount},true),...(!compact?[postingCell()]:[])],compactRows?23:34);
  report.rows.at(-1).grid=grid;
  report.performanceEnd=report.rows.length;
  if(opt.compactHeader){
   if(!opt.campaignCompact){
    add([],12);
    if(showListing&&!monthlyJobLegend)addApplicationLegend(report,compact,legendColors,legendNotes.join(' '));
    for(const note of tableNotes)wide(note);
   }
   for(const note of coverage.slice(1))wide(note);
   if(snapshot?.latestPaidCondition)wide(snapshot.latestPaidCondition);
  }
  if(opt.campaignCompact)addCampaignMemo(report);
  if(compare){
   section('期間比較（実績表と同じ対象）');
   add(['指標','基準期間','比較期間'].map(value=>cell(value,'header')),40);
   for(const [key,label,kind]of R.metricColumns)add([cell(label),metricCell(model.values[key],kind),metricCell(model.previous?.[key],kind)],32);
  }
 }
 if(opt.applicants){
  const addApplicantMetrics=values=>{
   addTableRow(['指標','数値'].map(value=>cell(value,'header')),34);
   for(const [key,label,kind] of applicantMetrics)addTableRow([cell(label,'label'),number(values[key],kind)],27);
   addTableRow([cell('設定した年齢範囲','label'),cell(values.ageRangeLabel||'範囲未設定')],27);
  };
  section('応募者分析（実績表と同じ対象）');
  addApplicantMetrics(model.values);
  const distribution=current&&model.rows.length?summarize(model.rows,current.id,{includeAgeDistribution:true}).ageDistribution:null;
  if(distribution){
   add([],12);
   wide('応募者の年代・年齢別内訳','section');
   pair('年齢が判明した人数',distribution.known);
   wide(ageDistributionNote);
   for(const [title,rows] of [['年代別',distribution.decades],['年齢別',distribution.ages]]){
    add([],12);
    addTableRow([cell(title,'header'),cell('人数','header'),cell('全体に占める割合','header')],34);
    for(const {label,count,share} of rows){
     const total=label==='合計';
     addTableRow([cell(label,total?'totalLabel':'label'),number(count,'number',total),number(share,'percent',total)],30);
    }
   }
  }else wide('年代・年齢別の内訳は、対象期間の応募者CSVを登録・照合すると出力できます。');
  const groups=R.groupByCampaign(model.rows);
  if(groups.length){
   add([],12);
   wide('キャンペーン別の応募者分析','section');
   for(const {campaign,rows} of groups){
    wide(campaign,'section');
    addApplicantMetrics(summarize(rows,current?.id));
    add([],10);
   }
  }
 }
 if(opt.funnel){
  section('支店全体の歩留まり');
  const branchPeriod=current;
  if(!opt.compactHeader){
   pair('歩留まりの対象',place+'の支店全体（直接入力）');pair('歩留まりの期間',period(branchPeriod));
  }
  if(spansMultipleMonths(current))wide('支店全体とキャンペーン別で、選んだ期間の広告実績と照合済みの応募記録を使います。');
  const observation=state.branchSimulation?.observations?.[branchPeriod?.id],legacy=SA.observationFor(state,branchPeriod?.id,'branch');
  const branch=branchPeriod?.rows.length?summarize(branchPeriod.rows,branchPeriod.id):{},adSpend=branchPeriod?.rows.length?C.totals(branchPeriod.rows).spend:null;
  let counts={},cost=adSpend,newPeople=null,origin='応募者CSVと広告実績CSV',note='',asOf='';
  if(observation){
   counts={people:optional(observation.people),...Object.fromEntries(['contact','newRegistered','interview','referred','decided'].map(key=>[key,observation.tracked.includes(key)?optional(observation.counts[key]):null]))};
   cost=observation.costScope==='total'?optional(observation.spend):optional(observation.spend)??adSpend;newPeople=optional(observation.newPeople);origin='登録済みの支店実績（人数は変更できます）';note=observation.note;asOf=observation.asOf;
  }else if(legacy){
   counts=storedFunnelCounts(legacy);
   cost=SA.observationCost(legacy,{spend:adSpend});newPeople=optional(legacy.newPeople);origin='「実績と逆算」の支店実績（人数は変更できます）';note=legacy.note;asOf=legacy.asOf;
  }
  const people=counts.people??branch.allPeople??null,samePeople=finite(people)&&finite(branch.allPeople)&&people===branch.allPeople,rangeCount=samePeople?branch.ageCount??null:null;
  wide(opt.compactHeader?'黄色のセルに人数・費用を入れると、割合と単価を再計算します。':'淡い黄色のセルへ人数・費用を入力すると、割合と単価が自動で変わります。同じ期間・支店の値を入力してください。空欄は未入力、０は実績０として扱います。');
  addFunnelTable(report,addTableRow,{...counts,people,range:rangeCount,cost,newPeople});

  if(opt.campaignFunnel){
   const source=campaignSnapshot?.rows??(current?.rows||[]).filter(row=>campaigns===null||campaigns.includes(row.campaign));
   const groups=R.groupByCampaign(source.filter(row=>selectableCampaign(row.campaign)));
   if(groups.length){
    add([],12);
    wide('キャンペーン別の歩留まり（直接入力）','section');
    pair('集計期間',period(current));
    wide('キャンペーンごとに、同じ期間の人数と費用を入力してください。複数のキャンペーンへ応募した方は、初回の応募先に１人として入力します。');
    const first=report.rows.length+1,inputs=[];
    for(const {campaign,rows} of groups){
     add([],10);
     wide('キャンペーン　'+campaign,'section');
     const values=campaignFunnelValues(state,current,campaign,sum(rows,current?.id));
     inputs.push(values);
     addFunnelTable(report,addTableRow,values);
    }
    const last=report.rows.length,totals=Object.fromEntries(Object.keys(funnelLabels).map(key=>{
     const values=inputs.map(input=>input[key]);
     return [key,values.every(finite)?values.reduce((total,value)=>total+value,0):null];
    }));
    add([],12);
    wide('選択キャンペーンの合計（自動）','section');
    wide('すべての対象キャンペーンで入力がそろった項目を合計します。割合と単価は合計の人数・費用から計算します。');
    addFunnelTable(report,addTableRow,totals,{aggregate:{first,last,count:groups.length}});
   }
  }
  const countLabel=value=>finite(value)?value+'人':'未確認';
  const references=[
   ['新規登録率の分母','新規応募者の母数'],['面談率の分母','コンタクト人数'],
   ['支店全体の人数の初期値',origin],['対象費用の初期値','登録した対象費用またはIndeed費用'],
   ['応募者CSVの集計','応募者 '+countLabel(branch.allPeople)+'／設定範囲内 '+countLabel(branch.ageCount)+'／'+(branch.ageRangeLabel||'年齢範囲未設定')]
  ];
  if(asOf)references.push(['確認日',asOf]);
  add([],12);
  const referenceTitle=add([cell('割合の分母・初期値','section')],28);
  report.merges.push(`A${referenceTitle}:F${referenceTitle}`);
  for(const [label,value] of [['項目','内容'],...references]){
   const heading=label==='項目',style=heading?'header':'text';
   const row=addTableRow([cell(label,heading?'header':'label'),cell(value,style),...Array.from({length:4},()=>cell(null,style))],28);
   report.merges.push(`B${row}:F${row}`);
  }
  if(finite(counts.people)&&finite(branch.allPeople)&&!samePeople)wide('登録した支店実績と応募者CSVの応募者数が異なるため、設定範囲内の入力欄は空欄です。同じ対象の人数を確認して入力してください。');
  if(note)wide(note);
  wide('設定範囲内人数を基準にした割合は、同じ対象者を追って入力した場合の参考値です。');
 }
 if(opt.actions){
  section('対応メモ');
  const scopes=campaigns===null?null:new Set(campaigns.map(SA.scopeId));
  const combined=spansMultipleMonths(current);
  const actions=(state.sa?.actions||[]).filter(item=>(opt.internal||item.audience==='customer')&&(item.scope==='branch'||scopes===null||scopes.has(item.scope))&&(!combined||item.date>=current.start&&item.date<=current.end));
  add(['対象','施策','対応内容','担当','確認期限','評価方法','結果'].map(value=>cell(value,'header')),42);
  for(const action of actions)add([action.targetLabel,action.title,action.change,action.owner,action.due,action.evaluation,action.result].map(value=>cell(value)),50);
  if(!actions.length)wide('出力対象の施策は未登録です。下の空欄は打ち合わせメモとして使えます。');
  add(Array.from({length:7},()=>cell(null,'inputText')),48);
 }
 return report;
}

function relocatedFormula(expression,offset,start,end){
 return expression.replace(/"(?:""|[^"])*"|(?<![A-Za-z0-9_])(\$?[A-Z]{1,3})(\$?)([1-9]\d*)(?![A-Za-z0-9_(])/g,(match,column,absolute,row)=>{
  if(!column)return match;const sourceRow=Number(row);if(sourceRow<start||sourceRow>end)throw Error('試算の参照範囲を確認してください。');return column+absolute+(sourceRow+offset);
 });
}
function appendReportRows(sheet,report,start=1,end=report.rows.length){
 const offset=sheet.rows.length+1-start;
 for(const row of report.rows.slice(start-1,end))sheet.rows.push({...row,cells:row.cells.map(value=>({...value,...(value.formula?{formula:relocatedFormula(value.formula,offset,start,end)}:{})}))});
 for(const range of report.merges){
  const [first,last]=[...range.matchAll(/[A-Z]+(\d+)/g)].map(match=>Number(match[1]));
  if(first>=start&&last<=end)sheet.merges.push(range.replace(/([A-Z]+)(\d+)/g,(_,column,row)=>column+(Number(row)+offset)));
 }
 return offset;
}
export function splitReport(report){
 const names={'数値実績':'数値実績','期間比較（実績表と同じ対象）':'数値実績','応募者分析（実績表と同じ対象）':'応募者分析','支店全体の歩留まり':'歩留まり','対応メモ':'対応メモ'},sheets=[],headerEnd=(report.sections[0]?.row||1)-1;
 for(let index=0;index<report.sections.length;index++){
  const part=report.sections[index],name=names[part.label]||part.label.slice(0,31);let sheet=sheets.find(item=>item.name===name);
  if(!sheet){sheet={name,rows:[],merges:[],sections:[],widths:name==='歩留まり'?[28,16,22,22,26,20,42,14]:name==='応募者分析'?[34,18,64,16,16,16,16,16]:report.widths,createdAt:report.createdAt};appendReportRows(sheet,report,1,headerEnd);if(sheet.rows[1]?.cells[0])sheet.rows[1].cells[0].value=name;sheets.push(sheet);}
  const end=index+1<report.sections.length?report.sections[index+1].row-1:report.rows.length,offset=appendReportRows(sheet,report,part.row,end);sheet.sections.push({...part,row:part.row+offset});
 }
 return {sheets,createdAt:report.createdAt};
}

function buildComparisonSheet(snapshot,{current,previous,place,createdAt,grouping}){
 const axes=snapshot.axes,job=!axes&&snapshot.mode!=='campaigns';
 const lines=snapshot.tableLines??snapshot.lines.filter(line=>job?line.kind==='job':!axes||line.path?.length===axes.length);
 const jobIds=job&&snapshot.usesJobIds;
 const labels=axes?[...axes.map(P.dimensionLabel),...(snapshot.byCampaign?['キャンペーン']:[])]:job?['案件コード','求人名','キャンペーン',...(jobIds?['求人ID']:[])]:['キャンペーン'];
 const widths=axes?[...axes.map(key=>key==='title'?40:22),...(snapshot.byCampaign?[30]:[])]:job?[18,40,30,...(jobIds?[18]:[])]:[34];
 const sheet={name:'期間比較',rows:[],merges:[],widths,createdAt};
 const add=(cells,height=26)=>sheet.rows.push({cells,height});
 const note=(value,style='note')=>{
  add([cell(value,style)],32);
  const row=sheet.rows.length;
  sheet.merges.push(`A${row}:H${row}`);
 };
 note(sheet.name,'title');
 note([place,snapshot.label].filter(Boolean).join('／'));
 note('基準期間　'+period(current)+'　比較期間　'+period(previous));
 note('青い列は基準期間−比較期間。率の差はポイント。どちらかの数値が未算出の場合は空欄。');
 const metrics=R.metricColumns;
 const header=labels.map(label=>cell(label,'header'));
 for(const [,label,kind] of metrics){
  header.push(cell(label+'\n基準期間','header'),cell(label+'\n比較期間','header'),cell(label+'\n差'+(kind==='percent'?'（pt）':''),'case_label'));
  widths.push(16,16,16);
 }
 if(axes||job){header.push(cell('求人URL','header'));widths.push(48);}
 add(header,68);
 const first=sheet.rows.length;
 for(const line of lines){
  if(line.kind==='campaignHeading')continue;
  const values=axes?[
   ...axes.map(axis=>{const label=line.path?.find(part=>part.field===axis)?.label??'';return axis==='title'&&axes.includes('caseCode')?K.titleWithoutCode(label,snapshot.codeRule,line.caseCode):label;}),
   ...(snapshot.byCampaign?[line.campaign]:[])
  ]:job?[line.caseCode||'',K.titleWithoutCode(line.label,grouping,line.caseCode),line.campaign,...(jobIds?[line.jobId??'']:[])]:[line.campaign];
  const cells=values.map(value=>cell(value));
  for(const [key,,kind] of metrics){
   const now=line.previousOnly?null:line.values[key],format=kind==='yen'?'currency':kind;
   cells.push(kind==='text'?cell(now):number(now,format));
   const old=line.previous?.[key],delta=finite(now)&&finite(old)?now-old:null;
   const difference=delta===null?null:kind==='percent'?delta*100:delta;
   cells.push(number(old,format),cell(difference,'case_'+(kind==='percent'?'decimal':format)));
  }
  if(axes||job)cells.push(postingCell(line.urls));
  add(cells,34);
 }
 if(sheet.rows.length>first)sheet.autoFilter=`A${first}:${columnName(header.length-1)}${sheet.rows.length}`;
 else note('対象の実績がありません。');
 return sheet;
}

function uniqueSheetName(label,used){
 const base=label.replace(/[\x00-\x1f\\/?*:[\]]/g,' ').trim();
 let suffix='',index=1,name;
 do{
  name=base.slice(0,31-suffix.length).replace(/[\ud800-\udbff']+$/u,'')+suffix;
  suffix='_'+(++index);
 }while(used.has(name.toLowerCase()));
 used.add(name.toLowerCase());
 return name;
}

function missingMonthSheet(name,createdAt){
 return {name,createdAt,widths:[44,16,16,16,16,16,16,16],merges:['A2:H2','A3:H3'],rows:[
  {cells:[],height:12},
  {cells:[cell(name,'title')],height:32},
  {cells:[cell('対象月の広告実績CSVが未登録です。月別データから登録すると集計できます。','note')],height:32}
 ]};
}

function applicationTrendKey(line){
 if(line.previousOnly||!selectableCampaign(line.campaign))return '';
 if(line.path?.length)return line.path.at(-1).id;
 if(line.kind==='campaign')return JSON.stringify(['campaign',line.campaign]);
 if(line.kind==='case'&&line.caseId)return JSON.stringify(['case',line.caseId]);
 if(line.kind==='job'&&line.jobKey)return JSON.stringify(['job',line.campaign,line.jobKey,line.categoryJobId]);
 return '';
}

function monthlyApplicationTrends([newer,older],earlier,oldest,options){
 const marks=new WeakMap(),months=[newer,older].filter(item=>item?.month).map(item=>monthLabel(item.month)).join('・');
 const note=(months?'応募の推移（'+months+'）　':'')+R.noApplicationNote;
 const index=(report,key)=>new Map((report?.snapshots?.[key]?.lines||[]).flatMap(line=>{
  const id=applicationTrendKey(line);
  return id?[[id,line]]:[];
 }));
 const fullPredecessor=(following,report)=>following?.month&&report?.month===previousMonth(following.month)&&isFullMonth(report.current);
 const oldFull=fullPredecessor(newer,older),earlierFull=fullPredecessor(older,earlier),oldestFull=fullPredecessor(earlier,oldest);
 for(const [key] of performanceTabs){
  if(!options[key])continue;
  const current=index(newer,key),preceding=index(older,key);
  const observe=lines=>new Map([...lines].map(([id,line])=>[id,R.applicationObservation(line.values)]));
  const old=observe(preceding),before=earlierFull?observe(index(earlier,key)):new Map();
  const cutoff=oldestFull?observe(index(oldest,key)):new Map();
  const paired=older?.month&&older.month===previousMonth(newer?.month);
  if(newer?.current&&paired){
   const chosen=observe(current);
   for(const [id,line] of current){
    const now=chosen.get(id),prior=old.get(id);
    const trend=now==='applied'&&prior==='applied'?'applicationsBothMonths':
     oldFull&&now==='zero'?R.latestApplicationStatus([id],[chosen,old,before]):null;
    if(trend){marks.set(line,trend);marks.set(preceding.get(id),trend);}
   }
  }
  if(oldFull)for(const [id,line] of preceding){
   if(old.get(id)!=='zero')continue;
   const trend=R.latestApplicationStatus([id],[old,before,cutoff]),pairedTrend=marks.get(line);
   if(trend&&(!pairedTrend||trend==='noApplicationsThreeMonths'))marks.set(line,trend);
  }
 }
 return {marks,note};
}

function buildMonthlyCampaignSheet(reports,createdAt,applicationTrends){
 const widths=reports.reduce((list,{sheet})=>sheet.widths.map((width,index)=>Math.max(width,list[index]||0)).concat(list.slice(sheet.widths.length)),[]);
 const joined={name:'キャンペーン別実績',rows:[],merges:[],widths,createdAt};
 const orderedReports=[...reports].sort((a,b)=>b.month.localeCompare(a.month));
 for(const [index,{month,current,sheet}] of orderedReports.entries()){
  const title=joined.rows.push({cells:[cell(monthLabel(month)+'／'+joined.name,'title'),cell(null),cell(monthCoverage(current),'note')],height:32});
  joined.merges.push(`A${title}:B${title}`,`C${title}:H${title}`);
  if(index===0)addApplicationLegend(joined,true,monthlyTrendColors,applicationTrends.note);
  if(!current)continue;
  const first=sheet.rows.findIndex(row=>row.cells[0]?.style==='header')+1;
  appendReportRows(joined,sheet,first,sheet.performanceEnd);
 }
 addCampaignMemo(joined);
 return joined;
}

function buildMonthlyApplicantSheet(monthlyReports,{activeReport,campaigns,place,summarize},createdAt){
 const months=[...monthlyReports].sort((a,b)=>a.month.localeCompare(b.month)).map(({month,current,snapshots})=>{
  const snapshot=snapshots?.[activeReport]||snapshots?.campaigns;
  const rows=snapshot?.rows??(current?.rows||[]).filter(row=>hasCampaignName(row.campaign)&&(campaigns==null||campaigns.includes(row.campaign)));
  const values=current&&rows.length?summarize(rows,current.id,{includeAgeDistribution:true}):{};
  return {month,current,values,distribution:values.ageDistribution,campaignRows:new Map(R.groupByCampaign(rows).map(({campaign,rows})=>[campaign,rows]))};
 });
 const widths=[34,...months.flatMap(()=>[18,16])],lastColumn=columnName(widths.length-1);
 const width=widths.reduce((total,value)=>total+value,0)-6;
 const sheet={name:'応募者分析',rows:[],merges:[],widths,createdAt};
 const add=(cells,height=25)=>sheet.rows.push({cells,height});
 const addTableRow=(cells,height)=>sheet.rows.push({cells,height,grid:true});
 const wide=(value,style='note')=>{
  const row=add([cell(value,style)],style==='title'?32:Math.max(26,Math.ceil(excelTextWidth(value)/width)*15+8));
  sheet.merges.push(`A${row}:${lastColumn}${row}`);
 };
 const pairedRow=(label,cells,heading=false)=>{
  const height=Math.min(409,Math.max(27,...cells.map(({value})=>Math.ceil(excelTextWidth(text(value))/30)*15+9)));
  const row=addTableRow([cell(label,heading?'header':'label'),...cells.flatMap(value=>[value,cell(null,value.style)])],height);
  for(let index=0;index<months.length;index++)sheet.merges.push(`${columnName(1+index*2)}${row}:${columnName(2+index*2)}${row}`);
 };
 const details=(label,value)=>pairedRow(label,months.map(month=>cell(value(month))));
 const headings=label=>pairedRow(label,months.map(({month})=>cell(monthLabel(month),'header')),true);
 add([],12);
 wide(sheet.name,'title');
 if(place)wide(place);
 headings('指標');
 details('集計期間',({current})=>current?period(current):'広告実績CSV未登録');
 details('応募者データ',({current,distribution})=>current?(distribution?'照合済み':'未登録・未照合'):'');
 details('設定した年齢範囲',({current,values})=>current?values.ageRangeLabel||'年齢範囲未設定':'');
 for(const [key,label,kind] of applicantMetrics)pairedRow(label,months.map(({values})=>number(values[key],kind)));
 if(months.some(month=>month.distribution)){
  pairedRow('年齢が判明した人数',months.map(({distribution})=>number(distribution?.known)));
  add([],12);
  wide(ageDistributionNote);
  for(const [title,key] of [['年代別','decades'],['年齢別','ages']]){
   add([],12);
   headings(title);
   addTableRow([cell('区分','label'),...months.flatMap(()=>[cell('人数','label'),cell('割合','label')])],23);
   const counts=months.map(({distribution})=>new Map(distribution?.[key].map(row=>[row.label,row])));
   const labels=[...new Set(counts.flatMap(entries=>[...entries.keys()]))].filter(label=>label!=='合計'&&label!=='年齢不明').sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}));
   for(const label of [...labels,'年齢不明','合計']){
    const total=label==='合計';
    addTableRow([cell(label,total?'totalLabel':'label'),...months.flatMap(({distribution},index)=>{
     const count=counts[index].get(label)?.count??(distribution?0:null);
     return [number(count,'number',total),number(distribution?.total?count/distribution.total:null,'percent',total)];
    })],23);
   }
  }
 }
 const campaignNames=[...new Set(months.flatMap(({campaignRows})=>[...campaignRows.keys()]))].sort((a,b)=>a.localeCompare(b,'ja'));
 if(campaignNames.length){
  add([],12);
  wide('キャンペーン別の応募者分析','section');
  for(const campaign of campaignNames){
   add([],10);
   wide(campaign,'section');
   headings('指標');
   const values=months.map(({current,campaignRows})=>{
    const rows=campaignRows.get(campaign);
    return rows?.length&&current?summarize(rows,current.id):{};
   });
   for(const [key,label,kind] of applicantMetrics)pairedRow(label,values.map(summary=>number(summary[key],kind)));
   pairedRow('設定した年齢範囲',values.map(summary=>cell(summary.ageRangeLabel)));
  }
 }
 return sheet;
}

function buildApplicantMeetingSheet({month,current,rows=[]},place,createdAt){
 const widths=[38,19,10,16,30,45,23,36],lastColumn=columnName(widths.length-1);
 const sheet={name:month?month+' '+applicantMeetingTitle:applicantMeetingTitle,rows:[],merges:[],widths,createdAt};
 const wide=(value,style='note',height=26)=>{
  const row=sheet.rows.push({cells:[cell(value,style)],height});
  sheet.merges.push(`A${row}:${lastColumn}${row}`);
 };
 wide(month?monthLabel(month)+'／'+applicantMeetingTitle:applicantMeetingTitle,'title',32);
 wide([place,monthCoverage(current)].filter(Boolean).join('　'));
 wide('応募者をキャンペーンごとに１人１行にまとめます。拠点名・管理番号と求人URLは複数ある場合も表示します。黄色の欄に選考状況とメモを記入できます。');
 const unnamed=rows.filter(row=>!row.name).length;
 if(unnamed)wide(`氏名が空欄の行が${unnamed}件あります。「Excel出力」で「応募者確認メモ（氏名あり）」を選び、「氏名を更新」から元の応募者CSVを選んでください。`);
 const countedElsewhere=rows.filter(row=>row.countedIn);
 if(countedElsewhere.length)wide('キャンペーン別・求人別の全経路応募者数（重複除外）では、同じ人を期間内で最初の応募先に１人だけ計上します。次の行の人は別のキャンペーンで計上済みのため、この行のキャンペーンの人数には含みません。\n'+countedElsewhere.map(row=>`${row.campaign}　${row.name||'氏名空欄'}（${row.date}）→ ${row.countedIn}に計上`).join('\n'),'note',Math.min(409,26+16*countedElsewhere.length));
 const headings=['キャンペーン','氏名','年齢','最終応募日','拠点名・管理番号','応募先の求人URL','選考状況','メモ'];
 const first=sheet.rows.push({cells:headings.map(label=>cell(label,'header')),height:31,grid:true});
 for(const row of rows){
  const managementLabels=row.managementLabels??[];
  const managementLines=managementLabels.reduce((sum,label)=>sum+Math.ceil(excelTextWidth(label)/26),0);
  const urlLines=row.urls.reduce((sum,url)=>sum+Math.ceil(excelTextWidth(url)/41),0);
  const height=Math.min(409,Math.max(38,15*Math.max(urlLines,managementLines,Math.ceil(excelTextWidth(row.campaign)/34))+8));
  const cells=[cell(row.campaign,'label'),cell(row.name),number(row.age),cell(row.date),cell(managementLabels.join('\n')||null),postingCell(row.urls),cell(row.status,'inputText'),cell(null,'inputText')];
  sheet.rows.push({cells,height,grid:true});
 }
 sheet.freezeRows=first;
 if(rows.length)sheet.autoFilter=`A${first}:${lastColumn}${sheet.rows.length}`;
 else wide('選択した期間・キャンペーンに照合済みの応募者がいません。月別データの登録内容を確認してください。');
 return sheet;
}

function buildUnappliedSheet(args,createdAt){
 const {basis,period,snapshot}=args.unappliedReport;
 if(!period)return missingMonthSheet(R.unappliedTitle,createdAt);
 const summarize=(rows,id)=>args.summarize(rows,id,{dataset:period});
 const empty=Object.fromEntries(sections.map(([key])=>[key,false]));
 const report=buildReport({...args,createdAt,periods:{current:period,previous:null},snapshot,summarize,applicationTrends:null,
  options:{...empty,mode:'pivot',performance:true,compactHeader:true,caseColumn:true,campaignBlocks:true,listingColumn:true,unapplied:true}});
 const sheet=splitReport(report).sheets[0];
 sheet.name=R.unappliedTitle;
 sheet.performance=report.performance;
 sheet.rows[1].cells[0].value=R.unappliedTitle+'／累計';
 sheet.rows[1].cells[3].value='判定の基準　'+monthCoverage(basis)+'\n累計の期間　'+monthCoverage(period);
 sheet.rows[1].height=36;
 sheet.freezeRows=sheet.rows.findIndex(row=>row.cells[0]?.style==='header')+1;
 if(!snapshot.rows.length)sheet.rows.push({cells:[cell('選択条件内に、２か月以上応募がない求人はありません。','note')],height:32});
 return sheet;
}

function buildInRangeJobsSheet({inRangeJobHistory,state,place},createdAt){
 const metrics=R.metricColumns,grouping=K.grouping(state.caseGrouping);
 const headings=['年月','キャンペーン','案件コード','求人名','掲載状況',...metrics.map(([,label])=>label.replace('（','\n（')),'求人URL'];
 const sheet={name:inRangeJobsTitle,createdAt,rows:[],merges:[],widths:[14,32,18,46,20,...metrics.map(()=>16),48]};
 const note=(value,style='note')=>{
  const row=sheet.rows.push({cells:[cell(value,style)],height:32});
  sheet.merges.push(`A${row}:I${row}`);
 };
 note(inRangeJobsTitle,'title');
 note([place,inRangeJobHistory.throughMonth?monthLabel(inRangeJobHistory.throughMonth)+'までの登録済みデータ':'登録済みの月別データ'].filter(Boolean).join('／'));
 note('選定基準　設定範囲内の応募者が１人以上いる求人（全経路の照合分、重複を除く）。保存中の設定範囲で月ごとに集計。掲載状況は最新の登録CSVが基準です。');
 sheet.rows.push({cells:headings.map(label=>cell(label,'header')),height:58});
 const first=sheet.rows.length;
 sheet.freezeRows=first;
 for(const {month,lines} of [...inRangeJobHistory.months].sort((a,b)=>b.month.localeCompare(a.month))){
  const byResponse=[...lines].sort((a,b)=>b.values.ageCount-a.values.ageCount||a.campaign.localeCompare(b.campaign,'ja')||a.label.localeCompare(b.label,'ja'));
  for(const line of byResponse){
   const code=line.caseCode,known=code&&!['未設定','未判別','複数案件'].includes(code);
   const title=known?K.titleWithoutCode(line.label,grouping,code):line.label;
   const info=[month,line.campaign,known?code:'',title,line.listingStatus];
   const cells=[...info.map(value=>cell(value)),...metrics.map(([key,,kind])=>number(line.values[key],kind==='yen'?'currency':kind)),postingCell(line.urls)];
   const height=Math.min(409,Math.max(26,15*Math.ceil(excelTextWidth(title)/42)+8));
   sheet.rows.push({cells,height,grid:true});
  }
 }
 if(sheet.rows.length>first)sheet.autoFilter=`A${first}:${columnName(headings.length-1)}${sheet.rows.length}`;
 else note('対象の求人はありません。月別の応募者CSVと設定範囲の登録状況を確認してください。');
 return sheet;
}

function buildMonthlyWorkbook(args,options,createdAt){
 const {monthlyReports,monthComparison,earlierReport,oldestReport,unappliedReport,inRangeJobHistory,...base}=args,sheets=[],campaigns=[],sheetsByType=new Map(),usedTitles=new Set();
 const applicationTrends=monthlyApplicationTrends(monthlyReports,earlierReport,oldestReport,options);
 const memoMonth=monthlyReports.findIndex(item=>item.current);
 for(const [index,{month,current,snapshots}] of monthlyReports.entries()){
  const perMonth={...options,applicants:false,applicantMeeting:false,comparison:false,unapplied:false,inRangeJobs:false,actions:options.actions&&index===memoMonth};
  const selected=workbookSections.filter(([key])=>perMonth[key]);
  if(!selected.length)continue;
  const book=current?buildWorkbook({...base,snapshots,snapshot:null,periods:{current,previous:null},applicationTrends,createdAt,options:perMonth}):
   {sheets:selected.map(([key,name])=>missingMonthSheet(key==='pivot'&&args.combinedJobDetails?'求人別実績':name,createdAt))};
  for(const sheet of book.sheets){
   const {name}=sheet;
   if(name==='対応メモ'){sheets.push(sheet);continue;}
   if(name==='キャンペーン別実績'){campaigns.push({month,current,sheet});continue;}
   const title=sheet.rows.find(row=>row.cells[0]?.style==='title')?.cells[0];
   if(title)title.value=monthLabel(month)+'／'+title.value;
   sheet.name=uniqueSheetName(month+' '+name,usedTitles);
   if(!sheetsByType.has(name))sheetsByType.set(name,[]);
   sheetsByType.get(name).push(sheet);
  }
 }
 sheets.unshift(...[...sheetsByType.values()].flat());
 if(options.applicantMeeting)sheets.unshift(...(args.applicantMeetings??monthlyReports).map(report=>buildApplicantMeetingSheet(report,base.place,createdAt)));
 if(options.applicants)sheets.unshift(buildMonthlyApplicantSheet(monthlyReports,base,createdAt));
 if(campaigns.length)sheets.unshift(buildMonthlyCampaignSheet(campaigns,createdAt,applicationTrends));
 if(options.comparison&&monthComparison?.snapshot){
  sheets.push(buildComparisonSheet(monthComparison.snapshot,{...monthComparison.periods,place:base.place,createdAt,grouping:K.grouping(base.state.caseGrouping)}));
 }
 if(options.unapplied&&unappliedReport)sheets.push(buildUnappliedSheet(args,createdAt));
 if(options.inRangeJobs&&inRangeJobHistory)sheets.push(buildInRangeJobsSheet(args,createdAt));
 if(!sheets.length)throw Error('出力するタブを１つ以上選んでください。');
 return {sheets,createdAt};
}

export function buildWorkbook(args){
 const options={...defaultWorkbookOptions(),...args.options},createdAt=args.createdAt||new Date().toISOString(),snapshots=args.snapshots||{},sheets=[];
 if(args.monthlyReports?.length)return buildMonthlyWorkbook(args,options,createdAt);
 const datasets=args.datasets||args.state.datasets,periods=args.periods||{current:datasets.find(item=>item.id===args.state.current),previous:datasets.find(item=>item.id===args.state.previous)};
 const tableReport=args.tableReport||args.activeReport||performanceTabs.find(([key])=>snapshots[key])?.[0];
 const empty=Object.fromEntries(sections.map(([key])=>[key,false]));
 for(const [key,label]of performanceTabs)if(options[key]){
  const name=key==='pivot'&&args.combinedJobDetails?'求人別実績':label;
  const snapshot=snapshots[key]||null,mode=snapshot?.mode||(key==='jobs'&&K.grouping(args.state.caseGrouping).mode!=='off'?'cases':key);
  const report=buildReport({...args,createdAt,snapshot,options:{...empty,performance:true,periodSummary:false,mode,details:true,campaignCompact:key==='campaigns',compactJobs:key==='jobs',compactHeader:true,caseColumn:key!=='campaigns',campaignBlocks:key!=='campaigns',listingColumn:key!=='campaigns'}});
  const sheet=splitReport(report).sheets[0];sheet.name=name;sheet.rows[1].cells[0].value=snapshot?.latestPaidOnly?'最新月の有料求人／'+name:name;sheet.performance=report.performance;
  if(key==='campaigns')sheet.performanceEnd=report.performanceEnd;
  if(key==='jobs'||key==='pivot')sheet.freezeRows=sheet.rows.findIndex(row=>row.cells[0]?.style==='header')+1;
  sheets.push(sheet);
 }
 const table=snapshots[tableReport],tableContext={...periods,place:args.place,createdAt,grouping:K.grouping(args.state.caseGrouping)};
 if(table&&options.comparison&&periods.current&&periods.previous)sheets.push(buildComparisonSheet(table,tableContext));
 if(additionalTabs.some(([key])=>options[key])){
  const report=buildReport({...args,createdAt,snapshot:args.snapshot||snapshots[args.activeReport]||snapshots.campaigns||null,campaignSnapshot:snapshots.campaigns,options:{...options,performance:false,compactHeader:true,periodSummary:false,campaignFunnel:options.funnel,mode:args.snapshot?.mode||snapshots[args.activeReport]?.mode||'campaigns'}});
  sheets.push(...splitReport(report).sheets);
 }
 if(options.applicantMeeting)sheets.push(buildApplicantMeetingSheet(args.applicantMeetings?.[0]??{current:periods.current},args.place,createdAt));
 if(options.unapplied&&args.unappliedReport)sheets.push(buildUnappliedSheet(args,createdAt));
 if(options.inRangeJobs&&args.inRangeJobHistory)sheets.push(buildInRangeJobsSheet(args,createdAt));
 if(!sheets.length)throw Error('出力するタブを１つ以上選んでください。');
 return {sheets,createdAt};
}
