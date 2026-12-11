import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as P from '../dist/pivot.js';
import * as UI from '../dist/pivot-ui.js';
import * as W from '../dist/workspaces.js';

const jobOptions={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'spend',sortDir:-1,page:0,showDiff:true};
function fixture(){
 const header='求人,キャンペーン,参照番号,企業名,求人URL,カテゴリー,表示回数,クリック数,応募数,費用\n';
 const current=C.makeDataset({id:'now',name:'架空今月.csv',start:'2026-11-01',end:'2026-11-12',csv:header+'事務 c001,対象A,a,架空会社,https://example.test/a,"001,J1",1000,100,2,4000\n入力 c001,対象A,b,架空会社,https://example.test/b,"001,J2",200,20,0,6000\n受付 c002,対象B,c,架空会社,https://example.test/c,"002,J3",200,10,1,1000\n作業 c003,対象C,d,架空会社,https://example.test/d,"003,J4",0,0,0,0'});
 const previous=C.makeDataset({id:'old',name:'架空先月.csv',start:'2026-10-01',end:'2026-10-31',csv:header+'事務 c001,対象B,a,架空会社,https://example.test/a,"001,J1",500,50,1,3000\n入力 c001,対象A,b,架空会社,https://example.test/b,"001,J2",100,10,1,2000\n受付 c002,対象B,c,架空会社,https://example.test/c,"002,J3",100,10,0,500'});
 const record=(id,job,route='Indeed')=>({id,url:'https://example.test/'+job,date:'2026-11-02',received:'2026-11-02 '+id,route,age:40,status:'選考中',tokens:[id]});
 let state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[previous,current];state.current='now';state.previous='old';state.ageReference={max:59};state.pivotSettings={...P.defaults({}),axes:['workId','title']};state.applicantFiles=[{name:'架空応募.csv',month:'2026-11',rows:[record('one','a'),record('two','a','求人ボックス'),record('three','b','Google'),record('four','c')]}];
 let page=0;const hooks={state:()=>state,datasets:()=>state.datasets,scope:()=> 'company/account',place:()=> '架空会社／アカウント',entities:()=>C.entities(state.datasets),evalIds:()=>[state.current],setPage:value=>{page=value;},page:()=>page,rulesPanel:()=>'',badge:()=>'',delta:()=>'',pendingImports:()=>'',summarizeRows:F.summarizeRows,metricValue:F.metricValue,metricNote:F.routeMetricNote,sharedCampaignNames:F.sharedCampaignNames};
 F.configure(hooks);UI.configure(hooks);
 return {get state(){return state;},current,previous,entities:()=>C.entities(state.datasets),hooks,replaceState:next=>{state=next;F.invalidate();UI.invalidate();}};
}
function pivotData(){const rows=UI.exportRows(),head=rows[0];return {rows:rows.slice(1),drafts:rows.slice(1).reduce((sum,row)=>sum+row[head.indexOf('求人数')],0),spend:rows.slice(1).reduce((sum,row)=>sum+row[head.indexOf('Indeed費用')],0)};}

test('one shared selection limits jobs, campaign rows, application analyses and pivot exports to the same campaigns',()=>{
 const f=fixture();F.setSharedCampaigns(['対象A']);
 assert.deepEqual(F.sharedCampaignNames(),['対象A']);assert.deepEqual(F.campaignModel().rows.map(row=>row.campaign),['対象A']);
 const jobs=F.filtered(f.entities(),jobOptions);assert.equal(jobs.length,2);assert.ok(jobs.every(row=>row.values.campaign==='対象A'));assert.equal(jobs.reduce((sum,row)=>sum+row.current.spend,0),10000);
 for(const mode of ['jobs','campaigns','cases']){f.state.analysisSettings.mode=mode;if(mode==='cases')f.state.caseGrouping={mode:'code',prefix:'c'};const model=F.analysisModel(f.entities());assert.ok(model.rows.every(row=>row.campaign==='対象A'));assert.equal(model.values.allApplications,3);assert.equal(model.metrics.spend,mode==='jobs'?10000:10000);}
 assert.deepEqual(pivotData().drafts,2);assert.equal(pivotData().spend,10000);assert.match(F.sharedCampaignStrip(),/対象A/);
});

