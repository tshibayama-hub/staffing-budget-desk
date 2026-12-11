import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as M from '../dist/months.js';
import * as W from '../dist/workspaces.js';
import * as A from '../dist/applicants.js';
import * as F from '../dist/features.js';
import * as SA from '../dist/sa-core.js';

let seq=0;const id=()=> 'snapshot-'+(++seq),now='2026-04-16T04:00:00Z';
const make=(key,start,end,{apps=1,spend=1000,title='事務 c100',hash=''}={})=>({...C.makeDataset({id:key+start,name:key+'.csv',start,end,csv:`求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募開始数,応募数,費用\n${title},事務,${key},https://example.test/${key},1000,100,${apps},${apps},${spend}`}),contentHash:hash});
const apply=(state,input,opts={})=>M.applyAds(state,M.prepareAds(state,input,{idFactory:id,now,...opts}),{confirmEarlier:!!opts.confirmEarlier});
const record=(letter,date,status='未対応')=>({id:letter.repeat(64),recordNo:1,received:date+' 10:00:00',date,url:'https://example.test/a',workId:'',campaignCode:'',management:'',title:'事務',route:'Indeed',status,age:40,ageSource:'CSV記載年齢',tokens:[letter.repeat(64)]});
const applicants=(key,rows)=>({id:key,name:key+'.csv',encoding:'UTF-8',importedAt:now,rows});

test('three split files become one monthly period; rates and the three-level report use every part exactly once',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());apply(state,[make('a','2026-04-01','2026-04-10',{apps:2,spend:3000}),make('b','2026-04-01','2026-04-10',{apps:0,spend:5000}),make('c','2026-04-01','2026-04-10',{apps:1,spend:4000})]);
 assert.equal(state.datasets.length,1);const d=state.datasets[0];assert.equal(d.parts.length,3);assert.equal(d.rows.length,3);assert.equal(C.totals(d.rows).spend,12000);assert.equal(C.totals(d.rows).cpa,4000);assert.equal(C.totals(d.rows).cvr,3/300);
 state.caseGrouping={mode:'code',prefix:'c'};state.analysisSettings.mode='cases';const entities=C.entities(state.datasets);F.configure({state:()=>state,datasets:()=>state.datasets,evalIds:()=>M.evaluationIds(state),entities:()=>entities});F.invalidate();const m=F.analysisModel(entities);assert.equal(m.rows.length,1);assert.equal(m.rows[0].jobs.length,3);assert.equal(m.metrics.spend,12000);assert.equal(m.metrics.applications,3);
});

test('longer cumulative updates replace a month atomically, retain prior months, and do not reuse follow-up confirmations',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());apply(state,[make('a','2026-03-01','2026-03-31',{spend:6000}),make('a','2026-04-01','2026-04-10',{spend:3000})]);const oldId=state.current;state.sa.observations[SA.observationKey(oldId,'branch')]={people:'1'};
 apply(state,[make('a','2026-04-01','2026-04-15',{apps:3,spend:7000})]);assert.equal(state.datasets.length,2);assert.notEqual(state.current,oldId);assert.equal(state.datasets.find(d=>d.id===state.current).end,'2026-04-15');assert.equal(C.totals(state.datasets.find(d=>d.id===state.current).rows).spend,7000);assert.equal(state.previous,state.datasets.find(d=>d.month==='2026-03').id);assert.deepEqual(M.evaluationIds(state),[state.current]);assert.equal(SA.observationFor(state,state.current),null);assert.equal(SA.observationFor(state,oldId).people,'1');
 for(let day=16;day<=25;day++)apply(state,[make('a','2026-04-01',`2026-04-${day}`,{spend:day*1000})]);assert.equal(state.datasets.length,2);assert.equal(state.datasets.find(d=>d.month==='2026-04').parts.length,1);assert.equal(state.datasets.reduce((sum,d)=>sum+d.rows.length,0),2);
});

