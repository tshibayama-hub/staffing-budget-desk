import * as C from './core.js?v=a101a13b47c5a2b6';

export function prefixes(value) {
 const entries=String(value??'').normalize('NFKC').toLowerCase().trim().split(/[\s,、]+/u).filter(Boolean);
 return [...new Set(entries)];
}

function validPrefixes(value) {
 const list=prefixes(value);
 return list.length>0&&list.length<=20&&list.every(prefix=>/^[a-z0-9]{1,12}$/.test(prefix));
}

export function codeRuleLabel(rule) {
 return rule.digitsOnly?'数字だけ':prefixes(rule.prefix).map(prefix=>prefix+'＋数字').join('・');
}

export function validateGrouping(value){
 if(value===undefined||value===null)return;
 if(typeof value!=='object'||Array.isArray(value)||!['off','code','manual'].includes(value.mode))throw Error('案件のまとめ方を確認してください。');
 if(value.mode==='code'&&!value.digitsOnly&&!validPrefixes(value.prefix))throw Error('案件コードの先頭は英数字１〜１２文字で入力してください。複数の場合は「c, t」のように区切れます。');
 if(value.digitsOnly!==undefined&&typeof value.digitsOnly!=='boolean')throw Error('案件コードの形式を確認してください。');
 if(value.digits!==undefined&&value.digits!==''&&(!Number.isInteger(Number(value.digits))||Number(value.digits)<1||Number(value.digits)>20))throw Error('案件コードの数字部分は１〜２０桁で指定してください。');
}
export function grouping(value){validateGrouping(value);return {mode:value?.mode||'off',prefix:prefixes(value?.prefix||'c').join(', '),digitsOnly:value?.digitsOnly||false,digits:value?.digits??''};}
export function codeInfo(title,prefix='c',{digitsOnly=false,digits=''}={}){
 if(!digitsOnly&&!validPrefixes(prefix))return {value:'',status:'unparsed',candidates:[]};
 if(digits!==''&&(!Number.isInteger(Number(digits))||Number(digits)<1||Number(digits)>20))return {value:'',status:'unparsed',candidates:[]};
 const source=String(title??'').normalize('NFKC').toLowerCase(),p=digitsOnly?'':'(?:'+prefixes(prefix).join('|')+')',numbers=digits===''?'[0-9]+':'[0-9]{'+Number(digits)+'}';
 const candidates=[...new Set([...source.matchAll(new RegExp('(?:^|[^a-z0-9])('+p+numbers+')(?=$|[^a-z0-9])','g'))].map(m=>m[1]))];
 return {value:candidates.length===1?candidates[0]:'',status:candidates.length===1?'known':candidates.length>1?'ambiguous':'missing',candidates};
}
export function extractCode(title,prefix='c',options={}){return codeInfo(title,prefix,options).value;}
// Hide only the exact, independently displayed code. Keep source titles and unknown text intact.
export function titleWithoutCode(title,rule={},displayedCode=''){
 const original=String(title??''),info=codeInfo(original,rule.prefix||'c',rule);
 if(!info.value||info.value!==String(displayedCode).normalize('NFKC').toLowerCase())return original;
 let source='',offset=0;const positions=[];
 for(const character of original){const part=character.normalize('NFKC').toLowerCase();for(let i=0;i<part.length;i++)positions.push({start:offset,end:offset+character.length});source+=part;offset+=character.length;}
 const matches=[...source.matchAll(new RegExp('(?:^|[^a-z0-9])('+info.value+')(?=$|[^a-z0-9])','g'))],ranges=matches.map(match=>{const start=match.index+match[0].length-match[1].length,end=start+match[1].length;let a=positions[start].start,b=positions[end-1].end;
  const pairs={'(':')','（':'）','[':']','［':'］','【':'】','「':'」','〈':'〉'};if(pairs[original[a-1]]&&pairs[original[a-1]]===original[b]){a--;b++;}return [a,b];});
 let result=original;for(const [start,end]of ranges.reverse())result=result.slice(0,start)+result.slice(end);
 return result.trim()||original;
}
export function reportCaseInfo(rows,{rule={},links={},overrides={},useManual=true,mergeByCode=false,campaignLabel=''}={}){
 const items=rows.map(row=>{const key=C.resolveKey(row.key,links),manual=useManual?String(overrides[key]?.caseLabel||'').trim():'',info=codeInfo(row.title,rule.prefix||'c',rule),value=manual||info.value;
  const identity=value?(manual?'manual:':'code:')+C.norm(value):'job:'+key;
  return {value,status:manual?'known':info.status,id:JSON.stringify([campaignLabel||row.campaign,C.norm(row.company),identity])};});
 if(!items.length)return {caseCode:'',caseId:''};
 const values=new Set(items.map(item=>item.value)),ids=new Set(items.map(item=>item.id));
 if(values.size===1&&items[0].value){const caseCode=items[0].value;return {caseCode,caseId:mergeByCode?JSON.stringify([campaignLabel,caseCode]):ids.size===1?items[0].id:''};}
 if(items.every(item=>!item.value))return {caseCode:items.some(item=>item.status==='ambiguous')?'未判別':'未設定',caseId:ids.size===1?items[0].id:''};
 return {caseCode:'複数案件',caseId:''};
}
export function caseIdentity(row,key,settings,overrides={}){
 const rule=grouping(settings),manual=String(overrides[key]?.caseLabel||'').trim();
 if(rule.mode!=='off'&&manual)return {id:'manual:'+C.norm(manual),label:manual,code:'',method:'manual',known:true};
 const code=rule.mode==='code'?extractCode(row.title,rule.prefix,rule):'';
 if(code)return {id:'code:'+code,label:code,code,method:'code',known:true};
 return {id:'job:'+key,label:row.title,code:'',method:'unassigned',known:false};
}
export function multiJobIdCampaigns(rows){
 const byCampaign=new Map();
 for(const row of rows){
  const jobId=C.norm(C.categoryJobId(row));
  if(!jobId)continue;
  if(!byCampaign.has(row.campaign))byCampaign.set(row.campaign,new Set());
  byCampaign.get(row.campaign).add(jobId);
 }
 return new Set([...byCampaign].filter(([,ids])=>ids.size>1).map(([name])=>name));
}

// Separate cases by the category's job ID only for campaigns with several IDs.
export function groupCases(jobs,settings,overrides={},multiIdCampaigns=new Set()){
 const map=new Map();
 for(const job of jobs){
  const row=job.row||job.e?.latest||job,jobKey=job.jobKey||job.e?.key||row.key,identity=caseIdentity(row,jobKey,settings,overrides),campaign=job.campaign||job.values?.campaign||row.campaign||'キャンペーン未設定';
  const jobId=multiIdCampaigns.has(campaign)?C.categoryJobId(row):null;
  const key=[campaign,C.norm(row.company),identity.id];
  if(jobId!==null)key.push(C.norm(jobId));
  const id=JSON.stringify(key);
  if(!map.has(id))map.set(id,{...identity,id,campaign,jobId,company:row.company||'',jobs:[]});
  map.get(id).jobs.push(job);
 }
 return [...map.values()];
}
