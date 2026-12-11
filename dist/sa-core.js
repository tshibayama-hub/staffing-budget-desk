import * as C from './core.js?v=a101a13b47c5a2b6';
import {campaignKey} from './budgets.js?v=a101a13b47c5a2b6';

export const stages=[['people','応募者','応募者数'],['qualified','有効応募','有効応募者数'],['contacted','接触','接触人数'],['registered','登録・面談','登録・面談人数'],['newRegistered','新規登録','新規登録人数'],['proposed','案件提案','案件提案人数'],['decided','就業決定','就業決定人数'],['started','稼働開始','稼働開始人数'],['retained','継続','継続人数']];
export const goalTypes={qualified:'有効応募を集める',newRegistered:'新規登録を増やす',applications:'応募を増やす',decided:'就業決定を増やす',started:'稼働人数を増やす',retained:'継続・終了補充を確認する',revenue:'売上を伸ばす',profit:'粗利を伸ばす',strategic:'注力案件・取引拡大',other:'その他・確認中'};
export const actionKinds={fact:'事実',goal:'目標',hypothesis:'仮説',proposal:'提案',agreed:'合意事項',implemented:'実施記録',result:'結果'};
export const actionStatuses={draft:'検討中',agreed:'合意済み',implemented:'実施済み',reviewed:'結果確認済み'};
export const protectedDefinition=text=>/年齢|年代|\d{1,3}\s*歳|[０-９0-9]{2}\s*代|若年|高齢|シニア|若い|性別|男性|女性|国籍/.test(String(text||'').normalize('NFKC'));
const present=x=>x!==''&&x!==null&&x!==undefined;
export const optionalNumber=x=>present(x)?Number(x):null;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const countKeys=[...stages.map(([key])=>key),'newPeople','existingPeople','referrals'];
const forecastDefaults=()=>({mode:'actual',targetStage:'qualified',need:'',needType:'gross',expectedEnds:'',rate:'',unitCost:'',assumption:'',available:''});
export function blankSA(){return {version:1,tab:'simulation',scope:'branch',briefs:{},observations:{},forecasts:{},jobFacts:{},actions:[],history:[],economics:{}};}
export function normalizeSA(data){data.sa={...blankSA(),...(data.sa||{})};return data.sa;}
export const scopeId=name=>'campaign:'+campaignKey(name);
export const observationKey=(datasetId,scope)=>JSON.stringify([datasetId,scope]);
export function blankBrief(){return {goalType:'other',outcome:'',need:'',deadline:'',priorityReason:'',must:'',flexible:'',definition:'',confirmation:'',adOwner:'広告側：有効応募の獲得まで',clientOwner:'顧客側：登録・面談・紹介・決定・稼働の結果を確認'};}
export function briefFor(data,scope='branch'){return {...blankBrief(),...(data.sa?.briefs?.[scope]||{})};}
export function forecastFor(data,scope='branch'){return {...forecastDefaults(),...(data.sa?.forecasts?.[scope]||{})};}
export function scopeRows(dataset,scope='branch'){return (dataset?.rows||[]).filter(r=>scope==='branch'||scopeId(r.campaign)===scope);}
export function observationFor(data,datasetId,scope='branch'){return data.sa?.observations?.[observationKey(datasetId,scope)]||null;}
export function observationCost(observation,metrics){return present(observation?.spend)?Number(observation.spend):metrics.spend;}
function nonnegative(value,label,{integer=false}={}){if(!present(value))return;const n=Number(value);if(!Number.isFinite(n)||n<0||integer&&!Number.isInteger(n))throw Error(label+'は０以上'+(integer?'の整数':'の数値')+'で入力してください。');}
function textValue(value,label,max=2000){if(typeof value!=='string'||value.length>max)throw Error(label+'の形式を確認してください。');}
function optionalDate(value,label){if(present(value)&&!C.validDate(value))throw Error(label+'を正しく入力してください。');}
export function validateBrief(b){
 if(!plain(b)||!Object.hasOwn(goalTypes,b.goalType))throw Error('成果の目的を選んでください。');
 for(const k of ['outcome','priorityReason','must','flexible','definition','confirmation','adOwner','clientOwner'])textValue(b[k],'目的・条件',2000);
 nonnegative(b.need,'残りの必要人数',{integer:true});optionalDate(b.deadline,'目標期限');return b;
}
export function validateObservation(o,brief){
 if(!plain(o))throw Error('確認実績の形式を確認してください。');
 for(const k of countKeys)nonnegative(o[k],stages.find(s=>s[0]===k)?.[2]||'人数',{integer:true});
 nonnegative(o.spend,'対応する広告費');optionalDate(o.asOf,'顧客確認日');
 if(!['ongoing','complete'].includes(o.maturity)||typeof o.aligned!=='boolean')throw Error('確認実績の集計条件を確認してください。');
 textValue(o.note,'実績の対象・定義');textValue(o.definition,'実績保存時の有効応募の定義');
 if(countKeys.some(k=>present(o[k]))&&!o.asOf)throw Error('人数を記録するときは、顧客確認日を入力してください。');
 if(o.aligned&&!o.note.trim())throw Error('対象の応募者群・集計方法・費用との対応を記録してください。');
 const people=optionalNumber(o.people);
 if(people!==null){for(const k of countKeys.filter(k=>k!=='people'))if(present(o[k])&&Number(o[k])>people)throw Error('同じ応募者群の'+(stages.find(s=>s[0]===k)?.[2]||'内訳人数')+'が応募者数を超えています。対象・重複を確認してください。');
  if(Number(o.newPeople||0)+Number(o.existingPeople||0)>people)throw Error('新規応募者と既存登録者の合計が応募者数を超えています。');}
 if(present(o.newRegistered)&&present(o.registered)&&Number(o.newRegistered)>Number(o.registered))throw Error('新規登録人数は登録・面談人数以下で入力してください。');
 if(present(o.qualified)&&(!o.definition.trim()||protectedDefinition(o.definition)))throw Error('有効応募は、勤務条件・資格・経験・就業エリアなどの定義を「目的と目標」に保存してから記録してください。年齢範囲は応募分析で別集計します。');
 return o;
}
export function funnelMetrics(o,media,brief){
 const spend=observationCost(o,media),people=optionalNumber(o?.people),aligned=!!o?.aligned;
 const definition=o?.definition??brief?.definition;
 const definitionOK=!!definition?.trim()&&!protectedDefinition(definition);
 const rows=stages.map(([key,label])=>{const count=key==='qualified'&&!definitionOK?null:optionalNumber(o?.[key]);return {key,label,count,rate:aligned&&people>0&&count!==null?count/people:null,cost:aligned&&count>0&&Number.isFinite(spend)?spend/count:null};});
 const chain=['people','contacted','registered','proposed','decided','started','retained'],warnings=[];
 for(let i=1;i<chain.length;i++){const before=optionalNumber(o?.[chain[i-1]]),after=optionalNumber(o?.[chain[i]]);if(before!==null&&after!==null&&after>before)warnings.push(stages.find(s=>s[0]===chain[i])[1]+'が前段階の人数を上回っています。工程・対象の定義を確認してください。');}
 const uniqueDifference=people===null||!Number.isFinite(media.applications)?null:media.applications-people;
 return {spend,people,rows,aligned,definitionOK,warnings,uniqueDifference,unknownOrigin:people!==null&&present(o?.newPeople)&&present(o?.existingPeople)?people-Number(o.newPeople)-Number(o.existingPeople):null};
}
export function validateForecast(f){
 if(!plain(f)||!['actual','assumption'].includes(f.mode)||!['qualified','newRegistered','decided','started','retained'].includes(f.targetStage)||!['gross','net'].includes(f.needType))throw Error('逆算の設定を確認してください。');
 for(const key of ['need','expectedEnds'])nonnegative(f[key],'必要人数',{integer:true});
 for(const key of ['rate','unitCost','available'])nonnegative(f[key],'試算の前提');
 if(present(f.rate)&&Number(f.rate)>100)throw Error('歩留まりは１００％以下で入力してください。');
 if(f.needType==='net'&&f.targetStage!=='started')throw Error('純増と終了補充は、稼働開始を目的にするときに設定してください。');
 textValue(f.assumption,'試算の仮定');return f;
}
export function reversePlan(f,o,media,brief){
 validateForecast(f);const reasons=[];const need=optionalNumber(f.need),ends=f.needType==='net'?optionalNumber(f.expectedEnds):0;
 if(need===null)reasons.push('これから必要な人数を入力してください。');
 if(ends===null)reasons.push('純増に加えて補う、終了予定人数を確認してください。');
 const target=need===null||ends===null?null:need+ends;
 let rate=null,unitCost=null,basis=f.mode==='actual'?'顧客確認済み実績':'入力した仮定';
 if(f.mode==='actual'){
  if(!o?.aligned)reasons.push('同じ応募者群・重複除外・広告費との対応を確認してください。');
  if(o?.maturity!=='complete')reasons.push('応募後の結果は追跡途中です。追跡完了の実績を使うか、仮定で試す方法を選んでください。');
  const base=optionalNumber(o?.people),outcome=optionalNumber(o?.[f.targetStage]);
  if(!(base>0))reasons.push('基準となる応募者数の実績が必要です。');
  if(outcome===null)reasons.push('目的の到達人数が未確認です。');
  else if(outcome===0)reasons.push('目的の到達実績が０人のため、必要予算を逆算できません。');
  const definition=o?.definition??brief?.definition;
  if(f.targetStage==='qualified'&&(!definition?.trim()||protectedDefinition(definition)))reasons.push('勤務条件等の有効応募の定義を確認してください。');
  if(C.validDate(media.end)&&(!C.validDate(o?.asOf)||o.asOf<media.end))reasons.push('対象の応募期間の終了日以降に確認した実績を使ってください。');
  const cost=observationCost(o,media);
  if(!Number.isFinite(cost)||cost<0)reasons.push('この応募者群に対応する広告費を確認してください。');
  if(base>0&&outcome>0&&outcome<=base&&Number.isFinite(cost)){rate=outcome/base;unitCost=cost/base;}
  if(base>0&&outcome>base)reasons.push('到達人数が応募者数を超えています。集計対象を確認してください。');
 }else{
  rate=present(f.rate)?Number(f.rate)/100:null;unitCost=optionalNumber(f.unitCost);
  if(!(rate>0))reasons.push('０％より大きい応募者からの到達率を入力してください。');
  if(unitCost===null)reasons.push('応募者１人あたりの広告費を入力してください。');
  if(!f.assumption.trim())reasons.push('歩留まり・単価の仮定と出典を記録してください。');
 }
 if(reasons.length)return {ready:false,reasons,basis,target};
 const requiredPeople=Math.ceil(target/rate),budget=Math.ceil(requiredPeople*unitCost),available=optionalNumber(f.available);
 return {ready:true,reasons:[],basis,target,rate,unitCost,requiredPeople,budget,available,gap:available===null?null:Math.max(0,budget-available)};
}
export function economics(values){
 const v={};for(const key of ['billHourly','hoursMonth','durationMonth','grossMonth','workers']){if(key==='grossMonth'){if(present(values[key])&&!Number.isFinite(Number(values[key])))throw Error('粗利は数値で入力してください。');}else nonnegative(values[key],'売上・粗利の前提',{integer:key==='workers'});v[key]=optionalNumber(values[key]);}
 const time=v.durationMonth>0,worker=v.workers;
 const revenuePerPerson=time&&v.billHourly!==null&&v.hoursMonth!==null?v.billHourly*v.hoursMonth*v.durationMonth:null;
 const grossPerPerson=time&&v.grossMonth!==null?v.grossMonth*v.durationMonth:null;
 return {revenuePerPerson,grossPerPerson,revenue:revenuePerPerson!==null&&worker!==null?revenuePerPerson*worker:null,gross:grossPerPerson!==null&&worker!==null?grossPerPerson*worker:null};
}
export function quadrant(metrics,threshold=100){const high=metrics.clicks>=threshold,apps=metrics.applications>0;return {id:(high?'high':'low')+(apps?'-apps':'-zero'),label:(high?'クリック基準以上':'クリック基準未満')+'／'+(apps?'応募あり':'応募なし')};}
export function jobFactFor(data,key){return {role:'unknown',referral:'unknown',referralNote:'',verifiedAt:'',capacity:'',endDate:'',changedOn:'',changeNote:'',strategic:false,strategyReason:'',strategyUntil:'',...(data.sa?.jobFacts?.[key]||{})};}
export function validateJobFact(f){
 if(!plain(f)||!['unknown','direct','registration','both'].includes(f.role)||!['unknown','confirmed','possible','none'].includes(f.referral)||typeof f.strategic!=='boolean')throw Error('求人の役割・横展開の設定を確認してください。');
 for(const k of ['referralNote','changeNote','strategyReason'])textValue(f[k],'求人の確認情報');
 for(const k of ['verifiedAt','endDate','changedOn','strategyUntil'])optionalDate(f[k],'求人の確認日');
 nonnegative(f.capacity,'残受入人数',{integer:true});
 if(f.referral==='confirmed'&&(!f.referralNote.trim()||!f.verifiedAt))throw Error('横展開を確認済みにする場合は、紹介できる案件・確認根拠と確認日を記録してください。');
 if(f.strategic&&(!f.strategyReason.trim()||!f.strategyUntil))throw Error('戦略的に維持する理由と、再確認する期限を記録してください。');
 if(f.changedOn&&!f.changeNote.trim())throw Error('修正した内容を記録してください。');return f;
}
export function judgmentEvidence(entity,ids,data,currentEnd){
 const fact=jobFactFor(data,entity.key),changed=!!fact.changedOn&&fact.changedOn<=(currentEnd||'');
 const raw=entity.history.filter(r=>ids.includes(r.datasetId)),used=changed?raw.filter(r=>r.start>fact.changedOn):raw;
 return {metrics:C.totals(used),changed,changedOn:fact.changedOn,omitted:raw.length-used.length,used:used.length};
}
export function contextualDecision(base,entity,data,evidence,currentEnd){
 const f=jobFactFor(data,entity.key);let out={...base};
 const referral=f.referral==='confirmed'&&!protectedDefinition(f.referralNote),strategic=f.strategic&&f.strategyUntil>=(currentEnd||'')&&!protectedDefinition(f.strategyReason);
 if(base.id==='review'&&(referral||strategic))out={id:'watch',label:referral?'横展開を確認して維持検討':'戦略投資として追加確認',reason:'応募指標では見直し候補。'+(referral?'紹介できる案件の確認あり：'+f.referralNote:'維持する理由：'+f.strategyReason+'／再確認期限'+f.strategyUntil)};
 if(evidence.changed)out.reason+=' 修正日'+evidence.changedOn+'の翌日以降を全期間として含むCSVで判定（'+evidence.metrics.clicks+'クリック・応募'+evidence.metrics.applications+'件）。修正日をまたぐ集計は判断から外しています。';
 return out;
}
export function compositionDiversity(model){
 const summary=list=>{const jobs=list.map(e=>e.latest),areas=new Set(jobs.map(r=>C.clean(r.pref+r.city)).filter(Boolean)),categories=new Set(jobs.map(r=>C.clean(r.category||r.occupation)).filter(Boolean));return {drafts:list.length,areas:areas.size,categories:categories.size,areaMissing:jobs.filter(r=>!C.clean(r.pref+r.city)).length,categoryMissing:jobs.filter(r=>!C.clean(r.category||r.occupation)).length};};
 return {before:summary(model.active),after:summary(model.kept)};
}
export function budgetPace(progress){
 if(progress.monthly===null||!C.validDate(progress.lastDate)||progress.warning)return {ready:false,reason:progress.warning||'月額予算・月初から基準日までの費用を確認してください。'};
 const elapsed=Number(progress.lastDate.slice(8)),days=new Date(Number(progress.lastDate.slice(0,4)),Number(progress.lastDate.slice(5,7)),0).getDate(),remainingDays=days-elapsed;
 const daily=progress.spent/elapsed,projected=daily*days,available=Math.max(0,progress.monthly-progress.spent);
 return {ready:true,elapsed,days,remainingDays,daily,projected,spentShare:progress.monthly>0?progress.spent/progress.monthly:null,dayShare:elapsed/days,shortfall:Math.max(0,projected-progress.monthly),remainingDaily:remainingDays>0?available/remainingDays:null};
}
export function concentration(days,budget){if(!C.validDate(days.start)||!C.validDate(days.end)||days.start>days.end)throw Error('配信期間を正しく入力してください。');nonnegative(budget,'配信予算');if(!present(budget))throw Error('配信予算を入力してください。');const length=C.dayCount(days);return {days:length,daily:Number(budget)/length,total:Number(budget)};}
export function validateAction(a){
 if(!plain(a)||!Object.hasOwn(actionKinds,a.kind)||!Object.hasOwn(actionStatuses,a.status)||!['internal','customer'].includes(a.audience))throw Error('施策の種類・進捗を確認してください。');
 for(const k of ['id','scope','title','evidence','change','owner','evaluation','result'])textValue(a[k],'施策の記録',k==='id'?200:2000);
 if(!a.id||!a.title.trim())throw Error('施策の名前を入力してください。');optionalDate(a.date,'記録日');optionalDate(a.due,'確認期限');
 if(!a.date)throw Error('記録日を入力してください。');
 if(a.status!=='draft'&&(!a.owner.trim()||!a.due||!a.evaluation.trim()))throw Error('合意・実施した施策には、担当者・確認期限・評価方法を記録してください。');
 if(a.status==='reviewed'&&!a.result.trim())throw Error('結果確認済みにする場合は、確認できた結果を記録してください。');return a;
}
export function recordChange(sa,{type,key,before,after,at,id}){sa.history.push({id,type,key,before:structuredClone(before??null),after:structuredClone(after),at});}
export function validateSA(data){
 if(data.sa===undefined)return data;const sa=data.sa;
 if(!plain(sa)||sa.version!==1||!['simulation','purpose','outcomes','jobs','actions'].includes(sa.tab)||typeof sa.scope!=='string')throw Error('運用レビューの保存形式を確認してください。');
 for(const key of ['briefs','observations','forecasts','jobFacts','economics'])if(!plain(sa[key]))throw Error('運用レビューの設定を確認してください。');
 for(const [scope,brief] of Object.entries(sa.briefs)){textValue(scope,'対象');validateBrief(brief);}
 for(const [key,o] of Object.entries(sa.observations)){let pair;try{pair=JSON.parse(key);}catch{throw Error('確認実績の対象を確認してください。');}if(!Array.isArray(pair)||pair.length!==2||pair.some(x=>typeof x!=='string'))throw Error('確認実績の対象を確認してください。');validateObservation(o,briefFor(data,pair[1]));const d=data.datasets.find(d=>d.id===pair[0]);if(d&&o.asOf&&o.asOf<d.end)throw Error('確認実績の確認日が対象期間より前です。');}
 for(const f of Object.values(sa.forecasts))validateForecast(f);
 for(const f of Object.values(sa.jobFacts))validateJobFact(f);
 for(const e of Object.values(sa.economics))economics(e);
 if(!Array.isArray(sa.actions)||sa.actions.length>5000||!Array.isArray(sa.history)||sa.history.length>20000)throw Error('施策の履歴が多すぎるか形式が違います。');
 const ids=new Set();for(const a of sa.actions){validateAction(a);if(ids.has(a.id))throw Error('施策のIDが重複しています。');ids.add(a.id);}
 for(const h of sa.history)if(!plain(h)||typeof h.type!=='string'||typeof h.key!=='string'||typeof h.at!=='string'||!Number.isFinite(Date.parse(h.at)))throw Error('変更履歴の形式を確認してください。');return data;
}