test('a third older month never wins by upload order; history is included in decisions only when explicitly selected',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());apply(state,[make('a','2026-04-01','2026-04-15')]);apply(state,[make('a','2026-03-01','2026-03-31')]);const april=state.current;apply(state,[make('a','2026-02-01','2026-02-28')]);assert.equal(state.current,april);assert.equal(state.datasets.find(d=>d.id===state.previous).month,'2026-03');assert.deepEqual(M.evaluationIds(state),[april]);
 state.scope='pair';assert.equal(M.evaluationIds(state).length,2);state.scope='all';assert.equal(M.evaluationIds(state).length,3);state.followLatest=false;state.current=state.datasets.find(d=>d.month==='2026-02').id;M.selectPeriods(state);assert.equal(state.datasets.find(d=>d.id===state.current).month,'2026-02');state.followLatest=true;M.selectPeriods(state);assert.equal(state.current,april);
});

test('overlaps, repeated files and incompatible split periods cannot mutate saved totals',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),first=make('a','2026-04-01','2026-04-10',{hash:'same-content'});apply(state,[first]);const before=structuredClone(state);
 assert.throws(()=>M.prepareAds(state,[make('a','2026-04-01','2026-04-10')],{mode:'append',idFactory:id}),/重複/);
 assert.throws(()=>M.prepareAds(state,[make('b','2026-04-01','2026-04-10',{hash:'same-content'})],{mode:'append',idFactory:id}),/同じ内容/);
 assert.throws(()=>M.prepareAds(state,[make('b','2026-04-01','2026-04-15')],{mode:'append',idFactory:id}),/一致していません/);
 assert.throws(()=>M.prepareAds(state,[make('b','2026-03-30','2026-04-15')],{idFactory:id}),/月別/);
 assert.throws(()=>M.prepareAds(state,[make('b','2026-04-01','2026-04-10')],{targetMonth:'2026-03',idFactory:id}),/保存先|年月/);assert.deepEqual(state,before);
 const plan=M.prepareAds(state,[make('b','2026-04-01','2026-04-10')],{mode:'append',idFactory:id});M.applyAds(state,plan);assert.equal(state.datasets[0].parts.length,2);assert.equal(C.totals(state.datasets[0].rows).spend,2000);assert.throws(()=>M.applyAds(state,plan),/変わりました/);
});

test('replacing with a shorter cumulative period requires an explicit acknowledgement',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());apply(state,[make('a','2026-04-01','2026-04-20')]);const plan=M.prepareAds(state,[make('a','2026-04-01','2026-04-10')],{idFactory:id});assert.equal(plan.summaries[0].earlier,true);assert.throws(()=>M.applyAds(state,plan),/短い集計期間/);assert.equal(state.datasets[0].end,'2026-04-20');M.applyAds(state,plan,{confirmEarlier:true});assert.equal(state.datasets[0].end,'2026-04-10');
});

test('removing one source file recalculates its month, retains other months and leaves zero-denominator CPA unavailable',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis());const a=make('a','2026-04-01','2026-04-10',{apps:1,spend:3000}),b=make('b','2026-04-01','2026-04-10',{apps:0,spend:4000});apply(state,[a,b,make('a','2026-03-01','2026-03-31')]);const d=state.datasets.find(d=>d.month==='2026-04');M.removePart(state,d.id,a.id,{idFactory:id,now});const after=state.datasets.find(d=>d.month==='2026-04');assert.equal(after.rows.length,1);assert.equal(after.parts.length,1);assert.equal(C.totals(after.rows).spend,4000);assert.equal(C.totals(after.rows).cpa,null);M.validateMonthly(state);M.removeMonth(state,'2026-04',{ads:true,applicants:false});assert.equal(state.datasets.length,1);assert.equal(state.datasets[0].month,'2026-03');
});

test('applicant month replacement removes stale records only in the affected month, while append updates matching record IDs',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),march=record('a','2026-03-02'),april=record('b','2026-04-02');state.applicantFiles=[applicants('legacy',[march,april])];
 let plan=M.prepareApplicants(state,[applicants('new',[record('c','2026-04-03')])],{idFactory:id,now});M.applyApplicants(state,plan);assert.equal(state.applicantFiles.flatMap(f=>f.rows).length,2);assert.ok(state.applicantFiles.flatMap(f=>f.rows).some(r=>r.id===march.id));assert.ok(!state.applicantFiles.flatMap(f=>f.rows).some(r=>r.id===april.id));
 plan=M.prepareApplicants(state,[applicants('status',[record('c','2026-04-03','面談済み')]),applicants('split',[record('d','2026-04-04')])],{mode:'append',idFactory:id,now});assert.equal(plan.summaries[0].repeated,1);M.applyApplicants(state,plan);assert.equal(state.applicantFiles.flatMap(f=>f.rows).length,3);assert.equal(state.applicantFiles.flatMap(f=>f.rows).find(r=>r.id==='c'.repeat(64)).status,'面談済み');A.validateApplicantFiles(state.applicantFiles);
 assert.throws(()=>M.prepareApplicants(state,[applicants('mixed',[march,april])],{targetMonth:'2026-04'}),/前後１日を超える/);
 M.removeMonth(state,'2026-04',{ads:false,applicants:true});assert.equal(state.applicantFiles.flatMap(f=>f.rows).length,1);assert.equal(state.applicantFiles[0].rows[0].id,march.id);
});

