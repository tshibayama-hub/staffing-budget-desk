import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/workspaces.js';
import * as C from '../dist/core.js';

test('removing a branch leaves matching IDs in other companies and the active workspace intact',()=>{
 const root=W.emptyRoot();
 const first=W.addBranch(root,{id:'closed',name:'終了アカウント'});
 first.budget='12000';
 const other=W.addCompany(root,{id:'other',branchId:'closed',name:'別の会社'});
 other.budget='34000';
 const next=W.removeBranch(root,{companyId:'initial-company',branchId:'closed'});
 assert.deepEqual(next.companies[0].branches.map(branch=>branch.id),['initial-branch']);
 assert.equal(root.companies[0].branches[1].data.budget,'12000');
 assert.equal(W.scopeKey(next),W.scopeKey(root));
 assert.equal(W.activeData(next).budget,'34000');
 assert.throws(()=>W.removeBranch(next,{companyId:'initial-company',branchId:'closed'}),/見つかりません/);
});

test('removing the active branch selects a surviving branch in the same company',()=>{
 const root=W.emptyRoot();
 W.addBranch(root,{id:'closing',name:'閉鎖支店'});
 W.addBranch(root,{id:'remaining',name:'運用中の支店'}).budget='50000';
 W.switchScope(root,'initial-company','closing');
 const next=W.removeBranch(root,{companyId:'initial-company',branchId:'closing'});
 assert.equal(W.scopeKey(next),'initial-company/remaining');
 assert.equal(W.activeData(next).budget,'50000');
 assert.equal(W.scopeKey(root),'initial-company/closing');
});

test('removing a company’s last branch leaves a clean workspace with a fresh ID',()=>{
 const root=W.emptyRoot();
 W.activeData(root).budget='76000';
 const target={companyId:'initial-company',branchId:'initial-branch'};
 assert.throws(()=>W.removeBranch(root,{...target,replacementId:'initial-branch'}),/登録に失敗/);
 const next=W.removeBranch(root,{...target,replacementId:'fresh'});
 const restored=W.validateRoot(JSON.parse(JSON.stringify(next)),data=>assert.equal(data.version,1));
 assert.equal(W.selectedBranch(restored).name,'支店指定なし');
 assert.equal(W.scopeKey(restored),'initial-company/fresh');
 assert.equal(W.activeData(restored).budget,'');
 assert.deepEqual(W.activeData(restored).datasets,[]);
 assert.equal(W.activeData(root).budget,'76000');
});

