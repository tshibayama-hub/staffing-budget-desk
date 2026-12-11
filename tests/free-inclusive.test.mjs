import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as M from '../dist/months.js';
import * as W from '../dist/workspaces.js';

const header='求人,参照番号,表示回数,クリック数,応募開始数,応募数,費用';
const make=(rows,id='part',options={})=>C.makeDataset({id,name:id+'.csv',start:'2026-11-01',end:'2026-11-10',csv:[header,...rows].join('\n'),...options});
let seq=0;const idFactory=()=>`revision-${++seq}`;

test('organic-inclusive import keeps valid zero-cost rows and audits only zero-cost funnel inconsistencies',()=>{
 const d=make(['有料,paid,1000,100,4,3,9000','無料,free,100,10,2,2,0','表示不足,imp,0,2,0,0,0','クリック不足,click,0,0,,1,0','開始超過,start,10,1,2,0,0','完了超過,done,10,3,0,1,0']);
 assert.deepEqual(d.rows.map(r=>r.ref),['paid','free']);assert.equal(C.totals(d.rows).applications,5);assert.equal(C.totals(d.rows).spend,9000);assert.equal(d.sourceRowCount,6);assert.equal(d.excludedRows.length,4);assert.equal(d.excludedRows[0].line,4);assert.equal(d.excludedRows[0].source,'part.csv');assert.match(d.excludedRows[0].reason,/クリック数が表示回数/);
 assert.throws(()=>make(['表示不足,imp,0,2,0,0,0'],'strict',{excludeZeroCostAnomalies:false}),/表示回数/);
});

test('paid inconsistencies and malformed numbers fail without changing saved monthly data',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),good=make(['有料,paid,1000,100,2,2,9000']);M.applyAds(state,M.prepareAds(state,[good],{idFactory}));const before=structuredClone(state);
 for(const row of ['有料,paid,0,2,0,0,1','無料,free,不明,2,0,0,0','無料,free,10,-1,0,0,0','無料,free,10,2,0,0,','無料,free,10,2,0,0,abc'])assert.throws(()=>make([row]));
 const empty=make(['除外,none,0,0,0,1,0']);assert.throws(()=>M.prepareAds(state,[empty],{idFactory}),/取り込める求人がありません/);assert.deepEqual(state,before);
});

test('multiple split files retain source-specific exclusions and remove their audit with the source part',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),a=make(['無料,a,100,10,1,1,0','除外,x,0,2,0,0,0'],'a'),b=make(['有料,b,100,10,1,1,1000','除外,y,0,0,0,1,0'],'b');
 const plan=M.prepareAds(state,[a,b],{idFactory});assert.equal(plan.summaries[0].excludedRows.length,2);M.applyAds(state,plan);const d=state.datasets[0];assert.equal(d.parts.length,2);assert.equal(d.rows.length,2);assert.deepEqual(d.excludedRows.map(r=>r.source),['a.csv','b.csv']);
 M.removePart(state,d.id,'a',{idFactory});assert.equal(state.datasets[0].rows.length,1);assert.deepEqual(state.datasets[0].excludedRows.map(r=>r.source),['b.csv']);
});

test('removing the last retained rows cannot leave an empty performance period made only of excluded source rows',()=>{
 const state=W.normalizeAnalysis(W.blankAnalysis()),good=make(['無料,good,100,10,1,1,0'],'good'),excluded=make(['除外,x,0,2,0,0,0'],'excluded');M.applyAds(state,M.prepareAds(state,[good,excluded],{idFactory}));M.removePart(state,state.datasets[0].id,'good',{idFactory});assert.equal(state.datasets.length,0);
});

test('explicit general exclusion removes funnel inconsistencies at any spend and exposes all excluded cost and applications',()=>{
 const d=make(['正常有料,paid,1000,100,4,3,9000','正常無料,free,100,10,2,2,0','表示不足,imp,1,2,0,0,28','クリック不足,click,0,0,,1,14','開始超過,start,10,1,2,0,28','完了超過,done,10,3,0,1,140','無料逆転,zero,0,2,0,0,0'],'general',{excludeCountAnomalies:true});
 assert.deepEqual(d.rows.map(r=>r.ref),['paid','free']);assert.equal(d.excludedRows.length,5);assert.equal(d.excludedRows.reduce((s,r)=>s+r.spend,0),210);assert.equal(d.excludedRows.reduce((s,r)=>s+r.applications,0),2);assert.equal(C.totals(d.rows).spend,9000);assert.equal(C.totals(d.rows).applications,5);
 assert.deepEqual(d.excludedRows.map(r=>r.line),[4,5,6,7,8]);assert.equal(d.excludedRows[0].impressions,1);assert.equal(d.excludedRows[0].clicks,2);
 const state=W.normalizeAnalysis(W.blankAnalysis()),plan=M.prepareAds(state,[d],{idFactory});assert.equal(plan.summaries[0].excludedRows.reduce((s,r)=>s+r.spend,0),210);M.applyAds(state,plan);const restored=JSON.parse(JSON.stringify(state));assert.equal(restored.datasets[0].excludedRows.length,5);assert.equal(restored.datasets[0].rows.length,2);M.validateMonthly(restored);
});

test('general exclusion never skips missing or invalid numbers and cannot overwrite a month with no retained rows',()=>{
 for(const row of ['異常,a,不明,2,0,0,28','異常,a,10,-1,0,0,0','異常,a,10,2,0,0,','異常,a,10,2,0,0,-1'])assert.throws(()=>make([row],'bad',{excludeCountAnomalies:true}));
 assert.throws(()=>make(['逆転,a,1,2,0,0,28'],'strict',{excludeZeroCostAnomalies:false,excludeCountAnomalies:false}),/クリック数が表示回数/);
 const state=W.normalizeAnalysis(W.blankAnalysis());M.applyAds(state,M.prepareAds(state,[make(['正常,a,100,10,1,1,1000'])],{idFactory}));const before=structuredClone(state);const excluded=make(['逆転,a,1,2,0,0,28'],'empty',{excludeCountAnomalies:true});assert.throws(()=>M.prepareAds(state,[excluded],{idFactory}),/取り込める求人がありません/);assert.deepEqual(state,before);
});
