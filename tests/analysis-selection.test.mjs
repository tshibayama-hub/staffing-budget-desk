import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as R from '../dist/reports.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';
import {campaignKey} from '../dist/budgets.js';

test('analysis sorts both directions, leaves unavailable last, and preserves selected cohorts and weighted ranges',()=>{
 const d=fixture(),state=W.normalizeAnalysis(W.blankAnalysis()),entities=C.entities([d]);state.datasets=[d];state.current=d.id;state.ageReference={max:59};state.campaignAgeReferences={[campaignKey('受付')]:{campaign:'受付',min:40,max:49}};
 state.applicantFiles=[{name:'test.csv',rows:[
  {id:'one',url:'https://example.test/a',date:'2026-04-02',received:'2026-04-02 10:00:00',route:'Indeed',age:59,tokens:[]},
  {id:'two',url:'https://example.test/a',date:'2026-04-03',received:'2026-04-03 10:00:00',route:'Indeed',age:60,tokens:[]},
  {id:'three',url:'https://example.test/c',date:'2026-04-04',received:'2026-04-04 10:00:00',route:'Indeed',age:30,tokens:[]}
 ]}];
 F.configure({state:()=>state,datasets:()=>[d],evalIds:()=>[d.id],entities:()=>entities});F.invalidate();
 let m=F.analysisModel(entities);assert.equal(m.values.ageCount,1);assert.equal(m.values.ageShare,1/3);assert.equal(m.values.ageCPA,6000);
 state.analysisSettings.sort='spend';state.analysisSettings.sortDir=1;m=F.analysisModel(entities);assert.equal(m.rows[0].id,d.rows[2].key);
 state.analysisSettings.sortDir=-1;m=F.analysisModel(entities);assert.equal(m.rows[0].id,d.rows[0].key);
 state.analysisSettings.sort='ageCPA';for(const direction of [1,-1]){state.analysisSettings.sortDir=direction;assert.equal(F.analysisModel(entities).rows.at(-1).id,d.rows[2].key);}
 state.analysisSettings.campaigns=['事務'];state.analysisSettings.mode='campaigns';m=F.analysisModel(entities);assert.equal(m.metrics.spend,10000);assert.equal(m.values.ageCount,1);assert.equal(m.values.ageShare,.5);
 state.analysisSettings.campaigns=null;m=F.analysisModel(entities);assert.equal(m.metrics.spend,15000);assert.equal(m.values.ageCPA,15000);
 state.campaignAgeReferences[campaignKey('受付')]={campaign:'受付',min:'',max:''};m=F.analysisModel(entities);assert.equal(m.values.ageCount,null);assert.equal(m.values.ageCPA,null);
});

test('job campaign filters use the selected period campaign and export its applied range',()=>{
 const csv=campaign=>'求人,キャンペーン,参照番号,表示回数,クリック数,応募数,費用\n同じ求人,'+campaign+',id,100,10,1,1000';
 const old=C.makeDataset({id:'old',name:'old.csv',start:'2026-03-01',end:'2026-03-31',csv:csv('旧キャンペーン')}),next=C.makeDataset({id:'new',name:'new.csv',start:'2026-04-01',end:'2026-04-30',csv:csv('新キャンペーン')+'\n新規求人,新キャンペーン,id2,100,10,0,1000'});
 const state=W.normalizeAnalysis(W.blankAnalysis()),entities=C.entities([old,next]);state.datasets=[old,next];state.current='old';state.previous='new';state.ageReference={max:59};state.campaignAgeReferences={[campaignKey('旧キャンペーン')]:{campaign:'旧キャンペーン',min:20,max:49}};state.jobFilters.campaign={values:[R.valueToken('旧キャンペーン')]};
 F.configure({state:()=>state,datasets:()=>[old,next],evalIds:()=>['old'],entities:()=>entities});F.invalidate();
 const options={query:'',filter:'all',statusFilter:'all',sort:'spend',sortDir:-1};assert.equal(F.filtered(entities,options).length,1);
 const exported=F.exportJobRows(entities,options),h=exported[0],r=exported[1];assert.equal(r[h.indexOf('キャンペーン')],'旧キャンペーン');assert.equal(r[h.indexOf('適用年齢範囲')],'20〜49歳');assert.equal(r[h.indexOf('参照年齢下限')],20);assert.equal(r[h.indexOf('参照年齢上限')],49);
 state.applicantFiles=[{name:'empty.csv',rows:[]}];F.invalidate();delete state.jobFilters.campaign;const absent=F.filtered(entities,options).find(x=>x.e.latest.ref==='id2');assert.equal(absent.current.available,false);assert.equal(absent.values.ageCount,null);
});

