import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as Sim from '../dist/simulation.js';
import * as UI from '../dist/simulation-ui.js';
import * as F from '../dist/features.js';
import * as C from '../dist/core.js';
import * as W from '../dist/workspaces.js';

const source=()=>({id:'nov',name:'架空.csv',start:'2026-11-01',end:'2026-11-12',spend:300000,available:true});
const observation=()=>({...Sim.blankObservation(),people:'100',counts:{...Sim.blankObservation().counts,decided:'5'},asOf:'2026-11-13',status:'complete',aligned:true,note:'全経路の同じ応募者を重複除外。対応する費用を確認。'});
const plan=()=>({...Sim.blankPlan('nov'),target:'8',budget:'300000',constantCost:true});
const calc=(p={},o={},s={})=>Sim.calculate({...plan(),...p},{...observation(),...o},{...source(),...s});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('the screenshot input calculates without registered actuals, cohort checks or an assumption checkbox',()=>{
 const p={...Sim.blankPlan('example'),basis:'input',scenarioCPA:'7000',scenarioRate:'10',target:'10',budget:'500000'};
 const m=Sim.calculate(p,Sim.blankObservation(),{id:'example',available:true,start:'2026-11-01',end:'2026-11-12',spend:539766});
 assert.equal(m.ready,true);assert.equal(m.inputOnly,true);const trial=m.scenarios.find(row=>row.id==='both');assert.equal(trial.people,100);assert.equal(trial.spend,700000);assert.equal(trial.outcomes,10);assert.equal(trial.gap,200000);assert.equal(m.cpa,null);assert.equal(m.rate,null);assert.equal(m.scenarios[0].possible,false);
 const fixed=Sim.calculate({...p,mode:'budget'},Sim.blankObservation(),{available:false});assert.equal(fixed.ready,true);near(fixed.scenarios[3].people,500000/7000);near(fixed.scenarios[3].outcomes,50000/7000);
});
test('the simple calculator explains missing fields and distinguishes a known zero from a missing value',()=>{
 const p={...Sim.blankPlan('manual'),basis:'input'},blank=Sim.blankObservation();
 const empty=Sim.calculate(p,blank,{});assert.equal(empty.ready,false);assert.deepEqual(empty.missingFields.map(item=>item.field).sort(),['p_scenarioCPA','p_scenarioRate','p_target'].sort());
 const ready={...p,scenarioCPA:'7000',scenarioRate:'0',target:'10'};const zero=Sim.calculate(ready,blank,{});assert.equal(zero.ready,true);assert.equal(zero.scenarios[3].possible,false);assert.match(zero.scenarios[3].reason,/０％/);
 const achieved=Sim.calculate({...ready,target:'0'},blank,{});assert.equal(achieved.scenarios[3].spend,0);assert.equal(achieved.scenarios[3].people,0);
 const fixed=Sim.calculate({...ready,mode:'budget',budget:'0'},blank,{});assert.equal(fixed.scenarios[3].outcomes,0);assert.equal(fixed.scenarios[3].people,0);
 const people=Sim.calculate({...p,goal:'people',scenarioCPA:'7000',target:'10'},blank,{});assert.equal(people.ready,true);assert.equal(people.scenarios[3].spend,70000);
 assert.throws(()=>Sim.calculate({...ready,scenarioRate:'101'},blank,{}));
});
test('unused advanced settings do not block a simple budget trial',()=>{
 const p={...Sim.blankPlan('manual'),basis:'input',mode:'budget',scenarioCPA:'7000',scenarioRate:'10',budget:'500000',target:'0.5',reserve:'1000000',assumedRate:'101'};
 const m=Sim.calculate(p,Sim.blankObservation(),{});assert.equal(m.ready,true);near(m.scenarios[3].outcomes,50000/7000);assert.throws(()=>Sim.calculate({...p,mode:'target'},Sim.blankObservation(),{}));
});
test('independent input trials preserve hypothetical provenance and do not overwrite branch observation records',()=>{
 const p={...Sim.blankPlan('nov'),editor:'simple',basis:'input',scenarioCPA:'7000',scenarioRate:'10',target:'10'},o=observation();
 const snapshot={plan:structuredClone(p),observation:Sim.blankObservation(),source:{id:'nov',name:'入力した数値のみ',files:[],start:'',end:'',spend:null,available:false}};
 const a={id:'input',at:'2026-11-16T10:00:00Z',title:'試算',owner:'担当',action:'条件を確認する',evaluation:'同じ数え方で確認',due:'2026-11-30',variant:'both',snapshot,priorityName:'',place:'架空支店',planPeriod:'month:2026-11'};
 const book={...Sim.blankBook(),observations:{nov:o},plans:{'month:2026-11':p},agreements:[a]};Sim.validateBook(book);assert.equal(book.observations.nov.people,'100');assert.equal(book.agreements[0].snapshot.observation.people,'');assert.equal(Sim.calculate(snapshot.plan,snapshot.observation,snapshot.source).scenarios[3].spend,700000);
 const root=W.emptyRoot();W.activeData(root).branchSimulation=book;F.validateState(W.activeData(JSON.parse(JSON.stringify(root))));
});
test('a first-time user gets an input-only calculator even before importing a CSV',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());UI.configure({state:()=>state,datasets:()=>[],scope:()=> 'new/company',place:()=> '架空会社／支店'});const html=UI.page();assert.match(html,/実績が未登録でも/);assert.match(html,/data-sim-editor="simple"/);assert.match(html,/応募１人を集める費用/);assert.doesNotMatch(html,/name="p_constantCost"|name="o_asOf"|name="p_basis"/);
});
test('target planning compares four conditions and exposes exact budget-fixed improvement levels',()=>{
 const m=calc({scenarioCPA:'1875',scenarioRate:'8'});assert.equal(m.ready,true);assert.equal(m.cpa,3000);assert.equal(m.rate,.05);near(m.requiredRate,.08);assert.equal(m.allowedCPA,1875);assert.equal(m.forwardAtCurrent,5);
 const rows=Object.fromEntries(m.scenarios.map(row=>[row.id,row]));assert.equal(rows.current.people,160);assert.equal(rows.current.spend,480000);assert.equal(rows.current.gap,180000);
 assert.equal(rows.ads.people,160);assert.equal(rows.ads.spend,300000);assert.equal(rows.funnel.people,100);assert.equal(rows.funnel.spend,300000);assert.equal(rows.both.people,100);assert.equal(rows.both.spend,187500);
});
test('fixed-budget mode retains fractional expectations rather than rounding a forecast into an actual person',()=>{
 const m=calc({mode:'budget',budget:'300000',scenarioCPA:'1875',scenarioRate:'8'}),rows=m.scenarios;
 assert.equal(rows[0].people,100);assert.equal(rows[0].outcomes,5);assert.equal(rows[1].outcomes,8);assert.equal(rows[2].outcomes,8);near(rows[3].outcomes,12.8);assert.ok(rows.every(row=>row.spend===300000));assert.equal(m.needed,null);assert.equal(m.requiredRate,null);assert.equal(m.allowedCPA,null);
});
test('suggested budget-fixed improvements still fit after whole-person and whole-yen rounding',()=>{
 const first=calc({target:'1',budget:'10000'});near(first.requiredRate,1/3);
 const applyRate=calc({target:'1',budget:'10000',scenarioRate:String(Math.ceil(first.requiredRate*1000000-1e-9)/10000)});assert.ok(applyRate.scenarios[2].spend<=10000);
 const uneven=calc({basis:'assumption',assumedCPA:'3000',assumedRate:'7.5',assumption:'端数を含む到達率'});near(uneven.allowedCPA,300000/107);
 const applyCPA=calc({basis:'assumption',assumedCPA:'3000',assumedRate:'7.5',assumption:'端数を含む到達率',scenarioCPA:String(Math.floor(uneven.allowedCPA*100)/100)});assert.ok(applyCPA.scenarios[1].spend<=300000);
 assert.equal(calc({budget:'0'}).requiredRate,null);assert.equal(calc({budget:'1000'}).requiredRate,null);
});
test('unknown intermediate stages do not block a directly observed applicant-to-decision rate',()=>{
 const m=calc();assert.equal(m.ready,true);const rows=m.metrics.rows;assert.equal(rows.find(row=>row.key==='interview').count,null);assert.equal(rows.find(row=>row.key==='decided').stepRate,null);assert.equal(rows.find(row=>row.key==='decided').rate,.05);
});
test('new registration is a separate new-applicant subset, not a mandatory stage before interviews',()=>{
 const o={...observation(),tracked:['newRegistered','contact','interview','decided'],newPeople:'40',counts:{...observation().counts,newRegistered:'30',contact:'80',interview:'20'}};
 const m=Sim.observationMetrics(o,source());near(m.rows.find(row=>row.key==='newRegistered').stepRate,.75);near(m.rows.find(row=>row.key==='newRegistered').rate,.3);near(m.rows.find(row=>row.key==='interview').stepRate,.25);
 assert.throws(()=>Sim.validateObservation({...o,newPeople:'20'}));const missing=Sim.observationMetrics({...o,newPeople:''},source());assert.equal(missing.rows.find(row=>row.key==='newRegistered').stepRate,null);assert.equal(missing.rows.find(row=>row.key==='newRegistered').rate,.3);
});
test('changing one known stage holds later rates constant and cannot mix a new-registration branch into all decisions',()=>{
 const o={...observation(),tracked:['contact','interview','referred','decided'],counts:{...observation().counts,contact:'60',interview:'30',referred:'15'}};
 const m=calc({lever:'interview',scenarioRate:'75'},o);assert.equal(m.ready,true);near(m.changedRate,.075);assert.equal(m.scenarios[2].people,107);assert.equal(m.scenarios[2].spend,321000);
 const bad=calc({lever:'newRegistered',scenarioRate:'80'},{...o,tracked:[...o.tracked,'newRegistered'],newPeople:'40',counts:{...o.counts,newRegistered:'20'}});assert.equal(bad.ready,false);
 const zero=calc({lever:'contact',scenarioRate:'30'},{...observation(),tracked:['contact','decided'],counts:{...observation().counts,contact:'0',decided:'0'}});assert.equal(zero.ready,false);
});
test('editing several process rates compounds only the relevant path and preserves other transitions',()=>{
 const o={...observation(),tracked:['contact','interview','referred','decided'],counts:{...observation().counts,contact:'60',interview:'30',referred:'15'}};
 const p={mode:'budget',lever:'stages',scenarioRates:{contact:'80',interview:'75'}};const m=calc(p,o);assert.equal(m.ready,true);near(m.changedRate,.1);near(m.scenarios[3].outcomes,10);
 const middle=Sim.adjustedReach(m.metrics,'interview',p.scenarioRates);near(middle.rate,.6);
 const unchanged=calc({lever:'stages',scenarioRates:{}},o);near(unchanged.changedRate,.05);
 assert.equal(calc({lever:'stages',scenarioRates:{newRegistered:'80'}},o).ready,false);
 assert.equal(calc({lever:'stages',scenarioRates:{interview:'75'}}).ready,false);
 const partial=calc({lever:'stages',scenarioRates:{contact:'80'}},{...observation(),tracked:['contact','decided'],counts:{...observation().counts,contact:'60'}});assert.equal(partial.ready,true);near(partial.changedRate,1/15);
});
test('process rates can recover a measured zero final stage without inventing missing intermediate rates',()=>{
 const o={...observation(),tracked:['contact','interview','referred','decided'],counts:{...observation().counts,contact:'60',interview:'30',referred:'15',decided:'0'}};
 const m=calc({lever:'stages',scenarioRates:{decided:'50'}},o);assert.equal(m.ready,true);near(m.changedRate,.075);assert.equal(m.scenarios[0].possible,false);assert.equal(m.scenarios[3].people,107);
 assert.equal(calc({lever:'stages',scenarioRates:{decided:'50'}},{counts:{...observation().counts,decided:'0'}}).ready,false);
 const newer={...observation(),tracked:['newRegistered'],newPeople:'40',counts:{...observation().counts,newRegistered:'20'}};
 const reg=calc({goal:'newRegistered',lever:'stages',scenarioRates:{newRegistered:'75'}},newer);near(reg.changedRate,.3);
 assert.throws(()=>calc({lever:'stages',scenarioRates:{decided:'101'}}));assert.throws(()=>calc({scenarioRates:[]}));
});
test('plus and minus use explicit current values, clamp boundaries and do not invent an unknown baseline',()=>{
 assert.equal(Sim.stepValue('',1,100,{base:3000}),3100);assert.equal(Sim.stepValue('3000',-1,100),2900);assert.equal(Sim.stepValue('0',-1,1),0);assert.equal(Sim.stepValue('100',1,.5,{max:100}),100);assert.equal(Sim.stepValue('.1',1,.2),.3);assert.equal(Sim.stepValue('',1,1,{base:0}),1);assert.throws(()=>Sim.stepValue('',1,100));
});
test('budget suggestions account for the values currently being tried',()=>{
 const m=calc({scenarioCPA:'1500',scenarioRate:'10'});near(m.requiredChangedRate,.04);assert.equal(m.allowedChangedCPA,3750);
 const rate=calc({scenarioCPA:'1500',scenarioRate:String(m.requiredChangedRate*100)});assert.ok(rate.scenarios[3].spend<=300000);
});
test('unknown, recorded zero and untracked counts stay distinct and zero conversion never becomes an infinite budget',()=>{
 const unknown=calc({}, {counts:{...observation().counts,decided:''}});assert.equal(unknown.ready,false);assert.equal(unknown.rate,null);
 const zero=calc({scenarioRate:'10'},{counts:{...observation().counts,decided:'0'}});assert.equal(zero.ready,true);assert.equal(zero.rate,0);assert.equal(zero.scenarios[0].possible,false);assert.equal(zero.scenarios[0].spend,null);assert.equal(zero.scenarios[2].people,80);assert.equal(zero.scenarios[2].spend,240000);
 const untracked=calc({}, {tracked:[]});assert.equal(untracked.ready,false);assert.equal(untracked.rate,null);
 const achieved=calc({target:'0'},{counts:{...observation().counts,decided:'0'}});assert.equal(achieved.scenarios[0].people,0);assert.equal(achieved.scenarios[0].spend,0);
});
test('goals mean remaining people unless explicitly set to whole-period targets and past reference outcomes are never subtracted automatically',()=>{
 assert.equal(calc().needed,8);assert.equal(calc({targetType:'period',achieved:'5'}).needed,3);assert.equal(calc({targetType:'period',achieved:'10'}).needed,0);assert.equal(calc({targetType:'period'}).ready,false);assert.equal(calc({target:''}).ready,false);
});
test('actual conversion needs aligned completed follow-up, while manual assumptions require their own rationale',()=>{
 assert.equal(calc({}, {status:'ongoing'}).ready,false);assert.equal(calc({}, {aligned:false,note:''}).ready,false);assert.equal(calc({}, {asOf:'2026-11-02'}).ready,false);assert.equal(calc({}, {},{available:false}).ready,false);
 const p={basis:'assumption',assumedCPA:'3000',assumedRate:'5',assumption:'顧客と相談した仮の率・単価'};
 assert.equal(calc(p,{...Sim.blankObservation()},{available:false}).ready,true);assert.equal(calc({...p,assumption:''}).ready,false);assert.equal(calc({...p,assumedRate:''}).ready,false);assert.equal(calc({...p,constantCost:false}).ready,false);
});
test('applicant goals need no completed post-application process and never substitute media application-event counts',()=>{
 const m=calc({goal:'people',target:'120'},{status:'ongoing',tracked:[],counts:Sim.blankObservation().counts});assert.equal(m.ready,true);assert.equal(m.rate,1);assert.equal(m.scenarios[0].people,120);assert.equal(m.scenarios[0].spend,360000);
 const missing=calc({goal:'people'},{people:'',tracked:[],counts:Sim.blankObservation().counts});assert.equal(missing.ready,false);
});
test('Indeed-cost reference and full-route cost are explicit and full-route cost never silently falls back to Indeed spend',()=>{
 assert.equal(calc().metrics.referenceCost,true);const full=calc({}, {costScope:'total',spend:'400000'});assert.equal(full.cpa,4000);assert.equal(full.metrics.referenceCost,false);assert.equal(calc({}, {costScope:'total',spend:''}).ready,false);
 assert.equal(calc({}, {},{spend:0}).ready,false);assert.equal(calc({basis:'assumption',assumedCPA:'1000',assumedRate:'5',assumption:'仮の有料掲載条件'}, {},{spend:0}).ready,true);
});
test('priority-case reserves are inside the branch budget and cannot double-subtract or change the common conversion',()=>{
 const p={mode:'budget',priorityName:'優先する案件',reserve:'50000',priorityReason:'締切が近い'};const m=calc(p);assert.equal(m.scenarios[0].spend,300000);assert.equal(m.scenarios[0].outcomes,5);assert.throws(()=>calc({...p,reserve:'400000'}));assert.throws(()=>calc({...p,priorityName:''}));
});
test('invalid counts, subgroup definitions and unsafe amounts cannot be saved',()=>{
 for(const value of ['-1','0.5','NaN',true])assert.throws(()=>Sim.validateObservation({...observation(),people:value}));
 assert.throws(()=>Sim.validateObservation({...observation(),tracked:['contact','decided'],counts:{...observation().counts,contact:'3'}}));
 assert.throws(()=>Sim.validateObservation({...observation(),tracked:['qualified'],counts:{...observation().counts,qualified:'10'}}));
 assert.throws(()=>calc({scenarioRate:'101'}));assert.throws(()=>calc({budget:'-1'}));assert.throws(()=>calc({scenarioCPA:'Infinity'}));assert.throws(()=>calc({budget:1e13}));
});
test('rounding is conservative for fractional counts and expenses, and impossible huge results remain unavailable',()=>{
 const m=calc({basis:'assumption',assumedCPA:'3000.01',assumedRate:'30',assumption:'端数の例',target:'1'});assert.equal(m.scenarios[0].people,4);assert.equal(m.scenarios[0].spend,12001);
 const small=calc({basis:'assumption',assumedCPA:'0.000000000001',assumedRate:'100',assumption:'端数の例',target:'1'});assert.equal(small.scenarios[0].spend,1);
 const huge=calc({basis:'assumption',assumedCPA:'3000',assumedRate:'1e-300',assumption:'極小率の確認'});assert.equal(huge.scenarios[0].possible,false);assert.equal(huge.scenarios[0].spend,null);
});
function account(){
 const state=W.normalizeAnalysis(W.blankAnalysis()),ds=C.makeDataset({id:'nov',name:'架空全支店.csv',start:'2026-11-01',end:'2026-11-12',csv:'求人,キャンペーン,表示回数,クリック数,応募数,費用\n事務,A,1000,100,10,150000\n作業,B,1000,100,10,150000'});
 ds.parts=[{name:'架空その１.csv'},{name:'架空その２.csv'}];state.datasets=[ds];state.current=ds.id;state.sharedCampaigns=['A'];state.branchSimulation={...Sim.blankBook(),observations:{nov:observation()},plans:{'month:2026-11':{...plan(),editor:'advanced'}}};return {state,ds};
}
test('simulation uses the whole branch independent of report campaign filters and can reference a different completed period',()=>{
 const {state,ds}=account();UI.configure({state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/branch',place:()=> '架空会社／支店'});const html=UI.page();assert.match(html,/架空その１.csv/);assert.match(html,/架空その２.csv/);assert.match(html,/支店全体/);assert.match(html,/¥480,000/);assert.match(html,/Indeed費用を全経路の人数で割った参考値/);assert.ok(!html.includes('¥240,000'));
 const old={...ds,id:'oct',start:'2026-10-01',end:'2026-10-31'};state.datasets.push(old);state.branchSimulation.observations.oct={...observation(),asOf:'2026-11-01'};state.branchSimulation.plans['month:2026-11'].referenceId='oct';UI.configure({state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/branch',place:()=> '架空会社／支店'});assert.match(UI.page(),/2026-10-01〜2026-10-31/);
});
test('monthly plans survive cumulative CSV replacement but missing saved reference periods do not silently borrow new counts',()=>{
 const {state,ds}=account();state.datasets=[{...ds,id:'replacement',end:'2026-11-30'}];state.current='replacement';assert.equal(Sim.periodKey(state.datasets[0]),'month:2026-11');UI.configure({state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/branch',place:()=> '架空会社／支店'});const html=UI.page();assert.match(html,/保存した参照元は現在利用できません/);assert.match(html,/選択した広告実績がありません/);
});
test('saved agreements keep immutable original conditions and branch-isolated backups validate without restoring global qualified report columns',()=>{
 const {state,ds}=account();delete ds.parts;const snapshot={plan:plan(),observation:observation(),source:source()},a={id:'one',at:'2026-11-13T09:00:00Z',title:'次回の決定目標',owner:'担当者',action:'面談の設定方法を確認',evaluation:'同じ対象期間で確認',due:'2026-11-30',variant:'current',snapshot:structuredClone(snapshot),priorityName:'',place:'架空支店',planPeriod:'month:2026-11'};
 state.branchSimulation.agreements.push(a);state.branchSimulation.observations.nov.counts.decided='10';assert.equal(Sim.calculate(a.snapshot.plan,a.snapshot.observation,a.snapshot.source).rate,.05);
 const root=W.emptyRoot();W.selectedBranch(root).data=state;const restored=JSON.parse(JSON.stringify(root));F.validateState(W.activeData(restored));assert.equal(W.activeData(restored).branchSimulation.agreements[0].snapshot.observation.counts.decided,'5');assert.equal(W.activeData(W.emptyRoot()).branchSimulation,undefined);
 const legacy=structuredClone(a);delete legacy.snapshot.plan.scenarioRates;Sim.validateBook({...state.branchSimulation,agreements:[legacy]});
 const newer=structuredClone(a);newer.snapshot.plan.lever='stages';newer.snapshot.plan.scenarioRates={decided:'50'};newer.snapshot.observation.tracked=['contact','interview','referred','decided'];Object.assign(newer.snapshot.observation.counts,{contact:'60',interview:'30',referred:'15'});Sim.validateBook({...state.branchSimulation,agreements:[newer]});assert.equal(newer.snapshot.plan.scenarioRates.decided,'50');
 assert.throws(()=>Sim.validateBook({...state.branchSimulation,agreements:[{...a,owner:''}]}));assert.throws(()=>Sim.validateBook({...state.branchSimulation,agreements:[a,a]}));
});
