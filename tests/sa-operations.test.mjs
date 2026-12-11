import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as W from '../dist/workspaces.js';
import * as SA from '../dist/sa-core.js';
import * as UI from '../dist/sa-ui.js';

const brief=()=>({...SA.blankBrief(),definition:'必要資格と通勤圏、勤務時間の希望を確認'});
const observed=()=>({people:'10',qualified:'4',contacted:'8',registered:'6',newRegistered:'5',decided:'2',started:'1',retained:'',newPeople:'7',existingPeople:'2',referrals:'3',spend:'',asOf:'2026-03-10',maturity:'complete',aligned:true,note:'２月の応募者を初回応募先で重複除外。広告費との対応を確認。',definition:brief().definition});
const metric=()=>({...C.metrics({impressions:2000,clicks:200,applications:12,spend:5000}),end:'2026-02-28'});
const forecast=()=>({...SA.forecastFor(W.blankAnalysis()),need:'3',available:'3500'});
const sample=()=>C.makeDataset({id:'feb',name:'example.csv',start:'2026-02-01',end:'2026-02-28',csv:'求人,キャンペーン,表示回数,クリック数,応募数,費用\n事務,事務系,1000,100,2,3000\n製造,製造系,2000,200,4,4000'});

test('operation settings start blank and remain isolated by company, branch, campaign and cohort',()=>{
 const a=W.blankAnalysis(),b=W.blankAnalysis();a.sa.briefs.branch=brief();assert.equal(b.sa.briefs.branch,undefined);
 const one=SA.scopeId('事務系'),two=SA.scopeId('製造系'),d=sample();a.datasets=[d];
 assert.equal(C.totals(SA.scopeRows(d,one)).spend,3000);assert.equal(C.totals(SA.scopeRows(d,two)).applications,4);
 a.sa.observations[SA.observationKey(d.id,one)]=observed();
 assert.equal(SA.observationFor(a,d.id,two),null);assert.equal(SA.observationFor(a,'another',one),null);assert.equal(SA.observationFor(a,d.id,'branch'),null);
 assert.equal(SA.briefFor(a,one).definition,'');
 const old=W.blankAnalysis();delete old.sa;W.normalizeAnalysis(old);assert.equal(old.sa.tab,'simulation');assert.deepEqual(old.sa.observations,{});
});
test('funnel uses people, never substitutes media application events, and preserves unknown versus zero',()=>{
 const o=observed(),m=SA.funnelMetrics(o,metric(),brief());
 assert.equal(m.people,10);assert.equal(m.rows.find(x=>x.key==='qualified').rate,.4);assert.equal(m.rows.find(x=>x.key==='qualified').cost,1250);
 assert.equal(m.unknownOrigin,1);assert.equal(m.uniqueDifference,2);assert.equal(m.rows.find(x=>x.key==='retained').count,null);
 o.retained='0';let r=SA.funnelMetrics(o,metric(),brief()).rows.find(x=>x.key==='retained');assert.equal(r.count,0);assert.equal(r.rate,0);assert.equal(r.cost,null);
 o.aligned=false;r=SA.funnelMetrics(o,metric(),brief()).rows.find(x=>x.key==='qualified');assert.equal(r.count,4);assert.equal(r.rate,null);assert.equal(r.cost,null);
});
test('valid application definition is captured with its observation and never inferred from age or statuses',()=>{
 const o=observed();SA.validateObservation(o,brief());
 const changed={...brief(),definition:''};assert.equal(SA.funnelMetrics(o,metric(),changed).rows.find(x=>x.key==='qualified').count,4);
 assert.equal(SA.reversePlan(forecast(),o,metric(),changed).ready,true);
 o.definition='';assert.throws(()=>SA.validateObservation(o,brief()));
 o.definition='５９歳以下';assert.throws(()=>SA.validateObservation(o,brief()));
 assert.equal(SA.funnelMetrics(o,metric(),brief()).rows.find(x=>x.key==='qualified').count,null);
});
test('reverse calculation uses rounded people and corresponding cost with explicit confirmed follow-up',()=>{
 const f=forecast(),o=observed(),r=SA.reversePlan(f,o,metric(),brief());
 assert.equal(r.ready,true);assert.equal(r.rate,.4);assert.equal(r.unitCost,500);assert.equal(r.requiredPeople,8);assert.equal(r.budget,4000);assert.equal(r.gap,500);
 o.maturity='ongoing';assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
 o.maturity='complete';o.aligned=false;assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
 o.aligned=true;o.asOf='2026-02-10';assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
 o.asOf='2026-03-10';o.qualified='0';assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
 o.qualified='';assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
});
test('net working-person target adds confirmed endings; hypothetical rates need their own source',()=>{
 const o=observed(),f={...forecast(),targetStage:'started',needType:'net',expectedEnds:''};assert.equal(SA.reversePlan(f,o,metric(),brief()).ready,false);
 f.expectedEnds='2';const r=SA.reversePlan(f,o,metric(),brief());assert.equal(r.target,5);assert.equal(r.requiredPeople,50);assert.equal(r.budget,25000);
 const assumed={...f,mode:'assumption',rate:'20',unitCost:'400',assumption:'',expectedEnds:'0'};
 assert.equal(SA.reversePlan(assumed,null,metric(),brief()).ready,false);assumed.assumption='顧客と検討する仮の到達率';
 assert.equal(SA.reversePlan(assumed,null,metric(),brief()).budget,6000);
 assert.throws(()=>SA.validateForecast({...assumed,rate:'101'}));assert.throws(()=>SA.validateForecast({...assumed,targetStage:'qualified'}));
});
test('inconsistent cohort counts and malformed dates cannot be saved or restored',()=>{
 for(const change of [{people:'1.5'},{qualified:'11'},{newPeople:'9',existingPeople:'2'},{newRegistered:'7'},{asOf:''},{definition:''}])assert.throws(()=>SA.validateObservation({...observed(),...change},brief()));
 const data=W.blankAnalysis();data.datasets=[sample()];data.sa.observations[SA.observationKey('feb','branch')]={...observed(),asOf:'2026-02-10'};
 assert.throws(()=>SA.validateSA(data));
});
test('post-change evidence excludes straddling periods without prorating and keeps historical metrics intact',()=>{
 const data=W.blankAnalysis(),e={key:'ref:test:one',latest:{title:'作業'},history:[{datasetId:'old',start:'2026-01-01',end:'2026-01-31',impressions:1000,clicks:200,applications:0,spend:8000},{datasetId:'straddled',start:'2026-02-01',end:'2026-02-28',impressions:1000,clicks:180,applications:0,spend:6000},{datasetId:'after',start:'2026-03-01',end:'2026-03-10',impressions:100,clicks:10,applications:0,spend:200}]};
 data.sa.jobFacts[e.key]={...SA.jobFactFor(data,e.key),changedOn:'2026-02-15',changeNote:'勤務時間の訴求を更新'};
 const r=SA.judgmentEvidence(e,['old','straddled','after'],data,'2026-03-10');assert.equal(r.metrics.clicks,10);assert.equal(r.omitted,2);assert.equal(C.periodMetrics(e,['old','straddled','after']).clicks,390);
 const none=SA.judgmentEvidence(e,['straddled'],data,'2026-02-28');assert.equal(none.metrics.clicks,0);assert.equal(C.classify(none.metrics,{clickThreshold:100,wasteSpend:3000,minApps:3,cvr:.01,targetCPA:3000}).id,'watch');
});
test('only confirmed cross-placement or a reasoned, unexpired strategic hold protects a review candidate',()=>{
 const data=W.blankAnalysis(),e={key:'one'},base={id:'review',label:'構成見直し候補',reason:'応募なし'},evidence={changed:false};
 let f=SA.jobFactFor(data,e.key);f.referral='possible';data.sa.jobFacts[e.key]=f;assert.equal(SA.contextualDecision(base,e,data,evidence,'2026-03-10').id,'review');
 f.referral='confirmed';f.referralNote='別の事務案件を案内でき、希望も確認した';f.verifiedAt='2026-03-10';SA.validateJobFact(f);assert.equal(SA.contextualDecision(base,e,data,evidence,'2026-03-10').id,'watch');
 f.referralNote='若い方に紹介できる';assert.equal(SA.contextualDecision(base,e,data,evidence,'2026-03-10').id,'review');
 f.referral='none';f.strategic=true;f.strategyReason='新規取引先の充足を検証';f.strategyUntil='2026-03-20';assert.equal(SA.contextualDecision(base,e,data,evidence,'2026-03-10').id,'watch');assert.equal(SA.contextualDecision(base,e,data,evidence,'2026-03-21').id,'review');
});
test('composition counts ad drafts and recorded coverage, without manufacturing missing categories or cases',()=>{
 const a={latest:{pref:'県',city:'市',category:'事務'}},b={latest:{pref:'県',city:'市',category:'事務'}},c={latest:{pref:'',city:'',category:''}};
 const r=SA.compositionDiversity({active:[a,b,c],kept:[a,c]});assert.deepEqual(r.before,{drafts:3,areas:1,categories:1,areaMissing:1,categoryMissing:1});assert.equal(r.after.drafts,2);assert.equal(r.after.categories,1);
});
test('business and duration arithmetic uses explicit inputs, and pace is unavailable for incomplete cost coverage',()=>{
 assert.equal(SA.economics({billHourly:'2000',hoursMonth:'160',durationMonth:'3',workers:'2'}).gross,null);
 const e=SA.economics({billHourly:'2000',hoursMonth:'160',durationMonth:'3',workers:'2',grossMonth:'50000'});assert.equal(e.revenue,1920000);assert.equal(e.gross,300000);
 assert.equal(SA.economics({billHourly:'2000'}).revenuePerPerson,null);
 assert.equal(SA.economics({grossMonth:'-1000',durationMonth:'3',workers:'2'}).gross,-6000);
 const p=SA.budgetPace({monthly:100000,spent:50000,lastDate:'2026-11-10',warning:''});assert.equal(p.projected,150000);assert.equal(p.remainingDaily,2500);assert.equal(p.shortfall,50000);
 assert.equal(SA.budgetPace({monthly:100000,spent:50000,lastDate:'2026-11-10',warning:'期間不足'}).ready,false);
 assert.deepEqual(SA.concentration({start:'2026-11-10',end:'2026-11-19'},100000),{days:10,daily:10000,total:100000});
});
test('actions distinguish proposals from completed changes and preserve immutable before/after history',()=>{
 const a={id:'a',scope:'branch',kind:'proposal',status:'draft',audience:'internal',title:'条件を確認',date:'2026-03-10',due:'',owner:'',evidence:'',change:'',evaluation:'',result:''};SA.validateAction(a);
 assert.throws(()=>SA.validateAction({...a,status:'implemented'}));assert.throws(()=>SA.validateAction({...a,status:'reviewed',owner:'担当',due:'2026-03-20',evaluation:'クリックと応募を確認'}));
 const sa=SA.blankSA(),next={...a,title:'対応を合意'};SA.recordChange(sa,{type:'action',key:a.id,before:a,after:next,at:'2026-03-10T01:00:00Z',id:'h'});a.title='その後の変更';next.title='後日';assert.equal(sa.history[0].before.title,'条件を確認');assert.equal(sa.history[0].after.title,'対応を合意');
});
test('operation pages render empty, campaign-scoped and saved-cohort states without importing customer records',()=>{
 const state=W.blankAnalysis();UI.configure({state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/branch',place:()=> '例の会社／支店',entities:()=>C.entities(state.datasets)});
 assert.match(UI.page([]),/支店全体の改善シミュレーション/);state.sa.tab='outcomes';assert.match(UI.page([]),/広告実績がありません/);
 const d=sample();state.datasets=[d];state.current=d.id;state.sa.briefs.branch=brief();state.sa.observations[SA.observationKey(d.id,'branch')]=observed();state.sa.forecasts.branch={...forecast(),targetStage:'newRegistered'};
 const html=UI.page(C.entities(state.datasets));assert.match(html,/必要な応募者数/);assert.match(html,/仮定で試す/);assert.match(html,/この確認実績に適用する有効応募の定義/);
 state.sa.tab='jobs';assert.match(UI.page(C.entities(state.datasets)),/基準以上・応募あり/);state.sa.tab='actions';assert.match(UI.page(C.entities(state.datasets)),/施策・確認事項を記録/);
 SA.validateSA(state);
});
