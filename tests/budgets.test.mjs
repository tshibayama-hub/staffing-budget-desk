import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../dist/budgets.js';
import * as W from '../dist/workspaces.js';

function report(){return B.parseBudgetGrid([
 ['キャンペーン','ステータス','予算総額','利用済み予算','予算残','クリック数 (スポンサー)','応募数 (スポンサー)','合計費用'],
 ['【求人ID-AA】  事務','ACTIVE','￥１２，０００','￥3,500','￥8,500',100,2,'¥3,400'],
 ['【求人ID-BB】 受付','ACTIVE','￥8,000','￥2,000','￥6,000',80,1,'¥1,900'],
 ['【求人ID-CC】 別支店','ACTIVE','￥5,000','￥0','￥5,000',0,0,'¥0']
 ],{name:'CampaignReport_2026-04-01_2026-04-10.xlsx',sheet:'Report'});}
test('budget import preserves distinct accounting fields, missing versus zero and report versus budget dates',()=>{
 const r=report();assert.equal(r.entries.length,3);assert.equal(r.entries[0].budget,12000);assert.equal(r.entries[0].used,3500);assert.equal(r.entries[0].reportSpend,3400);assert.equal(r.entries[0].kind,'unknown');assert.equal(r.entries[2].used,0);
 assert.deepEqual(r.period,{start:'2026-04-01',end:'2026-04-10'});assert.equal(B.money('—'),null);assert.equal(B.money('0'),0);assert.throws(()=>B.money('-1'));assert.throws(()=>B.money('500円/日'));
 assert.ok(B.budgetWarnings(r.entries[0]).some(s=>s.includes('合計費用')));
});
test('campaign mapping requires a unique name or single ID and does not guess a branch from words',()=>{
 const names=['【求人ID-AA】事務','【求人ID-BB】受付'];assert.equal(B.matchBudgetCampaign('【求人ID-AA】   名前が変わった',names).target,names[0]);assert.equal(B.matchBudgetCampaign('事務',names).target,'');
 assert.equal(B.matchBudgetCampaign('【求人ID-AA】【求人ID-BB】共通',names).target,'');
 assert.equal(B.matchBudgetCampaign('【求人ID-AA】別名',[...names,'【求人ID-AA】複製キャンペーン']).target,'');
});
test('only selected and mapped rows are saved; repeated imports replace snapshots instead of adding budgets',()=>{
 const r=report(),choices=[{index:0,selected:true,target:'【求人ID-AA】事務'},{index:1,selected:true,target:'【求人ID-BB】受付'},{index:2,selected:false,target:''}];
 const first=B.prepareBudgetImport(r,choices,{asOf:'2026-04-10'});assert.equal(Object.keys(first).length,2);assert.equal(first[B.campaignKey(choices[0].target)].start,'');assert.equal(first[B.campaignKey(choices[0].target)].reportStart,'2026-04-01');
 const second=B.prepareBudgetImport(r,choices,{asOf:'2026-04-10',existing:first});assert.deepEqual(B.budgetSummary(Object.values(second)),{count:2,mixed:false,budget:20000,used:5500,remaining:14500});
 assert.equal(second[B.campaignKey(choices[0].target)].reported.reportSpend,3400);
 assert.throws(()=>B.prepareBudgetImport(r,[{index:0,selected:true,target:''}],{asOf:'2026-04-10'}));
 assert.throws(()=>B.prepareBudgetImport(r,[{index:0,selected:true,target:'A'},{index:1,selected:true,target:'A'}],{asOf:'2026-04-10'}));
 assert.throws(()=>B.prepareBudgetImport(r,choices,{asOf:'invalid'}));assert.equal('budget' in first,false);
});
test('daily budgets are not subtracted from period usage or mixed into totals; supplied balances and zero remain valid',()=>{
 const e={budget:1000,used:5000,remaining:null,kind:'daily'};assert.equal(B.budgetRemaining(e),null);assert.equal(B.budgetSummary([e]).budget,null);
 assert.equal(B.budgetRemaining({...e,kind:'monthly'}),-4000);assert.equal(B.budgetRemaining({...e,remaining:0}),0);
 assert.equal(B.budgetSummary([{...e,kind:'monthly'},{...e,kind:'total'}]).budget,null);
 assert.throws(()=>B.validateBudgetBook({x:{campaign:'A',kind:'monthly',budget:-1,used:null,remaining:null,reportSpend:null}}));
});
test('the browser ZIP reader reads stored XML entries and rejects broken archives',async()=>{
 const name=Buffer.from('xl/workbook.xml'),body=Buffer.from('<workbook/>'),local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt32LE(body.length,18);local.writeUInt32LE(body.length,22);local.writeUInt16LE(name.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt32LE(body.length,20);central.writeUInt32LE(body.length,24);central.writeUInt16LE(name.length,28);
 const first=Buffer.concat([local,name,body]),directory=Buffer.concat([central,name]),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(first.length,16);
 assert.equal((await B.unzipXlsx(Buffer.concat([first,directory,end]))).get('xl/workbook.xml'),'<workbook/>');await assert.rejects(()=>B.unzipXlsx(new Uint8Array([1,2,3])));
});
test('campaign budgets remain isolated by company and branch and survive backup validation',()=>{
 const root=W.emptyRoot(),first=W.activeData(root),r=report(),choice=[{index:0,selected:true,target:r.entries[0].campaign}];
 first.campaignBudgets=B.prepareBudgetImport(r,choice,{asOf:'2026-04-10'});
 W.addBranch(root,{id:'branch-two',name:'別支店'});assert.deepEqual(W.activeData(root).campaignBudgets,{});
 W.switchScope(root,'initial-company','initial-branch');assert.equal(Object.values(W.activeData(root).campaignBudgets)[0].budget,12000);
 const restored=structuredClone(root);W.validateRoot(restored,d=>{if(d.campaignBudgets)B.validateBudgetBook(d.campaignBudgets);return d;});assert.equal(Object.keys(W.activeData(restored).campaignBudgets).length,1);
});
