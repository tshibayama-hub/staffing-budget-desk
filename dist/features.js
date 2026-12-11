import * as Sim from './simulation.js?v=8708d85663246715';
import * as T from './table-ui.js?v=8708d85663246715';
import {applicantSources,buildMonthReport,coverageNotes,isFullMonth,monthCoverage,monthPeriod,previousMonth,reportMonths,storedApplicantMonths} from './report-periods.js?v=8708d85663246715';
import * as P from './pivot.js?v=8708d85663246715';
import * as BM from './budget-months.js?v=8708d85663246715';
import * as M from './months.js?v=8708d85663246715';
import * as K from './cases.js?v=8708d85663246715';
import {combineReposts,repostKeys} from './reposts.js?v=8708d85663246715';
import * as BudgetUI from './budget-ui.js?v=8708d85663246715';
import {validateBudgetBook,campaignKey,budgetRemaining,budgetKinds} from './budgets.js?v=8708d85663246715';
import * as C from './core.js?v=8708d85663246715';
import {hasCampaignName,reviewCampaign,selectableCampaign,unifySavedCampaignNames} from './campaign-routing.js?v=8708d85663246715';
import * as A from './applicants.js?v=8708d85663246715';
import * as R from './reports.js?v=8708d85663246715';
import * as SA from './sa-core.js?v=8708d85663246715';
import {listingStatus} from './listing-status.js?v=8708d85663246715';

let H,campaignCache=null,jobRowsCache=null,groupingPreview=null,cache=null,draft=null,periodCache=new Map(),applicantPage=0,unmatchedPage=0,applicantPeriod='',applicantPicker=null,pickerTimer;
let multiIdsCache,caseHistoryCache,paidRangeCache,repostCache,jobHistoryCache,unappliedCache;
const noRepostKeys=new Map();
const campaignScopeQueries=new WeakMap();
const numbers=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:0});
const n=x=>x===null||x===undefined?'—':numbers.format(x);
const yen=x=>x===null||x===undefined?'—':'¥'+n(x);
const pct=x=>x===null||x===undefined?'—':(x*100).toFixed(2)+'％';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=(v,kind)=>kind==='percent'?pct(v):kind==='yen'?yen(v):n(v);
const S=()=>H.state(),D=()=>H.datasets();
const current=()=>H.reportPeriods?H.reportPeriods().current:D().find(d=>d.id===S().current);
const prior=()=>H.reportPeriods?H.reportPeriods().previous:D().find(d=>d.id===S().previous);
const currentId=()=>current()?.id||'',previousId=()=>prior()?.id||'';
function periodDataset(id){
 const base=current(),comparison=prior();
 return base?.id===id?base:comparison?.id===id?comparison:H.monthDataset?.(id)||D().find(dataset=>dataset.id===id);
}
const reportEvalIds=()=>current()?.monthRange?[currentId()]:H.evalIds();
const campaignPair=(campaign,jobId)=>JSON.stringify([campaign,jobId]);
const adPair=row=>campaignPair(row.campaign,C.norm(C.categoryJobId(row)));
const token=()=>crypto.randomUUID();
const when=iso=>Number.isFinite(Date.parse(iso))?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(iso)):'日時未記録';
export function configure(hooks){H=hooks;invalidate();BudgetUI.configure(hooks);}
export function invalidate(){campaignCache=null;jobRowsCache=null;groupingPreview=null;caseHistoryCache=null;paidRangeCache=null;repostCache=null;jobHistoryCache=null;unappliedCache=null;cache=null;periodCache.clear();}
function report(datasetId=currentId(),dataset){
 if(!cache)cache=new Map();
 if(!cache.has(datasetId)){
  dataset??=periodDataset(datasetId);
  const sources=dataset?.monthRange?.sources||(dataset?[dataset]:[]);
  const files=applicantSources(S().applicantFiles,sources);
  const matched={...A.matchApplicants(files,sources,{links:S().links,manual:S().applicantLinks||{},route:'all',otherDatasets:S().datasets}),sourceFiles:files};
  if(dataset?.monthRange&&files.length){
   const months=storedApplicantMonths(files),covered=sources.filter(source=>reportMonths([source]).some(month=>months.has(month)));
   if(covered.length<sources.length){
    matched.coveredPairs=new Map();
    for(const source of covered)for(const row of source.rows){
     const key=C.resolveKey(row.key,S().links);
     if(!matched.coveredPairs.has(key))matched.coveredPairs.set(key,new Set());
     matched.coveredPairs.get(key).add(adPair(row));
    }
   }
  }
  cache.set(datasetId,matched);
 }
 return cache.get(datasetId);
}

function judgmentEvidence(e){
 const dataset=current(),ids=reportEvalIds();
 return dataset?.monthRange?{metrics:C.periodMetrics(e,ids),changed:false}:SA.judgmentEvidence(e,ids,S(),dataset?.end||'');
}
export function judgmentMetrics(e){return judgmentEvidence(e).metrics;}
export function classify(e,m){const end=current()?.end||'',evidence=judgmentEvidence(e);const base=R.feedbackDecision(e,evidence.changed?evidence.metrics:m,{...S().rules,targetCPA:Number(S().targets?.cpa)||S().rules.targetCPA},S().overrides,end);return SA.contextualDecision(base,e,S(),evidence,end);}
function migrateApplicantMetricSettings(data){
 const settings=[data.campaignReportSettings,data.pivotSettings,data.analysisSettings];
 const filters=[data.jobFilters,data.campaignReportSettings?.filters,data.pivotSettings?.filters];
 for(const [previous,key] of [['allApplications','allPeople'],['allCvr','allPeopleCvr'],['allCpa','allPeopleCpa']]){
  for(const view of settings)if(view?.sort===previous)view.sort=key;
  for(const rules of filters)if(rules&&Object.hasOwn(rules,previous)){
   if(!Object.hasOwn(rules,key))rules[key]=rules[previous];
   delete rules[previous];
  }
 }
}
export function validateState(data){
 if(data.combineReposts!==undefined&&typeof data.combineReposts!=='boolean')throw Error('新着更新の集計設定を確認してください。');
 unifySavedCampaignNames(data);
 migrateApplicantMetricSettings(data);
 Sim.validateBook(data.branchSimulation);validateSharedCampaigns(data.sharedCampaigns);if(data.reportDetailsOpen!==undefined&&(!data.reportDetailsOpen||typeof data.reportDetailsOpen!=='object'||Array.isArray(data.reportDetailsOpen)||Object.entries(data.reportDetailsOpen).some(([key,value])=>!['jobs','jobsCampaign','analysis'].includes(key)||typeof value!=='boolean')))throw Error('表示設定の形式を確認してください。');BM.validateBudgetMonths(data);M.validateMonthly(data);K.validateGrouping(data.caseGrouping);if(data.pivotSettings)P.validateSettings(data.pivotSettings);if(data.campaignReportSettings)validateCampaignSettings(data.campaignReportSettings);if(data.campaignComparison)validateCampaignComparison(data.campaignComparison);SA.validateSA(data);if(data.campaignAgeReferences)A.validateCampaignAgeReferences(data.campaignAgeReferences);if(data.campaignBudgets)validateBudgetBook(data.campaignBudgets);if(data.ageReference)A.parseAgeReference(data.ageReference);if(data.applicantFiles)A.validateApplicantFiles(data.applicantFiles);if(data.feedback&&(!Array.isArray(data.feedback)||data.feedback.length>2000))throw Error('補足の履歴が正しくありません。');if(data.jobFilters&&typeof data.jobFilters!=='object')throw Error('絞り込みの形式が正しくありません。');return data;}
function reportValues(m,a){
 const missing=m.available===false,r=missing?{...a.ageReference,count:null,share:null,known:null,unknown:null}:a.ageReference;
 const all=missing?null:a.allApplications??null,people=missing?null:a.people??null;
 return {...m,allApplications:all,allCvr:all!==null&&m.clicks>0?all/m.clicks:null,allCpa:all>0?m.spend/all:null,
  allPeople:people,allPeopleCvr:people!==null&&m.clicks>0?people/m.clicks:null,allPeopleCpa:people>0?m.spend/people:null,
  indeedMatched:missing?null:a.indeedMatched??null,qualified:missing?null:a.qualified??null,qualifiedCPA:missing?null:a.qualifiedCPA??null,qualifiedRate:missing?null:a.qualifiedRate??null,qualificationUnknown:missing?null:a.qualificationUnknown??null,
  ageShare:r?.share??null,ageCPA:a.reconciled&&r?.count>0?m.spend/r.count:null,ageCount:r?.count??null,ageKnown:r?.known??null,ageUnknown:r?.unknown??null,ageConfigured:r?.configured??false,ageRangeLabel:r?.label||'範囲未設定',ageMin:r?.mixed?null:r?.min??null,ageMax:r?.mixed?null:r?.max??null};
}
function qualificationDefinition(campaign){const specific=SA.briefFor(S(),SA.scopeId(campaign)).definition,definition=specific||SA.briefFor(S(),'branch').definition;return definition?.trim()&&!SA.protectedDefinition(definition)?definition:'';}
function indexPeriod(datasetId,dataset){
 if(!periodCache.has(datasetId)){dataset??=periodDataset(datasetId);const rows=dataset?.rows||[],matched=report(datasetId,dataset),byJob=new Map(),byCampaign=new Map(),peopleByJob=new Map(),peopleByCampaign=new Map();const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row);};for(const row of rows){add(byJob,C.resolveKey(row.key,S().links),row);add(byCampaign,row.campaign,row);}for(const row of matched.joined){add(peopleByJob,row.entityKey,row);add(peopleByCampaign,row.campaign,row);}periodCache.set(datasetId,{rows,matched,byJob,byCampaign,peopleByJob,peopleByCampaign});}
 return periodCache.get(datasetId);
}
function periodRows(keys,campaign,datasetId=currentId()){const index=indexPeriod(datasetId);let rows=keys?([...new Set(keys)].flatMap(key=>index.byJob.get(key)||[])):campaign?index.byCampaign.get(campaign)||[]:index.rows;return limitCampaignRows(keys&&campaign?rows.filter(row=>row.campaign===campaign):rows);}
function coveredRows(matched,rows){
 return matched.loaded&&(!matched.coveredPairs||rows.some(row=>matched.coveredPairs.get(C.resolveKey(row.key,S().links))?.has(adPair(row))));
}
function aStats(keys,metrics,campaign,datasetId=currentId()){
 const index=indexPeriod(datasetId),rows=periodRows(keys,campaign,datasetId),names=[...new Set(rows.map(row=>row.campaign))];let joined=keys?[...new Set(keys)].flatMap(key=>index.peopleByJob.get(key)||[]):campaign?index.peopleByCampaign.get(campaign)||[]:index.matched.joined;if(keys&&campaign)joined=joined.filter(row=>row.campaign===campaign);if(keys&&keys.length>1)joined.sort((a,b)=>a.received.localeCompare(b.received)||a.id.localeCompare(b.id));joined=limitCampaignRows(joined);const scoped={loaded:coveredRows(index.matched,rows),joined};
 return {...A.applicantStats(scoped,{applications:metrics.applications,spend:metrics.spend,reconcileRoute:'indeed',definitionForCampaign:qualificationDefinition}),ageReference:A.ageReferenceStats(scoped,{campaign,range:S().ageReference,campaignRanges:S().campaignAgeReferences||{},campaigns:names})};
}
// Match the attribution used by the ad rows, including category changes across months.
// retain their period-wide first assignment, so parent totals never count a person twice.
export function summarizeRows(rows,{datasetId=currentId(),dataset,includeAgeDistribution=false,includeJobCount=false}={}){
 const metrics=rows.length?{...C.totals(rows),available:true}:{...C.metrics({impressions:null,clicks:null,starts:null,applications:null,spend:null}),available:false},index=indexPeriod(datasetId,dataset),pairs=new Map();
 for(const row of rows){const key=C.resolveKey(row.key,S().links);if(!pairs.has(key))pairs.set(key,new Set());pairs.get(key).add(adPair(row));}
 const joined=[...pairs].flatMap(([key,groups])=>(index.peopleByJob.get(key)||[]).filter(row=>groups.has(campaignPair(row.campaign,row.adJobId)))),scoped={loaded:coveredRows(index.matched,rows),joined},names=[...new Set(rows.map(row=>row.campaign))];
 const a={...A.applicantStats(scoped,{applications:metrics.applications,spend:metrics.spend,reconcileRoute:'indeed',definitionForCampaign:qualificationDefinition}),ageReference:A.ageReferenceStats(scoped,{range:S().ageReference,campaignRanges:S().campaignAgeReferences||{},campaigns:names})};
 const values=reportValues(metrics,a);
 if(includeAgeDistribution)values.ageDistribution=A.ageDistribution(a.records,a.available);
 if(includeJobCount)values.jobCount=reportJobCount(rows);
 if(dataset?.unappliedHistory)values.quietSpend=rows.reduce((sum,row)=>sum+(row.quietSpend||0),0);
 return {metrics,values,applicants:a};
}
export function routeMetricNote(){return '<div class="note neutral mb route-metric-note"><strong>Indeedと全経路の計算範囲</strong><p class="help mt">Indeed応募数は実績CSVの件数です。全経路応募者数は、応募者CSVで同一人物と照合できた応募をまとめ、対象期間の最初の応募先に１人として計上します。</p><p class="help mt">全経路の応募率（重複除外）は人数÷Indeedクリック数、応募単価（重複除外）はIndeed費用÷人数です。応募者分析では照合できた応募記録の件数も確認できます。</p></div>';}