test('multi-month applicant files are partitioned by actual reception dates without inferring export coverage',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),plan=M.prepareApplicants(state,[applicants('mixed',[record('a','2026-03-02'),record('b','2026-04-03')]),applicants('part',[record('c','2026-04-05')])],{idFactory:id,now});M.applyApplicants(state,plan);assert.equal(state.applicantFiles.length,2);assert.equal(state.applicantFiles.find(f=>f.month==='2026-04').rows.length,2);assert.equal(plan.summaries.find(s=>s.month==='2026-04').end,'2026-04-05');assert.equal(M.slots(state).length,2);
});

test('an explicit applicant month retains dates one day across either boundary and keeps their source attribution',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),before=record('a','2028-01-31'),leapDay=record('b','2028-02-29'),after=record('c','2028-03-01');
 const march=record('d','2028-03-02');
 M.applyApplicants(state,M.prepareApplicants(state,[applicants('march',[march])],{idFactory:id,now}));
 const plan=M.prepareApplicants(state,[applicants('boundary',[before,leapDay,after])],{targetMonth:'2028-02',idFactory:id,now});
 assert.equal(plan.summaries[0].boundaryRows,2);
 M.applyApplicants(state,plan);
 const feb=state.applicantFiles.find(f=>f.month==='2028-02');
 assert.deepEqual(M.applicantMonthRows(feb,'2028-02').map(r=>r.date),[before.date,leapDay.date,after.date]);
 assert.equal(M.applicantParts(feb,'2028-02').parts[0].rowCount,3);
 assert.doesNotThrow(()=>M.validateMonthly(state));
 assert.throws(()=>M.prepareApplicants(state,[applicants('too-late',[march])],{targetMonth:'2028-02',idFactory:id,now}),/前後１日を超える/);
 M.applyApplicants(state,M.prepareApplicants(state,[applicants('add',[record('e','2028-02-20')])],{mode:'append',targetMonth:'2028-02',idFactory:id,now}));
 const appended=state.applicantFiles.find(f=>f.month==='2028-02');
 M.removeApplicantPart(state,appended.id,'boundary','2028-02',{now});
 assert.deepEqual(state.applicantFiles.find(f=>f.month==='2028-02').rows.map(r=>r.date),['2028-02-20']);
 M.removeMonth(state,'2028-02',{ads:false,applicants:true,now});
 assert.deepEqual(state.applicantFiles.flatMap(f=>f.rows).map(r=>r.date),[march.date]);
});

test('migration preserves prior files, defaults to the latest month only once, and backups keep account isolation',()=>{
 const root=W.emptyRoot(),old=W.selectedBranch(root).data;delete old.monthDataVersion;old.scope='all';old.datasets=[make('a','2026-04-01','2026-04-10')];const original=structuredClone(old.datasets);W.normalizeAnalysis(old);assert.deepEqual(old.datasets,original);assert.equal(old.scope,'current');old.scope='all';W.normalizeAnalysis(old);assert.equal(old.scope,'all');apply(old,[make('a','2026-04-01','2026-04-15')]);
 W.addBranch(root,{id:'another-account',name:'別アカウント'});assert.equal(W.activeData(root).datasets.length,0);const restored=W.validateRoot(JSON.parse(JSON.stringify(root)),F.validateState);W.switchScope(restored,'initial-company','initial-branch');assert.equal(W.activeData(restored).datasets[0].end,'2026-04-15');assert.equal(W.activeData(restored).monthSlots[0],'2026-04');M.validateMonthly(W.activeData(restored));
});
