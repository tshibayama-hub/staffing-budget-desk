import {csvParse,norm,canonicalUrl,validDate,resolveKey,categoryJobId,shiftDate} from './core.js?v=a101a13b47c5a2b6';
import {campaignKey} from './budgets.js?v=a101a13b47c5a2b6';
import {campaignJobIds} from './campaign-routing.js?v=a101a13b47c5a2b6';

const aliases={route:['応募経路','応募媒体','媒体'],url:['求人URL','応募求人URL','求人詳細URL'],workId:['お仕事ID','仕事ID'],campaignCode:['求人ID','キャンペーンID'],management:['拠点名・管理NO','拠点名・管理番号','拠点・管理番号','拠点・管理NO','拠点名管理番号','拠点名・管理ナンバー','拠点名管理ナンバー'],office:['拠点名'],managementNumber:['管理NO','管理番号','管理ナンバー'],title:['応募職種','求人','求人名'],name:['お名前','氏名','応募者名'],email:['メールアドレス','メール','email'],phone:['電話番号','電話','tel'],age:['年齢','応募時年齢'],birth:['生年月日'],received:['応募受付日時','応募受付日','応募日時','応募日'],status:['選考状況','選考ステータス'],qualification:['有効応募判定','有効判定','有効応募']};
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
export function decodeCsv(buffer){const u=new Uint8Array(buffer);let encoding=u[0]===255&&u[1]===254?'utf-16le':u[0]===254&&u[1]===255?'utf-16be':'utf-8';let csv;try{csv=new TextDecoder(encoding,{fatal:true}).decode(buffer);}catch{encoding='shift_jis';csv=new TextDecoder(encoding,{fatal:true}).decode(buffer);}return {csv,encoding};}
export function dateTime(value){const s=String(value||'').normalize('NFKC').trim();const m=s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})(?:日)?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);if(!m)return null;const date=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;if(!validDate(date)||Number(m[4]||0)>23||Number(m[5]||0)>59||Number(m[6]||0)>59)return null;return {date,time:`${date} ${(m[4]||'00').padStart(2,'0')}:${m[5]||'00'}:${m[6]||'00'}`};}
function ageValue(raw,birth,received){const s=String(raw||'').normalize('NFKC').trim();if(/^\d{1,3}(?:歳)?$/.test(s)){const age=Number(s.replace('歳',''));if(age<=120)return {age,ageSource:'CSV記載年齢'};}
 if(s)return {age:null,ageSource:'年齢形式を確認'};const born=dateTime(birth)?.date;if(!born||born>received)return {age:null,ageSource:'年齢未記録'};let age=Number(received.slice(0,4))-Number(born.slice(0,4));if(received.slice(5)<born.slice(5))age--;return age>=0&&age<=120?{age,ageSource:'応募受付日と生年月日から計算'}:{age:null,ageSource:'年齢未記録'};
}
export const isIndeedRoute=value=>/indeed|インディード/i.test(norm(value));
function qualificationValue(value){const v=norm(value);return /^(有効|有効応募|valid|yes|true|1)$/.test(v)?'valid':/^(無効|対象外|invalid|no|false|0)$/.test(v)?'invalid':'unknown';}
function phoneValue(s){let p=String(s).normalize('NFKC').replace(/\D/g,'');if(p.startsWith('81')&&p.length>=11)p='0'+p.slice(2);return p;}
export async function makeApplicantFile({csv,name,id,salt,encoding='UTF-8'}){
 if(!salt)throw Error('応募者の照合用設定がありません。');
 const {headers,rows:data}=csvParse(csv),normalizedHeaders=headers.map(norm),mapping={};
 for(const [key,names] of Object.entries(aliases)){
  const accepted=names.map(norm),index=normalizedHeaders.findIndex(header=>accepted.includes(header));
  if(index>=0)mapping[key]=index;
 }
 const missing=[['url','求人URL'],['received','応募受付日時']].filter(([key])=>mapping[key]===undefined).map(([,label])=>label);
 if(missing.length)throw Error(`応募者CSVの見出しに「${missing.join('」「')}」を含めて出力してください。`);
 if(data.length>50000)throw Error('応募者CSVは５万行以内で指定してください。');
 const rows=await Promise.all(data.map(async (row,index)=>{
  // Read only the named columns. Exports can omit trailing empty fields or add unused columns.
  const get=key=>String(row[mapping[key]]??'').trim(),recordNo=index+1;
  const received=dateTime(get('received')),url=canonicalUrl(get('url'));
  if(!received||!url){
   const field=received?'求人URL':url?'応募受付日時':'求人URL・応募受付日時';
   throw Error(`応募者CSVのデータ行${recordNo}の「${field}」を読み取れません。値や列の位置を確認してください。`);
  }
  const applicantName=get('name'),personName=norm(applicantName),email=norm(get('email')),phone=phoneValue(get('phone'));
  const values=[];
  if(personName&&email)values.push('name-email|'+personName+'|'+email);
  if(personName&&phone)values.push('name-phone|'+personName+'|'+phone);
  if(!personName&&email)values.push('email|'+email);
  const tokens=await Promise.all(values.map(value=>digest(salt+'|'+value)));
  const identity=await digest(salt+'|record|'+personName+'|'+email+'|'+phone);
  const key=await digest(salt+'|application|'+url+'|'+received.time+'|'+(tokens.length?identity:name+'|'+index));
  const management=get('management')||[get('office'),get('managementNumber')].filter(Boolean).join('／');
  return {id:key,recordNo,received:received.time,date:received.date,url,workId:get('workId'),campaignCode:get('campaignCode'),management,title:get('title'),route:get('route'),status:get('status')||'未記録',qualification:qualificationValue(get('qualification')),...ageValue(get('age'),get('birth'),received.date),tokens,...(applicantName?{applicantName}:{})};
 }));
 return {id,name,encoding,importedAt:new Date().toISOString(),rows};
}
export async function readApplicantCsv(file,{id,salt}){
 if(file.size>10*1024*1024)throw Error('応募者CSVは１ファイル１０MB以内で指定してください。');
 const decoded=decodeCsv(await file.arrayBuffer());
 return makeApplicantFile({...decoded,name:file.name,id,salt});
}
export function restoreApplicantNames(storedFiles,sourceFiles){
 const names=new Map(),matched=new Set(),updated=new Set();
 for(const file of sourceFiles)for(const {id,applicantName} of file.rows){
  if(!applicantName)continue;
  if(!names.has(id))names.set(id,applicantName);
  else if(names.get(id)!==applicantName)names.set(id,null);
 }
 for(const file of storedFiles)for(const row of file.rows){
  const name=names.get(row.id);
  if(!name)continue;
  matched.add(row.id);
  if(row.applicantName)continue;
  row.applicantName=name;
  updated.add(row.id);
 }
 return {named:names.size,matched:matched.size,updated:updated.size};
}
export function campaignCode(name){return String(name).match(/求人ID[-ー－]([^】\]\s]+)/i)?.[1]||'';}
function applicantWindow({start,end}){
 return {start,end,firstMonth:start.slice(0,7),lastMonth:end.slice(0,7),earliest:shiftDate(start,-1),latest:shiftDate(end,1)};
}
const byReceived=(a,b)=>a.received.localeCompare(b.received)||a.id.localeCompare(b.id);
function applicantPersonKeys(records){
 const parents=new Map(),tokenOwner=new Map();
 const find=id=>{
  while(parents.get(id)!==id){
   const parent=parents.get(id);
   parents.set(id,parents.get(parent));
   id=parent;
  }
  return id;
 };
 for(const {id,tokens} of records){
  if(!parents.has(id))parents.set(id,id);
  for(const token of tokens){
   if(tokenOwner.has(token)){
    const person=find(id),owner=find(tokenOwner.get(token));
    if(person!==owner)parents.set(person,owner);
   }else tokenOwner.set(token,id);
  }
 }
 return new Map(records.map(({id})=>[id,find(id)]));
}
export function meetingApplicantRows(records,{campaignOf=null}={}){
 const ordered=[...new Map(records.map(record=>[JSON.stringify([record.campaign,record.id]),record])).values()].sort(byReceived);
 const identities=applicantPersonKeys(ordered),names=new Map(),campaigns=new Map(),countedHere=new Set(),firstIds=new Map();
 for(const {id,applicantName} of ordered)if(applicantName)names.set(identities.get(id),applicantName);
 for(const record of ordered.reverse()){
  const {id,campaign,age,date,status}=record,person=identities.get(id);
  if(!campaigns.has(campaign))campaigns.set(campaign,new Map());
  const group=campaigns.get(campaign);
  if(!group.has(person))group.set(person,{campaign,name:names.get(person)||null,age,date,status:status==='未記録'?null:status,urls:new Set(),managementLabels:new Set()});
  const summary=group.get(person),url=canonicalUrl(record.url),management=record.management?.trim();
  if(record.duplicate!==true)countedHere.add(summary);else if(record.firstId)firstIds.set(summary,record.firstId);
  if(url)summary.urls.add(url);
  if(management)summary.managementLabels.add(management);
 }
 return [...campaigns].sort(([a],[b])=>a.localeCompare(b,'ja')).flatMap(([,group])=>[...group.values()].map(row=>{
  const result={...row,urls:[...row.urls],managementLabels:[...row.managementLabels]};
  if(!countedHere.has(row)&&firstIds.has(row)){const firstId=firstIds.get(row),counted=campaignOf?.get(firstId)??ordered.find(record=>record.id===firstId)?.campaign??null;if(counted!==row.campaign)result.countedIn=counted||'別のキャンペーン';}
  return result;
 }));
}
export function matchApplicants(files,datasets,{links={},manual={},route='indeed',otherDatasets=[]}={}){
 const latest=new Map();
 for(const file of files||[])for(const row of file.rows)latest.set(row.id,{row,file});
 const selectedIds=new Set(datasets.map(dataset=>dataset.id)),codes=new Set(),urls=new Set(),jobs=new Map(),byKey=new Map(),periods=[];
 if(latest.size){
  const selected=datasets.filter(dataset=>dataset.rows.length);
  periods.push(...selected.map(applicantWindow));
  const nearby=otherDatasets.filter(dataset=>{
   if(selectedIds.has(dataset.id)||!dataset.rows.length)return false;
   const {earliest,latest}=applicantWindow(dataset);
   return periods.some(period=>earliest<=period.latest&&latest>=period.earliest);
  });
  for(const dataset of [...selected,...nearby]){
   const window=applicantWindow(dataset),chosen=selectedIds.has(dataset.id);
   for(const row of dataset.rows){
    const key=resolveKey(row.key,links),url=canonicalUrl(row.url),adJobId=norm(categoryJobId(row));
    const item={key,campaign:row.campaign,adJobId,ref:row.ref,window,datasetId:dataset.id};
    if(chosen){
     for(const code of campaignJobIds(row.campaign))codes.add(code);
     if(adJobId)codes.add(adJobId);
     if(url)urls.add(url);
    }
    if(!byKey.has(key))byKey.set(key,[]);
    byKey.get(key).push(item);
    if(url){if(!jobs.has(url))jobs.set(url,[]);jobs.get(url).push(item);}
   }
  }
 }
 const joined=[],unmatched=[],outside=[];let routeExcluded=0;
 for(const {row:record,file} of latest.values()){
  const row={...record,fileName:file.name};
  if(route==='indeed'&&!isIndeedRoute(row.route)){routeExcluded++;continue;}
  const month=file.month||row.date.slice(0,7),mapped=manual[row.id];
  const inWindow=window=>month>=window.firstMonth&&month<=window.lastMonth&&row.date>=window.earliest&&row.date<=window.latest;
  const jobMatches=mapped?byKey.get(mapped):jobs.get(row.url),eligible=(jobMatches||[]).filter(item=>inWindow(item.window));
  const exact=eligible.filter(({window})=>row.date>=window.start&&row.date<=window.end);
  const candidates=exact.length?exact:eligible;
  const unique=new Map(candidates.map(item=>[exact.length?item.key:JSON.stringify([item.key,item.datasetId]),item]));
  if(candidates.length&&!candidates.some(item=>selectedIds.has(item.datasetId))){outside.push(row);continue;}
  if(unique.size===1){
   const ad=candidates.findLast(item=>selectedIds.has(item.datasetId));
   const dateOffset=exact.length?0:row.date<ad.window.start?-1:1;
   const method=mapped?'手動確認':'求人URL一致';
   joined.push({...row,entityKey:ad.key,campaign:ad.campaign,adJobId:ad.adJobId,ref:ad.ref,datasetId:ad.datasetId,dateOffset,matchMethod:dateOffset?method+'（受付日１日差）':method});
  }else if((codes.has(norm(row.campaignCode))||urls.has(row.url))&&periods.some(inWindow)){
   const reason=unique.size<2?'対象キャンペーン内・求人URL未照合':exact.length?'同期間に複数の求人が対応':'前後１日に複数の期間・求人が対応';
   unmatched.push({...row,reason});
  }else outside.push(row);
 }
 joined.sort(byReceived);
 const identities=applicantPersonKeys(joined),first=new Map();
 for(const r of joined){const person=identities.get(r.id);if(!first.has(person))first.set(person,r.id);r.person=person;r.duplicate=first.get(person)!==r.id;r.firstId=first.get(person);}
 return {loaded:!!files?.length,total:latest.size,joined,unmatched,outside,routeExcluded,duplicateCount:joined.filter(r=>r.duplicate).length,people:joined.filter(r=>!r.duplicate).length};
}
export function applicantStats(report,{keys,campaign,spend=0,applications=null,reconcileRoute='',definitionForCampaign=()=>''}={}){const selected=report.joined.filter(r=>(!keys||keys.includes(r.entityKey))&&(!campaign||r.campaign===campaign));const unique=selected.filter(r=>!r.duplicate);const available=report.loaded;const matched=selected.length,people=available?unique.length:null;const reconciledCount=reconcileRoute==='indeed'?selected.filter(r=>isIndeedRoute(r.route)).length:matched,reconciled=available&&applications!==null&&reconciledCount===applications;
 const ages={'２０代以下':0,'３０代':0,'４０代':0,'５０代':0,'６０代':0,'７０代以上':0,'年齢未記録':0};for(const r of unique){const bucket=r.age===null?'年齢未記録':r.age<30?'２０代以下':r.age<40?'３０代':r.age<50?'４０代':r.age<60?'５０代':r.age<70?'６０代':'７０代以上';ages[bucket]++;}
 const judged=unique.filter(r=>['valid','invalid'].includes(r.qualification)&&definitionForCampaign(r.campaign)),qualificationComplete=available&&unique.length>0&&judged.length===unique.length,qualified=qualificationComplete?judged.filter(r=>r.qualification==='valid').length:null;
 return {available,records:selected,reconciledCount,indeedMatched:available?selected.filter(r=>isIndeedRoute(r.route)).length:null,allApplications:available?matched:null,qualificationUnknown:available?unique.length-judged.length:null,qualificationComplete,matched:available?matched:null,people,duplicates:available?selected.filter(r=>r.duplicate).length:null,uniqueCPA:reconciled&&people?spend/people:null,reconciled,ages,qualified,qualifiedRate:qualificationComplete?qualified/unique.length:null,qualifiedCPA:reconciled&&qualified>0?spend/qualified:null};
}
export function validateApplicantFiles(files){if(!Array.isArray(files))throw Error('応募者データの形式が正しくありません。');for(const f of files){if(typeof f.id!=='string'||typeof f.name!=='string'||!Array.isArray(f.rows)||f.rows.length>(Array.isArray(f.parts)&&f.month?250000:50000))throw Error('応募者ファイルの形式が正しくありません。');for(const r of f.rows){if(r.applicantName!==undefined&&typeof r.applicantName!=='string')throw Error('応募者の氏名の形式を確認してください。');if(r.qualification!==undefined&&!['valid','invalid','unknown'].includes(r.qualification))throw Error('有効応募判定の形式を確認してください。');if(!/^[a-f0-9]{64}$/.test(r.id)||!validDate(r.date)||typeof r.received!=='string'||!canonicalUrl(r.url)||!(r.age===null||Number.isInteger(r.age)&&r.age>=0&&r.age<=120)||!Array.isArray(r.tokens)||r.tokens.some(t=>!/^[a-f0-9]{64}$/.test(t))||['route','status','campaignCode','title','workId','management'].some(k=>typeof r[k]!=='string'))throw Error('応募者レコードの形式が正しくありません。');}}
}