function ageReferenceLabel(){return A.ageRangeLabel(S().ageReference);}
export function metricValue(values,key,kind){
 if(key==='qualified')return n(values.qualified)+(values.qualified===null&&values.qualificationUnknown>0?'<div class="job-meta">未判定・定義未確認'+n(values.qualificationUnknown)+'人</div>':'');
 if(key==='ageCPA')return '<span'+(values.ageCPA===null&&values.ageCount>0?' title="照合件数の確認が必要"':'')+'>'+yen(values.ageCPA)+'</span>';
 if(key!=='ageShare')return format(values[key],kind);
 const detail=values.ageKnown===null?'応募者未照合':!values.ageConfigured?'範囲未設定のキャンペーンを含みます':n(values.ageCount)+'／'+n(values.ageKnown)+'人（年齢判明）<br>年齢不明'+n(values.ageUnknown)+'人';
 return '<span title="'+esc(values.ageRangeLabel+'／'+detail.replaceAll('<br>','／'))+'">'+pct(values.ageShare)+'</span>';
}
function ageCampaignNames(){return [...new Set(limitCampaignRows(current()?.rows||[]).map(row=>row.campaign))].filter(selectableCampaign);}
function ageInputs(range){return `<div class="age-reference-form mt"><label class="stack">入力補助<select data-age-preset="1"><option value="custom">任意の範囲を入力</option><option value="under60">５０代まで（５９歳以下）</option><option value="none">範囲を未設定にする</option></select></label><label class="stack">下限（歳・任意）<input name="min" type="number" min="0" max="120" step="1" value="${esc(range.min??'')}" placeholder="下限なし"></label><label class="stack">上限（歳・任意）<input name="max" type="number" min="0" max="120" step="1" value="${esc(range.max??'')}" placeholder="上限なし"></label><button class="primary" type="submit">年齢範囲を保存</button></div>`;}
function ageReferenceControls(values){
 const range=S().ageReference||{min:'',max:''},names=ageCampaignNames(),overrides=S().campaignAgeReferences||{},custom=names.filter(c=>overrides[campaignKey(c)]).length,ageOpen=S().ageCampaignPanelOpen===undefined?names.length<=4:S().ageCampaignPanelOpen;
 return `<section class="card mb age-reference"><div class="between wrap"><div><h2>全経路の年齢の事実集計</h2><p class="help">キャンペーンごとに年齢範囲を変更できます。個別設定がないものには共通設定を使います。</p></div><span class="chip">${esc(values?.ageRangeLabel||'共通：'+ageReferenceLabel())}</span></div><details class="common-age-settings mt" ${!A.parseAgeReference(range).configured?'open':''}><summary>共通の年齢範囲を変更（${esc(ageReferenceLabel())}）</summary><form id="age-reference-form" data-age-scope="${esc(H.scope())}">${ageInputs(range)}<button type="button" class="small mt" data-action="clear-age-reference">共通設定を未設定に戻す</button></form></details>${names.length?`<details class="campaign-age-settings mt" data-age-campaign-panel="1" ${ageOpen?'open':''}><summary>キャンペーン別の年齢範囲（${names.length}件／個別設定${custom}件）</summary><div class="table-wrap mt"><table class="campaign-age-table"><thead><tr><th>キャンペーン</th><th>適用する年齢範囲</th><th>設定元</th><th></th></tr></thead><tbody>${names.map(name=>{const r=A.effectiveAgeReference(name,range,overrides);return `<tr><td>${esc(name)}</td><td><strong>${esc(r.label)}</strong></td><td>${r.custom?'個別設定':'共通設定'}</td><td><button class="small" data-edit-age-campaign="${esc(name)}" aria-label="${esc(name)}の年齢範囲を変更">変更</button>${r.custom?`<button class="ghost small" data-reset-age-campaign="${esc(name)}">共通に戻す</button>`:''}</td></tr>`;}).join('')}</tbody></table></div></details>`:''}<p class="help mt">人数＝重複を除いた範囲内応募者。単価＝対象費用÷範囲内人数。割合＝範囲内人数÷年齢判明人数。上下限を含み、年齢不明は分母から除いて別表示します。同じ人は期間内の初回応募先に１人として計上します。</p>${values?`<div class="note neutral mt"><strong>選択範囲の年齢集計：${pct(values.ageShare)}</strong><span class="age-reference-total">範囲内${n(values.ageCount)}人／年齢判明${n(values.ageKnown)}人／年齢不明${n(values.ageUnknown)}人</span>${!values.ageConfigured?'<p class="help mt">範囲未設定のキャンペーンを含むため、合算した人数・単価・割合は未算出です。</p>':''}</div>`:''}<p class="help mt">全体はキャンペーンごとの範囲で数えた人数を合算して計算します。範囲未設定を含む全体値は未算出です。対象は基準期間・求人URLで全経路を照合できた記録。単価はIndeed経由の照合件数と実績CSVのIndeed応募数が一致し、全経路の範囲内人数が１人以上の場合に算出します。費用はIndeed実績の値です。設定範囲の集計は改善分類・求人除外・予算配分には使用しません。</p></section>`;
}
function editCampaignAge(name){const r=S().campaignAgeReferences?.[campaignKey(name)]||S().ageReference||{min:'',max:''};H.modal(`${H.modalHead('キャンペーン別の年齢範囲')}<form id="campaign-age-form" class="body" data-campaign="${esc(name)}" data-age-scope="${esc(H.scope())}"><strong>${esc(name)}</strong>${ageInputs(r)}<p class="help mt">このキャンペーンに対応する求人と応募記録の集計に使います。上下限を両方空欄で保存すると、このキャンペーンの範囲を未設定にできます。</p></form>`);}
function validateSharedCampaigns(value){
 if(value!==undefined&&value!==null&&(!Array.isArray(value)||value.length>10000||value.some(name=>typeof name!=='string')||new Set(value).size!==value.length))throw Error('共通のキャンペーン選択を確認してください。');
}
function resetLocalCampaigns(){
 const state=S();if(state.jobFilters)delete state.jobFilters.campaign;
 if(state.analysisSettings)Object.assign(state.analysisSettings,{campaigns:null,selectedJobs:null,selectedCampaigns:null,selectedCases:null,onlySelected:false});
 if(state.pivotSettings)state.pivotSettings.campaigns=null;
}
export function setSharedCampaigns(selection,{clearFilters=false}={}){
 validateSharedCampaigns(selection);S().sharedCampaigns=selection===null?null:[...selection];
 if(clearFilters)S().campaignReportSettings={...campaignSettings(),filters:{},keyword:{query:'',match:'all'}};
 resetLocalCampaigns();invalidate();H.setPage?.(0);
}
export function sharedCampaignNames(){
 const state=S(),settings=campaignSettings();
 if((state.sharedCampaigns===null||state.sharedCampaigns===undefined)&&!Object.keys(settings.filters).length&&!C.clean(settings.keyword.query))return null;
 return campaignModel().rows.map(row=>row.campaign);
}
export function jobReportCampaignNames(){
 const shared=sharedCampaignNames(),selected=S().jobFilters?.campaign?.values;
 if(!Array.isArray(selected))return shared;
 const names=new Set(selected.filter(value=>typeof value==='string'&&value.startsWith('string:')).map(value=>value.slice(7)).filter(hasCampaignName));
 return shared===null?[...names]:shared.filter(name=>names.has(name));
}
function limitCampaignRows(rows){const names=sharedCampaignNames();if(names===null)return rows;const selected=new Set(names);return rows.filter(row=>selected.has(row.campaign));}
function scopeRecords(records){
 const names=sharedCampaignNames(),selected=names===null?null:new Set(names),base=currentId(),old=previousId();
 return records.flatMap(entity=>{const history=entity.history.filter(row=>hasCampaignName(row.campaign)&&(!selected||selected.has(row.campaign)));if(!history.some(row=>row.datasetId===base||row.datasetId===old))return [];
  if(!selected&&history.length===entity.history.length)return [entity];
  const latest=history.includes(entity.latest)?entity.latest:history.find(row=>row.datasetId===base)||history.find(row=>row.datasetId===old)||history.at(-1);
  return [{...entity,history,latest,periods:new Set(history.map(row=>row.datasetId))}];
 });
}
export function sharedCampaignLabel(){const names=sharedCampaignNames();return names===null?'全キャンペーン':names.length?names.join('／'):'対象なし';}
export function sharedCampaignStrip(){
 const keyword=campaignSettings().keyword,names=sharedCampaignNames(),labels=names===null?'全キャンペーン':names.length?names.slice(0,3).map(esc).join('・')+(names.length>3?' ほか'+(names.length-3)+'件':''):'対象なし';
 return `<div class="desk-shared-campaigns" aria-label="共通のキャンペーン対象">
  <div><span class="desk-field-label">共通の対象</span><strong>${labels}</strong>${C.clean(keyword.query)?`<span class="help">言葉の条件：${esc(keyword.query)}</span>`:''}</div>
  <button class="small ghost" data-view="campaigns">共通の対象を変更</button>
 </div>`;
}
function campaignScopeNames(kind){
 if(kind==='shared')return campaignModel().allRows.map(row=>row.campaign).filter(selectableCampaign).sort((a,b)=>a.localeCompare(b,'ja'));
 const index=indexPeriod(currentId()),old=previousId()?indexPeriod(previousId()):null;
 const names=kind==='analysis'?ageCampaignNames():[...new Set([...index.byCampaign.keys(),...(old?.byCampaign.keys()||[])])],base=sharedCampaignNames(),allowed=base===null?null:new Set(base);
 return names.filter(name=>selectableCampaign(name)&&(allowed===null||allowed.has(name)));
}
export function campaignRoutingNotice(){
 const dataset=current();
 const sources=dataset?.monthRange?.sources||(dataset?[dataset]:[]);
 let assigned=0,review=0;
 for(const source of sources)for(const row of source.rows){
  if(row.campaign===reviewCampaign)review++;
  else if(row.sourceCampaign)assigned++;
 }
 if(!assigned&&!review)return '';
 return `<div class="note neutral mb small-text">${assigned?'複数のキャンペーン名が記録されたうち'+n(assigned)+'行を、照合したキャンペーンに１回ずつ計上しました。':''}${review?' 振り分け先が確定しない'+n(review)+'行は、全キャンペーン表示の「キャンペーン要確認」で確認できます。':''}</div>`;
}
function scopeSelection(kind,names){if(kind==='shared')return S().sharedCampaigns?.filter(selectableCampaign)??null;if(kind==='analysis')return analysisSettings().campaigns?.filter(selectableCampaign)??null;const values=S().jobFilters?.campaign?.values;return Array.isArray(values)?names.filter(name=>values.includes(R.valueToken(name))):null;}
function setCampaignSelection(kind,selection,{clearFilters=false,focusedCampaign}={}){
 if(kind==='shared')setSharedCampaigns(selection,{clearFilters});
 else if(kind==='analysis'){const a=analysisSettings();a.campaigns=selection;a.selectedJobs=null;a.selectedCampaigns=null;a.selectedCases=null;}
 else{if(selection===null)delete S().jobFilters.campaign;else S().jobFilters.campaign={values:selection.map(R.valueToken),presence:'all'};if(S().pivotSettings)S().pivotSettings.campaigns=null;H.setPage(0);}
 H.save();
 const picker=`[data-campaign-view="${kind}"]`;
 T.renderKeepingScroll(H,`${picker} .analysis-campaign-list`);
 if(focusedCampaign!==undefined){
  const boxes=document.querySelectorAll(`${picker} [data-campaign-scope-name]`);
  [...boxes].find(box=>box.dataset.campaignScopeName===focusedCampaign)?.focus({preventScroll:true});
 }
}
function campaignScopeControls(kind,names=campaignScopeNames(kind)){
 names=names.filter(selectableCampaign);
 const query=campaignScopeQueries.get(S())?.get(kind)||'',search=C.norm(query);
 const shared=kind==='shared',selected=scopeSelection(kind,names),value=selected===null?'all':selected.length===1&&names.includes(selected[0])?'one:'+selected[0]:'multiple',open=shared?S().sharedCampaignPanelOpen:kind==='analysis'?analysisSettings().campaignOpen:S().jobCampaignPanelOpen;
 const columnValues=S().jobFilters?.campaign?.values;
 const saved=shared?S().sharedCampaigns:kind==='analysis'?analysisSettings().campaigns:Array.isArray(columnValues)?columnValues.map(value=>String(value).slice(7)):null;
 const needsSelection=saved?.some(name=>!selectableCampaign(name));
 const title=shared?'キャンペーンを絞り込む':'この画面でキャンペーンを選ぶ',label=shared?'共通で表示するキャンペーン':kind==='analysis'?'応募分析のキャンペーン選択':'求人別・項目別で見るキャンペーン';
 return `<section class="card mb campaign-scope ${shared?'shared-campaign-picker':''}" data-campaign-view="${kind}"><div class="between wrap"><div><h2>${title}</h2><p class="help">${shared?'ここで選んだ対象は、求人別・項目別・応募分析にも反映されます。':kind==='jobs'?'ここで選んだキャンペーンは、求人別と項目別の両方に反映します。':'キャンペーン別で選んだ共通対象から、応募分析の対象を選べます。'}</p></div><span class="chip">${shared?'表示中'+campaignModel().rows.filter(row=>selectableCampaign(row.campaign)).length+'／'+names.length+'件':selected===null?'全体・'+names.length+'件':selected.length+'件を選択'}</span></div>${shared?campaignKeywordForm():''}<div class="campaign-scope-main mt"><label class="stack">${label}<select data-campaign-pick="${kind}" aria-label="${label}"><option value="all" ${value==='all'?'selected':''}>${shared?'全キャンペーン':'共通対象のすべて'}</option><option value="multiple" ${value==='multiple'?'selected':''}>複数を選択する</option>${names.map(name=>`<option value="${esc('one:'+name)}" ${value==='one:'+name?'selected':''}>${esc(name)}</option>`).join('')}</select></label><button class="small" data-campaign-scope-all="${kind}">${shared?'キャンペーン条件をすべて解除':'この画面のキャンペーン条件を解除'}</button>${shared?'<button class="primary small" data-view="jobs">選んだ対象を求人別で見る</button>':''}</div>${needsSelection?'<p class="help mt">以前選んだ項目に複数のキャンペーン名が入っていました。現在の候補から対象を選び直してください。</p>':''}${shared&&selected?.some(name=>!names.includes(name))?'<p class="help mt">選択した中に、この基準期間には実績がないキャンペーンがあります。選択は保存したまま、該当する実績だけを表示します。</p>':''}<details class="campaign-scope-multiple mt" data-campaign-scope-panel="${kind}" ${open?'open':''}><summary>チェックで複数選択（${selected===null?'すべて':selected.length+'件'}）</summary><div class="flex wrap gap8 mt"><button class="small" data-campaign-check-all="${kind}">すべて選ぶ</button><button class="small" data-campaign-check-none="${kind}">すべて外す</button></div><label class="stack mt">キャンペーン名で検索<input type="search" data-campaign-scope-search="${kind}" value="${esc(query)}"></label><div class="analysis-campaign-list mt">${names.map(name=>`<label ${C.norm(name).includes(search)?'':'hidden'}><input type="checkbox" data-campaign-scope-name="${esc(name)}" ${selected===null||selected.includes(name)?'checked':''}>${esc(name)}</label>`).join('')}</div></details></section>`;
}
function analysisSortControls(settings){return `<div class="analysis-sort-controls mt"><label class="stack">並べ替える項目<select data-analysis-setting="sort" aria-label="応募分析の並べ替え項目">${[['label','案件・キャンペーン名','text'],...R.metricColumns].map(([key,label])=>`<option value="${key}" ${settings.sort===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label><label class="stack">順序<select data-analysis-setting="sortDir" aria-label="応募分析の並べ替え順序"><option value="-1" ${settings.sortDir<0?'selected':''}>降順（大きい順）</option><option value="1" ${settings.sortDir>0?'selected':''}>昇順（小さい順）</option></select></label><span class="help">${settings.mode==='campaigns'?'キャンペーン間で':'各キャンペーン内で'}並べ替えます。表の項目名でも切り替えられます。未算出は末尾です。</span></div>`;}
function metricLabel(label){return T.metricLabel(label);}
function analysisHeading(key,label,kind,settings){const active=settings.sort===key;return `<th data-metric="${key}" class="${kind==='text'?'':'num'}" ${active?'aria-sort="'+(settings.sortDir<0?'descending':'ascending')+'"':''}><button class="ghost small" data-analysis-sort="${key}">${metricLabel(label)}${active?(settings.sortDir<0?'↓':'↑'):''}</button></th>`;}
function monthDataset(month){return H.monthPeriod?H.monthPeriod(month):monthPeriod(D(),month,S().links);}
function reportRepostKeys(enabled=true){
 if(!enabled||S().combineReposts===false)return noRepostKeys;
 return repostCache??=repostKeys(D(),S().links,S().overrides);
}
const jobHistoryId=(key,campaign,jobId)=>JSON.stringify([campaign,jobId,key]);
function reportJobCount(rows){
 if(!rows.length)return 0;
 const links=S().links,reposts=reportRepostKeys(),jobs=new Set();
 for(const row of rows){
  const key=C.resolveKey(row.key,links);
  jobs.add(jobHistoryId(reposts.get(key)??key,row.campaign,C.norm(C.categoryJobId(row))));
 }
 return jobs.size;
}
function monthlyJobObservations(dataset,reposts){
 if(jobHistoryCache?.reposts!==reposts)jobHistoryCache={reposts,months:new Map()};
 const cached=jobHistoryCache.months,links=S().links,group=key=>reposts.get(key)??key;
 if(cached.has(dataset))return cached.get(dataset);
 const byJob=new Map();
 for(const row of dataset.rows){
  if(!hasCampaignName(row.campaign))continue;
  const id=jobHistoryId(group(C.resolveKey(row.key,links)),row.campaign,C.norm(C.categoryJobId(row))),status=R.applicationObservation(row);
  if(status&&(status==='applied'||!byJob.has(id)))byJob.set(id,status);
 }
 for(const row of report(dataset.id,dataset).joined)if(hasCampaignName(row.campaign))byJob.set(jobHistoryId(group(row.entityKey),row.campaign,row.adJobId),'applied');
 if(cached.size>=8)cached.delete(cached.keys().next().value);
 cached.set(dataset,byJob);
 return byJob;
}
function recentJobHistory(month,reposts){
 if(!month)return [];
 const last=previousMonth(month),before=previousMonth(last);
 return [month,last,before].map((key,index)=>{
  const dataset=key?monthDataset(key):null;
  if(!dataset||(index>0&&!isFullMonth(dataset)))return new Map();
  return monthlyJobObservations(dataset,reposts);
 });
}
export function unappliedReview(period){
 const month=period?.end?.slice(0,7),basis=monthDataset(month);
 if(!basis)return {month,basis:null,period:null};
 const reposts=reportRepostKeys(),links=S().links;
 if(unappliedCache?.basis===basis&&unappliedCache.reposts===reposts)return unappliedCache.review;
 const streaks=new Map();
 for(const [key,value] of monthlyJobObservations(basis,reposts))if(value==='zero')streaks.set(key,{months:1,from:month});
 let continuing=[...streaks.keys()];
 for(let previous=previousMonth(month);previous&&continuing.length;previous=previousMonth(previous)){
  const dataset=monthDataset(previous);
  if(!isFullMonth(dataset))break;
  const observations=monthlyJobObservations(dataset,reposts);
  continuing=continuing.filter(key=>observations.get(key)==='zero');
  for(const key of continuing){
   const streak=streaks.get(key);
   streak.months++;
   streak.from=previous;
  }
 }
 const sources=D().filter(dataset=>dataset.end<=basis.end);
 const start=sources.reduce((earliest,dataset)=>dataset.start<earliest?dataset.start:earliest,basis.start);
 const identity=row=>{
  const key=C.resolveKey(row.key,links),jobId=C.norm(C.categoryJobId(row));
  return {record:jobHistoryId(key,row.campaign,jobId),job:jobHistoryId(reposts.get(key)??key,row.campaign,jobId)};
 };
 const quietCosts=new Map();
 const eligible=sources.map(dataset=>{
  const sourceMonth=M.monthOf(dataset);
  const rows=dataset.rows.filter(row=>{
   const {record,job}=identity(row),streak=streaks.get(job);
   if(!streak||streak.months<2||!selectableCampaign(row.campaign))return false;
   if(sourceMonth>=streak.from)quietCosts.set(record,(quietCosts.get(record)||0)+row.spend);
   return true;
  });
  return {...dataset,rows};
 });
 const combined=buildMonthReport(eligible,{startMonth:start.slice(0,7),endMonth:month},links);
 combined.id='unapplied:'+basis.id;
 combined.start=start;
 combined.end=basis.end;
 combined.unappliedHistory=true;
 combined.monthRange.sources=sources;
 combined.rows=combined.rows.map(row=>{
  const {record,job}=identity(row);
  return {...row,quietMonths:streaks.get(job).months,quietSpend:quietCosts.get(record)||0};
 });
 const review={month,basis,period:combined};
 unappliedCache={basis,reposts,review};
 return review;
}
function latestPaidReview(options,reposts=reportRepostKeys(!!options?.latestPaidOnly)){
 if(!options?.latestPaidOnly)return null;
 const period=current(),month=period?.monthRange?.endMonth;
 if(!month)return null;
 if(paidRangeCache?.period===period&&paidRangeCache.reposts===reposts)return paidRangeCache.review;
 const latest=monthDataset(month),links=S().links;
 const paid=new Set((latest?.rows||[]).filter(row=>row.spend>0&&hasCampaignName(row.campaign)).map(row=>{
  const key=C.resolveKey(row.key,links);
  return reposts.get(key)??key;
 }));
 const history=paid.size?recentJobHistory(month,reposts):[];
 const coverage=monthCoverage(latest),label=M.monthLabel(month);
 const condition=`有料掲載の判定月　${label}／${coverage}`;
 const review={latest,paid,history,condition};
 paidRangeCache={period,reposts,review};
 return review;
}
function dataRows(records,options){
 const dataset=current(),ids=reportEvalIds(),baseId=currentId(),oldId=previousId(),isRange=!!(dataset?.monthRange||prior()?.monthRange);
 const reposts=reportRepostKeys(!!options),paid=latestPaidReview(options,reposts);
 const historyMonth=options&&options.applicationHistory!==false?M.monthOf(dataset)||(reposts.size?dataset?.monthRange?.endMonth:null):null;
 const signature=JSON.stringify([baseId,oldId,ids,sharedCampaignNames(),!!paid,!!reposts.size,historyMonth]);
 if(jobRowsCache?.records===records&&jobRowsCache.signature===signature)return jobRowsCache.rows;
 const members=paid?records.filter(entity=>paid.paid.has(reposts.get(entity.key)??entity.key)):records;
 const scoped=scopeRecords(combineReposts(members,reposts,{current:baseId,previous:oldId,links:S().links,overrides:S().overrides}));
 const history=paid?.history??recentJobHistory(historyMonth,reposts);
 // A job can have separate campaign and category totals within a period.
 const jobs=isRange?scoped.flatMap(entity=>{
  const groups=new Map();
  for(const row of entity.history){
   const key=adPair(row);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  return [...groups.values()].map(history=>({...entity,history,latest:entity.repostCount&&history.includes(entity.latest)?entity.latest:history.at(-1)}));
 }):scoped;
 const rows=jobs.filter(entity=>entity.history.some(row=>row.datasetId===baseId||row.datasetId===oldId)).map(entity=>{
  const metrics=C.displayPeriodMetrics(entity,baseId),old=C.displayPeriodMetrics(entity,oldId);
  const row=entity.latest.datasetId===baseId?entity.latest:entity.history.find(item=>item.datasetId===baseId)||entity.latest;
  const useSourceRows=isRange||entity.repostCount>1;
  const a=useSourceRows?summarizeRows(entity.history.filter(item=>item.datasetId===baseId)).applicants:aStats([entity.key],metrics);
  const oldValues=useSourceRows?summarizeRows(entity.history.filter(item=>item.datasetId===oldId),{datasetId:oldId}).values:reportValues(old,aStats([entity.key],old,undefined,oldId));
  const evidence=C.periodMetrics(entity,ids);
  const repost=reposts.get(entity.key),historyKey=jobHistoryId(repost??entity.key,row.campaign,C.norm(C.categoryJobId(row)));
  const latestApplication=metrics.available&&history.length?R.latestApplicationStatus([historyKey],history):undefined;
  return {e:entity,row,current:metrics,previous:oldValues,evidence,a,repost,historyKey,latestApplication,c:classify(entity,evidence),values:{...entity.latest,title:row.title,ref:row.ref,campaign:row.campaign,...reportValues(metrics,a),people:a.people,uniqueCPA:a.uniqueCPA}};
 });
 jobRowsCache={records,signature,rows};
 return rows;
}

function enteredCaseCode(query,rule=K.grouping(S().caseGrouping)){
 const value=C.norm(query);
 return value&&K.extractCode(value,rule.prefix,rule)===value?value:'';
}
function jobTextMatcher(query){
 const rule=K.grouping(S().caseGrouping),code=enteredCaseCode(query,rule),keyword=C.norm(query);
 if(code)return title=>K.extractCode(title,rule.prefix,rule)===code;
 return (title,search=title)=>!keyword||C.norm(search).includes(keyword);
}
export function filtered(records,options){
 const state=S(),textMatch=jobTextMatcher(options.query),titleMatch=jobTextMatcher(state.jobFilters?.title?.query);
 const rows=dataRows(records,options).filter(x=>
  (!options.onlyCurrent||x.current.available)&&
  textMatch(x.row.title,[x.row.title,x.row.ref,x.row.city,x.values.campaign].join(' '))&&
  titleMatch(x.row.title)&&
  (options.filter==='all'||x.c.id===options.filter)&&
  (options.statusFilter==='all'||(options.statusFilter==='active'?C.isActive(x.e,state.overrides):!C.isActive(x.e,state.overrides)))
 );
 const visibleFilters=Object.fromEntries(Object.entries(state.jobFilters||{}).filter(([key])=>R.allColumns.some(col=>col[0]===key)));
 if(visibleFilters.title)visibleFilters.title={...visibleFilters.title,query:''};
 return R.filterAndSort(rows,visibleFilters,options.sort,options.sortDir);
}
function reportJobLine(item,depth,info,ids){
 const categoryJobId=C.categoryJobId(item.row),campaign=item.values.campaign;
 return {kind:'job',label:item.row.title,campaign,jobKey:item.repost??item.e.key,categoryJobId:C.norm(categoryJobId),jobId:ids.has(campaign)?categoryJobId:null,depth,values:item.values,previous:item.previous,previousOnly:!item.current.available,latestApplication:item.latestApplication,listingStatus:listingStatus(item.row,S())?.label,urls:R.postingUrls([item.row]),...info};
}
export function inRangeJobLines(){
 const dataset=current();
 if(!dataset)return [];
 const matched=report(dataset.id,dataset).joined;
 if(!matched.length)return [];
 const state=S(),links=state.links,reposts=reportRepostKeys(),identity=key=>reposts.get(key)??key;
 const matchedJobs=new Set(matched.map(record=>identity(record.entityKey)));
 const campaigns=jobReportCampaignNames(),selected=campaigns===null?null:new Set(campaigns);
 const rows=dataset.rows.filter(row=>matchedJobs.has(identity(C.resolveKey(row.key,links)))&&(!selected||selected.has(row.campaign)));
 const jobs=C.entities([{...dataset,rows}],links),ids=multiIdCampaigns(),rule=K.grouping(state.caseGrouping);
 return dataRows(jobs,{applicationHistory:false}).filter(item=>item.values.ageCount>0).map(item=>{
  const info=K.reportCaseInfo([item.row],{rule,links,overrides:state.overrides});
  return reportJobLine(item,0,info,ids);
 });
}
export function jobReportSnapshot(records,options,{includeTable=false,allDetails=false,groupBy='saved'}={}){
 const list=filtered(records,options),state=S(),raw=id=>list.flatMap(item=>item.e.history.filter(row=>row.datasetId===id)),lines=[];
 const paid=latestPaidReview(options);
 const saved=K.grouping(state.caseGrouping);
 const cases=groupBy==='cases'||groupBy==='jobIdCases';
 const jobIds=groupBy==='jobId'||groupBy==='jobIdCases';
 const rule=groupBy==='saved'?saved:{...saved,mode:cases?(saved.mode==='off'?'code':saved.mode):'off'};
 const caseInfo=rows=>K.reportCaseInfo(rows,{rule,links:state.links,overrides:state.overrides});
 const ids=groupBy==='saved'?multiIdCampaigns():new Set(jobIds?list.map(item=>item.values.campaign):[]);
 const jobLine=(item,depth,info=caseInfo([item.row]))=>reportJobLine(item,depth,info,ids);
 const grouped=rule.mode!=='off'||jobIds;
 if(grouped)for(const {campaign,sections} of caseSections(sortedCases(records,options,list,{rule,ids}))){
  lines.push({kind:'campaignHeading',label:campaign,campaign,depth:0,values:{}});
  for(const {jobId,rows} of sections){
   const depth=jobId===null?1:2;
   if(jobId!==null)lines.push(jobIdSubtotal(campaign,jobId,rows));
   for(const group of rows){
    const info={...caseInfo(group.jobs.map(item=>item.row)),caseId:group.id};
    if(!group.known){
     for(const item of R.filterAndSort(group.jobs,{},options.sort,options.sortDir))lines.push(jobLine(item,depth,info));
     continue;
    }
    lines.push({kind:'case',label:group.label,campaign,jobId,depth,values:group.values,previous:group.previous,previousOnly:!group.metrics.available,repeatApplications:group.repeatApplications,latestApplication:group.latestApplication,...info});
    if(allDetails||caseExpanded(group.id))for(const item of R.filterAndSort(group.jobs,{},options.sort,options.sortDir))lines.push(jobLine(item,depth+1,info));
   }
  }
 }else for(const item of list)lines.push(jobLine(item,0));
 const order=R.allColumns.find(([key])=>key===options.sort)?.[1]||options.sort;
 const filters=state.jobFilters||{},caseCode=enteredCaseCode(filters.title?.query),described=caseCode?{...filters,title:{...filters.title,query:''}}:filters;
 const usesJobIds=lines.some(line=>line.jobId!==null&&line.jobId!==undefined),rows=raw(currentId());
 const label=['キャンペーン',...(usesJobIds?['求人ID']:[]),...(rule.mode!=='off'?['案件']:[]),'求人'].join('→');
 return {mode:rule.mode!=='off'?'cases':'jobs',label:grouped?label:'求人別',screen:'求人の実績比較',campaigns:jobReportCampaignNames(),rows,jobCount:reportJobCount(rows),oldRows:raw(previousId()),lines,usesJobIds,hasRepostMatches:list.some(item=>item.repost),latestPaidOnly:!!paid,latestPaidCondition:paid?.condition,...(includeTable?{tableLines:list.map(item=>jobLine(item,0))}:{}),compare:!!options.showDiff&&!!previousId(),
  conditions:[...(paid?[R.latestPaidLabel+'（費用が０円を超えた求人）',paid.condition]:[]),options.query?'検索：'+options.query:'検索なし','並び順：'+order+'／'+(options.sortDir<0?'降順':'昇順'),options.onlyCurrent?'集計期間に実績がある求人のみ':'比較期間だけに記録がある求人も含む',options.filter!=='all'?'判断：'+({good:'増額検討',review:'構成見直し候補',watch:'追加検証・様子見'}[options.filter]||options.filter):'',options.statusFilter!=='all'?'募集状態：'+(options.statusFilter==='active'?'配分対象':'配分対象外'):'',caseCode?'案件コード（完全一致）：'+caseCode:'',...T.describeFilters(described,R.allColumns)].filter(Boolean)};
}
function columnHeader([key,label,kind],options){if(key==='url')return '<th scope="col" class="posting-column">求人URL</th>';const active=!!S().jobFilters?.[key];return `<th data-metric="${key}" class="${kind==='text'?'':'num'}"><div class="column-heading"><button class="ghost small" data-sort="${key}">${metricLabel(label)}${options.sort===key?(options.sortDir<0?'↓':'↑'):''}</button><button class="column-filter ${active?'on':''}" data-column="${key}" aria-label="${esc(label)}の絞り込み">⌄</button></div></th>`;}
function filterChips(){
 const entries=Object.entries(S().jobFilters||{});
 return entries.length?`<div class="filter-chips">${entries.map(([key,r])=>{const label=R.allColumns.find(c=>c[0]===key);if(!label)return '';return `<span class="chip">${esc(label[1])}：${esc([Array.isArray(r.values)&&r.values.length+'個の値を選択',r.query&&(key==='title'&&enteredCaseCode(r.query)?'案件コード一致 '+enteredCaseCode(r.query):'含む '+r.query),r.exclude&&'除く '+r.exclude,r.min!==''&&r.min!==undefined&&format(Number(r.min),label[2])+'以上',r.max!==''&&r.max!==undefined&&format(Number(r.max),label[2])+'以下',r.presence==='missing'&&'未算出のみ',r.presence==='present'&&'記録あり'].filter(x=>x!==false&&x!==undefined&&x!=='').join('／'))}<button class="ghost small" data-remove-column="${key}" aria-label="${esc(label[1])}の条件を解除">×</button></span>`;}).join('')}</div>`:'';
}
export function caseGroupingControls(){
 const rule=K.grouping(S().caseGrouping),ds=current(),rows=ds?.rows||[];
 if(groupingPreview?.dataset!==ds||!groupingPreview){
  const detected=rows.filter(row=>K.extractCode(row.title,rule.prefix,rule)).length;
  const groups=K.groupCases(rows,rule,S().overrides,multiIdCampaigns());
  groupingPreview={dataset:ds,detected,known:groups.filter(group=>group.known).length};
 }
 const {detected,known}=groupingPreview;
 return `<section class="card mb case-settings"><div class="between wrap"><div><h2>案件のまとめ方</h2><button class="small ghost" data-view="pivot">企業名・お仕事IDなどで集計する</button><p class="help">キャンペーンの中を、案件→求人の順に表示できます。カテゴリーに複数の求人IDがある場合は、求人IDごとに案件が並びます。</p></div><span class="chip">${rule.mode==='off'?'求人ごとに表示':known+'案件グループ／'+rows.length+'原稿'}</span></div><form id="case-grouping-form" data-case-scope="${esc(H.scope?.()||'')}" class="case-settings-form mt"><label class="stack">まとめ方<select name="mode" aria-label="案件のまとめ方"><option value="off" ${rule.mode==='off'?'selected':''}>まとめない（従来の求人別）</option><option value="code" ${rule.mode==='code'?'selected':''}>求人名の案件コードでまとめる</option><option value="manual" ${rule.mode==='manual'?'selected':''}>手動の案件グループでまとめる</option></select></label><label class="stack">コードの先頭文字<input name="prefix" value="${esc(rule.prefix)}" maxlength="300" aria-label="案件コードの先頭文字" placeholder="例：c, t"></label><button class="primary" type="submit">まとめ方を保存</button></form><p class="help mt">先頭文字を「c, t」のように区切ると、c12345もt12345も案件コードとして集計します。同じコードでも別キャンペーンは分け、コードなし・複数コードの求人は個別に残します。求人詳細で入力した案件グループ名を優先します。</p>${rule.mode==='off'&&detected?`<div class="case-suggestion mt"><span>求人名に${esc(K.codeRuleLabel(rule))}がある原稿：${detected}本</span><button class="small" data-enable-cases="${esc(rule.prefix)}">${esc(K.codeRuleLabel(rule))}でまとめる</button></div>`:''}${rule.mode!=='off'?'<div class="note neutral mt">案件合計には、応募ゼロの求人の費用も含みます。割合・単価は合計から再計算します。</div>':''}</section>`;
}
function caseEnabled(){return K.grouping(S().caseGrouping).mode!=='off';}
function caseExpanded(id){return S().caseCollapsed?.[id]===undefined?S().caseDetails!==false:!S().caseCollapsed[id];}
function caseToggle(g){return `<button class="case-toggle" data-toggle-case="${esc(g.id)}" aria-expanded="${caseExpanded(g.id)}" aria-label="${esc(g.label)}の求人内訳を${caseExpanded(g.id)?'閉じる':'開く'}">${caseExpanded(g.id)?'▾':'▸'}</button>`;}
function caseDetailTools(){return '<div class="flex wrap gap8"><button class="small" data-case-details="all">求人内訳をすべて開く</button><button class="small" data-case-details="none">案件合計だけ見る</button></div>';}
export function jobCampaignControls(){
 const selected=S().jobFilters?.campaign?.values,label=Array.isArray(selected)?`${n(selected.length)}件を選択中`:'共通対象のすべて';
 return `<details class="report-explanation mb job-campaign-options" data-report-details="jobsCampaign" ${S().reportDetailsOpen?.jobsCampaign?'open':''}><summary>この表でキャンペーンを絞る <span class="chip">${label}</span></summary><div class="report-details-body">${campaignScopeControls('jobs')}</div></details>`;
}
function multiIdCampaigns(){
 const base=current(),previous=prior();
 if(multiIdsCache?.base!==base||multiIdsCache?.previous!==previous||!multiIdsCache){
  multiIdsCache={base,previous,ids:K.multiJobIdCampaigns([...(base?.rows||[]),...(previous?.rows||[])])};
 }
 return multiIdsCache.ids;
}
const caseHistoryLabel='前月・前々月に応募あり';
function historicalCaseKey(row,rule){
 const state=S(),identity=K.caseIdentity(row,C.resolveKey(row.key,state.links),rule,state.overrides);
 return identity.known?JSON.stringify([row.campaign,C.norm(row.company),identity.id,C.norm(C.categoryJobId(row))]):'';
}
function casesWithRepeatedApplications(rule){
 const month=M.monthOf(current()),last=previousMonth(month),before=previousMonth(last);
 if(rule.mode==='off'||!before)return new Set();
 const condition=JSON.stringify(rule);
 if(caseHistoryCache?.month===month&&caseHistoryCache.condition===condition)return caseHistoryCache.keys;
 const datasets=[monthDataset(last),monthDataset(before)],keys=new Set();
 if(datasets.every(Boolean)){
  const withApplications=dataset=>{
   const matches=new Set(report(dataset.id).joined.map(row=>JSON.stringify([row.entityKey,row.campaign,row.adJobId])));
   const cases=new Set();
   for(const row of dataset.rows){
    const matchedKey=JSON.stringify([C.resolveKey(row.key,S().links),row.campaign,C.norm(C.categoryJobId(row))]);
    if(row.applications>0||matches.has(matchedKey)){
     const id=historicalCaseKey(row,rule);
     if(id)cases.add(id);
    }
   }
   return cases;
  };
  const [recent,earlier]=datasets.map(withApplications);
  for(const key of recent)if(earlier.has(key))keys.add(key);
 }
 caseHistoryCache={month,condition,keys};
 return keys;
}
export function caseModel(records,options,matchingJobs,{rule=K.grouping(S().caseGrouping),ids=multiIdCampaigns()}={}){
 const jobs=matchingJobs??(options?filtered(records,options):dataRows(records).filter(x=>x.current.available));
 const reposts=reportRepostKeys(!!options),paid=latestPaidReview(options,reposts),dataset=current();
 const history=paid?.history??(options?recentJobHistory(M.monthOf(dataset)||(reposts.size?dataset?.monthRange?.endMonth:null),reposts):[]);
 const overrides=S().overrides,repeated=paid?null:casesWithRepeatedApplications(rule);
 const oldJobs=jobs.flatMap(x=>x.e.history.filter(row=>row.datasetId===previousId()).map(row=>({...x,row,campaign:row.campaign})));
 const oldGroups=new Map(K.groupCases(oldJobs,rule,overrides,ids).map(g=>[g.id,g.jobs.map(x=>x.row)]));
 return K.groupCases(jobs,rule,overrides,ids).map(g=>{
  const sourceRows=g.jobs.flatMap(x=>x.e.history.filter(r=>r.datasetId===currentId())),oldRows=oldGroups.get(g.id)||[];
  const {metrics,values}=summarizeRows(sourceRows),previous=summarizeRows(oldRows,{datasetId:previousId()}).values,keys=[...new Set(g.jobs.map(x=>x.e.key))];
  const latestApplication=metrics.available&&history.length?R.latestApplicationStatus(g.jobs.map(job=>job.historyKey),history):undefined;
  const repeatApplications=g.known&&!R.noApplicationLabels[latestApplication]&&repeated?.size>0&&sourceRows.some(row=>repeated.has(historicalCaseKey(row,rule)));
  return {...g,sourceRows,oldRows,keys,metrics,previous,repeatApplications,latestApplication,values:{...values,label:g.label}};
 });
}
function sortedCases(records,options,list,grouping){
 return R.filterAndSort(caseModel(records,options,list,grouping),{},options.sort==='title'?'label':options.sort,options.sortDir);
}
function caseSections(groups){
 return R.groupByCampaign(groups).map(({campaign,rows})=>{
  const sections=new Map();
  for(const row of rows){
   const key=row.jobId===null?null:C.norm(row.jobId);
   if(!sections.has(key))sections.set(key,{jobId:row.jobId,rows:[]});
   sections.get(key).rows.push(row);
  }
  return {campaign,sections:[...sections.values()]};
 });
}
function jobIdSubtotal(campaign,jobId,groups){
 const {metrics,values}=summarizeRows(groups.flatMap(group=>group.sourceRows));
 const previous=summarizeRows(groups.flatMap(group=>group.oldRows),{datasetId:previousId()}).values;
 return {kind:'jobId',label:jobId?'求人ID　'+jobId:'求人ID未確認',jobId,campaign,depth:1,values,previous,previousOnly:!metrics.available};
}
function jobComparisonOptions(options){
 const repost=`<label title="同じキャンペーンで求人名・企業名・勤務地・雇用形態などが一致する求人をまとめます。"><input type="checkbox" data-combine-reposts="1" ${S().combineReposts!==false?'checked':''}>新着更新の同名求人を合算</label>`;
 const compare=previousId()?`<label><input type="checkbox" id="show-diff" ${options.showDiff?'checked':''}>比較期間との差を表示</label><label><input type="checkbox" id="only-current" ${options.onlyCurrent?'checked':''}>集計期間に実績がある求人のみ</label>`:'';
 return repost+compare;
}
function paidRangeSummary(count,values,options){
 const review=latestPaidReview(options);
 if(!review)return '';
 const columns=R.metricColumns.filter(([key])=>['impressions','clicks','applications','spend','allPeople'].includes(key));
 const totals=columns.map(([key,label,kind])=>`<div><dt>${esc(label)}</dt><dd class="number">${format(values[key],kind)}</dd></div>`).join('');
 return `<section class="card paid-range-summary mb" aria-label="最新月の有料求人の集計"><div class="between wrap gap8"><div><h2>有料求人の期間合計</h2><p class="help">${esc(review.condition)}${review.latest?'／絞り込み後 '+n(count)+'求人':''}</p></div>${review.latest?'<button class="small" data-single-report="1">この集計をExcelに出力</button>':''}</div>${review.latest?`<dl class="paid-range-totals">${totals}</dl><div class="report-color-legend" aria-label="有料求人の色分け"><span class="color-key color-key-latest-zero">最新月のみ応募なし</span>${Object.entries(R.noApplicationLabels).map(([key,label])=>`<span class="color-key ${key}">${label}</span>`).join('')}<span class="color-key low-age-share">${R.lowAgeShareLabel}</span></div><p class="help mt">応募なしは配信実績がある月で判定します。Indeed応募と照合済みの全経路応募を確認します。範囲内の割合は選択期間の年齢判明人数を基準にします。</p>`:'<p class="note neutral mt">終了月の広告実績が未登録のため、有料求人を特定できません。終了月を変更するか、月別データから登録してください。</p>'}</section>`;
}
function jobMetricCells(values,options,previous=null,total=false){
 return R.metricColumns.map(([key,,kind])=>{
  const applications=!total&&['applications','allPeople'].includes(key)&&values[key]>0;
  const low=options.latestPaidOnly&&key==='ageShare'&&R.hasLowAgeShare(values);
  const difference=options.showDiff&&previous&&previousId()&&!key.startsWith('age')?H.delta(values[key]??null,previous[key]??null,kind==='percent'?'pct':kind==='yen'?'yen':'num',['cpa','allPeopleCpa','cpc','cpi'].includes(key)):'';
  return `<td class="num${applications?' applications-cell':''}${low?' low-age-share':''}">${metricValue(values,key,kind)}${low?'<span class="job-meta">１／３以下</span>':''}${difference}</td>`;
 }).join('');
}
function jobRow(x,options,child=false,displayedCode=''){
 const title=child?K.titleWithoutCode(x.row.title,K.grouping(S().caseGrouping),displayedCode):x.row.title,values=x.current.available?x.values:{...x.values,...x.previous};
 const trend=R.noApplicationLabels[x.latestApplication]?x.latestApplication:'',quiet=!!trend||!!options.latestPaidOnly&&x.latestApplication!=='applied';
 const appearance=quiet?'paid-quiet '+trend:R.applicationAppearance(values).className;
 const listing=listingStatus(x.row,S());
 const repost=x.repost?'<span class="job-meta" title="この行は更新前後の同名求人を照合しています。求人名から元の原稿を確認できます。">新着更新の履歴を照合</span>':'';
 return `<tr data-job-record="${esc(x.e.key)}" class="${child?'case-job ':''}${appearance}"><td><button class="job-title" data-detail="${esc(x.e.key)}">${esc(title)}</button>${listing?`<span class="chip listing-status" title="CSVの実績終了日 ${esc(listing.date)}">${esc(listing.label)}</span>`:''}${repost}${!x.current.available?'<span class="job-meta period-absence">比較期間のみの実績</span>':''}${quiet?T.noApplicationStatus(x.latestApplication):T.applicationStatus(values)}</td>${jobMetricCells(values,options,x.current.available?x.previous:null)}<td class="posting-column">${T.postingLink(R.postingUrls([x.row])[0])}</td>${R.textColumns.slice(1).map(([key])=>`<td class="metadata-cell">${esc(values[key]||x.row[key]||'未記録')}</td>`).join('')}<td>${H.badge(x.c)}<div class="reason">${esc(x.c.reason)}<br>判断対象：${n(x.evidence.clicks)}クリック／${n(x.evidence.applications)}応募</div></td></tr>`;
}
function jobSearchControls(options){
 const decisions=[['all','すべて'],['good','増額検討'],['review','構成見直し候補'],['watch','追加検証・様子見']];
 const statuses=[['all','すべて'],['active','配分対象'],['closed','配分対象外']];
 const optionsFor=(items,selected)=>items.map(([value,label])=>`<option value="${value}" ${selected===value?'selected':''}>${label}</option>`).join('');
 return `<div class="table-tools desk-job-search">
  <label class="stack">求人を検索<input type="search" id="search" value="${esc(options.query)}" placeholder="求人名・案件コード・勤務地"></label>
  <label class="stack">判断<select id="filter">${optionsFor(decisions,options.filter)}</select></label>
  <label class="stack">募集状態<select id="status-filter">${optionsFor(statuses,options.statusFilter)}</select></label>
  <button class="small ghost" data-action="clear-filters">絞り込みを解除</button>
 </div>`;
}
function groupedJobs(records,options){
 const list=filtered(records,options),sections=caseSections(sortedCases(records,options,list));
 const all=sections.flatMap(campaign=>campaign.sections.flatMap(section=>section.rows)),max=Math.max(1,Math.ceil(all.length/20));
 H.setPage(Math.min(options.page,max-1));
 const page=H.page(),shown=new Set(all.slice(page*20,page*20+20).map(group=>group.id));
 const columns=[['title','案件／求人','text'],...R.metricColumns,['url','求人URL','text'],...R.textColumns.slice(1)],sourceRows=all.flatMap(group=>group.sourceRows),sum=summarizeRows(sourceRows,{includeJobCount:true}).values;
 const bodies=sections.map(({campaign,sections})=>{
  const body=sections.map(({jobId,rows})=>{
   const pageRows=rows.filter(group=>shown.has(group.id));
   if(!pageRows.length)return '';
   let heading='';
   if(jobId!==null){
    const subtotal=jobIdSubtotal(campaign,jobId,rows),values=subtotal.previousOnly?subtotal.previous:subtotal.values;
    heading=`<tr class="case-job-id-heading" data-job-id-heading="${esc(jobId)}"><th scope="row">${esc(subtotal.label)}<span class="job-meta">${subtotal.previousOnly?'比較期間のみ':'求人IDごとの合計'}</span></th>${jobMetricCells(values,options,subtotal.previousOnly?null:subtotal.previous)}<td colspan="${R.textColumns.length+1}"></td></tr>`;
   }
   return heading+pageRows.map(g=>{
    const values=g.metrics.available?g.values:g.previous;
    return `<tr class="case-summary ${R.applicationAppearance(values).className}${g.repeatApplications?' case-repeat':''}" data-case-record="${esc(g.id)}"><td><div class="case-label">${caseToggle(g)}<span><strong>${esc(g.label)}</strong>${T.noApplicationStatus(g.latestApplication)}${g.repeatApplications?`<span class="case-repeat-label">${caseHistoryLabel}</span>`:''}<span class="job-meta">${g.known?'案件合計':'案件未設定・個別集計'}／${n(reportJobCount(g.metrics.available?g.sourceRows:g.oldRows))}求人${!g.metrics.available?'／比較期間のみの実績':''}${g.method==='manual'?'／手動グループ':''}</span></span></div></td>${jobMetricCells(values,options,g.metrics.available?g.previous:null)}<td colspan="${R.textColumns.length+1}"><span class="job-meta">${sourceRows.length<current()?.rows.length?'絞り込み条件に合う求人の合計':'同一案件の求人を合算'}<br>判断と補足は求人ごとに確認</span></td></tr>${caseExpanded(g.id)?R.filterAndSort(g.jobs,{},options.sort,options.sortDir).map(x=>jobRow(x,options,true,g.code)).join(''):''}`;
   }).join('');
  }).join('');
  return body?`<tbody><tr class="case-campaign-heading"><th colspan="${columns.length+1}" scope="rowgroup"><div class="case-campaign-title"><span class="tiny">キャンペーン</span><strong>${esc(campaign)}</strong></div></th></tr>${body}</tbody>`:'';
 }).join('');
 return `${paidRangeSummary(sum.jobCount,sum,options)}<section class="card flush"><div class="card-head between wrap"><div><h2>キャンペーン・案件・求人の実績</h2><p class="help">案件合計の下に求人別の内訳を表示します。複数の求人IDを含む場合は、求人IDごとにまとまります。</p></div>${caseDetailTools()}</div>${jobSearchControls(options)}${filterChips()}<div class="table-options">${jobComparisonOptions(options)}<span>案件合計と求人内訳は同じ実績のため、重ねて加算しません。</span>${T.applicationLegend(true,true,all.some(group=>group.repeatApplications))}</div><div class="table-wrap review-scroll"><table class="job-table extended-table case-table"><thead><tr>${columns.map(c=>columnHeader(c,options)).join('')}<th>判断と補足</th></tr></thead>${bodies||`<tbody><tr><td colspan="${columns.length+1}" class="empty">条件に一致する求人がありません。</td></tr></tbody>`}<tfoot><tr><td>絞り込み後の全体<br>${all.length}案件グループ／${n(sum.jobCount)}求人</td>${jobMetricCells(sum,options,null,true)}<td colspan="${R.textColumns.length+1}">求人実績から１回だけ集計</td></tr></tfoot></table></div><div class="pagination"><span>${all.length?page*20+1:0}〜${Math.min((page+1)*20,all.length)}案件グループ／${all.length}件</span><div class="flex gap8"><button class="small" data-action="prev" ${!page?'disabled':''}>前へ</button><span>${page+1}／${max}</span><button class="small" data-action="next" ${page+1>=max?'disabled':''}>次へ</button></div></div></section><p class="help mt">案件単位でページを分け、同じ案件の求人を同一ページに表示します。並べ替えは同じグループ内の案件と、その求人内訳に適用します。CSVは求人単位で出力し、案件グループ列で区分します。</p>${reportDetails('jobs',routeMetricNote()+caseGroupingControls()+H.rulesPanel()+ageReferenceControls(sum))}`;
}
export function jobs(records,options){
 if(caseEnabled())return groupedJobs(records,options);
 const list=filtered(records,options),max=Math.max(1,Math.ceil(list.length/25));H.setPage(Math.min(options.page,max-1));const page=H.page(),columns=[R.textColumns[0],...R.metricColumns,['url','求人URL','text'],...R.textColumns.slice(1)];
 const sourceRows=list.flatMap(x=>x.e.history.filter(row=>row.datasetId===currentId())),sumValues=summarizeRows(sourceRows,{includeJobCount:true}).values;
 const unavailable=Object.keys(S().jobFilters||{}).some(k=>k.startsWith('age'))&&dataRows(records,options).every(x=>x.values.ageShare===null);
 return `${paidRangeSummary(sumValues.jobCount,sumValues,options)}<section class="card flush">${jobSearchControls(options)}${filterChips()}<div class="table-options">${jobComparisonOptions(options)}<span>表示単価＝費用÷表示回数（１表示あたり）／—＝未算出</span>${T.applicationLegend(caseEnabled(),true)}</div><div class="table-wrap review-scroll" tabindex="0" aria-label="求人別の数値と列フィルター"><table class="job-table extended-table"><thead><tr>${columns.map(c=>columnHeader(c,options)).join('')}<th>判断と補足</th></tr></thead><tbody>${list.slice(page*25,page*25+25).map(x=>jobRow(x,options)).join('')||`<tr><td colspan="${columns.length+1}" class="empty">${unavailable?'設定範囲の数値が未算出のため、この条件では抽出できません。':'条件に一致する求人がありません。'}</td></tr>`}</tbody><tfoot><tr><td>絞り込み後の集計<br>${n(sumValues.jobCount)}求人</td>${jobMetricCells(sumValues,options,null,true)}<td colspan="${R.textColumns.length+1}">合計から率・単価を再計算</td></tr></tfoot></table></div><div class="pagination"><span>${list.length?page*25+1:0}〜${Math.min((page+1)*25,list.length)}件／${list.length}件</span><div class="flex gap8"><button class="small" data-action="prev" ${!page?'disabled':''}>前へ</button><span>${page+1}／${max}</span><button class="small" data-action="next" ${page+1>=max?'disabled':''}>次へ</button></div></div></section><p class="help mt">設定範囲内の応募者数・単価・割合を表示します。年齢不明人数と割合の分母は表内、重複の詳細は案件を開いて確認できます。</p>${reportDetails('jobs',routeMetricNote()+caseGroupingControls()+H.rulesPanel()+ageReferenceControls(sumValues))}`;
}
function validateCampaignSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!T.columns.some(c=>c[0]===value.sort)||![1,-1].includes(value.direction))throw Error('キャンペーン別の並べ替えを確認してください。');
 if(value.keyword!==undefined)validateCampaignKeyword(value.keyword);
 T.validateFilters(value.filters||{},T.columns);return value;
}
function validateCampaignKeyword(value){if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.query!=='string'||value.query.length>500||!['all','any'].includes(value.match))throw Error('キャンペーン名の検索条件を確認してください。');return value;}
function campaignSettings(){return validateCampaignSettings({sort:'spend',direction:-1,filters:{},keyword:{query:'',match:'all'},...S().campaignReportSettings});}
export function matchesCampaignKeyword(name,keyword){
 validateCampaignKeyword(keyword);const terms=C.clean(keyword.query).split(/\s+/u).filter(Boolean).map(C.norm),value=C.norm(name);
 return !terms.length||(keyword.match==='any'?terms.some(term=>value.includes(term)):terms.every(term=>value.includes(term)));
}
export function setCampaignKeyword(keyword){
 validateCampaignKeyword(keyword);const settings=campaignSettings(),next={query:C.clean(keyword.query),match:keyword.match};
 validateCampaignKeyword(next);
 if(JSON.stringify(settings.keyword)!==JSON.stringify(next))resetLocalCampaigns();
 S().campaignReportSettings={...settings,keyword:next};invalidate();H.setPage?.(0);
}
function campaignKeywordForm(){
 const keyword=campaignSettings().keyword,active=!!C.clean(keyword.query);
 return `<form id="campaign-keyword-form" class="campaign-keyword-form mt" data-scope="${esc(H.scope?.()||'')}"><label class="stack">キャンペーン名を言葉で絞る<input type="search" name="campaignQuery" maxlength="500" value="${esc(keyword.query)}" placeholder="例：東京　事務" aria-describedby="campaign-keyword-help"></label><label class="stack">複数の言葉の扱い<select name="campaignMatch"><option value="all" ${keyword.match==='all'?'selected':''}>すべて含む</option><option value="any" ${keyword.match==='any'?'selected':''}>いずれかを含む</option></select></label><button class="primary small" type="submit">言葉で絞り込む</button>${active?'<button class="small ghost" type="button" data-campaign-keyword-clear="1">言葉の条件を解除</button>':''}<p class="help" id="campaign-keyword-help">空白で区切って複数語を指定できます。入力後にEnterか「言葉で絞り込む」を押してください。キャンペーン選択・列条件と組み合わせて絞ります。</p>${active?`<div class="keyword-applied"><span class="chip">適用中：${esc(keyword.query)}／${keyword.match==='all'?'すべて含む':'いずれかを含む'}</span></div>`:''}</form>`;
}
function reportDetails(kind,content){return `<details class="report-explanation mb" data-report-details="${kind}" ${S().reportDetailsOpen?.[kind]?'open':''}><summary>案件のまとめ方・応募者データ・年齢範囲${kind==='jobs'?'・判断基準':''}を確認</summary><div class="report-details-body">${content}</div></details>`;}
const campaignComparisonColumns=[...R.metricColumns,['drafts','求人数','number']];
function validateCampaignComparison(value){
 const name=v=>typeof v==='string'&&v.length<=1000;
 if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.open!=='boolean'||!name(value.baseline)||!Array.isArray(value.targets)||value.targets.length<1||value.targets.length>3||!value.targets.every(name))throw Error('同月のキャンペーン比較の設定を確認してください。');
 const selected=value.targets.filter(Boolean);if(new Set(selected).size!==selected.length||selected.includes(value.baseline))throw Error('基準と比較対象は、それぞれ異なるキャンペーンを選んでください。');
 return value;
}
function campaignComparisonSettings(){return validateCampaignComparison({open:false,baseline:'',targets:[''],...S().campaignComparison});}
export function setCampaignComparison(patch){
 const next={...campaignComparisonSettings(),...patch};
 if(Object.hasOwn(patch,'baseline'))next.targets=next.targets.map(name=>name===next.baseline?'':name);
 validateCampaignComparison(next);S().campaignComparison={...next,targets:[...next.targets]};return S().campaignComparison;
}
export function campaignComparisonModel(){
 const settings=campaignComparisonSettings(),rows=campaignModel().rows.filter(row=>selectableCampaign(row.campaign)),index=new Map(rows.map(row=>[row.campaign,row]));
 const entry=name=>{const row=index.get(name);return {campaign:name,available:!!row,values:row?{...row.values,drafts:row.values.jobCount}:Object.fromEntries(campaignComparisonColumns.map(([key])=>[key,null]))};};
 const baseline=settings.baseline&&selectableCampaign(settings.baseline)?entry(settings.baseline):null,targets=settings.targets.filter(name=>name&&selectableCampaign(name)).map(name=>{
  const row=entry(name),differences=Object.fromEntries(campaignComparisonColumns.map(([key])=>[key,Number.isFinite(row.values[key])&&baseline?.available&&Number.isFinite(baseline.values[key])?row.values[key]-baseline.values[key]:null]));return {...row,differences};
 });
 return {settings,rows,baseline,targets,ready:!!baseline?.available&&targets.some(row=>row.available),dataset:current()};
}
function campaignDifference(value,kind){
 if(!Number.isFinite(value))return '';
 const magnitude=Math.abs(value),formatted=kind==='percent'?(magnitude*100).toFixed(2)+'ポイント':kind==='yen'?'¥'+magnitude.toLocaleString('ja-JP',{maximumFractionDigits:2}):n(magnitude);
 return `<div class="comparison-difference">差：${value>0?'＋':value<0?'−':''}${formatted}</div>`;
}
export function exportCampaignComparisonRows(){
 const model=campaignComparisonModel(),{baseline,targets,dataset}=model;if(!model.ready)throw Error('基準と比較対象のキャンペーンを選んでください。');
 return [['#対象期間',dataset.start,dataset.end],...coverageNotes(dataset).map(note=>['#集計状況',note]),['#共通の対象',sharedCampaignLabel()],['#差の基準',baseline.campaign],['#差の定義','各キャンペーン−基準。率の値は％、差はポイント。空欄は未算出・対象外。'],['指標',baseline.campaign,...targets.flatMap(row=>[row.campaign,`${row.campaign}−${baseline.campaign}`])],...campaignComparisonColumns.map(([key,label,kind])=>{
  const value=v=>v===null||v===undefined?null:kind==='percent'?v*100:v;
  return [label+(kind==='percent'?'（％／差はポイント）':''),value(baseline.values[key]),...targets.flatMap(row=>[value(row.values[key]),value(row.differences[key])])];
 })];
}
function campaignComparisonPanel(){
 const model=campaignComparisonModel(),{settings,rows,baseline,targets,dataset}=model;
 const options=(value,disabled=[])=>`${!rows.some(row=>row.campaign===value)&&value&&selectableCampaign(value)?`<option value="${esc(value)}" selected>${esc(value)}（今回の対象外）</option>`:''}<option value="">キャンペーンを選択</option>${rows.map(row=>`<option value="${esc(row.campaign)}" ${row.campaign===value?'selected':''} ${disabled.includes(row.campaign)?'disabled':''}>${esc(row.campaign)}</option>`).join('')}`;
 const missing=[baseline,...targets].filter(row=>row&&!row.available).map(row=>row.campaign),columns=baseline?[baseline,...targets]:[];
 return `<section class="card flush mb campaign-comparison" data-campaign-comparison-scope="${esc(H.scope?.()||'')}"><div class="card-head between wrap"><div><h2>${dataset.monthRange?'期間内':'同じ月'}のキャンペーン比較</h2><p class="help">基準のキャンペーンと、比較対象を最大３件まで横に並べます。</p></div><button class="small" data-campaign-compare-action="toggle" aria-expanded="${settings.open}" aria-controls="campaign-comparison-body">${settings.open?'比較欄を閉じる':dataset.monthRange?'この期間のキャンペーンを比較する':'同月のキャンペーンを比較する'}</button></div>${settings.open?`<div id="campaign-comparison-body"><div class="campaign-comparison-controls"><p class="help comparison-period">対象：${esc(dataset.start.replaceAll('-','/'))}〜${esc(dataset.end.replaceAll('-','/'))}。上で選んだ期間の数値を使います。</p><div class="campaign-comparison-pickers"><label class="stack">差の基準<select data-campaign-compare-baseline="1">${options(settings.baseline)}</select></label>${settings.targets.map((name,i)=>`<div class="comparison-target"><label class="stack">比較対象${i+1}<select data-campaign-compare-target="${i}">${options(name,[settings.baseline,...settings.targets.filter((_,j)=>j!==i)])}</select></label>${settings.targets.length>1?`<button class="small ghost" data-campaign-compare-action="remove" data-index="${i}" aria-label="比較対象${i+1}を外す">×</button>`:''}</div>`).join('')}</div><div class="flex wrap gap8 mt">${settings.targets.length<3?'<button class="small" data-campaign-compare-action="add">＋比較対象を追加</button>':''}<button class="small ghost" data-campaign-compare-action="reset">比較の選択を解除</button><button class="small" data-campaign-compare-action="export" ${model.ready?'':'disabled'}>比較CSVを保存</button></div>${missing.length?`<p class="note warn mt">${dataset.monthRange?'選んだ期間':'今回の月'}・共通の絞り込みに含まれないキャンペーン：${missing.map(esc).join('、')}。対象を選び直してください。</p>`:''}<p class="help mt">差＝各キャンペーン−基準。率はポイント差です。共通のキャンペーン選択・列条件を反映します。</p></div>${baseline?.available&&targets.length?`<div class="table-wrap review-scroll campaign-comparison-scroll" tabindex="0" aria-label="${dataset.monthRange?'選択期間':'同じ月'}のキャンペーン比較表"><table class="campaign-comparison-table" style="min-width:${200+columns.length*210}px"><thead><tr><th scope="col">指標</th>${columns.map((row,i)=>`<th scope="col" class="num"><span class="badge ${i?'':'good'}">${i?'比較対象'+i:'差の基準'}</span><strong>${esc(row.campaign)}</strong>${row.available?'':'<span class="help">今回の対象外</span>'}</th>`).join('')}</tr></thead><tbody>${campaignComparisonColumns.map(([key,label,kind])=>`<tr data-campaign-compare-metric="${key}"><th scope="row">${esc(label)}</th>${columns.map((row,i)=>`<td class="num">${metricValue(row.values,key,kind)}${i?campaignDifference(row.differences[key],kind):''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<div class="empty">差の基準と比較対象を選ぶと、同じ期間の数値を並べて表示します。</div>'}</div>`:''}</section>`;
}
export function campaignModel(){
 const ds=current(),settings=campaignSettings(),state=S();if(!ds)return {rows:[],allRows:[],settings};
 const previous=prior(),signature=JSON.stringify([settings,state.sharedCampaigns??null,state.combineReposts!==false]);
 if(campaignCache&&campaignCache.state===state&&campaignCache.dataset===ds&&campaignCache.previous===previous&&campaignCache.signature===signature)return campaignCache.model;
 const index=indexPeriod(ds.id),oldIndex=previous?indexPeriod(previous.id):null;
 const allRows=[...index.byCampaign].filter(([name])=>hasCampaignName(name)).map(([name,rows])=>{const result=summarizeRows(rows,{datasetId:ds.id,includeJobCount:true}),oldRows=oldIndex?.byCampaign.get(name)||[],old=previous?summarizeRows(oldRows,{datasetId:previous.id}).values:{};
  return {campaign:name,rows,metrics:result.metrics,values:{...result.values,label:name},previous:old};
 });
 const filtered=R.filterAndSort(allRows,settings.filters,settings.sort,settings.direction).filter(row=>matchesCampaignKeyword(row.campaign,settings.keyword)),selection=state.sharedCampaigns??null,model={allRows,rows:selection===null?filtered:filtered.filter(row=>selection.includes(row.campaign)),settings};
 campaignCache={state,dataset:ds,previous,signature,model};return model;
}
export function campaignReportSnapshot(){
 const model=campaignModel(),state=S(),names=new Set(model.rows.map(row=>row.campaign)),old=prior(),settings=model.settings,range=!!current()?.monthRange,book=range?{}:BM.budgetBookForPeriod(state,current());
 return {mode:'campaigns',screen:'キャンペーン別の実績',label:'キャンペーン別',campaigns:sharedCampaignNames(),rows:model.rows.flatMap(row=>row.rows),jobCount:model.rows.reduce((count,row)=>count+row.values.jobCount,0),oldRows:(old?.rows||[]).filter(row=>names.has(row.campaign)),compare:!!old,
  lines:model.rows.map(row=>{const budget=book[campaignKey(row.campaign)];return {kind:'campaign',campaign:row.campaign,label:row.campaign,depth:0,values:{...row.values,savedBudget:budget?.budget??null,usedBudget:budget?.used??null,remainingBudget:budget?budgetRemaining(budget):null,budgetKind:budget?budgetKinds[budget.kind]:'未設定',budgetAsOf:budget?.asOf||''},previous:row.previous};}),
  extraColumns:[['jobCount','求人数','number'],...(range?[]:[['savedBudget','設定予算','yen'],['usedBudget','利用済み予算','yen'],['remainingBudget','予算残','yen'],['budgetKind','予算の種類','text'],['budgetAsOf','予算の確認日','text']])],
  conditions:['並び順：'+(settings.sort==='label'?'キャンペーン':R.metricColumns.find(([key])=>key===settings.sort)?.[1]||settings.sort)+'／'+(settings.direction<0?'降順':'昇順'),settings.keyword.query?'検索：'+settings.keyword.query+'／'+(settings.keyword.match==='all'?'すべて含む':'いずれかを含む'):'検索なし',...T.describeFilters(settings.filters,[['label','キャンペーン','text'],...R.metricColumns])].filter(Boolean)};
}
function campaignTotalRow(model,ds){
 const values=summarizeRows(model.rows.flatMap(row=>row.rows),{datasetId:ds.id}).values,jobCount=model.rows.reduce((count,row)=>count+row.values.jobCount,0);
 return `<tfoot><tr data-campaign-total="1"><td>対象全体の合計<br><span class="job-meta">${n(model.rows.length)}キャンペーン・全ページ分。Excelの合計行と同じ集計です</span></td>${R.metricColumns.map(([key,,kind])=>`<td class="num">${metricValue(values,key,kind)}</td>`).join('')}<td class="num">${n(jobCount)}</td>${ds.monthRange?'':'<td colspan="3">—</td>'}</tr></tfoot>`;
}
export function campaigns(){
 const ds=current();if(!ds)return '';const model=campaignModel(),settings=model.settings,previous=prior(),signature=JSON.stringify([H.scope?.(),ds.id,previousId(),settings,S().sharedCampaigns]);
 if(signature!==campaignSignature){campaignSignature=signature;campaignPage=0;}
 const max=Math.max(1,Math.ceil(model.rows.length/25));campaignPage=Math.max(0,Math.min(campaignPage,max-1));
 return `${campaignScopeControls('shared')}${campaignComparisonPanel()}<section class="card flush"><div class="card-head between wrap"><div><h2>キャンペーン別の数値</h2><p class="help">キャンペーン名から求人内訳へ進めます。列名で並べ替え、⌄で絞り込めます。</p></div>${T.applicationLegend(caseEnabled())}</div><div class="report-table-tools">${T.sortControls('campaign',settings)}<button class="small ghost" data-report-kind="campaign" data-report-clear="1">絞り込みを解除</button><span class="help">${model.rows.length}／${model.allRows.length}キャンペーン</span></div>${T.chips('campaign',settings.filters)}${!model.rows.length?'<div class="report-no-results"><strong>条件に一致するキャンペーンがありません。</strong><p class="help">言葉・キャンペーン選択・列条件を確認するか、条件を解除してください。</p><button class="small" data-campaign-scope-all="shared">キャンペーン条件をすべて解除</button></div>':''}<div class="table-wrap review-scroll campaign-table-scroll" tabindex="0" aria-label="キャンペーン別の数値と列フィルター"><table class="extended-table campaign-table"><thead><tr>${T.header('campaign',['label','キャンペーン','text'],settings)}${R.metricColumns.map(column=>T.header('campaign',column,settings)).join('')}<th class="num" title="新着更新の同名求人を合算する設定を反映します">求人数</th>${ds.monthRange?'':BudgetUI.reportHeaders()}</tr></thead><tbody>${model.rows.slice(campaignPage*25,(campaignPage+1)*25).map(row=>{
 const {campaign:name,values,previous:b}=row;
 return `<tr data-campaign-record="${esc(name)}" class="${R.applicationAppearance(values).className}"><td>${selectableCampaign(name)?`<button class="job-title" data-campaign-jobs="${esc(name)}">${esc(name)}</button>`:`<strong>${esc(name)}</strong>`}</td>${R.metricColumns.map(([key,,kind])=>`<td class="num ${['applications','allPeople'].includes(key)&&values[key]>0?'applications-cell':''}">${metricValue(values,key,kind)}${previous&&!key.startsWith('age')?H.delta(values[key]??null,b[key]??null,kind==='percent'?'pct':kind==='yen'?'yen':'num',['cpa','allPeopleCpa','cpc','cpi'].includes(key)):''}</td>`).join('')}<td class="num">${n(values.jobCount)}</td>${ds.monthRange?'':selectableCampaign(name)?BudgetUI.reportCells(name):'<td colspan="3">—</td>'}</tr>`;
 }).join('')||`<tr><td colspan="${R.metricColumns.length+(ds.monthRange?2:5)}" class="empty">条件に一致するキャンペーンがありません。</td></tr>`}</tbody>${model.rows.length?campaignTotalRow(model,ds):''}</table></div><div class="pagination"><span>${model.rows.length?campaignPage*25+1:0}〜${Math.min((campaignPage+1)*25,model.rows.length)}／${model.rows.length}件</span><div class="flex gap8"><button class="small" data-campaign-page="-1" ${campaignPage===0?'disabled':''}>前へ</button><span>${campaignPage+1}／${max}</span><button class="small" data-campaign-page="1" ${campaignPage+1>=max?'disabled':''}>次へ</button></div></div></section><details class="report-explanation mb"><summary>集計範囲・応募者データ・年齢範囲を確認</summary>${routeMetricNote()}${ageReferenceControls()}<p class="help mt">元CSVのキャンペーン全体を集計し、募集終了・応募ゼロの求人の費用も含めます。${ds.monthRange?'予算の登録値は月を選ぶと確認できます。':'予算は各行に記載した確認日時点の保存値です。'}</p></details>`;
}
function saveCampaignSettings(settings){validateCampaignSettings(settings);if(JSON.stringify(campaignSettings().filters)!==JSON.stringify(settings.filters))resetLocalCampaigns();S().campaignReportSettings=settings;campaignPage=0;H.save();T.renderKeepingScroll(H,'.campaign-table-scroll');}
function ageSummary(a){if(!a.available)return '<p class="help">応募者CSVを追加すると、年代別人数を確認できます。</p>';return `<div class="age-summary">${Object.entries(a.ages).map(([label,count])=>`<div><span>${label}</span><strong>${count}人</strong><span>${a.people?pct(count/a.people):'—'}</span></div>`).join('')}</div>`;}
function ageDistributionTables(distribution){
 if(!distribution)return '<section class="card mt"><h3>応募者の年代・年齢別内訳</h3><p class="help mt">対象期間の応募者CSVを登録すると、照合できた応募者の内訳を表示します。</p></section>';
 const {total,known,unknown,decades,ages}=distribution;
 const table=(label,rows)=>`<div class="table-wrap age-count-scroll"><table class="age-count-table" aria-label="${label}"><thead><tr><th scope="col">${label}</th><th scope="col" class="num">人数</th><th scope="col" class="num">全体に占める割合</th></tr></thead><tbody>${rows.slice(0,-1).map(row=>`<tr><th scope="row">${row.label}</th><td class="num">${n(row.count)}人</td><td class="num">${pct(row.share)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">合計</th><td class="num">${n(total)}人</td><td class="num">${pct(total?1:null)}</td></tr></tfoot></table></div>`;
 return `<section class="card mt" aria-label="応募者の年代・年齢別内訳"><h3>応募者の年代・年齢別内訳</h3><div class="age-count-overview"><span>全経路の応募者 <strong>${n(total)}人</strong></span><span>年齢判明 <strong>${n(known)}人</strong></span><span>年齢不明 <strong>${n(unknown)}人</strong></span></div><p class="help mb">照合できた応募者を、期間内の最初の応募先に１人ずつ計上します。割合の分母は年齢不明を含む全応募者です。</p><div class="age-count-tables">${table('年代別',decades)}${table('年齢別',ages)}</div></section>`;
}
function applicantTable(a,paginate=false){const max=Math.max(1,Math.ceil(a.records.length/50));if(paginate)applicantPage=Math.max(0,Math.min(applicantPage,max-1));const offset=paginate?applicantPage*50:0,shown=paginate?a.records.slice(offset,offset+50):a.records;return `<div class="table-wrap mt"><table class="applicant-table"><thead><tr><th>応募記録</th><th>応募経路</th><th>応募受付日時</th><th class="num">年齢</th><th>選考状況</th><th>集計の扱い</th><th>照合根拠</th></tr></thead><tbody>${shown.map((r,i)=>`<tr><td>応募記録${offset+i+1}<div class="job-meta">${esc(r.ref)}</div></td><td>${esc(r.route||'経路未記録')}</td><td>${esc(r.received)}</td><td class="num">${r.age===null?'未記録':n(r.age)+'歳'}<div class="job-meta">${esc(r.ageSource)}</div></td><td>${esc(r.status)}<div class="job-meta">CSVの有効判定：${r.qualification==='valid'?'有効':r.qualification==='invalid'?'無効':'未確認'}</div></td><td>${r.duplicate?'<span class="badge">重複・人数へ再計上しない</span>':'１人として計上'}${!r.tokens.length?'<div class="job-meta">本人照合の情報が不足</div>':''}</td><td>${esc(r.matchMethod)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">対象期間に照合できた応募記録がありません。</td></tr>'}</tbody></table></div>${paginate?`<div class="pagination"><span>応募記録${a.records.length?offset+1:0}〜${Math.min(offset+50,a.records.length)}／${a.records.length}件</span><div class="flex gap8"><button class="small" data-applicant-page="${applicantPage-1}" ${!applicantPage?'disabled':''}>前の50件</button><button class="small" data-applicant-page="${applicantPage+1}" ${applicantPage+1>=max?'disabled':''}>次の50件</button></div></div>`:''}`;}
export function applicantDetail(e){const ds=current(),datasetId=ds?.monthRange||e.periods?.has(currentId())?currentId():previousId(),rows=periodRows([e.key],undefined,datasetId),m=rows.length?{...C.totals(rows),available:true}:C.displayPeriodMetrics({history:[]},datasetId),a=aStats([e.key],m,undefined,datasetId),values=reportValues(m,a);return `<section class="applicant-section mt"><div class="between wrap"><div><h3>この求人に対応する応募者</h3><p class="help">${esc(periodDataset(datasetId)?.start||'')}〜${esc(periodDataset(datasetId)?.end||'')}の求人URL・応募受付日で全経路を照合</p></div><button class="small" data-action="manage-imports">CSVの設定へ</button></div><div class="flex wrap mt"><span class="chip">${esc(values.ageRangeLabel)}</span><span class="chip">設定範囲内応募者数${n(values.ageCount)}人</span><span class="chip">設定範囲内応募者単価${yen(values.ageCPA)}</span><span class="chip">設定範囲内応募者割合${pct(values.ageShare)}</span></div><details class="mt"><summary>照合・重複の内訳</summary><div class="flex wrap mt"><span class="chip">照合${n(a.matched)}件</span><span class="chip">重複除外後${n(a.people)}人</span><span class="chip">重複除外単価${yen(a.uniqueCPA)}</span></div></details>${ageSummary(a)}${applicantTable(a)}<p class="help mt">設定範囲の集計は、重複を除いた人数に基づきます。単価＝この求人の費用÷範囲内人数。割合＝範囲内人数÷年齢判明人数。年齢不明は別計上し、配分計算には使用しません。</p></section><section class="mt"><label class="stack">同じ案件のまとまり（任意）<input data-case-label="${esc(e.key)}" value="${esc(S().overrides[e.key]?.caseLabel||'')}" maxlength="120" placeholder="同じ案件の別原稿に、共通の名前を入力"></label><p class="help">同じ案件の別原稿へ共通の名前を入力します。「案件のまとめ方」で手動またはコード集計を選ぶと、数値表もこの名前でまとめます。入力した名前は自動コードより優先します。</p></section>`;}
function unmatchedRows(report){
 const max=Math.max(1,Math.ceil(report.unmatched.length/20));unmatchedPage=Math.max(0,Math.min(unmatchedPage,max-1));const offset=unmatchedPage*20;
 return report.unmatched.slice(offset,offset+20).map(row=>`<div class="file-row between wrap"><div class="small-text">${esc(row.received)}／${esc(row.title)}<div class="job-meta">${esc(row.campaignCode)}</div></div><button class="small" data-map-applicant="${esc(row.id)}">対応する求人を選ぶ</button></div>`).join('')+`<div class="pagination"><span>要照合${offset+1}〜${Math.min(offset+20,report.unmatched.length)}／${report.unmatched.length}件</span><div class="flex gap8"><button class="small" data-unmatched-page="${unmatchedPage-1}" ${!unmatchedPage?'disabled':''}>前の20件</button><button class="small" data-unmatched-page="${unmatchedPage+1}" ${unmatchedPage+1>=max?'disabled':''}>次の20件</button></div></div>`;
}
export function applicantJobChoices(records,query='',limit=100){const q=C.norm(query),matches=records.filter(e=>!q||C.norm(e.latest.ref+' '+e.latest.title+' '+e.latest.campaign).includes(q));return {total:matches.length,shown:matches.slice(0,limit)};}
function chooseApplicantJob(id,query=''){
 const row=report().unmatched.find(r=>r.id===id);if(!row)throw Error('要照合の応募記録が見つかりません。');const choices=applicantJobChoices(H.entities(),query);applicantPicker={id,scope:H.scope?.()||''};
 H.modal(`${H.modalHead('応募記録に対応する求人を選ぶ')}<form class="manual-applicant body" data-applicant-id="${esc(id)}" data-picker-scope="${esc(applicantPicker.scope)}"><p class="help">${esc(row.received)}／${esc(row.title)}</p><label class="stack mt">求人名・参照番号で検索<input data-applicant-job-search="${esc(id)}" value="${esc(query)}" type="search" placeholder="求人名・参照番号を入力"></label><p class="help mt">候補${choices.total}件／先頭${choices.shown.length}件を表示。検索すると対象を絞り込めます。</p><label class="stack mt">対応する求人<select name="jobKey" required><option value="">確認して選択</option>${choices.shown.map(e=>`<option value="${esc(e.key)}">${esc(e.latest.ref+'：'+e.latest.title)}</option>`).join('')}</select></label><button class="primary mt" type="submit">対応を確認して保存</button></form>`);
}
function applicantCampaignTable(rows){
 const groups=R.groupByCampaign(rows.filter(row=>hasCampaignName(row.campaign)));
 if(!groups.length)return '';
 const keys=['applications','allPeople','allPeopleCvr','allPeopleCpa','ageCount','ageCPA','ageShare'];
 const columns=R.metricColumns.filter(([key])=>keys.includes(key));
 return `<section class="card mt mb"><h2>キャンペーン別の応募者分析</h2><p class="help">全経路の照合分を使い、範囲内の人数は各キャンペーンの年齢設定で集計します。</p><div class="table-wrap review-scroll mt" tabindex="0" aria-label="キャンペーン別の応募者分析"><table class="applicant-campaign-table"><thead><tr><th scope="col">キャンペーン</th>${columns.map(([,label])=>`<th scope="col" class="num">${metricLabel(label)}</th>`).join('')}</tr></thead><tbody>${groups.map(({campaign,rows})=>{
  const {values}=summarizeRows(rows);
  return `<tr><th scope="row">${esc(campaign)}</th>${columns.map(([key,,kind])=>`<td class="num">${metricValue(values,key,kind)}</td>`).join('')}</tr>`;
 }).join('')}</tbody></table></div></section>`;
}
export function applicantsPage(){const period=(H.scope?.()||'')+'|'+currentId();if(applicantPeriod!==period){applicantPeriod=period;applicantPage=0;unmatchedPage=0;}const fullReport=report(),r={...fullReport,joined:limitCampaignRows(fullReport.joined)},m=C.totals(limitCampaignRows(current()?.rows||[])),a=aStats(undefined,m),values=reportValues(m,a);const statuses={};for(const x of r.joined.filter(x=>!x.duplicate))statuses[x.status]=(statuses[x.status]||0)+1;return `<div class="between wrap mb"><div><h2>広告数値に対応する応募者を照合</h2><p class="help">求人URLと応募受付日で全経路を照合します。期間の前後１日も、対応する求人と期間が確定できれば含めます。</p></div><button class="primary" data-action="manage-imports">CSVの設定へ</button></div>${ageReferenceControls(values)}<div class="kpis"><div class="card kpi"><div class="label">Indeed実績CSVの応募数</div><div class="value">${n(m.applications)}件</div></div><div class="card kpi"><div class="label">設定範囲内応募者数</div><div class="value">${n(values.ageCount)}人</div><div class="foot">重複を除いた範囲内人数</div></div><div class="card kpi"><div class="label">設定範囲内応募者単価</div><div class="value">${yen(values.ageCPA)}</div><div class="foot">対象費用÷範囲内人数</div></div><div class="card kpi"><div class="label">設定範囲内応募者割合</div><div class="value">${pct(values.ageShare)}</div><div class="foot">範囲内人数÷年齢判明人数</div></div></div><details class="card mb"><summary>照合・重複の内訳</summary><div class="flex wrap mt"><span class="chip">照合${n(a.matched)}件</span><span class="chip">重複${n(a.duplicates)}件</span><span class="chip">重複を除いた人数${n(a.people)}人</span><span class="chip">重複除外後の単価${yen(a.uniqueCPA)}</span></div></details><div class="note neutral mb">設定範囲内の人数・単価・割合は、保存した年齢範囲から集計しています。選考状況と年代構成はそれぞれ別に確認できます。</div><section class="card mb"><h2>選考状況と年代構成</h2><p class="help">基準期間内の最初の応募先に計上した人数。選考状況はCSVの出力時点の記録です。</p><div class="flex wrap mt">${Object.entries(statuses).map(([label,count])=>`<span class="chip">${esc(label)}：${count}人</span>`).join('')||'<span class="help">応募者CSVを追加してください。</span>'}</div></section>${ageDistributionTables(A.ageDistribution(a.records,a.available))}${applicantCampaignTable(limitCampaignRows(current()?.rows||[]))}<section class="card mt mb"><h2>取り込みと照合の範囲</h2><p class="help mt">共通対象は照合済みの数値と応募記録に反映しています。元ファイル・対象が未確定の要照合記録は、アカウント全体を確認します。</p><div class="flex wrap mt"><span class="chip">応募者記録${r.total}件</span>${Object.entries(r.joined.reduce((out,row)=>{const key=row.route||'経路未記録';out[key]=(out[key]||0)+1;return out;},{})).map(([route,count])=>`<span class="chip">${esc(route)}：${count}件</span>`).join('')}${r.joined.some(row=>row.dateOffset)?`<span class="chip">受付日１日差を含む${n(r.joined.filter(row=>row.dateOffset).length)}件</span>`:''}<span class="chip">他求人・対象期間外${r.outside.length}件</span><span class="chip">対象内の要照合${r.unmatched.length}件</span></div><p class="help mt">氏名はこのブラウザー内で保存し、応募者確認メモの出力に使用します。連絡先は照合用の値に変換します。追加ファイルを重ねた場合、同じ応募記録は１件にまとめます。</p>${r.sourceFiles.map(f=>`<div class="file-row between"><div><strong class="small-text">${esc(f.name)}</strong><div class="job-meta">${f.rows.length}件／${esc(f.encoding)}／${esc(when(f.importedAt))}</div></div><button class="small" data-action="manage-imports">設定から整理</button></div>`).join('')}</section>${r.unmatched.length?`<section class="card mb"><h2>求人との対応を確認する</h2><p class="help">キャンペーンコードが対象内でも、求人URLが一致しない記録は自動で割り振りません。</p>${unmatchedRows(r)}</section>`:''}<section class="card"><h2>対象の応募記録</h2>${applicantTable(a,true)}</section><p class="help mt">応募の件数と人数を区別します。氏名と連絡先で同一と確認できる応募をまとめ、基準期間内の初回応募先に計上します。年齢は照合・重複判定・配分計算に使いません。</p>`;}


export function budgetSetup(){return BudgetUI.setup();}
export function setupImports(){
 const state=S(),adFiles=state.datasets.flatMap(M.parts).length,applicantFiles=(state.applicantFiles||[]).length,ready=D().length>0;
 return `<section class="desk-import card" id="csv-setup" aria-labelledby="desk-import-title">
  <div class="desk-import-heading">
   <div><h2 id="desk-import-title">${adFiles?'実績データを追加・更新':'まず、広告実績を追加'}</h2><p class="help">${adFiles?'対象月を確認してから保存できます。':'広告実績CSVを入れると、キャンペーン別・求人別の数値を確認できます。'}</p></div>
   <div class="desk-import-destination"><span class="desk-field-label">保存先</span><strong>${esc(H.place())}</strong></div>
  </div>
  <div class="desk-import-options">
   <div class="desk-import-option">
    <div><h3>広告実績CSV</h3><p class="help">表示回数・クリック数・応募数・費用の確認に使います。</p></div>
    <button class="primary" data-action="upload">広告実績CSVを追加</button>
    <p class="help desk-import-status">${adFiles?'登録済み　'+n(adFiles)+'ファイル／'+n(state.datasets.length)+'期間':'広告実績は未登録'}</p>
   </div>
   <div class="desk-import-option">
    <div><h3>応募者CSV</h3><p class="help">応募経路・年代・設定範囲内の人数を見たいときに追加します。</p></div>
    <button data-action="upload-applicants">応募者CSVを追加</button>
    <p class="help desk-import-status">${applicantFiles?'登録済み　'+n(applicantFiles)+'ファイル':'必要になったときに追加できます'}</p>
   </div>
  </div>
  <div class="desk-import-links">
   ${ready?'<button class="small" data-view="campaigns">キャンペーン別の実績を見る</button><button class="small ghost" data-view="sources">月別の参照元を確認</button><button class="small ghost" data-view="applicants">応募者の照合を見る</button>':!adFiles?'<button class="small ghost" data-action="restore">バックアップから読み込む</button>':'<button class="small" data-setup-section="analysis-periods">分析に使う月を選ぶ</button>'}
  </div>
 </section>`;
}

export function planBudget(){return R.budgetProgress(S(),current(),D());}
export function budgetControls(){const b=planBudget(),state=S();return `<div class="card mb"><div class="between wrap mb"><h3>${esc(current()?.end?.slice(0,7)||S().activeBudgetMonth||'')}の支店予算と消化状況</h3><button class="small" data-budget-action="settings">設定予算・Excel取り込みへ</button></div><div class="budget-hero"><label class="stack">支店の月額予算（円）<input class="budget-input number" id="budget" type="number" min="0" step="1" value="${esc(state.budget)}" placeholder="例：100000"></label><label class="stack">配分する範囲<select data-feature-field="budgetScope"><option value="remaining" ${state.budgetScope!=='total'?'selected':''}>読み込み済み費用を引いた残予算</option><option value="total" ${state.budgetScope==='total'?'selected':''}>月初の全額配分を試す</option></select></label><label class="stack">実消化費用（任意入力）<input type="number" min="0" step="1" data-feature-field="spentOverride" value="${esc(state.spentOverride||'')}" placeholder="未入力なら月内CSVから集計"><span class="help">CSVにない支出がある場合の補足</span></label></div>${b.monthly!==null?`<div class="budget-progress mt"><span>月額${yen(b.monthly)}</span><span>読み込み・入力済み費用${yen(b.spent)}</span><strong>今回の配分対象${yen(b.amount)}</strong><span>基準日${esc(b.lastDate)}／月末まで${b.days}日</span></div>${b.warning?`<div class="note warn mt">${esc(b.warning)}</div>`:''}`:''}<div class="form-grid mt"><label class="stack">月の目標応募数（任意）<input type="number" min="0" step="1" data-target="applications" value="${esc(state.targets?.applications??'')}" placeholder="目標未設定"></label><label class="stack">目標応募単価（任意）<input type="number" min="1" step="1" data-target="cpa" value="${esc(state.targets?.cpa??'')}" placeholder="目標未設定"></label><label class="stack">試算の基準日<input type="date" data-feature-field="planDate" value="${esc(S().planDate||current()?.end||'')}"></label></div><p class="help mt">目標と実績比較用CPAは別に保持します。設定範囲の集計は配分計算に含めません。</p>${b.monthly!==null&&state.targets?.applications!==''?(()=>{const needed=Math.max(0,Number(state.targets.applications)-b.applications);return `<p class="help mt">読み込み済み応募${n(b.applications)}件／目標まであと${n(needed)}件。${needed&&b.amount!==null?'残予算で目標に届くための参考CPAは'+yen(b.amount/needed)+'以下です。':''}達成を予測・保証するものではありません。</p>`;})():''}</div>`;}
export function compositionNote(model){const labels=new Set(),unassigned=[];for(const e of model.kept){const label=S().overrides[e.key]?.caseLabel?.trim();if(label)labels.add(label);else unassigned.push(e);}const t=Number(S().targets?.cpa||S().rules.targetCPA);return `<section class="card mt"><h3>原稿本数と案件の幅を確認</h3><div class="flex wrap mt"><span class="chip">残す原稿${model.kept.length}本</span><span class="chip">確認済み案件グループ${labels.size}組</span><span class="chip">未整理の原稿${unassigned.length}本</span></div><p class="help mt">１案件の別原稿も、それぞれ１本として数えます。原稿本数から最低求人数を断定しません。求人詳細で同じ案件のまとまりを設定できます。</p>${t>0?`<p class="help mt">説明用の参考：１原稿に１応募を想定すると、${model.kept.length}本×参考CPA${yen(t)}＝${yen(model.kept.length*t)}。配分上限・必要最低額・成果予測としては使用しません。</p>`:''}</section>`;}
const actionNames={memo:'補足として保存',reset:'通常の実績判断に戻す',keep:'横展開・維持を検討',watch:'検証を継続',separate:'少額の別キャンペーンへ移す',exclude:'配分対象から外す',priority:'キャンペーンの優先度を変更',budget:'支店の月額予算を変更'};
export function feedbackPage(){return `<section class="card mb"><h2>事情を補足して、改善案・配分案を更新</h2><p class="help mt">例：この求人は横展開できるので残したい／原稿を修正したばかりなので検証を続けたい／今月はこちらのキャンペーンを優先したい。</p><div class="flex wrap mt"><button class="primary" data-action="new-feedback">＋補足を入力する</button><button class="small" data-view="jobs">求人から選ぶ</button></div><p class="help mt">補足から反映案を作り、対象・扱い・期限を確認して更新します。読み取れない内容は補足として残り、反映する扱いを選択できます。元の実績数値は保持します。</p></section><section class="card"><h2>補足と反映の履歴</h2>${[...(S().feedback||[])].reverse().map(f=>`<div class="file-row"><div class="between wrap"><strong class="small-text">${esc(f.targetName)}／${esc(actionNames[f.action])}</strong><span class="tiny muted">${esc(when(f.createdAt)+'（日本時間）')}</span></div><p class="small-text mt" style="white-space:pre-wrap">${esc(f.text)}</p><div class="note neutral mt">${esc(f.summary)}${f.action==='priority'&&f.priorityScale===1?'（旧表記：５＝高、１＝低）':''}${f.until?'／確認期限：'+esc(f.until):''}</div></div>`).join('')||'<div class="empty">補足はまだありません。</div>'}</section>`;}
function openFeedback(jobKey){draft=null;const e=jobKey?H.entities().find(e=>e.key===jobKey):null;H.modal(`${H.modalHead('補足を入力して更新する')}<form id="feedback-form" class="body"><label class="stack">補足の対象<select name="target"><option value="branch">この支店全体</option><optgroup label="キャンペーン">${S().groups.map(g=>`<option value="campaign:${esc(g.id)}">${esc(g.name)}</option>`).join('')}</optgroup><optgroup label="求人">${H.entities().map(j=>`<option value="job:${esc(j.key)}" ${e?.key===j.key?'selected':''}>${esc(j.latest.ref+'：'+j.latest.title)}</option>`).join('')}</optgroup></select></label><label class="stack mt">追加したい事情・修正したい判断<textarea name="text" rows="5" maxlength="2000" required placeholder="例：別案件へ紹介できる応募があるため、この求人は残して検証を続けたい。"></textarea></label><button class="primary mt">補足から反映案を作る</button></form>`);}
function feedbackPreview(target,text){const [type,...parts]=target.split(':'),key=parts.join(':'),state=S();const e=type==='job'?H.entities().find(e=>e.key===key):null,g=type==='campaign'?state.groups.find(g=>g.id===key):null;if(type==='job'&&!e||type==='campaign'&&!g)throw Error('対象を確認してください。');const parsed=R.draftFeedback(text,type);const available=type==='job'?['memo','keep','watch','separate','exclude','reset']:type==='campaign'?['memo','priority']:['memo','budget'];draft={type,key,text,targetName:e?.latest.title||g?.name||H.place(),protectedBasis:parsed.protectedBasis};const until=current()?.end?current().end.slice(0,8)+String(new Date(Number(current().end.slice(0,4)),Number(current().end.slice(5,7)),0).getDate()):'';H.modal(`${H.modalHead('反映内容を確認')}<form id="feedback-apply" class="body"><strong>${esc(draft.targetName)}</strong><p class="small-text mt" style="white-space:pre-wrap">${esc(text)}</p>${parsed.protectedBasis?'<div class="note neutral mt">年齢・性別などの属性を含む補足は参考メモとして保存し、求人除外・予算配分の変更には使用しません。</div>':''}<label class="stack mt">反映する扱い<select name="action">${available.filter(a=>!parsed.protectedBasis||a==='memo').map(a=>`<option value="${a}" ${parsed.action===a?'selected':''}>${actionNames[a]}</option>`).join('')}</select></label>${type==='job'?`<label class="stack mt">この扱いを確認する期限<input name="until" type="date" value="${until}"></label><p class="help">期限後の基準期間では、通常の実績判断に戻ります。</p><label class="stack mt">別キャンペーンの月額上限（別枠へ移す場合）<input name="cap" type="number" min="0" step="1" placeholder="任意。未入力なら優先度５（低）で仮配分"></label>`:type==='campaign'?`<label class="stack mt">優先度<select name="priority">${[1,2,3,4,5].map(v=>`<option value="${v}" ${v===Math.max(1,Number(g.priority)-1)?'selected':''}>${C.priorityLabel(v)}</option>`).join('')}</select></label>`:'<label class="stack mt">新しい月額予算（予算変更の場合）<input name="budget" type="number" min="0" step="1" placeholder="円で入力"></label>'}<p class="help mt">補足として保存した場合は計算条件を変更しません。求人・キャンペーンの扱いを変更すると、改善案と配分案を再計算します。</p><button class="primary mt">確認して反映する</button></form>`);}
function applyFeedback(form){if(!draft)throw Error('補足を入力し直してください。');const f=new FormData(form),action=String(f.get('action'));if(draft.protectedBasis&&action!=='memo')throw Error('属性による判断は計算へ反映できません。');const state=S(),until=String(f.get('until')||'');if(until&&!C.validDate(until))throw Error('確認期限を正しく入力してください。');let summary='判断・配分の計算条件を変更せず、補足として保存しました。';
 if(draft.type==='job'&&action==='separate'){const raw=String(f.get('cap')||'');if(raw!==''&&(!Number.isInteger(Number(raw))||Number(raw)<0))throw Error('別キャンペーンの上限は０以上の整数で入力してください。');}
 if(draft.type==='job'&&action==='reset'){const o=state.overrides[draft.key]||{};delete o.reviewMode;delete o.reviewReason;delete o.reviewUntil;delete o.active;if(o.group?.startsWith('feedback-test:'))delete o.group;summary='補足による扱いを解除し、CSVの募集状態と通常の実績判断へ戻しました。';}
 if(draft.type==='job'&&['keep','watch','separate','exclude'].includes(action)){const o=state.overrides[draft.key]??={};Object.assign(o,{reviewMode:action,reviewReason:draft.text,reviewUntil:until});if(action==='exclude')o.active=false;if(action==='separate'){const key='feedback-test:'+draft.key;let g=state.groups.find(g=>g.id===key);const raw=String(f.get('cap')||'');if(raw!==''&&(!Number.isInteger(Number(raw))||Number(raw)<0))throw Error('別キャンペーンの上限は０以上の整数で入力してください。');if(!g){g={id:key,name:'別枠検証／'+draft.targetName,purpose:'応募の入口を少額で検証',priority:5,cap:raw===''?'':Number(raw),manual:'',add:0,note:draft.text};state.groups.push(g);}else{g.cap=raw===''?'':Number(raw);g.note=draft.text;}o.group=key;}summary=action==='exclude'?'この配分案の対象から外しました。媒体上の掲載は変更していません。':action==='separate'?'別枠検証キャンペーンへ仮移動しました。上限・優先度から配分を再計算します。':'求人の判断に補足を反映しました。見直し候補の仮除外シナリオでも、検証対象として残します。';}
 else if(draft.type==='campaign'&&action==='priority'){const priority=Number(f.get('priority'));if(!Number.isInteger(priority)||priority<1||priority>5)throw Error('優先度を確認してください。');state.groups.find(g=>g.id===draft.key).priority=priority;summary='キャンペーン優先度を'+priority+'へ変更し、配分案を再計算しました。';}
 else if(draft.type==='branch'&&action==='budget'){const raw=String(f.get('budget')||'');if(!raw||!Number.isInteger(Number(raw))||Number(raw)<0)throw Error('月額予算を０以上の整数で入力してください。');state.budget=raw;summary='支店の月額予算を'+yen(Number(raw))+'へ変更しました。';}
 state.feedback.push({...draft,id:token(),action,until,summary,priorityScale:2,createdAt:new Date().toISOString()});draft=null;H.closeModal();H.save();H.render();H.toast('補足を保存し、表示と配分案を更新しました。');}
function columnDialog(key){
 const col=R.allColumns.find(column=>column[0]===key);if(!col)return;
 const rule=S().jobFilters?.[key]||{},numeric=col[2]!=='text',title=key==='title',match=jobTextMatcher(rule.query);
 const value=x=>x===undefined||x===''?'':col[2]==='percent'?Number((Number(x)*100).toFixed(8)):x;
 const campaigns=jobReportCampaignNames(),allowed=campaigns===null||key==='campaign'?null:new Set(campaigns),choices=new Map();
 for(const x of dataRows(H.entities(),{latestPaidOnly:H.latestPaidOnly?.()})){
  if((allowed&&!allowed.has(x.values.campaign))||(key==='campaign'&&!selectableCampaign(x.values.campaign)))continue;
  const value=x.values[key],token=R.valueToken(value),choice=choices.get(token)||{value,token,count:0};
  choice.count++;
  choices.set(token,choice);
 }
 const list=[...choices.values()].sort((a,b)=>a.value==null?1:b.value==null?-1:typeof a.value==='number'?a.value-b.value:String(a.value).localeCompare(String(b.value),'ja'));
 const label=v=>v==null?'記録なし・未算出':typeof v==='number'?col[2]==='percent'?(v*100).toLocaleString('ja-JP',{maximumFractionDigits:4})+'％':col[2]==='yen'?'¥'+v.toLocaleString('ja-JP',{maximumFractionDigits:2}):n(v):String(v);
 const matches=title?list.filter(choice=>match(choice.value)).length:list.length;
 const query=title?`<label class="stack mb">案件コード・求人名で絞り込む<input type="search" data-choice-search="1" name="query" value="${esc(rule.query||'')}" placeholder="例　c98197"></label><p class="help mb">案件コードは完全一致で絞り込みます。求人内訳と案件合計に反映します。</p>`:'';
 H.modal(`${H.modalHead((title&&caseEnabled()?'案件／求人':col[1])+'の並べ替え・絞り込み')}
  <div class="flex wrap body"><button class="small" data-explicit-sort="${key}" data-direction="1">昇順にする</button><button class="small" data-explicit-sort="${key}" data-direction="-1">降順にする</button></div>
  <form id="column-form" data-key="${key}" data-scope="${esc(H.scope?.()||'')}" class="body">
   ${query}
   <section class="choice-section">
    <div class="between wrap"><strong class="small-text">値を選んで絞り込む</strong><div class="flex gap8"><button type="button" class="small" data-choice-all="on">すべて選択</button><button type="button" class="small" data-choice-all="off">すべて解除</button></div></div>
    ${title?'':`<input type="search" data-choice-search="1" class="choice-search" aria-label="選択肢の中を検索" placeholder="選択肢の中を検索">`}
    <p class="help mt" data-choice-count aria-live="polite">${n(matches)}件の候補</p>
    <div class="column-choices">${list.map(c=>`<label class="choice-item" data-choice-label="${esc(label(c.value))}" ${title&&!match(c.value)?'hidden':''}><input type="checkbox" name="choices" value="${esc(c.token)}" ${!Array.isArray(rule.values)||rule.values.includes(c.token)?'checked':''}><span>${esc(label(c.value))}</span><span class="muted">${c.count}件</span></label>`).join('')}</div>
   </section>
   ${numeric?`<div class="grid2 mt"><label class="stack">以上${col[2]==='percent'?'（％）':''}<input name="min" type="number" min="0" step="any" value="${esc(value(rule.min))}"></label><label class="stack">以下${col[2]==='percent'?'（％）':''}<input name="max" type="number" min="0" step="any" value="${esc(value(rule.max))}"></label></div>`:`<div class="grid2 mt">${title?'':`<label class="stack">含むキーワード<input name="query" value="${esc(rule.query||'')}"></label>`}<label class="stack">除くキーワード<input name="exclude" value="${esc(rule.exclude||'')}"></label></div>`}
   <label class="stack mt">記録の有無<select name="presence">${[['all','すべて'],['present','記録・算出値あり'],['missing','記録なし・未算出のみ']].map(([k,v])=>`<option value="${k}" ${(rule.presence||'all')===k?'selected':''}>${v}</option>`).join('')}</select></label>
   <div class="flex wrap mt"><button class="primary">この列の条件を適用</button><button type="button" data-remove-column="${key}">この列の絞り込みを解除</button></div>
  </form>`);
}
async function readApplicantFiles(files){const place=H.scope();H.setBusy(true);try{const state=S();state.applicantSalt??=token();const add=[];for(const file of files)add.push(await A.readApplicantCsv(file,{id:token(),salt:state.applicantSalt}));if(place!==H.scope())throw Error('作業する会社・支店が変わりました。もう一度追加してください。');if(H.previewApplicants){H.previewApplicants(add);}else{state.applicantFiles.push(...add);H.save();H.navigate('setup');H.toast('応募者CSVを追加し、対象の求人と照合しました。');}}finally{H.setBusy(false);}}
export function exportJobRows(records,options){const raw=previousId()?R.metricColumns.filter(c=>!c[0].startsWith('age')):[];const rows=[['案件',...R.metricColumns.map(c=>c[1]),'求人URL','キャンペーン','勤務地','募集状態',...raw.map(c=>'比較期間'+c[1]),'判断','根拠','案件グループ','適用年齢範囲','参照年齢下限','参照年齢上限','年齢判明人数（割合の分母）','年齢不明人数']];for(const x of filtered(records,options))rows.push([K.titleWithoutCode(x.row.title,K.grouping(S().caseGrouping),K.caseIdentity(x.row,x.e.key,S().caseGrouping,S().overrides).code),...R.metricColumns.map(([key])=>x.values[key]),R.postingUrls([x.row])[0]||'',x.values.campaign,x.row.city,x.row.status,...raw.map(([key])=>x.previous[key]??null),x.c.label,x.c.reason,S().overrides[x.e.key]?.caseLabel||(K.caseIdentity(x.row,x.e.key,S().caseGrouping,S().overrides).known?K.caseIdentity(x.row,x.e.key,S().caseGrouping,S().overrides).label:''),x.values.ageRangeLabel,x.values.ageMin,x.values.ageMax,x.values.ageKnown,x.values.ageUnknown]);return rows;}
export function installEvents(){BudgetUI.installEvents();document.addEventListener('input',event=>{const id=event.target.dataset.applicantJobSearch;if(!id)return;const value=event.target.value;clearTimeout(pickerTimer);pickerTimer=setTimeout(()=>{if(!document.getElementById('modal')?.open||applicantPicker?.id!==id||applicantPicker.scope!==(H.scope?.()||''))return;try{chooseApplicantJob(id,value);const field=document.querySelector('[data-applicant-job-search]');field?.focus();field?.setSelectionRange(value.length,value.length);}catch(error){H.toast(error.message);}},200);});document.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;const d=button.dataset;try{if(d.mapApplicant){chooseApplicantJob(d.mapApplicant);return;}if(d.applicantPage!==undefined){applicantPage=Number(d.applicantPage);H.render();return;}if(d.unmatchedPage!==undefined){unmatchedPage=Number(d.unmatchedPage);H.render();return;}if(d.column)return columnDialog(d.column);if(d.explicitSort){H.sort(d.explicitSort,Number(d.direction));H.closeModal();return;}if(d.removeColumn){delete S().jobFilters[d.removeColumn];H.save();H.render();H.closeModal();return;}if(d.action==='clear-filters'){const values=S().jobFilters.campaign?.values;S().jobFilters=Array.isArray(values)?{campaign:{values,presence:'all'}}:{};H.save();H.render();return;}if(d.action==='upload-applicants'){if(H.startApplicantUpload){H.startApplicantUpload();return;}const input=document.getElementById('applicant-input');input.value='';input.click();return;}if(d.deleteApplicants){S().applicantFiles=S().applicantFiles.filter(f=>f.id!==d.deleteApplicants);H.save();H.render();return;}if(d.campaignJobs){S().jobFilters={...S().jobFilters,campaign:{values:[R.valueToken(d.campaignJobs)],presence:'all'}};if(S().pivotSettings)S().pivotSettings.campaigns=null;H.save();H.navigate('jobs');return;}if(d.feedbackJob){openFeedback(d.feedbackJob);return;}if(d.action==='new-feedback'){openFeedback();return;}}catch(error){H.toast(error.message);}});
 document.addEventListener('submit',e=>{const form=e.target;if(!['feedback-form','feedback-apply','column-form'].includes(form.id)&&!form.classList.contains('manual-applicant'))return;e.preventDefault();try{const f=new FormData(form);if(form.id==='feedback-form')feedbackPreview(String(f.get('target')),String(f.get('text')).trim());else if(form.id==='feedback-apply')applyFeedback(form);else if(form.id==='column-form'){if(form.dataset.scope!==(H.scope?.()||''))throw Error('会社・支店が変わりました。絞り込みを開き直してください。');const key=form.dataset.key,col=R.allColumns.find(c=>c[0]===key),rule={presence:String(f.get('presence'))};if(col[2]==='text'){rule.query=String(f.get('query')||'').trim();rule.exclude=String(f.get('exclude')||'').trim();}else{for(const k of ['min','max']){const raw=String(f.get(k)||'');if(raw!==''&&(!Number.isFinite(Number(raw))||Number(raw)<0))throw Error('条件は０以上の数値で指定してください。');rule[k]=raw===''?'':Number(raw)/(col[2]==='percent'?100:1);}if(rule.min!==''&&rule.max!==''&&rule.min>rule.max)throw Error('下限が上限を超えています。');}const choices=[...form.querySelectorAll('input[name="choices"]')],chosen=choices.filter(el=>el.checked).map(el=>el.value);if(chosen.length!==choices.length)rule.values=chosen;if(!Array.isArray(rule.values)&&!rule.query&&!rule.exclude&&(rule.min===''||rule.min===undefined)&&(rule.max===''||rule.max===undefined)&&rule.presence==='all')delete S().jobFilters[key];else S().jobFilters[key]=rule;H.closeModal();H.setPage(0);H.save();H.render();}else{if(form.dataset.pickerScope!==undefined&&form.dataset.pickerScope!==(H.scope?.()||''))throw Error('会社・支店が変わりました。照合先を開き直してください。');const key=String(f.get('jobKey')||'');if(!key)throw Error('対応する求人を選んでください。');S().applicantLinks[form.dataset.applicantId]=key;H.closeModal();H.save();H.render();}}catch(error){H.toast(error.message);}});
 document.addEventListener('change',async e=>{const el=e.target,d=el.dataset;try{if(el.id==='applicant-input'){await readApplicantFiles(el.files);return;}if(d.featureField){const key=d.featureField;if(key==='planDate'){if(!C.validDate(el.value))throw Error('試算基準日を正しく指定してください。');if(S().activeBudgetMonth&&el.value.slice(0,7)!==S().activeBudgetMonth)throw Error('試算基準日は基準月に合わせてください。別の月の予算は年月別の予算設定から入力できます。');S()[key]=el.value;}else if(key==='budgetScope'){if(!['remaining','total'].includes(el.value))return;S()[key]=el.value;}else if(key==='spentOverride'){if(el.value!==''&&(!Number.isInteger(Number(el.value))||Number(el.value)<0))throw Error('実消化費用は０以上の整数で入力してください。');S()[key]=el.value;}H.save();H.render();}else if(d.target){if(el.value!==''&&(!Number.isInteger(Number(el.value))||Number(el.value)<0||d.target==='cpa'&&Number(el.value)===0))throw Error('目標値を確認してください。');S().targets[d.target]=el.value;H.save();H.render();}else if(d.caseLabel){S().overrides[d.caseLabel]={...S().overrides[d.caseLabel],caseLabel:el.value.trim()};H.save();}}catch(error){H.toast(error.message);}});
}

function analysisSettings(){
 const state=S();state.analysisSettings??={};const defaults={mode:'jobs',campaigns:null,selectedJobs:null,selectedCampaigns:null,selectedCases:null,query:'',onlySelected:false,showAllMetrics:false,sort:'applications',sortDir:-1};for(const [key,value]of Object.entries(defaults))if(state.analysisSettings[key]===undefined)state.analysisSettings[key]=value;if(!['label',...R.metricColumns.map(c=>c[0])].includes(state.analysisSettings.sort))state.analysisSettings.sort='applications';return state.analysisSettings;
}

function analysisSelectionKey(settings){return settings.mode==='campaigns'?'selectedCampaigns':settings.mode==='cases'?'selectedCases':'selectedJobs';}
export function analysisModel(records){
 const settings=analysisSettings(),ds=current();if(!ds)return {allRows:[],rows:[],selectedRows:[],visibleRows:[],campaigns:[],metrics:C.totals([]),values:reportValues(C.totals([]),{qualified:null,qualifiedCPA:null,qualifiedRate:null})};
 const campaigns=[...new Set(limitCampaignRows(ds.rows).map(r=>r.campaign).filter(hasCampaignName))],jobRecords=settings.mode==='jobs'?dataRows(records).filter(x=>x.current.available):[],allRows=[];
 if(settings.mode==='campaigns'){
  for(const name of campaigns){const sourceRows=periodRows(undefined,name),metrics=C.totals(sourceRows);const keys=[...new Set(sourceRows.map(r=>C.resolveKey(r.key,S().links)))],a=aStats(keys,metrics,name);if(!metrics.applications&&!a.allApplications)continue;allRows.push({id:'campaign:'+name,label:name,ref:'',campaign:name,keys,sourceRows,metrics,values:reportValues(metrics,a)});}
 }else if(settings.mode==='cases'){
  for(const g of caseModel(records)){if(g.metrics.applications>0||g.values.allApplications>0)allRows.push({...g,ref:g.code});}
 }else{
  for(const x of jobRecords){
   if(!x.current.applications&&!x.values.allApplications)continue;
   const row=x.row,sourceRows=x.e.history.filter(item=>item.datasetId===ds.id);
   const id=ds.monthRange?JSON.stringify([x.e.key,adPair(row)]):x.e.key;
   allRows.push({id,label:row.title,ref:row.ref,campaign:row.campaign,keys:[x.e.key],sourceRows,metrics:x.current,values:x.values});
  }
 }
 const q=C.norm(settings.query),rows=R.filterAndSort(allRows.filter(r=>(settings.campaigns===null||settings.campaigns.includes(r.campaign))&&(!q||C.norm(r.label+r.ref+r.campaign+(r.jobs||[]).map(x=>x.row.title+x.row.ref).join('')).includes(q))).map(r=>({...r,values:{...r.values,label:r.label}})),{},settings.sort,settings.sortDir),selection=settings[analysisSelectionKey(settings)];
 const selectedRows=rows.filter(r=>selection===null||selection.includes(r.id)),sourceRows=selectedRows.flatMap(r=>r.sourceRows),metrics=C.totals(sourceRows),a=summarizeRows(sourceRows).applicants;
 return {allRows,rows,selectedRows,visibleRows:settings.onlySelected?selectedRows:rows,campaigns,metrics,values:reportValues(metrics,a),sourceRows,ageDistribution:A.ageDistribution(a.records,a.available)};
}

export function analysisCampaignGroups(model){
 const selected=new Set(model.selectedRows.map(r=>r.id));
 return R.groupByCampaign(model.visibleRows).map(group=>{const selectedRows=group.rows.filter(r=>selected.has(r.id)),sourceRows=selectedRows.flatMap(r=>r.sourceRows),metrics=C.totals(sourceRows);return {...group,selectedRows,metrics,values:reportValues(metrics,summarizeRows(sourceRows).applicants)};});
}
function analysisRow(r,columns,settings,selection){
 const selected=selection===null||selection.includes(r.id),hit=r.metrics.applications>0||r.values.allApplications>0;
 if(settings.mode==='cases')return `<tr data-analysis-record="${esc(r.id)}" data-analysis-case="${esc(r.id)}" class="case-summary ${R.applicationAppearance(r.values).className} ${selected?'':'not-selected'}"><td><div class="analysis-row-label"><input aria-label="${esc(r.label)}を選択" type="checkbox" data-analysis-row="${esc(r.id)}" ${selected?'checked':''}><div class="case-label">${caseToggle(r)}<span><strong>${esc(r.label)}</strong><span class="job-meta">${r.known?'案件合計':'案件未設定・個別集計'}／${r.jobs.length}原稿</span></span></div></div></td>${columns.map(([key,,kind])=>`<td class="num ${['applications','allPeople'].includes(key)&&r.values[key]>0?'applications-cell':''}">${metricValue(r.values,key,kind)}</td>`).join('')}</tr>${caseExpanded(r.id)?R.filterAndSort(r.jobs,{},settings.sort==='label'?'title':settings.sort,settings.sortDir).map(x=>`<tr data-analysis-leaf="${esc(x.e.key)}" class="case-job ${R.applicationAppearance(x.values).className} ${selected?'':'not-selected'}"><td><button class="job-title" data-detail="${esc(x.e.key)}">${esc(K.titleWithoutCode(x.row.title,K.grouping(S().caseGrouping),r.code))}</button>${T.applicationStatus(x.values)}</td>${columns.map(([key,,kind])=>`<td class="num ${['applications','allPeople'].includes(key)&&x.values[key]>0?'applications-cell':''}">${metricValue(x.values,key,kind)}</td>`).join('')}</tr>`).join(''):''}`;
 return `<tr data-analysis-record="${esc(r.id)}" class="${R.applicationAppearance(r.values).className} ${selected?'':'not-selected'}"><td><div class="analysis-row-label"><input aria-label="この行を選択" type="checkbox" data-analysis-row="${esc(r.id)}" ${selected?'checked':''}><span>${settings.mode==='campaigns'?`<button class="job-title" data-analysis-drill="${esc(r.campaign)}">${esc(r.label)}</button>`:`<button class="job-title" data-detail="${esc(r.keys[0])}">${esc(r.label)}</button>`}</span></div></td>${columns.map(([key,,kind])=>`<td class="num ${['applications','allPeople'].includes(key)&&r.values[key]>0?'applications-cell':''}">${metricValue(r.values,key,kind)}</td>`).join('')}</tr>`;
}

function analysisBodies(model,columns,settings,selection){
 if(!model.visibleRows.length)return `<tbody><tr><td colspan="${columns.length+1}" class="empty">この条件で表示できる行がありません。キャンペーン・キーワード・選択状態を確認してください。</td></tr></tbody>`;
 if(settings.mode==='campaigns')return `<tbody>${model.visibleRows.map(r=>analysisRow(r,columns,settings,selection)).join('')}</tbody>`;
 return analysisCampaignGroups(model).map(group=>`<tbody data-analysis-campaign-group="${esc(group.campaign)}"><tr class="analysis-campaign-heading"><th scope="rowgroup" colspan="${columns.length+1}"><div class="analysis-campaign-title"><span class="tiny">キャンペーン</span><strong>${esc(group.campaign)}</strong><span class="tiny">${group.rows.length}${settings.mode==='cases'?'案件':'原稿'}／選択${group.selectedRows.length}${settings.mode==='cases'?'案件':'原稿'}</span><div class="flex gap8"><button class="small" data-analysis-pick-group="${esc(group.campaign)}" data-group-selection="on" aria-label="${esc(group.campaign)}の対象行をまとめて選択">まとめて選択</button><button class="small" data-analysis-pick-group="${esc(group.campaign)}" data-group-selection="off" aria-label="${esc(group.campaign)}の対象行の選択を外す">選択を外す</button></div></div></th></tr>${group.rows.map(r=>analysisRow(r,columns,settings,selection)).join('')}<tr class="analysis-campaign-total"><td>このキャンペーンの選択分<div class="job-meta">${settings.mode==='cases'?'選択案件の全原稿':'応募のある'+group.selectedRows.length+'原稿'}の小計</div></td>${columns.map(([key,,kind])=>`<td class="num">${metricValue(group.values,key,kind)}</td>`).join('')}</tr></tbody>`).join('');
}
export function exportAnalysisRows(records){
 const settings=analysisSettings(),model=analysisModel(records),cols=analysisMetricColumns(settings);
 const rows=settings.mode!=='campaigns'?R.groupByCampaign(model.selectedRows).flatMap(group=>group.rows):model.selectedRows;
 return [['会社・支店',H.place()],['対象期間',current()?.start+'〜'+current()?.end],['共通キャンペーン対象',sharedCampaignLabel()],['全経路指標の基準','全経路応募数は応募者CSVの照合記録。全経路の率はIndeedクリック数、単価はIndeed費用を使用した参考値。'],['集計単位',settings.mode==='cases'?'案件別／キャンペーンごとに区分。同じ案件の応募ゼロ原稿の費用も含む。求人内訳は求人比較CSVに出力。':settings.mode==='jobs'?'求人別／キャンペーンごとに区分。並べ替えは各キャンペーン内。':'キャンペーン別／応募ゼロ原稿の費用を含む全体値。'],['参照年齢範囲','各行の適用年齢範囲を使用。全体はキャンペーンごとの人数を合算して計算。'],['割合の分母','年齢が分かる人数。年齢不明は別計上。基準期間内の初回応募先に１人として計上。'],['キャンペーン','案件・キャンペーン',...cols.map(c=>c[1]),'適用年齢範囲','参照年齢下限','参照年齢上限','年齢判明人数（割合の分母）','年齢不明人数'],...rows.map(r=>[r.campaign,r.label,...cols.map(([key])=>r.values[key]),r.values.ageRangeLabel,r.values.ageMin,r.values.ageMax,r.values.ageKnown,r.values.ageUnknown])];
}

function analysisMetricColumns(settings){
 const keys=['applications','cvr','spend','cpa','allPeople','allPeopleCvr','allPeopleCpa','ageCount','ageCPA','ageShare'];
 return settings.showAllMetrics?R.metricColumns:R.metricColumns.filter(([key])=>keys.includes(key));
}
export function analysisPage(records){
 const settings=analysisSettings(),model=analysisModel(records),full=settings.showAllMetrics,columns=analysisMetricColumns(settings);
 const top=[...model.selectedRows].sort((a,b)=>b.metrics.applications-a.metrics.applications).slice(0,8),max=Math.max(1,...top.map(r=>r.metrics.applications)),selection=settings[analysisSelectionKey(settings)];
 return `${campaignScopeControls('analysis',model.campaigns)}<section class="card mb"><div class="between wrap"><div><h2>応募がある求人・案件から比較する</h2><p class="help">求人別はIndeedまたは全経路に応募がある原稿。案件別は応募のある案件に属する全原稿、キャンペーン別はキャンペーンの全原稿を集計します。</p></div><button class="small" data-view="applicants">照合・応募者一覧へ</button></div><div class="analysis-toolbar mt"><label class="stack">集計単位<select data-analysis-setting="mode"><option value="jobs" ${settings.mode==='jobs'?'selected':''}>求人別（応募あり）</option>${caseEnabled()?`<option value="cases" ${settings.mode==='cases'?'selected':''}>案件別＋求人内訳（応募あり）</option>`:''}<option value="campaigns" ${settings.mode==='campaigns'?'selected':''}>キャンペーン別（応募あり）</option></select></label><label class="stack">案件名・番号・キャンペーンで検索<input type="search" data-analysis-search="1" value="${esc(settings.query)}" placeholder="キーワードで絞り込み"></label><label><input type="checkbox" data-analysis-setting="onlySelected" ${settings.onlySelected?'checked':''}>選択した行だけ表示</label><label><input type="checkbox" data-analysis-setting="showAllMetrics" ${full?'checked':''}>全指標を表示</label></div>${analysisSortControls(settings)}</section><div class="kpis analysis-kpis"><div class="card kpi"><div class="label">選択範囲のIndeed応募数</div><div class="value">${n(model.metrics.applications)}<span class="unit">件</span></div><div class="foot">${model.selectedRows.length}行／${model.sourceRows?.length||0}原稿</div></div><div class="card kpi"><div class="label">設定範囲内応募者数</div><div class="value">${n(model.values.ageCount)}</div><div class="foot">重複を除いた範囲内人数</div></div><div class="card kpi"><div class="label">設定範囲内応募者単価</div><div class="value">${yen(model.values.ageCPA)}</div><div class="foot">対象費用÷範囲内人数</div></div><div class="card kpi"><div class="label">設定範囲内応募者割合</div><div class="value">${pct(model.values.ageShare)}</div><div class="foot">年齢判明人数を分母に計算</div></div></div><div class="note neutral mb">${settings.mode==='cases'?'案件別は、同じ案件の応募ゼロ原稿も含む全体値です。案件合計と求人内訳は重ねて加算しません。':settings.mode==='campaigns'?'キャンペーン別は、応募ゼロの原稿に使った費用も含めた全体値です。':'求人別は、応募がある原稿の費用・応募だけを集計しています。全体の費用とは範囲が異なります。'}範囲内応募者単価は、この表の対象費用から計算します。${settings.mode==='cases'?'案件別CSVは案件合計のみを出力します。求人ごとの内訳は「求人の実績比較」の比較CSVから保存できます。':''}</div><section class="card flush"><div class="card-head between wrap"><div><h2>${settings.mode==='cases'?'キャンペーン→案件→求人':settings.mode==='campaigns'?'キャンペーン別':'求人別'}の応募・設定範囲</h2><p class="help">${settings.mode==='cases'?'案件合計の下に求人内訳を表示します。案件を選択すると、応募ゼロの原稿を含めて上の集計を更新します。':settings.mode==='campaigns'?'行を選択すると、上の集計と下の比較が更新されます。':'キャンペーンごとに区切って表示します。小計は、そのキャンペーンで選択した応募あり原稿の数値です。'}</p></div><div class="flex wrap gap8">${settings.mode==='cases'?caseDetailTools():''}${T.applicationLegend(caseEnabled())}<button class="small" data-analysis-select="all">この範囲をすべて選択</button><button class="small" data-analysis-select="none">行の選択を解除</button><button class="small" data-action="export-analysis" ${!model.selectedRows.length?'disabled':''}>選択範囲をCSV保存</button></div></div><div class="table-wrap review-scroll"><table class="analysis-table ${full?'analysis-all':''}"><thead><tr>${analysisHeading('label','選択／'+(settings.mode==='campaigns'?'キャンペーン':settings.mode==='cases'?'案件／求人':'求人'),'text',settings)}${columns.map(([key,label,kind])=>analysisHeading(key,label,kind,settings)).join('')}</tr></thead>${analysisBodies(model,columns,settings,selection)}<tfoot><tr><td>選択範囲の集計</td>${columns.map(([key,,kind])=>`<td class="num">${metricValue(model.values,key,kind)}</td>`).join('')}</tr></tfoot></table></div></section><div class="grid2 mt"><section class="card"><h3>選択した範囲のIndeed応募数</h3><p class="help">件数の比較です。採否や配分の推奨ではありません。</p>${top.map(r=>`<div class="analysis-bar"><div class="small-text" title="${esc(r.label)}">${esc(r.label)}</div><div class="bar-track"><div class="bar-fill" style="width:${r.metrics.applications/max*100}%"></div></div><strong>${r.metrics.applications}件</strong></div>`).join('')||'<p class="help mt">比較する行を選択してください。</p>'}</section><section class="card"><h3>選択範囲の数値を確認</h3><div class="analysis-facts mt"><span>Indeed応募単価</span><strong>${yen(model.metrics.cpa)}</strong><span>Indeed費用</span><strong>${yen(model.metrics.spend)}</strong><span>クリック数</span><strong>${n(model.metrics.clicks)}</strong><span>Indeed応募率</span><strong>${pct(model.metrics.cvr)}</strong><span>全経路応募数（照合分）</span><strong>${n(model.values.allApplications)}件</strong><span>全経路応募者数（重複除外）</span><strong>${n(model.values.allPeople)}人</strong><span>全経路応募率（重複除外）</span><strong>${pct(model.values.allPeopleCvr)}</strong><span>全経路応募単価（重複除外）</span><strong>${yen(model.values.allPeopleCpa)}</strong><span>設定範囲内応募者数</span><strong>${n(model.values.ageCount)}人</strong><span>設定範囲内応募者単価</span><strong>${yen(model.values.ageCPA)}</strong><span>設定範囲内応募者割合</span><strong>${pct(model.values.ageShare)}</strong></div><p class="help mt">範囲内応募者は重複を除いて数えます。単価は選択範囲の費用÷範囲内人数、割合は範囲内人数÷年齢判明人数です。</p></section></div>${ageDistributionTables(model.ageDistribution)}${applicantCampaignTable(model.sourceRows||[])}${reportDetails('analysis',routeMetricNote()+caseGroupingControls()+ageReferenceControls(model.values))}`;
}

let analysisTimer,campaignPage=0,campaignSignature='';

function saveCaseGrouping(rule){
 const settings=K.grouping({...K.grouping(S().caseGrouping),...rule});S().caseGrouping=settings;
 if(S().pivotSettings){const {prefix,digitsOnly,digits}=settings;S().pivotSettings.code={prefix,digitsOnly,digits};}
 S().caseCollapsed={};const a=analysisSettings();a.mode=rule.mode==='off'?'jobs':'cases';a.selectedCases=null;H.setPage(0);H.save();H.render();H.toast('案件のまとめ方を保存しました。');
}
export function installReportEvents(){
 document.addEventListener('submit',event=>{
  const form=event.target;if(form.id!=='campaign-keyword-form')return;event.preventDefault();
  try{if(form.dataset.scope!==(H.scope?.()||''))throw Error('会社・支店が変わりました。開き直してください。');const f=new FormData(form);setCampaignKeyword({query:String(f.get('campaignQuery')||''),match:String(f.get('campaignMatch')||'all')});H.save();T.renderKeepingScroll(H,'.campaign-table-scroll',{resetTop:true});}catch(error){H.toast(error.message);}
 });
 document.addEventListener('click',event=>{
  if(!event.target.closest('[data-campaign-keyword-clear]'))return;try{setCampaignKeyword({query:'',match:'all'});H.save();T.renderKeepingScroll(H,'.campaign-table-scroll',{resetTop:true});}catch(error){H.toast(error.message);}
 });
 const saveComparison=()=>{H.save();T.renderKeepingScroll(H,'.campaign-comparison-scroll');};
 const checkComparisonScope=el=>{if(el.closest('[data-campaign-comparison-scope]')?.dataset.campaignComparisonScope!==(H.scope?.()||''))throw Error('会社・支店が変わりました。開き直してください。');};
 document.addEventListener('change',event=>{
  const el=event.target,d=el.dataset;if(!d.campaignCompareBaseline&&d.campaignCompareTarget===undefined)return;
  try{checkComparisonScope(el);if(d.campaignCompareBaseline)setCampaignComparison({baseline:el.value});else{const targets=[...campaignComparisonSettings().targets];targets[Number(d.campaignCompareTarget)]=el.value;setCampaignComparison({targets});}saveComparison();}catch(error){H.toast(error.message);}
 });
 document.addEventListener('click',event=>{
  const el=event.target.closest('[data-campaign-compare-action]');if(!el)return;
  try{checkComparisonScope(el);const action=el.dataset.campaignCompareAction,settings=campaignComparisonSettings();
   if(action==='export'){H.download(current()?.monthRange?'期間内のキャンペーン比較.csv':'同月のキャンペーン比較.csv',C.csvExport(exportCampaignComparisonRows()),'text/csv;charset=utf-8');return;}
   if(action==='toggle')setCampaignComparison({open:!settings.open});
   else if(action==='reset')setCampaignComparison({baseline:'',targets:['']});
   else if(action==='add'&&settings.targets.length<3)setCampaignComparison({targets:[...settings.targets,'']});
   else if(action==='remove'){const targets=settings.targets.filter((_,i)=>i!==Number(el.dataset.index));setCampaignComparison({targets:targets.length?targets:['']});}
   else return;saveComparison();
  }catch(error){H.toast(error.message);}
 });
 document.addEventListener('submit',event=>{
  const form=event.target;if(form.id!=='report-filter-form'||form.dataset.kind!=='campaign')return;event.preventDefault();
  try{if(form.dataset.scope!==H.scope())throw Error('会社・支店が変わりました。開き直してください。');const key=form.dataset.key,column=T.columns.find(c=>c[0]===key),settings=structuredClone(campaignSettings()),rule=T.readFilter(form,column);if(rule)settings.filters[key]=rule;else delete settings.filters[key];H.closeModal();saveCampaignSettings(settings);}catch(error){H.toast(error.message);}
 });
 document.addEventListener('change',event=>{const el=event.target;if(el.dataset.reportKind!=='campaign'||!el.dataset.reportSetting)return;try{const settings=structuredClone(campaignSettings());settings[el.dataset.reportSetting]=el.dataset.reportSetting==='direction'?Number(el.value):el.value;saveCampaignSettings(settings);}catch(error){H.toast(error.message);}});
 document.addEventListener('click',event=>{
  const el=event.target.closest('button');if(!el)return;const d=el.dataset;
  try{
   if(d.campaignPage){campaignPage=Math.max(0,campaignPage+Number(d.campaignPage));T.renderKeepingScroll(H,'.campaign-table-scroll',{resetTop:true});return;}
   if(d.reportKind!=='campaign')return;const settings=structuredClone(campaignSettings());
   if(d.reportSort){settings.direction=d.direction?Number(d.direction):settings.sort===d.reportSort?-settings.direction:d.reportSort==='label'?1:-1;settings.sort=d.reportSort;H.closeModal();saveCampaignSettings(settings);}
   else if(d.reportColumn){const column=T.columns.find(c=>c[0]===d.reportColumn);if(column)H.modal(T.filterDialog('campaign',column,settings.filters[column[0]]||{},H.scope(),H.modalHead,'キャンペーン全体の数値で絞り込みます。'));}
   else if(d.reportRemove){delete settings.filters[d.reportRemove];H.closeModal();saveCampaignSettings(settings);}
   else if(d.reportClear){settings.filters={};saveCampaignSettings(settings);}
  }catch(error){H.toast(error.message);}
 });

 document.addEventListener('submit',event=>{if(event.target.id!=='case-grouping-form')return;event.preventDefault();try{if(event.target.dataset.caseScope!==(H.scope?.()||''))throw Error('会社・支店が変わりました。開き直してください。');const f=new FormData(event.target);saveCaseGrouping({mode:String(f.get('mode')),prefix:String(f.get('prefix')||'c').trim().normalize('NFKC')});}catch(error){H.toast(error.message);}});
 document.addEventListener('click',event=>{const el=event.target.closest('button');if(!el)return;try{if(el.dataset.enableCases){saveCaseGrouping({mode:'code',prefix:el.dataset.enableCases});return;}if(el.dataset.toggleCase){const id=el.dataset.toggleCase,expanded=caseExpanded(id);S().caseCollapsed??={};S().caseCollapsed[id]=expanded;H.save();H.render();return;}if(el.dataset.caseDetails){S().caseDetails=el.dataset.caseDetails==='all';S().caseCollapsed={};H.save();H.render();}}catch(error){H.toast(error.message);}});
 document.addEventListener('submit',event=>{if(!['age-reference-form','campaign-age-form'].includes(event.target.id))return;event.preventDefault();try{const form=event.target;if(form.dataset.ageScope!==H.scope())throw Error('会社・支店が変わりました。開き直してください。');const f=new FormData(form),range={min:String(f.get('min')||''),max:String(f.get('max')||'')};A.parseAgeReference(range);if(form.id==='campaign-age-form'){const name=form.dataset.campaign;S().campaignAgeReferences??={};S().campaignAgeReferences[campaignKey(name)]={campaign:name,...range};H.closeModal();}else S().ageReference=range;H.save();H.render();H.toast('参照する年齢範囲を保存しました。');}catch(error){H.toast(error.message);}});
 document.addEventListener('click',event=>{
  const el=event.target.closest('button');if(!el)return;const d=el.dataset;
  try{
   if(d.editAgeCampaign){editCampaignAge(d.editAgeCampaign);return;}
   if(d.resetAgeCampaign){delete S().campaignAgeReferences[campaignKey(d.resetAgeCampaign)];H.save();H.render();return;}
   if(d.campaignScopeAll||d.campaignCheckAll){
    const kind=d.campaignScopeAll||d.campaignCheckAll;
    if(d.campaignScopeAll)campaignScopeQueries.get(S())?.delete(kind);
    setCampaignSelection(kind,null,{clearFilters:kind==='shared'&&!!d.campaignScopeAll});return;
   }
   if(d.campaignCheckNone){setCampaignSelection(d.campaignCheckNone,[]);return;}
   if(d.analysisSort){const a=analysisSettings();a.sortDir=a.sort===d.analysisSort?-a.sortDir:d.analysisSort==='label'?1:-1;a.sort=d.analysisSort;H.save();H.render();return;}
   if(d.action==='clear-age-reference'){S().ageReference={min:'',max:''};H.save();H.render();return;}
   if(d.action==='manage-imports'){if(document.getElementById('modal')?.open)H.closeModal();H.navigate('setup');H.revealSetupSection('csv-setup');return;}
   if(d.choiceAll){const form=el.closest('#column-form');for(const box of form.querySelectorAll('input[name="choices"]'))box.checked=d.choiceAll==='on';return;}
   if(d.analysisCampaignAll){analysisSettings().campaigns=d.analysisCampaignAll==='on'?null:[];H.save();H.render();return;}
   if(d.analysisPickGroup){const a=analysisSettings();if(a.mode==='campaigns')return;const model=analysisModel(H.entities()),ids=model.rows.filter(r=>r.campaign===d.analysisPickGroup).map(r=>r.id),key=analysisSelectionKey(a),set=new Set(a[key]===null?model.allRows.map(r=>r.id):a[key]);for(const id of ids){if(d.groupSelection==='on')set.add(id);else set.delete(id);}a[key]=[...set];H.save();H.render();return;}
   if(d.analysisSelect){const a=analysisSettings(),key=analysisSelectionKey(a);a[key]=d.analysisSelect==='all'?null:[];H.save();H.render();return;}
   if(d.analysisDrill){const a=analysisSettings();Object.assign(a,{mode:caseEnabled()?'cases':'jobs',campaigns:[d.analysisDrill],selectedJobs:null,selectedCases:null,onlySelected:false});H.save();H.render();return;}
   if(d.action==='export-analysis'){H.download('応募と設定範囲の分析.csv',C.csvExport(exportAnalysisRows(H.entities())),'text/csv;charset=utf-8');}
  }catch(error){H.toast(error.message);}
 });
 document.addEventListener('change',event=>{
  const el=event.target,d=el.dataset;try{
   if(d.agePreset){const form=el.closest('form');form.elements.min.value='';form.elements.max.value=el.value==='under60'?'59':'';return;}
   if(d.combineReposts){S().combineReposts=el.checked;H.setPage(0);H.save();H.render();document.querySelector('[data-combine-reposts]')?.focus({preventScroll:true});return;}
   if(d.campaignPick){const kind=d.campaignPick;if(el.value==='multiple'){if(kind==='shared')S().sharedCampaignPanelOpen=true;else if(kind==='analysis')analysisSettings().campaignOpen=true;else S().jobCampaignPanelOpen=true;H.save();H.render();}else setCampaignSelection(kind,el.value==='all'?null:[el.value.slice(4)]);return;}
   if(d.campaignScopeName){const kind=el.closest('[data-campaign-view]').dataset.campaignView,names=campaignScopeNames(kind),selected=scopeSelection(kind,names),set=new Set(selected===null?names:selected);if(el.checked)set.add(d.campaignScopeName);else set.delete(d.campaignScopeName);setCampaignSelection(kind,[...set],{focusedCampaign:d.campaignScopeName});return;}
   if(d.analysisSetting){analysisSettings()[d.analysisSetting]=d.analysisSetting==='sortDir'?Number(el.value):el.type==='checkbox'?el.checked:el.value;H.save();H.render();}
   else if(d.analysisCampaign){const a=analysisSettings(),names=analysisModel(H.entities()).campaigns,set=new Set(a.campaigns===null?names:a.campaigns);if(el.checked)set.add(d.analysisCampaign);else set.delete(d.analysisCampaign);a.campaigns=[...set];H.save();H.render();}
   else if(d.analysisRow){const a=analysisSettings(),key=analysisSelectionKey(a),all=analysisModel(H.entities()).allRows.map(r=>r.id),set=new Set(a[key]===null?all:a[key]);if(el.checked)set.add(d.analysisRow);else set.delete(d.analysisRow);a[key]=[...set];H.save();H.render();}
  }catch(error){H.toast(error.message);}
 });
 document.addEventListener('toggle',event=>{const d=event.target.dataset||{};if(d.reportDetails&&event.target.isConnected){S().reportDetailsOpen??={};S().reportDetailsOpen[d.reportDetails]=event.target.open;H.save();}if(d.campaignScopePanel&&event.target.isConnected){if(d.campaignScopePanel==='shared')S().sharedCampaignPanelOpen=event.target.open;else if(d.campaignScopePanel==='analysis')analysisSettings().campaignOpen=event.target.open;else S().jobCampaignPanelOpen=event.target.open;H.save();}if(d.ageCampaignPanel){S().ageCampaignPanelOpen=event.target.open;H.save();}},true);
 document.addEventListener('input',event=>{
  const el=event.target;
  if(el.dataset.choiceSearch){
   const match=el.name==='query'?jobTextMatcher(el.value):value=>C.norm(value).includes(C.norm(el.value));
   const form=el.closest('#column-form');let count=0;
   for(const label of form.querySelectorAll('.choice-item')){
    label.hidden=!match(label.dataset.choiceLabel);
    if(!label.hidden)count++;
   }
   form.querySelector('[data-choice-count]').textContent=n(count)+'件の候補';
   return;
  }
  if(el.dataset.campaignScopeSearch){
   const state=S();
   if(!campaignScopeQueries.has(state))campaignScopeQueries.set(state,new Map());
   campaignScopeQueries.get(state).set(el.dataset.campaignScopeSearch,el.value);
   const query=C.norm(el.value);
   for(const label of el.closest('details').querySelectorAll('.analysis-campaign-list label'))label.hidden=!C.norm(label.textContent).includes(query);
   return;
  }
  if(!el.dataset.analysisSearch)return;analysisSettings().query=el.value;H.save();clearTimeout(analysisTimer);const scope=H.scope(),pos=el.selectionStart;analysisTimer=setTimeout(()=>{if(!el.isConnected||scope!==H.scope())return;H.render();const next=document.querySelector('[data-analysis-search]');if(next){next.focus({preventScroll:true});try{next.setSelectionRange(pos,pos);}catch{}}},220);
 });
}
