import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as K from '../dist/cases.js';
import * as P from '../dist/pivot.js';
import * as UI from '../dist/pivot-ui.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';

function fixture(){
 const csv='求人,企業名,キャンペーン,参照番号,求人URL,都道府県,市区町村,カテゴリー,雇用形態,職種,表示回数,クリック数,応募開始数,応募数,費用\n事務 c001,勤務先Ａ,一般,a,https://example.test/a,愛知県,名古屋市,"00123,JOB1",派遣社員,事務,1000,100,3,2,4000\n入力 c001,勤務先Ａ,一般,b,https://example.test/b,愛知県,名古屋市,"00123,JOB2",派遣社員,事務,200,20,0,0,6000\n受付 t002,勤務先Ｂ,一般,c,https://example.test/c,岐阜県,岐阜市,"00456,JOB3",正社員,接客,300,30,1,1,3000\n事務 c001,勤務先Ａ,別枠,d,https://example.test/d,愛知県,豊田市,"00123,JOB4",契約社員,事務,500,50,0,0,2000\n軽作業 AB1007,勤務先Ｃ,別枠,e,https://example.test/e,愛知県,豊田市,"12,34,J1,J2",派遣社員,製造,0,0,0,0,0';
 const current=C.makeDataset({id:'now',name:'架空.csv',start:'2026-11-01',end:'2026-11-12',csv});
 const state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[current];state.current=current.id;state.ageReference={max:59};
 state.applicantFiles=[{name:'架空応募者.csv',month:'2026-11',rows:[
  {id:'a1',url:'https://example.test/a',date:'2026-11-02',received:'2026-11-02',route:'Indeed',age:30,tokens:['one']},
  {id:'a2',url:'https://example.test/a',date:'2026-11-03',received:'2026-11-03',route:'Indeed',age:61,tokens:['two']},
  {id:'b1',url:'https://example.test/b',date:'2026-11-04',received:'2026-11-04',route:'求人ボックス',age:40,tokens:['three']},
  {id:'c1',url:'https://example.test/c',date:'2026-11-05',received:'2026-11-05',route:'Google',age:30,tokens:['one']}
 ]}];
 const hooks={state:()=>state,datasets:()=>state.datasets,scope:()=> 'scope1',summarizeRows:F.summarizeRows,metricValue:F.metricValue,metricNote:F.routeMetricNote,delta:()=>'',place:()=> '架空会社／支店'};
 F.configure(hooks);UI.configure(hooks);return {current,state,hooks};
}

test('category IDs preserve leading zeroes, normalize width, and leave multiple candidates unclassified per field',()=>{
 assert.equal(C.categoryIds('００１２３，ＡＢ０１').workId,'00123');assert.equal(C.categoryIds('００１２３，ＡＢ０１').jobId,'AB01');
 assert.deepEqual([C.categoryIds('12,34,J1').workId,C.categoryIds('12,34,J1').jobId],['','J1']);
 assert.equal(C.categoryIds('12,J1,J2').jobStatus,'ambiguous');assert.equal(C.categoryIds('12,J1,J2').workId,'12');
 assert.equal(C.categoryIds('12,12;J1;J1').workId,'12');assert.equal(C.categoryIds('製造').jobStatus,'unparsed');assert.equal(C.categoryIds('').workStatus,'missing');
 assert.equal(C.categoryIds('123ABC').jobId,'123ABC');assert.equal(C.categoryIds('123ABC').workId,'');
});

test('case codes support alphanumeric prefixes and digits-only with explicit length; ambiguous salary or year tokens remain unparsed',()=>{
 assert.equal(K.extractCode('軽作業 ＡＢ１００７','AB1'),'ab1007');assert.equal(K.extractCode('仕事 t002','t'),'t002');
 assert.equal(K.extractCode('入力 ００１２３','',{digitsOnly:true}),'00123');
 assert.equal(K.extractCode('2026年 入力00123','',{digitsOnly:true}),'');
 assert.equal(K.extractCode('2026年 入力00123','',{digitsOnly:true,digits:5}),'00123');
 assert.equal(K.codeInfo('c001 c002','c').status,'ambiguous');assert.equal(K.extractCode('abc001','c'),'');
 assert.throws(()=>K.validateGrouping({mode:'code',prefix:'a.*'}));
});

