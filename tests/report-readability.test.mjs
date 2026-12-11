import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as R from '../dist/reports.js';
import * as F from '../dist/features.js';
import * as P from '../dist/pivot.js';
import * as UI from '../dist/pivot-ui.js';
import * as SAUI from '../dist/sa-ui.js';
import * as W from '../dist/workspaces.js';
import * as T from '../dist/table-ui.js';

const options={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'spend',sortDir:-1,page:0,showDiff:false};
function fixture(){
 const current=C.makeDataset({id:'now',name:'架空.csv',start:'2026-11-01',end:'2026-11-12',csv:'求人,企業名,キャンペーン,参照番号,求人URL,カテゴリー,表示回数,クリック数,応募数,費用\n事務 c001,会社Ａ,事務,a,https://example.test/a,"001,J1",1000,100,2,4000\n入力 c001,会社Ａ,事務,b,https://example.test/b,"001,J2",200,20,0,6000\n受付 c002,会社Ｂ,受付,c,https://example.test/c,"002,J3",200,10,1,1000\n作業 c003,会社Ｃ,作業,d,https://example.test/d,"003,J4",0,0,0,0'});
 const state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[current];state.current=current.id;state.ageReference={max:59};state.pivotSettings={...P.defaults({}),axes:['workId','title'],byCampaign:false};
 state.applicantFiles=[{name:'架空応募.csv',month:'2026-11',rows:[
  {id:'one',url:'https://example.test/a',date:'2026-11-02',received:'2026-11-02',route:'Indeed',age:30,tokens:['one']},
  {id:'two',url:'https://example.test/a',date:'2026-11-03',received:'2026-11-03',route:'求人ボックス',age:40,tokens:['two']},
  {id:'three',url:'https://example.test/b',date:'2026-11-04',received:'2026-11-04',route:'Google',age:50,tokens:['three']}
 ]}];
 const entities=C.entities(state.datasets);let page=0;
 const hooks={state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/account',place:()=> '架空会社／アカウント',entities:()=>entities,evalIds:()=>[current.id],setPage:value=>{page=value;},page:()=>page,rulesPanel:()=>'',badge:()=>'',delta:()=>'',pendingImports:()=>'',summarizeRows:F.summarizeRows,metricValue:F.metricValue,metricNote:F.routeMetricNote};
 F.configure(hooks);UI.configure(hooks);return {current,state,entities,hooks};
}
const forbidden=['有効応募者数','有効応募者率','有効応募者単価','応募完了率','応募開始単価','参照番号'];

test('all performance reports and exports share the reduced columns and put Indeed CPA before spend',()=>{
 const {state,entities}=fixture(),headers=R.metricColumns.map(column=>column[1]);
 assert.equal(headers.length,17);for(const label of forbidden)assert.ok(!headers.some(value=>value.includes(label)));
 assert.ok(headers.indexOf('Indeed応募単価')<headers.indexOf('Indeed費用'));assert.ok(!R.allColumns.some(c=>c[0]==='ref'));
 const jobCSV=F.exportJobRows(entities,options),pivotCSV=UI.exportRows(),analysisCSV=F.exportAnalysisRows(entities);
 for(const rows of [jobCSV,pivotCSV,analysisCSV]){const header=rows.find(row=>row.includes('Indeed費用'));for(const label of forbidden)assert.ok(!header.some(value=>typeof value==='string'&&value.includes(label)));assert.ok(header.indexOf('Indeed応募単価')<header.indexOf('Indeed費用'));}
 state.analysisSettings.showAllMetrics=true;
 for(const html of [F.jobs(entities,options),F.campaigns(),F.analysisPage(entities),UI.page()])for(const label of forbidden)assert.ok(!html.includes(label),label);
 assert.equal(jobCSV.slice(1).reduce((sum,row)=>sum+row[jobCSV[0].indexOf('Indeed費用')],0),11000);
});

test('work ID and case code reports show parent totals plus the numeric job rows immediately',()=>{
 const {state,current}=fixture();
 for(const field of ['workId','caseCode']){
  state.pivotSettings.axes=[field,'title'];UI.invalidate();const html=UI.page();
  assert.match(html,/aria-expanded="true"/);assert.equal((html.match(/data-detail=/g)||[]).length,current.rows.length);
  const group=P.buildPivot(current,null,state.pivotSettings).roots.find(node=>node.rows.length===2);assert.equal(group.metrics.spend,10000);assert.equal(group.metrics.cpa,5000);
  assert.match(html,field==='caseCode'?/<button class="job-title" data-detail="[^"]+">事務<\/button>/:/<button class="job-title" data-detail="[^"]+">事務 c001<\/button>/);assert.ok(!html.includes('配分対象</'));
 }
 const jobs=F.jobs(C.entities([current]),options);assert.match(jobs,/<td><button class="job-title" data-detail="[^"]+">事務 c001<\/button>/);assert.doesNotMatch(jobs,/data-feedback-job=/);
});

test('an interior hierarchy page repeats all ancestors and never changes raw or CSV totals',()=>{
 const {current,state}=fixture();current.rows=Array.from({length:135},(_,i)=>({...current.rows[0],title:'原稿'+i,key:'key'+i,spend:100}));state.applicantFiles=[];F.invalidate();UI.invalidate();
 const model=P.buildPivot(current,null,state.pivotSettings),nodes=P.visibleNodes(model,{},true),page=P.pageNodes(model,nodes,1);
 assert.equal(page.rows.length,51);assert.equal(page.contextIds.size,1);assert.equal(page.rows[0].field,'workId');assert.equal(page.rows[1].field,'title');assert.equal(page.rows[0].metrics.spend,13500);
 assert.equal(model.leafNodes.reduce((sum,node)=>sum+node.metrics.spend,0),13500);const csv=UI.exportRows(),head=csv[0];assert.equal(csv.slice(1).reduce((sum,row)=>sum+row[head.indexOf('Indeed費用')],0),13500);
 const closed=P.visibleNodes(model,{},false);assert.equal(closed.length,1);
});

test('pivot numeric filters act on jobs before recomputing parent totals and can use all-route metrics',()=>{
 const {current,state}=fixture(),summarize=(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values;
 let rule={...state.pivotSettings,filters:{clicks:{min:50,presence:'present'}}},model=P.buildPivot(current,null,rule,{summarize});
 assert.equal(model.rows.length,1);assert.equal(model.metrics.spend,4000);assert.equal(model.roots[0].metrics.cpa,2000);
 rule={...state.pivotSettings,sort:'allPeople',direction:1,filters:{allPeople:{min:1}}};model=P.buildPivot(current,null,rule,{summarize});assert.equal(model.rows.length,2);assert.equal(model.metrics.spend,10000);assert.deepEqual(model.roots[0].children.map(node=>node.rows[0].ref),['b','a']);
 rule={...state.pivotSettings,filters:{cpa:{presence:'missing'}}};model=P.buildPivot(current,null,rule,{summarize});assert.equal(model.rows.length,2);assert.equal(model.metrics.spend,6000);
 assert.throws(()=>T.validateFilters({spend:{min:10,max:5}}));assert.throws(()=>T.validateFilters({qualified:{min:1}}));
});

test('campaigns sort ascending or descending on aggregate columns, filter whole campaigns and leave unavailable CPA last',()=>{
 const {state}=fixture();state.campaignReportSettings={sort:'spend',direction:1,filters:{}};
 assert.deepEqual(F.campaignModel().rows.map(row=>row.campaign),['作業','受付','事務']);state.campaignReportSettings.direction=-1;assert.deepEqual(F.campaignModel().rows.map(row=>row.campaign),['事務','受付','作業']);
 state.campaignReportSettings={sort:'cpa',direction:1,filters:{}};assert.deepEqual(F.campaignModel().rows.map(row=>row.campaign),['受付','事務','作業']);
 state.campaignReportSettings={sort:'label',direction:1,filters:{clicks:{min:20}}};const model=F.campaignModel();assert.equal(model.rows.length,1);assert.equal(model.rows[0].metrics.spend,10000);assert.equal(model.rows[0].values.allApplications,3);
 const html=F.campaigns();assert.match(html,/キャンペーン別の並べ替え順序/);assert.match(html,/data-report-column="cpa"/);assert.equal((html.match(/data-campaign-record=/g)||[]).length,1);
 const restored=JSON.parse(JSON.stringify(state));restored.applicantFiles=[];F.validateState(restored);assert.deepEqual(restored.campaignReportSettings,state.campaignReportSettings);assert.equal(W.blankAnalysis().campaignReportSettings,undefined);
});

test('stored report sorts and filters carry over to the corresponding applicant metrics',()=>{
 const {state}=fixture();state.applicantFiles=[];
 state.campaignReportSettings={sort:'allApplications',direction:-1,filters:{allCvr:{min:.02}}};
 state.jobFilters={allApplications:{min:1},allPeople:{min:3}};
 state.pivotSettings={...P.defaults(state),sort:'allCpa',filters:{allApplications:{min:2}}};
 state.analysisSettings.sort='allCpa';
 F.validateState(state);F.validateState(state);
 assert.deepEqual(state.campaignReportSettings,{sort:'allPeople',direction:-1,filters:{allPeopleCvr:{min:.02}}});
 assert.deepEqual(state.jobFilters,{allPeople:{min:3}});
 assert.equal(state.pivotSettings.sort,'allPeopleCpa');
 assert.deepEqual(state.pivotSettings.filters,{allPeople:{min:2}});
 assert.equal(state.analysisSettings.sort,'allPeopleCpa');
});

test('retired reference axes and hidden legacy filters cannot silently constrain a current report',()=>{
 const {current,state,entities}=fixture(),keys=current.rows.map(row=>row.key);state.pivotSettings={...P.defaults({}),axes:['ref'],filter:{field:'ref',query:'secret',match:'contains'}};
 assert.deepEqual(P.settings(state).axes,['title']);assert.equal(P.settings(state).filter.query,'');assert.ok(!P.dimensions.some(c=>c[0]==='ref'));
 state.jobFilters={ref:{query:'impossible'},qualified:{min:999},completion:{min:1},cpas:{max:1}};assert.equal(F.filtered(entities,options).length,current.rows.length);assert.deepEqual(current.rows.map(row=>row.key),keys);
});

test('operation metrics also omit the qualified count, rate and cost without erasing saved observations',()=>{
 const {state,hooks}=fixture();state.sa.tab='outcomes';SAUI.configure(hooks);const html=SAUI.page(C.entities(state.datasets));assert.doesNotMatch(html,/name="qualified"/);assert.doesNotMatch(html,/<td>有効応募<\/td>/);assert.doesNotMatch(html,/有効応募者数/);
});
