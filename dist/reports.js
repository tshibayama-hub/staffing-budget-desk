import * as BM from './budget-months.js?v=a101a13b47c5a2b6';
import * as C from './core.js?v=a101a13b47c5a2b6';
export const metricColumns=[
 ['impressions','表示回数','number'],['cpi','表示単価','yen'],['clicks','クリック数','number'],['ctr','クリック率','percent'],['cpc','クリック単価','yen'],
 ['starts','応募開始数','number'],['asr','応募開始率','percent'],['applications','Indeed応募数','number'],['cvr','Indeed応募率','percent'],['cpa','Indeed応募単価','yen'],['spend','Indeed費用','yen'],
 ['allPeople','全経路応募者数（重複除外）','number'],['allPeopleCvr','全経路応募率（重複除外）','percent'],['allPeopleCpa','全経路応募単価（重複除外）','yen'],
 ['ageCount','設定範囲内応募者数（全経路）','number'],['ageCPA','設定範囲内応募者単価（Indeed費用基準）','yen'],['ageShare','設定範囲内応募者割合（全経路）','percent']
];
export const textColumns=[['title','求人','text'],['campaign','キャンペーン','text'],['city','勤務地','text'],['status','募集状態','text']];
export const allColumns=[...textColumns,...metricColumns];
export const applicationAppearances={
 none:{key:'none',className:'',label:''},
 within:{key:'within',className:'application-hit application-within',label:'応募あり・範囲内のみ'},
 mixed:{key:'mixed',className:'application-hit application-mixed',label:'応募あり・範囲内と範囲外'},
 outside:{key:'outside',className:'application-hit application-outside',label:'応募あり・範囲外のみ'},
 unconfirmed:{key:'unconfirmed',className:'application-hit application-unconfirmed',label:'応募あり・範囲未確認'}
};
export function applicationAppearance(values={}){
 if(!(values.applications>0||values.allApplications>0))return applicationAppearances.none;
 const reconciled=Number.isFinite(values.applications)&&Number.isFinite(values.indeedMatched)&&values.applications===values.indeedMatched;
 if(values.ageConfigured&&values.ageCount>0&&values.ageCount<values.ageKnown)return applicationAppearances.mixed;
 if(values.ageConfigured&&values.ageKnown>0&&values.ageUnknown===0&&reconciled){
  if(values.ageCount===values.ageKnown)return applicationAppearances.within;
  if(values.ageCount===0)return applicationAppearances.outside;
 }
 return applicationAppearances.unconfirmed;
}
export const latestPaidLabel='最新月に広告費がかかった求人のみ';
export const noApplicationLabels={noApplicationsTwoMonths:'２か月連続で応募なし',noApplicationsThreeMonths:'３か月以上連続で応募なし'};
export const noApplicationNote='応募なしは配信実績がある月が対象です。表示月は登録済み期間まで、前の月は月全体のIndeed応募と照合済みの応募で判定します。';
export const unappliedTitle='２か月以上応募なし';
export const unappliedCostColumn=['quietSpend','応募なし期間の費用','yen'];
export const unappliedColumns=[unappliedCostColumn,['spend','累計Indeed費用','yen'],...metricColumns.filter(([key])=>key!=='spend')];
export const unappliedCostNote='累計は基準月までに登録された同じキャンペーン内の実績です。応募なし期間の費用は、応募が連続して０件の月に使った費用です。費用０円で配信した求人も含みます。';
export function unappliedTrend(rows){
 if(!rows.length)return null;
 return rows.some(row=>row.quietMonths===2)?'noApplicationsTwoMonths':'noApplicationsThreeMonths';
}
export const lowAgeShareLabel='範囲内あり・割合１／３以下';
export const hasLowAgeShare=values=>Number.isFinite(values.ageShare)&&values.ageShare>0&&values.ageShare<=1/3;
export function applicationObservation(values){
 if(!values||values.available===false)return null;
 if(values.applications>0||values.allApplications>0)return 'applied';
 return values.applications===0&&(values.impressions>0||values.clicks>0||values.spend>0)?'zero':null;
}
export function latestApplicationStatus(keys,history){
 let consecutive=0;
 for(const month of history){
  const states=keys.map(key=>month.get(key));
  if(states.includes('applied')){
   if(!consecutive)return 'applied';
   break;
  }
  if(!states.includes('zero'))break;
  consecutive++;
 }
 return consecutive>=3?'noApplicationsThreeMonths':consecutive===2?'noApplicationsTwoMonths':null;
}
export function postingUrls(rows){
 const urls=new Set();
 for(const row of rows){
  const url=typeof row.url==='string'?row.url.trim():'';
  if(/^https?:\/\/[^\s\x00-\x1f\x7f]+$/i.test(url)&&C.canonicalUrl(url))urls.add(url);
 }
 return [...urls];
}
export const valueToken=value=>value===null||value===undefined?'missing':typeof value+':'+String(value);
export function groupByCampaign(rows){const groups=new Map();for(const row of rows){const campaign=row.campaign||'キャンペーン未設定';if(!groups.has(campaign))groups.set(campaign,[]);groups.get(campaign).push(row);}return [...groups].sort(([a],[b])=>a.localeCompare(b,'ja')).map(([campaign,rows])=>({campaign,rows}));}
export function accepts(value,rule){if(!rule)return true;const missing=value===null||value===undefined;if(Array.isArray(rule.values)&&!rule.values.includes(valueToken(value)))return false;if(rule.presence==='missing')return missing;if(rule.presence==='present'&&missing)return false;if(rule.query&&!C.norm(value).includes(C.norm(rule.query)))return false;if(rule.exclude&&C.norm(value).includes(C.norm(rule.exclude)))return false;if(rule.min!==''&&rule.min!==undefined&&(missing||Number(value)<Number(rule.min)))return false;if(rule.max!==''&&rule.max!==undefined&&(missing||Number(value)>Number(rule.max)))return false;return true;}
export function filterAndSort(rows,filters={},sort='spend',direction=-1){const out=rows.filter(r=>Object.entries(filters).every(([key,rule])=>accepts(r.values[key],rule)));return out.sort((a,b)=>{const aa=a.values[sort],bb=b.values[sort];if(aa===null||aa===undefined)return bb===null||bb===undefined?0:1;if(bb===null||bb===undefined)return -1;return direction*(typeof aa==='number'&&typeof bb==='number'?aa-bb:String(aa).localeCompare(String(bb),'ja'));});}
export function budgetProgress(data,current,datasets){data=BM.budgetContext(data,current);const monthly=data.budget===''?null:Number(data.budget);if(monthly===null)return {monthly:null,spent:0,amount:null,applications:0,days:null,warning:'',lastDate:''};const date=C.validDate(data.planDate)?data.planDate:current?.end,month=date?.slice(0,7);if(data.budgetReferenceMonth&&month!==data.budgetReferenceMonth)return {monthly,spent:0,amount:null,applications:0,days:null,warning:'試算基準日と基準月が異なります。対象年月を確認してください。',lastDate:date||''};const relevant=datasets.filter(d=>d.start.slice(0,7)===month&&d.end<=date);const partial=datasets.some(d=>(d.start.slice(0,7)!==d.end.slice(0,7)||d.start<=date&&d.end>date)&&d.start<=date&&d.end>=month+'-01');const sum=C.totals(relevant.flatMap(d=>d.rows));const override=data.spentOverride!==''&&data.spentOverride!==undefined;const spent=override?Number(data.spentOverride):sum.spend;const end=date?new Date(Number(date.slice(0,4)),Number(date.slice(5,7)),0).getDate():null;const days=end===null?null:end-Number(date.slice(8));const latest=relevant.map(d=>d.end).sort().at(-1);return {monthly,spent,applications:sum.applications,amount:data.budgetScope==='total'?monthly:partial&&!override?null:Math.max(0,monthly-spent),days,lastDate:date||'',warning:partial&&!override?'月初・基準日をまたぐレポートがあります。基準日時点の実消化費用を入力してください。':spent>monthly?'読み込み済み費用が月額予算を超えています。':!relevant.some(d=>d.start===month+'-01')&&!override?'月初からの費用がそろっていません。必要なら実消化費用を入力してください。':latest&&latest<date&&!override?'最新の実績は'+latest+'までです。それ以降の支出があれば実消化費用を入力してください。':''};}
export function draftFeedback(text,type){const protectedBasis=/年齢|年代|\d{1,3}\s*歳|[０-９0-9]{2}\s*代|若年|高齢|シニア|若い|性別|男性|女性|国籍/.test(text);let action='memo';if(type==='job'){if(/別.*キャンペーン|少額|低予算/.test(text))action='separate';else if(/残す|残したい|維持|横展開|紹介|外さない/.test(text))action='keep';else if(/様子|検証|変更した|修正した|新規|ばかり/.test(text))action='watch';else if(/停止|外す|除外/.test(text))action='exclude';}else if(type==='campaign'&&/優先|増額|重点/.test(text))action='priority';else if(type==='branch'&&/予算/.test(text)&&/[0-9０-９]/.test(text))action='budget';return {action:protectedBasis?'memo':action,protectedBasis};}
export function feedbackDecision(entity,metrics,rules,overrides,currentEnd){const base=C.classify(metrics,rules),o=overrides[entity.key]||{};if(o.reviewUntil&&currentEnd>o.reviewUntil)return base;if(o.reviewMode==='exclude'&&o.active===false)return {id:'watch',label:'補足により配分対象外',reason:o.reviewReason||'補足で対象外に設定。'};if(o.reviewMode==='keep')return {id:base.id==='good'?'good':'watch',label:base.id==='good'?'応募効率良好・維持':'横展開・維持を検討',reason:'補足を反映：'+(o.reviewReason||'横展開の役割を確認。')};if(o.reviewMode==='watch')return {id:'watch',label:'検証を継続',reason:'補足を反映：'+(o.reviewReason||'変更後の実績を追加確認。')};if(o.reviewMode==='separate')return {id:'watch',label:'別枠で検証',reason:'補足を反映：'+(o.reviewReason||'少額キャンペーンで応募の入口を検証。')};return base;}
