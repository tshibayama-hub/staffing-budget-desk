import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as W from '../dist/workspaces.js';

test('priority one has the largest weight and five the smallest under equal conditions',()=>{
 const groups=[1,2,3,4,5].map(priority=>({id:String(priority),name:'campaign'+priority,priority,count:1}));
 const result=C.allocation({budget:15000,groups,useEfficiency:false});
 assert.deepEqual(result.groups.map(g=>g.priorityScore),[5,4,3,2,1]);
 assert.deepEqual(result.groups.map(g=>g.amount),[5000,4000,3000,2000,1000]);
 assert.equal(result.allocated+result.reserve,15000);
});
test('priority reversal retains caps, fixed budgets, empty-job reserves and integer money conservation',()=>{
 const groups=[{id:'high',name:'high',priority:1,count:1,cap:1000},{id:'low',name:'low',priority:5,count:1}];
 let r=C.allocation({budget:6001,groups});assert.equal(r.groups[0].amount,1000);assert.equal(r.groups[1].amount,5001);assert.equal(r.reserve,0);
 r=C.allocation({budget:6001,groups:[{...groups[0],cap:'',manual:1234},groups[1]]});assert.equal(r.groups[0].amount,1234);assert.equal(r.groups[1].amount,4767);
 assert.equal(C.allocation({budget:6001,groups:[{...groups[0],count:0}]}).reserve,6001);
 for(const priority of [0,6,2.5,NaN])assert.throws(()=>C.allocation({budget:1000,groups:[{...groups[0],priority}]}));
});
test('old stored priorities migrate once without reversing prior preferences, caps or historical text',()=>{
 const old=W.blankAnalysis();delete old.priorityScale;
 old.groups=[{id:'high',name:'high',priority:5,count:1,cap:'',manual:''},{id:'low',name:'low',priority:1,count:1,cap:'',manual:''},{id:'normal',name:'normal',priority:3,count:1,cap:5000,manual:''}];
 old.feedback=[{action:'priority',text:'当時の優先度５',summary:'優先度を５へ変更'}];
 W.normalizeAnalysis(old);assert.equal(old.priorityScale,2);assert.deepEqual(old.groups.map(g=>g.priority),[1,5,3]);assert.equal(old.groups[2].cap,5000);
 assert.equal(old.feedback[0].text,'当時の優先度５');assert.equal(old.feedback[0].summary,'優先度を５へ変更');assert.equal(old.feedback[0].priorityScale,1);
 const copy=JSON.parse(JSON.stringify(old));W.normalizeAnalysis(copy);assert.deepEqual(copy.groups.map(g=>g.priority),[1,5,3]);
 assert.deepEqual(C.allocation({budget:9000,groups:copy.groups}).groups.map(g=>g.amount),[5000,1000,3000]);
});
test('new settings and restored new backups keep one as highest with no second conversion',()=>{
 const fresh=W.blankAnalysis();fresh.groups=[{id:'a',name:'a',priority:1}];W.normalizeAnalysis(fresh);assert.equal(fresh.groups[0].priority,1);
 const restored=JSON.parse(JSON.stringify(fresh));W.normalizeAnalysis(restored);assert.equal(restored.groups[0].priority,1);
});