test('the job comparison campaign selection constrains both tabs while keeping the campaign inventory available',()=>{
 const f=fixture();
 f.state.jobFilters.campaign={values:['string:対象A','string:対象B'],presence:'all'};
 UI.configure({...f.hooks,sharedCampaignNames:F.jobReportCampaignNames});
 assert.deepEqual(F.sharedCampaignNames(),null);
 assert.deepEqual(F.campaignModel().rows.map(row=>row.campaign),['対象A','対象B','対象C']);
 assert.deepEqual(F.jobReportCampaignNames(),['対象A','対象B']);
 assert.equal(F.filtered(f.entities(),jobOptions).length,3);
 assert.deepEqual([...new Set(UI.reportSnapshot().lines.map(row=>row.campaign))],['対象A','対象B']);
 assert.equal(pivotData().spend,11000);
 assert.match(F.jobCampaignControls(),/対象C/);
});

test('campaign aggregate filters define the inherited scope without depending on local job or pivot filters',()=>{
 const f=fixture();f.state.campaignReportSettings={sort:'spend',direction:-1,filters:{spend:{min:5000}}};
 assert.deepEqual(F.sharedCampaignNames(),['対象A']);assert.equal(F.filtered(f.entities(),jobOptions).length,2);assert.equal(pivotData().drafts,2);
 f.state.jobFilters={clicks:{min:50}};assert.equal(F.filtered(f.entities(),jobOptions).length,1);assert.equal(pivotData().drafts,2);assert.equal(F.campaignModel().rows[0].metrics.spend,10000);
 f.state.pivotSettings.filters={clicks:{min:50}};UI.invalidate();assert.equal(pivotData().drafts,1);assert.equal(pivotData().spend,4000);assert.equal(F.campaignModel().rows[0].metrics.spend,10000);
});

test('empty selections and zero-cost campaign filters remain explicit and never fall back to all campaigns',()=>{
 const f=fixture();F.setSharedCampaigns([]);assert.deepEqual(F.sharedCampaignNames(),[]);assert.equal(F.campaignModel().rows.length,0);assert.equal(F.filtered(f.entities(),jobOptions).length,0);assert.equal(F.analysisModel(f.entities()).rows.length,0);assert.equal(pivotData().drafts,0);assert.match(F.sharedCampaignStrip(),/対象なし/);
 F.setSharedCampaigns(null);f.state.campaignReportSettings={sort:'spend',direction:-1,filters:{spend:{min:0,max:0}}};F.invalidate();UI.invalidate();assert.deepEqual(F.sharedCampaignNames(),['対象C']);const jobs=F.filtered(f.entities(),jobOptions);assert.equal(jobs.length,1);assert.equal(jobs[0].current.spend,0);assert.equal(pivotData().drafts,1);
 f.state.campaignReportSettings.filters={spend:{min:99999}};F.invalidate();UI.invalidate();assert.deepEqual(F.sharedCampaignNames(),[]);assert.equal(pivotData().drafts,0);
});

test('local campaign filters can only narrow the common base and switching the base clears stale local campaign selections',()=>{
 const f=fixture();F.setSharedCampaigns(['対象A']);f.state.jobFilters={campaign:{values:['string:対象B']},clicks:{min:5}};f.state.analysisSettings.campaigns=['対象B'];f.state.analysisSettings.selectedJobs=[];f.state.pivotSettings.campaigns=['対象B'];UI.invalidate();
 assert.equal(F.filtered(f.entities(),jobOptions).length,0);assert.equal(F.analysisModel(f.entities()).rows.length,0);assert.equal(pivotData().drafts,0);
 F.setSharedCampaigns(['対象B']);assert.equal(f.state.jobFilters.campaign,undefined);assert.deepEqual(f.state.jobFilters.clicks,{min:5});assert.equal(f.state.analysisSettings.campaigns,null);assert.equal(f.state.analysisSettings.selectedJobs,null);assert.equal(f.state.pivotSettings.campaigns,null);assert.equal(F.filtered(f.entities(),jobOptions).length,1);assert.equal(pivotData().drafts,1);
 f.state.jobFilters={};f.state.pivotSettings.filters={};UI.invalidate();assert.ok(F.filtered(f.entities(),jobOptions).every(row=>row.values.campaign==='対象B'));assert.deepEqual(F.sharedCampaignNames(),['対象B']);
});

