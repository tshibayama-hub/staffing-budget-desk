import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as M from '../dist/months.js';
import * as W from '../dist/workspaces.js';
import * as BM from '../dist/budget-months.js';
import * as B from '../dist/budgets.js';
import * as DS from '../dist/data-sources.js';
import * as F from '../dist/features.js';

let seq=0;const idFactory=()=>`revision-${++seq}`;
const ad=(id,month='2026-11')=>C.makeDataset({id,name:id+'.csv',start:month+'-01',end:month+'-10',csv:`求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募数,費用\n確認の求人,事務,${id},https://example.test/${id},100,10,1,1000`});
const row=(id,date='2026-11-03',status='未確認')=>({id:id.repeat(64),date,received:date+' 10:00:00',url:'https://example.test/a',tokens:[id.repeat(64)],age:40,route:'Indeed',status,title:'確認の求人',campaignCode:'',workId:'',management:''});
const file=(id,rows)=>({id,name:id+'.csv',importedAt:'2026-11-10T00:00:00Z',rows});
const budget=(campaign,value,source='budget.csv',date='2026-11-10T00:00:00Z')=>({key:B.campaignKey(campaign),campaign,kind:'monthly',budget:value,used:1000,remaining:null,reportSpend:1000,asOf:'2026-11-10',start:'',end:'',source,importedAt:date});
function state(){return W.normalizeAnalysis(W.blankAnalysis());}

test('the baseline references exact ad files and matching monthly campaign budgets, independent of the month being managed',()=>{
 const data=state();M.applyAds(data,M.prepareAds(data,[ad('a'),ad('b')],{idFactory}));M.applyAds(data,M.prepareAds(data,[ad('old','2026-10')],{idFactory}));const current=data.current;BM.activateBudgetMonth(data,'2026-11');const office=budget('事務',30000),other=budget('別枠',90000,'other.csv');BM.saveBudgetMonth(data,'2026-11',{budget:'30000',campaignBudgets:{[office.key]:office,[other.key]:other}});BM.saveBudgetMonth(data,'2026-10',{budget:'50000'});data.sourceViewMonth='2026-10';data.budgetViewMonth='2026-10';
 const source=DS.sourceSummary(data,'2026-11',{datasetId:current});assert.deepEqual(source.ads.map(f=>f.name),['a.csv','b.csv']);assert.equal(source.adRows,2);assert.equal(source.budget.budget,'30000');assert.equal(source.budgets.length,1);assert.deepEqual(source.budgetNames,['budget.csv']);assert.equal(DS.sourceSummary(data,'2026-11').budgets.length,2);assert.equal(data.current,current);assert.equal(DS.sourceSummary(data,'2027-01').ads.length,0);
});

test('applicant provenance follows the latest version of each record; source deletion removes only that source and month',()=>{
 const data=state();M.applyApplicants(data,M.prepareApplicants(data,[file('one',[row('a'),row('b')])],{idFactory}));M.applyApplicants(data,M.prepareApplicants(data,[file('two',[row('b','2026-11-03','更新'),row('c')])],{idFactory,mode:'append'}));
 let source=DS.sourceSummary(data,'2026-11');assert.equal(source.applicantRows,3);assert.deepEqual(source.applicants.map(x=>[x.name,x.rows]),[['one.csv',1],['two.csv',2]]);assert.equal(source.unknownRows,0);const target=source.applicants.find(x=>x.name==='two.csv');DS.removeSource(data,{kind:'applicants',month:'2026-11',fileId:target.fileId,partId:target.id});assert.deepEqual(data.applicantFiles[0].rows.map(x=>x.id),['a'.repeat(64)]);assert.equal(data.applicantFiles[0].parts.length,1);
 M.applyApplicants(data,M.prepareApplicants(data,[file('mixed',[row('d','2026-10-03'),row('e','2026-11-03')])],{mode:'append',idFactory}));source=DS.sourceSummary(data,'2026-11');const mixed=source.applicants.find(x=>x.name==='mixed.csv');DS.removeSource(data,{kind:'applicants',month:'2026-11',fileId:mixed.fileId,partId:mixed.id});assert.equal(DS.sourceSummary(data,'2026-10').applicantRows,1);assert.equal(DS.sourceSummary(data,'2026-11').applicantRows,1);M.validateMonthly(data);
});