test('reference-age display follows row selection while application metrics and recommendations remain unchanged',()=>{
 const d=fixture(),state=W.normalizeAnalysis(W.blankAnalysis()),entities=C.entities([d]);state.datasets=[d];state.current=d.id;
 state.applicantFiles=[{id:'applicants',name:'synthetic.csv',rows:[
  {id:'one',url:'https://example.test/a',date:'2026-04-02',received:'2026-04-02 10:00:00',route:'Indeed',age:59,tokens:[]},
  {id:'two',url:'https://example.test/a',date:'2026-04-03',received:'2026-04-03 10:00:00',route:'Indeed',age:60,tokens:[]},
  {id:'three',url:'https://example.test/c',date:'2026-04-04',received:'2026-04-04 10:00:00',route:'Indeed',age:30,tokens:[]}
 ]}];
 F.configure({state:()=>state,datasets:()=>[d],evalIds:()=>[d.id],entities:()=>entities});F.invalidate();
 const before=F.analysisModel(entities),decision=F.classify(entities[0],C.totals(entities[0].history));
 state.ageReference={min:'',max:'59'};
 const after=F.analysisModel(entities);assert.equal(after.values.ageShare,2/3);assert.equal(after.values.ageKnown,3);assert.equal(after.values.ageCount,2);assert.equal(after.values.ageCPA,3000);
 assert.deepEqual(after.metrics,before.metrics);assert.deepEqual(F.classify(entities[0],C.totals(entities[0].history)),decision);assert.equal(after.values.qualifiedRate,null);
 state.analysisSettings.selectedJobs=[d.rows[0].key];const one=F.analysisModel(entities);assert.equal(one.values.ageShare,.5);assert.equal(one.values.ageKnown,2);assert.equal(one.values.ageCPA,4000);
 state.analysisSettings.mode='campaigns';state.analysisSettings.campaigns=['事務'];const campaign=F.analysisModel(entities);assert.equal(campaign.values.ageCount,1);assert.equal(campaign.values.ageCPA,10000);
 state.ageReference.max='20';const zero=F.analysisModel(entities);assert.equal(zero.values.ageCount,0);assert.equal(zero.values.ageShare,0);assert.equal(zero.values.ageCPA,null);
 state.ageReference.max='59';state.applicantFiles[0].rows=state.applicantFiles[0].rows.filter(r=>r.id!=='two');F.invalidate();const incomplete=F.analysisModel(entities);assert.equal(incomplete.values.ageCount,1);assert.equal(incomplete.values.ageCPA,null);
});