test('a moved job cannot borrow comparison-period metrics or applicant records from an unselected campaign',()=>{
 const f=fixture();F.setSharedCampaigns(['対象A']);const jobs=F.filtered(f.entities(),jobOptions),moved=jobs.find(row=>row.row.ref==='a'),stable=jobs.find(row=>row.row.ref==='b');
 assert.equal(moved.current.spend,4000);assert.equal(moved.previous.spend,null);assert.equal(moved.previous.applications,null);assert.equal(stable.previous.spend,2000);
 const exported=F.exportJobRows(f.entities(),jobOptions),head=exported[0],row=exported.find(row=>row[0]==='事務 c001');assert.equal(row[head.indexOf('比較期間Indeed費用')],null);
 f.state.sharedCampaigns=['対象B'];F.invalidate();UI.invalidate();const historical=F.filtered(f.entities(),{...jobOptions,onlyCurrent:false}).find(row=>row.row.ref==='a');assert.equal(historical.current.spend,null);assert.equal(historical.previous.spend,3000);
});

test('the shared selection round-trips in backups, stays independent between accounts and does not mutate source data',()=>{
 const f=fixture(),original=JSON.stringify(f.state.datasets);F.setSharedCampaigns(['対象A','対象B']);f.state.campaignReportSettings={sort:'label',direction:1,filters:{label:{exclude:'対象B'}}};
 const root=W.emptyRoot();W.selectedBranch(root).data=f.state;const restored=JSON.parse(JSON.stringify(root));W.activeData(restored).applicantFiles=[];F.validateState(W.activeData(restored));assert.deepEqual(W.activeData(restored).sharedCampaigns,['対象A','対象B']);
 const other=W.normalizeAnalysis(W.blankAnalysis());other.datasets=f.state.datasets;other.current='now';other.previous='old';f.replaceState(other);assert.equal(F.sharedCampaignNames(),null);assert.equal(F.filtered(f.entities(),jobOptions).length,4);
 f.replaceState(W.activeData(restored));assert.deepEqual(F.sharedCampaignNames(),['対象A']);assert.equal(JSON.stringify(f.state.datasets),original);assert.equal(W.activeData(W.emptyRoot()).sharedCampaigns,undefined);
 assert.throws(()=>F.validateState({...other,sharedCampaigns:['対象A','対象A']}));assert.throws(()=>F.validateState({...other,sharedCampaigns:'対象A'}));
});

test('campaign selection controls keep the full inventory available and downstream screens expose the inherited scope',()=>{
 const f=fixture();F.setSharedCampaigns(['対象A']);const html=F.campaigns();assert.match(html,/共通で表示するキャンペーン/);assert.match(html,/data-campaign-pick="shared"/);assert.match(html,/data-campaign-scope-name="対象B"/);assert.match(html,/選んだ対象を求人別で見る/);assert.equal((html.match(/data-campaign-record=/g)||[]).length,1);
 assert.match(F.jobCampaignControls(),/求人別・項目別で見るキャンペーン/);assert.match(UI.page(),/この画面でさらに絞るキャンペーン/);
});

test('a saved campaign missing from the current month remains explicitly empty until the selection changes',()=>{
 fixture();F.setSharedCampaigns(['先月のみの対象']);assert.deepEqual(F.sharedCampaignNames(),[]);assert.equal(pivotData().drafts,0);
 const html=F.campaigns();assert.match(html,/<option value="multiple" selected>複数を選択する<\/option>/);assert.match(html,/この基準期間には実績がないキャンペーン/);assert.match(html,/選択は保存したまま/);
 F.setSharedCampaigns(null,{clearFilters:true});assert.equal(F.sharedCampaignNames(),null);
});

test('campaign keywords support multiple literal words, width/case normalization and all/any matching',()=>{
 assert.equal(F.matchesCampaignKeyword('東京・事務 C001',{query:'東京　ｃ００１',match:'all'}),true);
 assert.equal(F.matchesCampaignKeyword('大阪・事務',{query:'東京 事務',match:'all'}),false);
 assert.equal(F.matchesCampaignKeyword('大阪・事務',{query:'東京 事務',match:'any'}),true);
 assert.equal(F.matchesCampaignKeyword('東京・事務',{query:'.*',match:'all'}),false);
 assert.equal(F.matchesCampaignKeyword('東京・事務',{query:'　 ',match:'any'}),true);
 assert.throws(()=>F.matchesCampaignKeyword('東京',{query:'東京',match:'regex'}));
});