test('all source dimensions import and every hierarchy counts each raw row once, preserving zero-application cost and weighted rates',()=>{
 const {current}=fixture(),base=P.defaults({});assert.equal(current.rows[0].employment,'派遣社員');
 for(const [field]of P.dimensions){const m=P.buildPivot(current,null,{...base,axes:[field]});assert.equal(m.leafNodes.reduce((s,x)=>s+x.rows.length,0),5);assert.equal(m.leafNodes.reduce((s,x)=>s+x.metrics.spend,0),15000);}
 let m=P.buildPivot(current,null,{...base,axes:['company','title']});const a=m.roots.find(r=>r.campaign==='一般'&&r.label===C.clean('勤務先Ａ'));
 assert.equal(a.rows.length,2);assert.equal(a.metrics.spend,10000);assert.equal(a.metrics.cpa,5000);assert.equal(a.metrics.ctr,120/1200);assert.equal(m.metrics.spend,15000);
 m=P.buildPivot(current,null,{...base,axes:['caseCode','title']});assert.equal(m.roots.filter(r=>r.label==='c001').length,2);assert.equal(m.leafNodes.length,5);
 m=P.buildPivot(current,null,{...base,byCampaign:false,axes:['company']});assert.equal(m.roots.find(r=>r.label===C.clean('勤務先Ａ')).rows.length,3);assert.equal(m.leafNodes.length,3);
});

test('dimension order, exact filters and selected campaigns change group membership without joining unrelated company labels',()=>{
 const {current}=fixture(),rule={...P.defaults({}),byCampaign:false,axes:['pref','city','title']};
 const m=P.buildPivot(current,null,rule);assert.equal(m.roots.find(r=>r.label==='愛知県').children.length,2);
 const filtered=P.buildPivot(current,null,{...rule,campaigns:['一般'],filter:{field:'workId',query:'00123',match:'exact'}});assert.equal(filtered.rows.length,2);assert.equal(filtered.metrics.spend,10000);
 const none=P.buildPivot(current,null,{...rule,campaigns:[]});assert.equal(none.rows.length,0);
 const caseInsensitive=P.buildPivot(current,null,{...rule,filter:{field:'jobId',query:'job',match:'contains'}});assert.equal(caseInsensitive.rows.length,4);
 const two={rows:[{...current.rows[0],company:'A B'},{...current.rows[1],company:'AB'}]};assert.equal(P.buildPivot(two,null,{...rule,axes:['company']}).roots.length,2);
});

test('comparison uses original dimensions of each period and unknown legacy fields stay distinct from zero',()=>{
 const {current,state}=fixture(),old=structuredClone(current);old.id='old';old.start='2026-10-01';old.end='2026-10-31';old.rows.forEach(row=>{delete row.employment;});old.rows[0].company='以前の勤務先';
 const m=P.buildPivot(current,old,{...P.defaults({}),axes:['company','ref']});assert.equal(m.roots.find(r=>r.campaign==='一般'&&r.label===C.clean('勤務先Ａ')).rows.length,2);assert.equal(m.roots.find(r=>r.campaign==='一般'&&r.label===C.clean('勤務先Ａ')).previousRows.length,1);
 assert.equal(m.leafNodes.find(r=>r.label==='a').previousRows.length,0);
 state.datasets.push(old);state.previous='old';const missing=F.summarizeRows([],{datasetId:'old'});assert.equal(missing.values.spend,null);assert.equal(missing.values.allApplications,null);
 const employment=P.buildPivot(current,old,{...P.defaults({}),axes:['employment']});assert.ok(employment.leafNodes.every(node=>node.previousRows.length===0));
});