function fixture(){return C.makeDataset({id:'period',name:'example.csv',start:'2026-04-01',end:'2026-04-10',csv:'求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募開始数,応募数,費用\n事務Ａ,事務,a,https://example.test/a,1000,100,3,2,4000\n事務Ｂ,事務,b,https://example.test/b,500,50,1,0,6000\n受付Ａ,受付,c,https://example.test/c,600,60,2,1,2000\n受付Ｂ,受付,d,https://example.test/d,400,40,0,0,3000'});}
test('impression cost is one-impression spend, recalculated from totals and unavailable without impressions',()=>{const d=fixture();assert.equal(C.metrics(d.rows[0]).cpi,4);assert.equal(C.totals(d.rows).cpi,15000/2500);assert.equal(C.metrics({impressions:0,clicks:0,applications:0,spend:0}).cpi,null);assert.equal(C.displayPeriodMetrics({history:[]},'absent').cpi,null);});
test('selected values combine with keyword and numeric bounds, preserving unavailable versus zero',()=>{const rows=[{values:{campaign:'事務',applications:0,cpa:null}},{values:{campaign:'事務',applications:2,cpa:1000}},{values:{campaign:'受付',applications:2,cpa:2000}}];assert.equal(R.filterAndSort(rows,{applications:{values:[R.valueToken(0)]}}).length,1);assert.equal(R.filterAndSort(rows,{campaign:{values:[R.valueToken('事務')]},applications:{min:1,values:[R.valueToken(2)]}}).length,1);assert.equal(R.filterAndSort(rows,{applications:{values:[]}}).length,0);assert.equal(R.filterAndSort(rows,{cpa:{values:[R.valueToken(null)]}}).length,1);assert.equal(R.filterAndSort(rows,{campaign:{values:[R.valueToken('事務')],query:'受付'}}).length,0);});
test('application analysis uses positive job rows, but campaign totals retain zero-application spend; selections drive aggregates',()=>{const d=fixture(),state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[d];state.current=d.id;const entities=C.entities([d]);F.configure({state:()=>state,datasets:()=>[d],evalIds:()=>[d.id],entities:()=>entities});F.invalidate();let m=F.analysisModel(entities);assert.equal(m.rows.length,2);assert.equal(m.metrics.applications,3);assert.equal(m.metrics.spend,6000);assert.equal(m.values.qualified,null);assert.equal(m.values.qualifiedRate,null);state.analysisSettings.selectedJobs=[d.rows[0].key];m=F.analysisModel(entities);assert.equal(m.metrics.spend,4000);assert.equal(m.metrics.applications,2);assert.equal(m.selectedRows.length,1);state.analysisSettings.onlySelected=true;assert.equal(F.analysisModel(entities).visibleRows.length,1);state.analysisSettings.mode='campaigns';state.analysisSettings.campaigns=['事務'];m=F.analysisModel(entities);assert.equal(m.rows.length,1);assert.equal(m.metrics.spend,10000);assert.equal(m.metrics.cpa,5000);assert.equal(m.sourceRows.length,2);state.analysisSettings.selectedCampaigns=[];m=F.analysisModel(entities);assert.equal(m.selectedRows.length,0);assert.equal(m.metrics.applications,0);assert.equal(m.values.qualifiedRate,null);});

