import * as C from './core.js?v=a101a13b47c5a2b6';
import * as K from './cases.js?v=a101a13b47c5a2b6';
import * as R from './reports.js?v=a101a13b47c5a2b6';
import * as T from './table-ui.js?v=a101a13b47c5a2b6';
import {hasCampaignName} from './campaign-routing.js?v=a101a13b47c5a2b6';

export const dimensions=[['title','求人'],['pref','都道府県'],['city','市区町村'],['company','企業名'],['workId','お仕事ID'],['jobId','求人ID'],['employment','雇用形態'],['occupation','職種'],['caseCode','案件コード（求人名から）']];
export const dimensionLabel=key=>dimensions.find(d=>d[0]===key)?.[1]||key;
// Accept a previous backup's reference axis, then omit it from the current UI.
const fields=new Set([...dimensions.map(d=>d[0]),'ref']);
const metricKeys=new Set(R.metricColumns.map(c=>c[0]));
const derived=key=>key.startsWith('all')||key.startsWith('age');
export function defaults(data={}){
 const rule=K.grouping(data.caseGrouping);
 return {axes:rule.mode==='code'?['caseCode','title']:['company','title'],byCampaign:true,campaigns:null,code:{prefix:rule.prefix,digitsOnly:rule.digitsOnly,digits:rule.digits},filter:{field:'title',query:'',match:'contains'},filters:{},sort:'spend',direction:-1,showDiff:true};
}
export function validateSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.axes)||!value.axes.length||value.axes.length>fields.size||value.axes.some(key=>!fields.has(key))||new Set(value.axes).size!==value.axes.length)throw Error('集計項目を重複させず、１つ以上選んでください。');
 if(typeof value.byCampaign!=='boolean'||value.campaigns!==null&&(!Array.isArray(value.campaigns)||value.campaigns.length>1000||value.campaigns.some(v=>typeof v!=='string')))throw Error('集計するキャンペーンを確認してください。');
 if(!value.code||typeof value.code!=='object'||Array.isArray(value.code))throw Error('案件コードの読み取り方を確認してください。');
 K.validateGrouping({...value.code,mode:'code'});
 if(!value.filter||!fields.has(value.filter.field)||typeof value.filter.query!=='string'||value.filter.query.length>500||!['contains','exact'].includes(value.filter.match))throw Error('絞り込み条件を確認してください。');
 T.validateFilters(value.filters||{});
 if(!['label',...metricKeys].includes(value.sort)||![1,-1].includes(value.direction)||typeof value.showDiff!=='boolean')throw Error('集計表の並べ替えを確認してください。');
 return value;
}
export function settings(data){
 const base=defaults(data),value={...base,...(data.pivotSettings||{}),code:{...base.code,...data.pivotSettings?.code},filter:{...base.filter,...data.pivotSettings?.filter}};
 validateSettings(value);value.axes=value.axes.filter(key=>key!=='ref');if(!value.axes.length)value.axes=['title'];
 if(value.filter.field==='ref')value.filter={field:'title',query:'',match:'contains'};
 return value;
}
export function cell(row,field,code){
 if(field==='workId'||field==='jobId'){
  const ids=C.categoryIds(row.category),status=ids[field==='workId'?'workStatus':'jobStatus'],value=ids[field];
  return {value,key:value?'value:'+value:status==='ambiguous'||status==='unparsed'?'unparsed':'missing',label:value||(status==='ambiguous'||status==='unparsed'?'未判別':'未記録'),status};
 }
 if(field==='caseCode'){
  const info=K.codeInfo(row.title,code.prefix,code);
  return {value:info.value,key:info.value?'value:'+info.value:info.status==='ambiguous'?'unparsed':'missing',label:info.value||(info.status==='ambiguous'?'複数候補・未判別':'コードなし'),status:info.status};
 }
 const value=C.clean(row[field]);return {value,key:value?'value:'+value:'missing',label:value||'未記録',status:value?'known':'missing'};
}
const summary=(summarize,rows,datasetId)=>{const result=summarize?.(rows,datasetId);return result?.values||result||{};};
export function filterRows(rows,rule,summarize,datasetId){
 const query=C.clean(rule.filter.query),target=rule.filter.match==='exact'?query:query.toLocaleLowerCase(),filters=Object.entries(rule.filters||{}),needsDerived=filters.some(([key])=>derived(key));
 return rows.filter(row=>{
  if(!hasCampaignName(row.campaign)||rule.campaigns!==null&&!rule.campaigns.includes(row.campaign))return false;
  const value=query?cell(row,rule.filter.field,rule.code).value:'';
  if(query&&!(rule.filter.match==='exact'?value===target:value.toLocaleLowerCase().includes(target)))return false;
  if(!filters.length)return true;
  const values={...C.metrics(row),...(needsDerived?summary(summarize,[row],datasetId):{})};
  return filters.every(([key,condition])=>R.accepts(values[key],condition));
 });
}
function tree(rows,rule,summarize,datasetId){
 const roots=new Map(),nodes=new Map();
 for(const row of rows){
  let level=roots,path=[],labels=[],parentId=null;const campaign=rule.byCampaign?row.campaign:'選択キャンペーンの合算';
  for(const field of rule.axes){
   const value=cell(row,field,rule.code);path=[...path,[field,value.key]];labels=[...labels,{field,label:value.label,status:value.status}];const id=JSON.stringify([campaign,path]);
   if(!level.has(id)){const node={id,parentId,campaign,field,label:value.label,status:value.status,path:labels,depth:path.length-1,rows:[],children:new Map()};level.set(id,node);nodes.set(id,node);}
   const node=level.get(id);node.rows.push(row);level=node.children;parentId=id;
  }
 }
 for(const node of nodes.values()){
  node.metrics=C.totals(node.rows);node.children=[...node.children.values()];
  node.sortValues=derived(rule.sort)?{...node.metrics,...summary(summarize,node.rows,datasetId)}:node.metrics;
 }
 const compare=(a,b)=>{
  const av=rule.sort==='label'?a.label:a.sortValues[rule.sort],bv=rule.sort==='label'?b.label:b.sortValues[rule.sort];
  if(av===null||av===undefined)return bv===null||bv===undefined?0:1;if(bv===null||bv===undefined)return -1;
  return rule.direction*(typeof av==='number'?av-bv:String(av).localeCompare(String(bv),'ja'))||a.label.localeCompare(b.label,'ja');
 };
 for(const node of nodes.values())node.children.sort(compare);
 return {roots:[...roots.values()].sort((a,b)=>a.campaign.localeCompare(b.campaign,'ja')||compare(a,b)),nodes};
}
export function buildPivot(current,previous,rule,{summarize}={}){
 validateSettings(rule);
 const rows=filterRows(current?.rows||[],rule,summarize,current?.id),oldRows=filterRows(previous?.rows||[],rule,summarize,previous?.id),result=tree(rows,rule,summarize,current?.id),old=tree(oldRows,rule,summarize,previous?.id);
 for(const node of result.nodes.values())node.previousRows=old.nodes.get(node.id)?.rows||[];
 return {...result,rows,oldRows,rule,leafNodes:[...result.nodes.values()].filter(node=>!node.children.length),metrics:C.totals(rows),issues:rows.filter(row=>rule.axes.some(field=>['workId','jobId','caseCode'].includes(field)&&['ambiguous','unparsed'].includes(cell(row,field,rule.code).status))),employmentMissing:rule.axes.includes('employment')?rows.filter(row=>!C.clean(row.employment)).length:0};
}
export function visibleNodes(model,expanded={},defaultExpanded=false){
 const out=[],add=node=>{out.push(node);if(expanded[node.id]??defaultExpanded)for(const child of node.children)add(child);};for(const node of model.roots)add(node);return out;
}
// Repeat the ancestor summaries when a long group crosses a page boundary.
// Repeated display context never participates in totals or CSV export.
export function pageNodes(model,nodes,page=0,size=50){
 const pages=Math.max(1,Math.ceil(nodes.length/size)),index=Math.max(0,Math.min(page,pages-1)),rows=nodes.slice(index*size,(index+1)*size),context=[];
 let parent=rows[0]?.parentId;
 while(parent){const node=model.nodes.get(parent);if(!node)break;context.unshift(node);parent=node.parentId;}
 return {rows:[...context,...rows],contextIds:new Set(context.map(node=>node.id)),pages,index,total:nodes.length,start:nodes.length?index*size+1:0,end:Math.min((index+1)*size,nodes.length)};
}