test('applied campaign words narrow every downstream report, applicant cohort and same-month comparison without borrowing a hidden campaign',()=>{
 const f=fixture();F.setCampaignComparison({open:true,baseline:'対象A',targets:['対象B']});F.setCampaignKeyword({query:'対象 b',match:'all'});
 assert.deepEqual(F.sharedCampaignNames(),['対象B']);assert.equal(F.campaignModel().rows.length,1);assert.equal(F.filtered(f.entities(),jobOptions).length,1);assert.equal(pivotData().spend,1000);
 const analysis=F.analysisModel(f.entities());assert.equal(analysis.values.allApplications,1);assert.equal(analysis.metrics.spend,1000);
 const comparison=F.campaignComparisonModel();assert.equal(comparison.baseline.available,false);assert.equal(comparison.baseline.values.spend,null);assert.equal(comparison.targets[0].differences.spend,null);assert.equal(comparison.ready,false);
 assert.match(F.sharedCampaignStrip(),/言葉の条件：対象 b/);assert.match(F.campaigns(),/表示中1／3件/);
 F.setCampaignKeyword({query:'b c',match:'any'});assert.deepEqual(F.sharedCampaignNames(),['対象B','対象C']);assert.equal(pivotData().drafts,2);
});

test('keyword conditions intersect explicit campaign and aggregate column selections, with zero results remaining empty until a clear action',()=>{
 const f=fixture();F.setSharedCampaigns(['対象A']);F.setCampaignKeyword({query:'対象B',match:'all'});assert.deepEqual(F.sharedCampaignNames(),[]);assert.equal(pivotData().drafts,0);assert.match(F.campaigns(),/report-no-results/);
 F.setSharedCampaigns(null);assert.deepEqual(F.sharedCampaignNames(),['対象B']);f.state.campaignReportSettings.filters={spend:{min:5000}};F.invalidate();UI.invalidate();assert.deepEqual(F.sharedCampaignNames(),[]);
 F.setSharedCampaigns(null,{clearFilters:true});UI.invalidate();assert.equal(F.sharedCampaignNames(),null);assert.equal(pivotData().drafts,4);assert.equal(f.state.campaignReportSettings.keyword.query,'');
});

test('keyword changes clear stale local campaign subsets, retain other local conditions, and are independent between restored accounts',()=>{
 const f=fixture();f.state.jobFilters={campaign:{values:['string:対象C']},clicks:{min:5}};f.state.pivotSettings.campaigns=['対象C'];f.state.analysisSettings.selectedJobs=[];
 F.setCampaignKeyword({query:'対象 Ａ',match:'all'});assert.equal(f.state.jobFilters.campaign,undefined);assert.deepEqual(f.state.jobFilters.clicks,{min:5});assert.equal(f.state.pivotSettings.campaigns,null);assert.equal(f.state.analysisSettings.selectedJobs,null);
 f.state.reportDetailsOpen={jobs:true,analysis:false};const restored=JSON.parse(JSON.stringify(f.state));restored.applicantFiles=[];F.validateState(restored);assert.deepEqual(restored.reportDetailsOpen,{jobs:true,analysis:false});assert.throws(()=>F.validateState({...restored,reportDetailsOpen:'invalid'}));assert.deepEqual(restored.campaignReportSettings.keyword,{query:'対象 A',match:'all'});
 const other=W.normalizeAnalysis(W.blankAnalysis());other.datasets=f.state.datasets;other.current='now';other.previous='old';f.replaceState(other);assert.equal(F.sharedCampaignNames(),null);
 f.replaceState(restored);assert.deepEqual(F.sharedCampaignNames(),['対象A']);const before=JSON.stringify(f.state.campaignReportSettings);assert.throws(()=>F.setCampaignKeyword({query:'a'.repeat(501),match:'all'}));assert.equal(JSON.stringify(f.state.campaignReportSettings),before);
 assert.throws(()=>F.validateState({...restored,campaignReportSettings:{sort:'spend',direction:-1,filters:{},keyword:{query:'A',match:'invalid'}}}));
});