function groupedFixture(){
 const d=C.makeDataset({id:'grouped',name:'example.csv',start:'2026-04-01',end:'2026-04-10',csv:'求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募数,費用\n事務Ａ,事務,a,https://example.test/a,1000,100,1,9000\n受付Ａ,受付,c,https://example.test/c,1000,50,2,1000\n事務Ｂ,事務,b,https://example.test/b,1000,20,1,3000\n受付ゼロ,受付,z,https://example.test/z,1000,80,0,8000'});
 const state=W.normalizeAnalysis(W.blankAnalysis()),entities=C.entities([d]);state.datasets=[d];state.current=d.id;state.ageReference={max:59};
 state.applicantFiles=[{name:'example-applicants.csv',rows:[
  {id:'one',url:'https://example.test/a',date:'2026-04-02',received:'2026-04-02 10:00:00',route:'Indeed',age:59,tokens:['same-person']},
  {id:'two',url:'https://example.test/b',date:'2026-04-03',received:'2026-04-03 10:00:00',route:'Indeed',age:59,tokens:['same-person']},
  {id:'three',url:'https://example.test/c',date:'2026-04-04',received:'2026-04-04 10:00:00',route:'Indeed',age:40,tokens:['third']},
  {id:'four',url:'https://example.test/c',date:'2026-04-05',received:'2026-04-05 10:00:00',route:'Indeed',age:65,tokens:['fourth']}
 ]}];
 F.configure({state:()=>state,datasets:()=>[d],evalIds:()=>[d.id],entities:()=>entities,place:()=> '例の会社／例の支店'});F.invalidate();return {d,state,entities};
}
test('campaign sections keep each campaign contiguous and sort within it without changing weighted totals or deduplication',()=>{
 const {d,state,entities}=groupedFixture();state.analysisSettings.sort='spend';state.analysisSettings.sortDir=-1;
 let model=F.analysisModel(entities),groups=F.analysisCampaignGroups(model),office=groups.find(g=>g.campaign==='事務'),reception=groups.find(g=>g.campaign==='受付');
 assert.deepEqual(office.rows.map(r=>r.label),['事務Ａ','事務Ｂ']);assert.equal(office.metrics.spend,12000);assert.equal(office.metrics.cpa,6000);assert.equal(office.values.ageCount,1);assert.equal(office.values.ageCPA,12000);
 assert.equal(reception.metrics.spend,1000);assert.equal(reception.values.ageShare,.5);assert.equal(model.metrics.spend,13000);assert.equal(model.values.ageCPA,6500);
 const before=model.metrics,order=groups.map(g=>g.campaign);state.analysisSettings.sortDir=1;model=F.analysisModel(entities);groups=F.analysisCampaignGroups(model);assert.deepEqual(groups.map(g=>g.campaign),order);assert.deepEqual(groups.find(g=>g.campaign==='事務').rows.map(r=>r.label),['事務Ｂ','事務Ａ']);assert.deepEqual(model.metrics,before);
 state.analysisSettings.selectedJobs=[d.rows[2].key,d.rows[1].key];model=F.analysisModel(entities);groups=F.analysisCampaignGroups(model);office=groups.find(g=>g.campaign==='事務');assert.equal(office.selectedRows.length,1);assert.equal(office.metrics.spend,3000);assert.equal(office.values.ageCount,0);assert.equal(office.values.ageCPA,null);assert.equal(model.metrics.spend,4000);
 state.analysisSettings.onlySelected=true;groups=F.analysisCampaignGroups(F.analysisModel(entities));assert.equal(groups.find(g=>g.campaign==='事務').rows.length,1);
});
test('analysis CSV follows campaign sections and selections, with a campaign column and no duplicated subtotal records',()=>{
 const {state,entities}=groupedFixture();state.analysisSettings.sort='spend';state.analysisSettings.sortDir=-1;
 const model=F.analysisModel(entities),groups=F.analysisCampaignGroups(model),exported=F.exportAnalysisRows(entities),index=exported.findIndex(row=>row[0]==='キャンペーン'&&row[1]==='案件・キャンペーン'),header=exported[index],rows=exported.slice(index+1);
 assert.equal(rows.length,3);assert.deepEqual(rows.map(r=>[r[0],r[1]]),groups.flatMap(g=>g.rows.map(r=>[g.campaign,r.label])));assert.equal(rows.reduce((sum,row)=>sum+row[header.indexOf('Indeed費用')],0),model.metrics.spend);
 state.analysisSettings.campaigns=['受付'];let next=F.exportAnalysisRows(entities);assert.equal(next.length-index-1,1);assert.equal(next.at(-1)[0],'受付');assert.equal(next.at(-1)[header.indexOf('Indeed費用')],1000);
 state.analysisSettings.mode='campaigns';next=F.exportAnalysisRows(entities);assert.equal(next.at(-1)[header.indexOf('Indeed費用')],9000);
 state.analysisSettings.selectedCampaigns=[];assert.equal(F.exportAnalysisRows(entities).length,index+1);
});
