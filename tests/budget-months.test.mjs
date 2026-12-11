import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as BM from '../dist/budget-months.js';
import * as B from '../dist/budgets.js';
import * as C from '../dist/core.js';
import * as M from '../dist/months.js';
import * as W from '../dist/workspaces.js';
import * as F from '../dist/features.js';
import * as R from '../dist/reports.js';

const key=B.campaignKey('事務');
const entry=(amount,date='2026-11-10')=>({key,campaign:'事務',kind:'monthly',budget:amount,used:1000,remaining:null,reportSpend:900,asOf:date,start:'',end:''});
const ad=month=>C.makeDataset({id:month,name:'example.csv',start:month+'-01',end:month+'-10',csv:'求人,参照番号,表示回数,クリック数,応募数,費用\n事務,a,100,10,1,1000'});

test('dated legacy budgets migrate to known months; undated values stay unassigned until explicitly placed',()=>{
 const oldKey=B.campaignKey('old'),state={campaignBudgets:{[key]:entry(30000),[oldKey]:{...entry(50000),key:oldKey,campaign:'old',asOf:''}},groups:[],budget:'90000',spentOverride:'',targets:{applications:'5',cpa:''}};
 BM.normalizeBudgetMonths(state);assert.equal(state.budgetMonths['2026-11'].campaignBudgets[key].budget,30000);assert.equal(state.budgetMonths['2026-11'].budget,'');assert.equal(state.unassignedBudget.budget,'90000');assert.equal(state.unassignedBudget.campaignBudgets[oldKey].budget,50000);BM.activateBudgetMonth(state,'2026-11');assert.equal(state.budget,'');
 BM.assignUnspecifiedBudget(state,'2027-01');assert.equal(state.budgetMonths['2027-01'].budget,'90000');assert.equal(state.unassignedBudget,undefined);assert.equal(state.budgetMonths['2026-11'].campaignBudgets[key].budget,30000);BM.normalizeBudgetMonths(state);assert.equal(state.budgetMonths['2027-01'].budget,'90000');
});

test('monthly campaign, branch and allocation amounts follow the performance month, independent of the editing month',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),oct=ad('2026-10'),nov=ad('2026-11');state.groups=[{id:'office',cap:'',manual:'',add:0,priority:1}];state.datasets=[oct,nov];
 BM.activateBudgetMonth(state,'2026-10');BM.saveBudgetMonth(state,'2026-10',{campaignBudgets:{[key]:entry(30000,'2026-10-10')},budget:'30000',spentOverride:'1000',planDate:'2026-10-10'});state.groups[0].cap='8000';state.targets.applications='8';
 BM.activateBudgetMonth(state,'2026-11');assert.equal(state.budget,'');assert.equal(state.groups[0].cap,'');assert.equal(state.targets.applications,'');BM.saveBudgetMonth(state,'2026-11',{campaignBudgets:{[key]:entry(50000)},budget:'50000',planDate:'2026-11-10'});
 state.budgetViewMonth='2026-10';BM.saveBudgetMonth(state,'2026-10',{budget:'40000'});assert.equal(state.budget,'50000');assert.equal(R.budgetProgress(state,nov,state.datasets).amount,49000);assert.equal(R.budgetProgress(state,oct,state.datasets).amount,39000);assert.equal(BM.budgetBookForPeriod(state,nov)[key].budget,50000);
 BM.activateBudgetMonth(state,'2026-10');assert.equal(state.budget,'40000');assert.equal(state.groups[0].cap,'8000');assert.equal(state.targets.applications,'8');assert.equal(state.groups[0].priority,1);
 const before=structuredClone(state.budgetMonths);assert.throws(()=>BM.saveBudgetMonth(state,'2026-11',{planDate:'2026-10-31'}),/年月/);assert.deepEqual(state.budgetMonths,before);assert.throws(()=>BM.saveBudgetMonth(state,'2026-11',{targets:{cpa:-1}}));
});

test('updates replace only the chosen month and deleting it cannot resurrect aliases; backups preserve account isolation',()=>{
 const root=W.emptyRoot(),state=W.activeData(root);BM.activateBudgetMonth(state,'2027-01');BM.saveBudgetMonth(state,'2027-01',{campaignBudgets:{[key]:entry(10000)},budget:'10000'});BM.saveBudgetMonth(state,'2027-02',{campaignBudgets:{[key]:entry(20000)},budget:'20000'});BM.saveBudgetMonth(state,'2027-01',{campaignBudgets:{},budget:'15000'});
 assert.equal(state.budgetMonths['2027-02'].budget,'20000');assert.equal(state.budgetMonths['2027-01'].campaignBudgets[key],undefined);assert.equal(state.budgetMonths['2027-02'].campaignBudgets[key].asOf,'2026-11-10');
 W.addBranch(root,{id:'other',name:'別アカウント'});assert.deepEqual(W.activeData(root).budgetMonths,{});const backup=W.validateRoot(JSON.parse(JSON.stringify(root)),F.validateState);W.switchScope(backup,'initial-company','initial-branch');const restored=W.activeData(backup);assert.equal(restored.budgetMonths['2027-02'].budget,'20000');
 M.removeMonth(restored,'2027-01',{ads:false,applicants:false,budgets:true});BM.captureBudgetMonth(restored);assert.equal(restored.budgetMonths['2027-01'],undefined);assert.equal(restored.budget,'');assert.equal(restored.budgetMonths['2027-02'].budget,'20000');assert.ok(M.slots(restored).some(s=>s.month==='2027-02'));BM.validateBudgetMonths(restored);
});