test('pivot summaries keep Indeed and all-route records separate, global first-person ownership and exact job/campaign scoping',()=>{
 const {current,state}=fixture(),a=F.summarizeRows(current.rows.slice(0,2)).values,total=F.summarizeRows(current.rows).values;
 assert.equal(a.applications,2);assert.equal(a.allApplications,3);assert.equal(a.allCvr,3/120);assert.equal(a.allCpa,10000/3);assert.equal(a.ageCount,2);assert.equal(total.allApplications,4);assert.equal(total.ageCount,2);
 const c=F.summarizeRows([current.rows[2]]).values;assert.equal(c.allApplications,1);assert.equal(c.ageCount,0);assert.equal(c.qualified,null);
 // Linking an old identity to another campaign must not include its applications in an unrelated pivot row.
 state.links[current.rows[3].key]=current.rows[0].key;F.invalidate();assert.equal(F.summarizeRows([current.rows[3]]).values.allApplications,0);
 state.applicantFiles=[];F.invalidate();assert.equal(F.summarizeRows(current.rows).values.allApplications,null);
});

test('pivot CSV exports terminal groups only, fixed metrics and null comparison values, and settings round-trip per account',()=>{
 const {current,state,hooks}=fixture();state.pivotSettings={...P.defaults({}),axes:['company','workId','jobId']};
 const out=UI.exportRows(),head=out[0];assert.equal(out.slice(1).reduce((s,row)=>s+row[head.indexOf('Indeed費用')],0),15000);assert.equal(out.slice(1).reduce((s,row)=>s+row[head.indexOf('全経路応募者数（重複除外）')],0),3);assert.equal(out.slice(1).reduce((s,row)=>s+row[head.indexOf('求人数')],0),current.rows.length);
 const root=W.emptyRoot();W.selectedBranch(root).data=state;const restored=JSON.parse(JSON.stringify(root));W.activeData(restored).applicantFiles=[];F.validateState(W.activeData(restored));assert.deepEqual(W.activeData(restored).pivotSettings,state.pivotSettings);assert.equal(W.activeData(W.emptyRoot()).pivotSettings,undefined);
 assert.throws(()=>P.validateSettings({...P.defaults({}),axes:['company','company']}));assert.throws(()=>P.validateSettings({...P.defaults({}),axes:['spend']}));assert.throws(()=>P.validateSettings({...P.defaults({}),code:{prefix:'*',mode:'off'}}));
 const html=UI.page();assert.match(html,/案件コードの読み取り方/);assert.match(html,/お仕事ID・求人ID/);assert.match(html,/ID・案件コードを判別できない原稿/);assert.equal((html.match(/data-pivot-row=/g)||[]).length,P.visibleNodes(P.buildPivot(current,null,state.pivotSettings),{},true).length);
});

test('large hierarchies render only the first 50 visible rows and do not summarize thousands of hidden leaves',()=>{
 const {current,state,hooks}=fixture(),rows=Array.from({length:4525},(_,i)=>({...current.rows[i%5],key:'job'+i,company:'会社'+i,ref:String(i)}));current.rows=rows;state.applicantFiles=[];
 let calls=0;UI.configure({...hooks,summarizeRows:(...args)=>{calls++;return F.summarizeRows(...args);}});F.invalidate();const html=UI.page();assert.equal((html.match(/data-pivot-row=/g)||[]).length,50);const campaignTotals=(html.match(/class="pivot-campaign-heading"/g)||[]).length;
 assert.equal(calls,51+campaignTotals);
 const tree=P.buildPivot(current,null,{...P.defaults({}),axes:['company','title']});assert.equal(tree.leafNodes.length,4525);assert.equal(P.visibleNodes(tree,{}).length,4525);assert.equal(tree.leafNodes.reduce((s,node)=>s+node.rows.length,0),4525);
});
