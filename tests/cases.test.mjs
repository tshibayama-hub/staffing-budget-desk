import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as K from '../dist/cases.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';

function fixture(){
 const csv='求人,キャンペーン,企業名,参照番号,求人URL,表示回数,クリック数,応募開始数,応募数,費用\n入力スタッフ c100,事務,例の会社,a,https://example.test/a,1000,100,3,2,4000\nオフィス事務 c100,事務,例の会社,b,https://example.test/b,500,50,1,0,6000\n受付 c200,事務,例の会社,c,https://example.test/c,600,60,2,1,2000\n入力 c100,別枠,例の会社,d,https://example.test/d,400,40,0,0,3000\n番号なし,事務,例の会社,e,https://example.test/e,100,10,0,0,1000\n番号なし,事務,例の会社,f,https://example.test/f,200,20,0,0,2000';
 const d=C.makeDataset({id:'case-period',name:'example.csv',start:'2026-04-01',end:'2026-04-10',csv}),entities=C.entities([d]),state=W.normalizeAnalysis(W.blankAnalysis());
 state.datasets=[d];state.current=d.id;state.caseGrouping={mode:'code',prefix:'c'};state.analysisSettings.mode='cases';state.ageReference={max:59};
 state.applicantFiles=[{name:'example-applicants.csv',rows:[
  {id:'one',url:'https://example.test/a',date:'2026-04-02',received:'2026-04-02 10:00:00',route:'Indeed',age:40,tokens:['person-one']},
  {id:'two',url:'https://example.test/a',date:'2026-04-03',received:'2026-04-03 10:00:00',route:'Indeed',age:62,tokens:['person-two']},
  {id:'three',url:'https://example.test/c',date:'2026-04-04',received:'2026-04-04 10:00:00',route:'Indeed',age:40,tokens:['person-one']}
 ]}];
 let page=0;F.configure({state:()=>state,datasets:()=>[d],evalIds:()=>[d.id],entities:()=>entities,place:()=> '例の会社／例の支店',scope:()=> 'test',setPage:v=>{page=v;},page:()=>page,rulesPanel:()=>'',delta:()=>'',badge:()=>'',pendingImports:()=>''});F.invalidate();return {d,entities,state};
}

test('code extraction is explicit, normalizes full-width characters, keeps leading zeros, and rejects ambiguous strings',()=>{
 assert.equal(K.extractCode('事務 Ｃ００１２３'),'c00123');assert.equal(K.extractCode('事務c100'),'c100');assert.equal(K.extractCode('c100の事務'),'c100');
 assert.equal(K.extractCode('abc100スタッフ'),'');assert.equal(K.extractCode('c100x'),'');assert.equal(K.extractCode('C++エンジニア'),'');assert.equal(K.extractCode('c100／c101'),'');assert.equal(K.extractCode('c100／c100'),'c100');
 assert.equal(K.extractCode('仕事 JOB123','job'),'job123');assert.throws(()=>K.validateGrouping({mode:'code',prefix:'.*'}));
});

test('same code groups variants only within a campaign and company; unknown codes never merge by title',()=>{
 const {d}=fixture(),groups=K.groupCases(d.rows,{mode:'code',prefix:'c'});
 assert.equal(groups.length,5);assert.equal(groups.find(g=>g.campaign==='事務'&&g.code==='c100').jobs.length,2);
 assert.equal(groups.filter(g=>g.code==='c100').length,2);assert.equal(groups.filter(g=>!g.known).length,2);
 const copied={...d.rows[0],key:'other-company',company:'別会社'};assert.equal(K.groupCases([...d.rows,copied],{mode:'code',prefix:'c'}).length,6);
 assert.equal(K.groupCases(d.rows,{mode:'off',prefix:'c'}).length,d.rows.length);
});

test('job and column searches compare a full code, with sorting inside each case and campaign',()=>{
 const {d,state}=fixture();
 state.caseGrouping={mode:'code',prefix:'c, t'};
 d.rows.push(
  {...d.rows[1],key:'ref:long',ref:'long',title:'経理 c1000'},
  {...d.rows[1],key:'ref:t',ref:'t',title:'経理 t100'},
  {...d.rows[1],key:'ref:ambiguous',ref:'ambiguous',title:'経理 c100／t100'}
 );
 const entities=C.entities([d]),base={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'clicks',sortDir:1,page:0,showDiff:true};
 assert.deepEqual(F.filtered(entities,{...base,query:'Ｃ１００'}).map(item=>item.row.ref),['d','b','a']);
 state.jobFilters.title={query:'c100'};
 assert.deepEqual(F.filtered(entities,base).map(item=>item.row.ref),['d','b','a']);
 const campaign=F.jobReportSnapshot(entities,base).lines.filter(line=>line.campaign==='事務');
 assert.deepEqual(campaign.map(line=>line.kind),['campaignHeading','case','job','job']);
 assert.deepEqual(campaign.slice(1).map(line=>line.values.clicks),[150,50,100]);
 delete state.jobFilters.title;
 const sorted=F.jobReportSnapshot(entities,{...base,sortDir:-1}).lines.filter(line=>line.campaign==='事務');
 const cases=sorted.filter(line=>line.kind==='case').map(line=>line.values.clicks);
 assert.deepEqual(cases,[...cases].sort((a,b)=>b-a));
 const group=sorted.findIndex(line=>line.kind==='case'&&line.label==='c100');
 assert.deepEqual(sorted.slice(group+1,group+3).map(line=>line.values.clicks),[100,50]);
});