export function ageDistribution(records,available){
 if(!available)return null;
 const byAge=new Map(),byDecade=new Map();
 let total=0,unknown=0;
 for(const row of records){
  if(row.duplicate)continue;
  total++;
  const age=row.age;
  if(!Number.isInteger(age)||age<0||age>120){unknown++;continue;}
  const decade=Math.max(10,Math.floor(age/10)*10);
  byAge.set(age,(byAge.get(age)||0)+1);
  byDecade.set(decade,(byDecade.get(decade)||0)+1);
 }
 const entry=(label,count)=>({label,count,share:total?count/total:null});
 const tail=[entry('年齢不明',unknown),entry('合計',total)];
 const ages=[...byAge].sort(([a],[b])=>a-b).map(([age,count])=>entry(age+'歳',count));
 const decades=[],oldestDecade=Math.max(70,...byDecade.keys());
 for(let decade=10;decade<=oldestDecade;decade+=10){
  decades.push(entry(decade===10?'１９歳以下':decade+'代',byDecade.get(decade)||0));
 }
 return {total,known:total-unknown,unknown,decades:[...decades,...tail],ages:[...ages,...tail]};
}

export function parseAgeReference(range={}){
 const read=value=>value===null||value===undefined||value===''?null:Number(value);
 const min=read(range.min),max=read(range.max);
 if([min,max].some(x=>x!==null&&(!Number.isInteger(x)||x<0||x>120))||min!==null&&max!==null&&min>max)throw Error('年齢範囲は０〜１２０歳の整数で、下限以下にならない上限を指定してください。');
 return {min,max,configured:min!==null||max!==null};
}
export function ageRangeLabel(range){const r=parseAgeReference(range);return !r.configured?'範囲未設定':r.min===null?r.max+'歳以下':r.max===null?r.min+'歳以上':r.min+'〜'+r.max+'歳';}
export function effectiveAgeReference(campaign,range={},campaignRanges={}){const custom=campaignRanges[campaignKey(campaign)];return {...parseAgeReference(custom??range),campaign,custom:custom!==undefined,label:ageRangeLabel(custom??range)};}
export function validateCampaignAgeReferences(ranges){
 if(!ranges||typeof ranges!=='object'||Array.isArray(ranges)||Object.keys(ranges).length>1000)throw Error('キャンペーン別の年齢範囲を確認してください。');
 for(const [key,r]of Object.entries(ranges)){if(!r||typeof r!=='object'||typeof r.campaign!=='string'||campaignKey(r.campaign)!==key)throw Error('キャンペーン別の年齢範囲の対応先を確認してください。');parseAgeReference(r);}
}
export function ageReferenceStats(report,{keys,campaign,range={},campaignRanges={},campaigns=[]}={}){
 const selected=report.joined.filter(r=>!r.duplicate&&(!keys||keys.includes(r.entityKey))&&(!campaign||r.campaign===campaign));
 const known=selected.filter(r=>Number.isInteger(r.age)&&r.age>=0&&r.age<=120),unknown=selected.length-known.length;
 const names=[...new Set(campaign?[campaign]:campaigns.length?campaigns:selected.map(r=>r.campaign).filter(Boolean))],ranges=names.map(c=>effectiveAgeReference(c,range,campaignRanges));
 const signatures=new Set(ranges.map(r=>JSON.stringify([r.min,r.max]))),mixed=signatures.size>1,configured=ranges.length?ranges.every(r=>r.configured):parseAgeReference(range).configured;
 const count=report.loaded&&configured?known.filter(row=>{const r=effectiveAgeReference(row.campaign||'',range,campaignRanges);return r.configured&&(r.min===null||row.age>=r.min)&&(r.max===null||row.age<=r.max);}).length:null;
 const bounds=ranges.length===1?ranges[0]:!mixed&&ranges.length?ranges[0]:parseAgeReference(range);
 return {...bounds,configured,mixed,ranges,label:mixed?'キャンペーン別の設定':ranges[0]?.label||ageRangeLabel(range),available:report.loaded,people:report.loaded?selected.length:null,known:report.loaded?known.length:null,unknown:report.loaded?unknown:null,count,share:count!==null&&known.length?count/known.length:null};
}