test('legacy applicant files keep unrecorded ownership explicit; a sole known file can be safely removed',()=>{
 const data=state();data.applicantFiles=[{...file('legacy',[row('a'),row('b')]),month:'2026-11',parts:[{id:'one',name:'one.csv'},{id:'two',name:'two.csv'}]}];const source=DS.sourceSummary(data,'2026-11');assert.equal(source.unknownRows,2);assert.ok(source.applicants.every(x=>!x.deletable));assert.throws(()=>DS.removeSource(data,{kind:'applicants',month:'2026-11',fileId:'legacy',partId:'one'}),/内訳/);assert.equal(data.applicantFiles[0].rows.length,2);DS.removeSource(data,{kind:'applicants-month',month:'2026-11'});assert.equal(data.applicantFiles.length,0);
 data.applicantFiles=[file('single',[row('c','2026-10-03'),row('d')])];DS.removeSource(data,{kind:'applicants',month:'2026-11',fileId:'single',partId:'single'});assert.equal(data.applicantFiles[0].rows.length,1);assert.equal(data.applicantFiles[0].rows[0].date,'2026-10-03');
});

test('ad source, campaign source, branch budget, and whole month removal remain separate and do not resurrect deleted values',()=>{
 const data=state();M.applyAds(data,M.prepareAds(data,[ad('a'),ad('b')],{idFactory}));M.applyApplicants(data,M.prepareApplicants(data,[file('people',[row('a')])],{idFactory}));BM.activateBudgetMonth(data,'2026-11');const a=budget('事務',30000),b=budget('別枠',50000,'budget.csv','2026-11-11T00:00:00Z');BM.saveBudgetMonth(data,'2026-11',{budget:'80000',campaignBudgets:{[a.key]:a,[b.key]:b}});BM.saveBudgetMonth(data,'2026-10',{budget:'10000'});
 const d=data.datasets[0];DS.removeSource(data,{kind:'ads',month:'2026-11',datasetId:d.id,partId:'a'},{idFactory});assert.equal(data.datasets[0].rows.length,1);assert.equal(data.applicantFiles.length,1);assert.equal(data.budget,'80000');DS.removeSource(data,{kind:'budget-source',month:'2026-11',sourceKey:DS.budgetSourceKey(a)});assert.equal(Object.keys(data.campaignBudgets).length,1);assert.equal(data.campaignBudgets[b.key].budget,50000);assert.equal(data.budget,'80000');DS.removeSource(data,{kind:'branch-budget',month:'2026-11'});assert.equal(data.budget,'');assert.equal(Object.keys(data.campaignBudgets).length,1);DS.removeSource(data,{kind:'budget-month',month:'2026-11'});BM.captureBudgetMonth(data);assert.equal(data.budgetMonths['2026-11'],undefined);assert.equal(data.budgetMonths['2026-10'].budget,'10000');assert.equal(data.datasets.length,1);assert.equal(data.applicantFiles.length,1);
});

test('new provenance and budget origin survive independent account backups',()=>{
 const root=W.emptyRoot(),data=W.activeData(root);M.applyAds(data,M.prepareAds(data,[ad('a')],{idFactory}));M.applyApplicants(data,M.prepareApplicants(data,[file('one',[row('a')])],{idFactory}));BM.activateBudgetMonth(data,'2026-11');BM.saveBudgetMonth(data,'2026-11',{budget:'30000',branchSource:{kind:'campaign-totals',sources:['budget.csv']}});W.addBranch(root,{id:'other',name:'別アカウント'});assert.equal(DS.dataCounts(W.activeData(root)).adRows,0);const backup=W.validateRoot(JSON.parse(JSON.stringify(root)),F.validateState);W.switchScope(backup,'initial-company','initial-branch');const source=DS.sourceSummary(W.activeData(backup),'2026-11');assert.equal(source.applicants[0].name,'one.csv');assert.equal(source.applicants[0].deletable,true);assert.deepEqual(source.budget.branchSource.sources,['budget.csv']);assert.equal(source.adRows,1);
});