test('case totals include zero-application sibling costs and recompute ratios; analysis selection never sums its detail twice',()=>{
 const {d,entities,state}=fixture();let model=F.analysisModel(entities),group=model.rows.find(g=>g.code==='c100');
 assert.equal(model.rows.length,2);assert.equal(group.jobs.length,2);assert.equal(group.metrics.spend,10000);assert.equal(group.metrics.applications,2);assert.equal(group.metrics.cpa,5000);assert.equal(group.metrics.ctr,150/1500);assert.equal(group.values.ageCount,1);assert.equal(group.values.ageCPA,10000);assert.equal(group.values.ageShare,.5);
 assert.equal(model.metrics.spend,12000);assert.equal(model.metrics.applications,3);assert.equal(model.values.ageCount,1);assert.equal(model.values.ageCPA,12000);assert.equal(model.sourceRows.length,3);
 state.analysisSettings.selectedCases=[group.id];model=F.analysisModel(entities);assert.equal(model.metrics.spend,10000);assert.equal(model.sourceRows.length,2);assert.equal(F.analysisCampaignGroups(model)[0].metrics.spend,10000);
 const exported=F.exportAnalysisRows(entities),headerIndex=exported.findIndex(row=>row[0]==='キャンペーン'&&row[1]==='案件・キャンペーン'),header=exported[headerIndex],rows=exported.slice(headerIndex+1);assert.equal(rows.length,1);assert.equal(rows[0][header.indexOf('Indeed費用')],10000);
 state.analysisSettings.mode='jobs';state.analysisSettings.selectedJobs=null;model=F.analysisModel(entities);assert.equal(model.metrics.spend,6000);assert.equal(model.sourceRows.length,2);
 state.analysisSettings.mode='campaigns';model=F.analysisModel(entities);assert.equal(model.metrics.spend,15000);
 assert.equal(C.totals(d.rows).spend,18000);
});

test('case sorting and filters preserve group membership, unknown metrics, and underlying IDs',()=>{
 const {d,entities,state}=fixture(),options={query:'',filter:'all',statusFilter:'all',sort:'spend',sortDir:-1,page:0,onlyCurrent:true,showDiff:false};
 state.combineReposts=false;
 state.analysisSettings.sort='spend';state.analysisSettings.sortDir=1;assert.equal(F.analysisModel(entities).rows[0].code,'c200');
 state.analysisSettings.sortDir=-1;assert.equal(F.analysisModel(entities).rows[0].code,'c100');
 state.analysisSettings.query='オフィス';let model=F.analysisModel(entities);assert.equal(model.rows.length,1);assert.equal(model.metrics.spend,10000);assert.equal(model.sourceRows.length,2);
 state.jobFilters.applications={min:1};const groups=F.caseModel(entities,options);assert.equal(groups.find(g=>g.code==='c100').metrics.spend,4000);
 delete state.jobFilters.applications;const html=F.jobs(entities,options);assert.match(html,/data-case-record=/);assert.match(html,/case-job/);assert.equal((html.match(/data-job-record=/g)||[]).length,d.rows.length);
 const before=structuredClone(state.links);F.caseModel(entities);assert.deepEqual(state.links,before);
 const exported=F.exportJobRows(entities,options),header=exported[0];assert.equal(exported.length,d.rows.length+1);assert.equal(exported.slice(1).reduce((sum,row)=>sum+row[header.indexOf('Indeed費用')],0),18000);assert.equal(exported[1][header.indexOf('案件グループ')],'c100');
});

test('manual grouping overrides a parsed code and survives independent workspace backup without affecting other customers',()=>{
 const {d,state}=fixture();state.overrides[d.rows[0].key]={caseLabel:'手動グループ'};state.overrides[d.rows[2].key]={caseLabel:'手動グループ'};
 const groups=K.groupCases(d.rows,state.caseGrouping,state.overrides);assert.equal(groups.find(g=>g.label==='手動グループ').jobs.length,2);
 state.applicantFiles=[];const root=W.emptyRoot();W.selectedBranch(root).data=state;const restored=JSON.parse(JSON.stringify(root));F.validateState(W.activeData(restored));assert.deepEqual(W.activeData(restored).caseGrouping,{mode:'code',prefix:'c'});assert.equal(W.activeData(W.emptyRoot()).caseGrouping,undefined);
});

test('a changed case code cannot borrow the old case metrics; absence remains unavailable in grouped comparison',()=>{
 const make=(id,code,start,end)=>C.makeDataset({id,name:id+'.csv',start,end,csv:'求人,キャンペーン,参照番号,表示回数,クリック数,応募数,費用\n事務 '+code+',事務,same-job,1000,100,1,3000'});
 const old=make('old','c100','2026-03-01','2026-03-31'),next=make('next','c200','2026-04-01','2026-04-10'),state=W.normalizeAnalysis(W.blankAnalysis()),entities=C.entities([old,next]);state.datasets=[old,next];state.current='next';state.previous='old';state.caseGrouping={mode:'code',prefix:'c'};
 F.configure({state:()=>state,datasets:()=>state.datasets,evalIds:()=>['next'],entities:()=>entities});F.invalidate();
 const group=F.caseModel(entities)[0];assert.equal(group.code,'c200');assert.equal(group.metrics.spend,3000);assert.equal(group.previous.spend,null);assert.equal(group.previous.available,false);
});