if(!process.env.STAFFING_TEST_SEED){test('optional private real-data verification',{skip:'Supply private fixture paths through STAFFING_TEST_SEED and STAFFING_TEST_GOLDEN'},()=>{});}else{
const datasets=JSON.parse(fs.readFileSync(process.env.STAFFING_TEST_SEED)).map(C.makeDataset);
const legacy=()=>({...W.blankAnalysis(),datasets:structuredClone(datasets),groups:[{id:'keep',name:'維持するキャンペーン',priority:4}],overrides:{'ref:a':{memo:'引き継ぐメモ'}},budget:'100000'});
test('legacy data migrates without dropping CSVs, groups, budget or manual notes',()=>{const root=W.migrateLegacy(legacy()),data=W.activeData(root);assert.equal(root.version,2);assert.equal(W.selectedCompany(root).name,'AMUSE株式会社');assert.equal(W.selectedBranch(root).name,'支店未設定');assert.equal(data.datasets.reduce((s,d)=>s+d.rows.length,0),660);assert.equal(data.budget,'100000');assert.equal(data.groups[0].priority,4);assert.equal(data.overrides['ref:a'].memo,'引き継ぐメモ');});
test('new companies start empty and switching retains independent settings',()=>{const root=W.migrateLegacy(legacy()),before=W.scopeKey(root);const next=W.addCompany(root,{id:'other',branchId:'first',name:'別会社'});assert.equal(next.datasets.length,0);assert.equal(next.budget,'');next.rules.clickThreshold=200;next.context.goal='別会社の目的';next.budget='50000';W.switchScope(root,'legacy-company','legacy-branch');assert.equal(W.scopeKey(root),before);assert.equal(W.activeData(root).rules.clickThreshold,100);assert.equal(W.activeData(root).budget,'100000');W.switchScope(root,'other','first');assert.equal(W.activeData(root).context.goal,'別会社の目的');assert.equal(W.activeData(root).rules.clickThreshold,200);});
test('branches isolate matching overrides, campaign groups and identical report IDs',()=>{const root=W.migrateLegacy(legacy());const branch=W.addBranch(root,{id:'tokyo',name:'東京支店'});branch.datasets=[structuredClone(datasets[0])];branch.links={a:'b'};branch.overrides={test:{active:false}};branch.groups=[{id:'different'}];W.switchScope(root,'legacy-company','legacy-branch');assert.equal(W.activeData(root).datasets.length,3);assert.deepEqual(W.activeData(root).links,{});assert.equal(W.activeData(root).groups[0].id,'keep');assert.equal(W.activeData(root).overrides.test,undefined);});
test('file selection excludes analysis data without deleting the registry and allows an empty selection',()=>{const data=legacy();W.selectDataset(data,datasets[0].id,false);assert.equal(data.datasets.length,3);assert.equal(W.analysisDatasets(data).length,2);assert.equal(C.entities(W.analysisDatasets(data)).length,C.entities(datasets.slice(1)).length);for(const d of datasets.slice(1))W.selectDataset(data,d.id,false);assert.equal(W.analysisDatasets(data).length,0);assert.equal(data.datasets.length,3);data.selectedDatasetIds=null;assert.equal(W.analysisDatasets(data).length,3);});
test('new imports join an explicit selection without restoring excluded files',()=>{const data=legacy();data.selectedDatasetIds=[datasets[0].id];W.includeImports(data,[{id:'new'}]);assert.deepEqual(data.selectedDatasetIds,[datasets[0].id,'new']);});
test('company or branch switches are blocked while a file import is pending',()=>{const root=W.migrateLegacy(legacy());W.addCompany(root,{id:'other',branchId:'first',name:'別会社'});const before=W.scopeKey(root);assert.throws(()=>W.switchScope(root,'legacy-company','legacy-branch',{pending:1}),/取り込み/);assert.equal(W.scopeKey(root),before);assert.throws(()=>W.switchScope(root,'legacy-company','legacy-branch',{busy:true}),/取り込み/);});
test('all-company backup round trip retains contexts, file selections and active branch',()=>{const root=W.migrateLegacy(legacy());W.activeData(root).context.background='既存会社の背景';const b=W.addBranch(root,{id:'other-branch',name:'他支店'});b.context.goal='他支店の目的';b.context.allocationMode='priority';const restored=W.validateRoot(JSON.parse(JSON.stringify(root)),x=>{assert.equal(x.version,1);return x;});assert.equal(W.selectedBranch(restored).id,'other-branch');assert.equal(W.activeData(restored).context.goal,'他支店の目的');W.switchScope(restored,'legacy-company','legacy-branch');assert.equal(W.activeData(restored).context.background,'既存会社の背景');assert.equal(W.activeData(restored).datasets.length,3);});
test('duplicate company and duplicate branch names are rejected without adding a workspace',()=>{const root=W.migrateLegacy(legacy());assert.throws(()=>W.addCompany(root,{id:'bad',branchId:'bad',name:'AMUSE株式会社'}));assert.equal(root.companies.length,1);assert.throws(()=>W.addBranch(root,{id:'bad',name:'支店未設定'}));assert.equal(root.companies[0].branches.length,1);});
test('priority-only allocation disables CPA weighting and still conserves budget',()=>{const groups=[{id:'a',name:'a',count:10,priority:3,metrics:C.metrics({impressions:1000,clicks:100,applications:5,spend:5000}),targetCPA:2000,minApps:3},{id:'b',name:'b',count:10,priority:3,metrics:C.metrics({impressions:1000,clicks:100,applications:5,spend:20000}),targetCPA:2000,minApps:3}];const base={budget:10000,groups};const balanced=C.allocation(base),priority=C.allocation({...base,useEfficiency:false});assert.ok(balanced.groups[0].amount>balanced.groups[1].amount);assert.equal(priority.groups[0].amount,5000);assert.equal(priority.groups[1].amount,5000);assert.equal(priority.groups[0].factor,1);assert.equal(priority.reserve,0);});
}
