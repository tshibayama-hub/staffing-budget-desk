import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as K from '../dist/cases.js';
import * as P from '../dist/pivot.js';
import * as UI from '../dist/pivot-ui.js';
import * as W from '../dist/workspaces.js';
import {buildMonthReport,coverageNotes,monthsBetween,spansMultipleMonths} from '../dist/report-periods.js';
import {buildWorkbook,columnName} from '../dist/single-report.js';
import {reportParts} from '../dist/report-xlsx.js';
import template from '../dist/report-template.js';
import {createBackup,readBackup} from '../dist/backup.js';

const header='求人,キャンペーン,参照番号,求人URL,企業名,表示回数,クリック数,応募開始数,応募数,費用\n';
const row=(title,campaign,id,impressions,clicks,starts,applications,spend)=>
 [title,campaign,id,'https://example.test/'+id,'架空企業',impressions,clicks,starts,applications,spend].join(',');
const ads=(id,start,end,rows)=>C.makeDataset({id,name:id+'.csv',start,end,csv:header+rows.join('\n')});
const december=ads('december','2025-12-01','2025-12-31',[
 row('事務 c123','事務','a',500,100,4,2,6000),
 row('軽作業 t123','作業','b',100,10,1,0,1000),
 row('事務補助 c123','事務','d',100,10,0,0,300)
]);
const january=ads('january','2026-01-01','2026-01-31',[
 row('事務受付 c123','事務','a',200,20,2,1,2000),
 row('軽作業 t123','強化','b',200,20,3,1,1800)
]);
const march=ads('march','2026-03-01','2026-03-10',[
 row('事務受付 c123','事務','a',200,10,0,0,300),
 row('未照合 t900','事務','e',100,10,1,1,200)
]);
const range={startMonth:'2025-12',endMonth:'2026-03'};
const options={onlyCurrent:true,query:'',filter:'all',statusFilter:'all',sort:'spend',sortDir:-1,page:0,showDiff:true};

function configure(datasets,current,previous,files=[]){
 const state=W.activeData(W.emptyRoot());
 Object.assign(state,{datasets,current:january.id,previous:december.id,applicantFiles:files,caseGrouping:{mode:'code',prefix:'c, t'}});
 state.pivotSettings={...P.defaults(state),axes:['caseCode','title']};
 const periods={current,previous},entities=C.entities([current,...(previous?[previous]:[])]);
 const hooks={state:()=>state,datasets:()=>datasets,reportPeriods:()=>periods,evalIds:()=>[current.id],entities:()=>entities,scope:()=> 'test',summarizeRows:F.summarizeRows,sharedCampaignNames:F.sharedCampaignNames,page:()=>0,setPage:()=>{},rulesPanel:()=>'',delta:()=>'',badge:()=>''};
 F.configure(hooks);UI.configure(hooks);
 return {state,periods,entities};
}

test('months cross years, keep missing and partial months distinct, and exclude boundary-crossing CSVs',()=>{
 assert.deepEqual(monthsBetween('2025-12','2026-03'),['2025-12','2026-01','2026-02','2026-03']);
 assert.deepEqual(monthsBetween('2026-01','2025-12'),[]);
 const boundary=ads('older','2025-11-29','2025-12-02',[row('倉庫 t700','作業','z',7,5,1,1,70)]);
 const report=buildMonthReport([january,boundary,march,december],range);
 assert.deepEqual(report.monthRange.sources,[december,january,march]);
 assert.deepEqual(report.monthRange.missing,['2026-02']);
 assert.deepEqual(report.monthRange.partial,['2026-03']);
 assert.deepEqual(report.monthRange.skipped,[boundary]);
 assert.ok(spansMultipleMonths(report));
 assert.equal(spansMultipleMonths(january),false);
 assert.equal(spansMultipleMonths(buildMonthReport([january],{startMonth:'2026-01',endMonth:'2026-01'})),false);
 assert.equal(report.rows.find(item=>item.ref==='a').title,'事務受付 c123');
 assert.equal(report.rows.find(item=>item.ref==='a').cvr,3/130);
 assert.deepEqual(report.rows.filter(item=>item.ref==='b').map(item=>[item.campaign,item.spend]),[['作業',1000],['強化',1800]]);
 assert.equal(C.totals(report.rows).spend,11600);
 assert.match(coverageNotes(report).join('\n'),/3／4か月.*集計/);
 assert.equal(december.rows[0].title,'事務 c123');
});

test('job, campaign, grouped and Excel results use the range and the same campaign scope',()=>{
 const datasets=[december,january,march],current=buildMonthReport(datasets,range),{state,periods,entities}=configure(datasets,current,null);
 F.setSharedCampaigns(['事務','強化']);
 const campaigns=F.campaignReportSnapshot(),jobs=F.jobReportSnapshot(entities,options),pivot=UI.reportSnapshot();
 assert.deepEqual(new Set(campaigns.rows.map(item=>item.campaign)),new Set(['事務','強化']));
 assert.equal(jobs.lines.filter(item=>item.campaign==='事務'&&item.label==='c123'&&item.kind==='case').length,1);
 assert.ok(jobs.lines.some(item=>item.label==='t123'&&item.campaign==='強化'));
 assert.equal(K.extractCode('受付 Ｔ００７','c, t'),'t007');
 assert.equal(K.codeInfo('c123／t123','c, t').status,'ambiguous');
 assert.equal(K.titleWithoutCode('経理 t123',{prefix:'c, t'},'t123'),'経理');
 const book=buildWorkbook({state,periods,campaigns:F.sharedCampaignNames(),snapshots:{campaigns,jobs,pivot},summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values});
 for(const sheet of book.sheets.slice(0,3)){
  assert.equal(sheet.performance.values.spend,10600);
  assert.equal(sheet.performance.values.applications,5);
  assert.equal(sheet.performance.values.cvr,5/170);
  assert.equal(sheet.performance.previous,null);
  assert.ok(sheet.rows.some(line=>line.cells.some(cell=>typeof cell.value==='string'&&cell.value.replaceAll('/','-')==='2025-12-01〜2026-03-31')));
 }
 const funnel=book.sheets.find(sheet=>sheet.name==='歩留まり');
 assert.ok(String(funnel.rows[1].cells[3].value).includes('2025/12/01〜2026/03/31'));
 assert.equal(funnel.rows.find(line=>line.cells[0]?.value==='対象費用（円）').cells[1].value,11600);
 assert.ok(!book.sheets.some(sheet=>/^20\d\d-\d\d /.test(sheet.name)||sheet.name==='期間比較'));
 assert.ok(!book.sheets.some(sheet=>sheet.name==='集計条件・参照元'));
 assert.ok(book.sheets[0].rows.some(line=>String(line.cells[0]?.value).includes('広告CSV未登録・対象外の月　2026年2月')));
});

test('range applicant counts respect actual reporting dates and distinguish uncovered jobs from zero',()=>{
 const person=(id,date,ref,token,route)=>({id,date,received:date,url:'https://example.test/'+ref,tokens:[token],route,age:40});
 const files=[
  {month:'2025-12',name:'dec.csv',rows:[person('1','2025-12-05','a','shared','Indeed'),person('2','2025-12-06','b','other','Google')]},
  {month:'2026-01',name:'jan.csv',rows:[person('3','2026-01-05','a','shared','求人ボックス'),person('4','2026-01-12','b','another','Indeed')]},
  {name:'legacy.csv',rows:[person('gap','2026-02-04','a','gap','Indeed')]},
  {month:'2026-04',name:'april.csv',rows:[person('future','2026-04-03','a','future','Indeed')]}
 ];
 const datasets=[december,january,march],current=buildMonthReport(datasets,range);
 configure(datasets,current,null,files);
 const {values}=F.summarizeRows(current.rows);
 assert.equal(values.allApplications,4);
 assert.equal(values.allPeople,3);
 assert.equal(F.summarizeRows([current.rows.find(item=>item.ref==='d')]).values.allApplications,0);
 assert.equal(F.summarizeRows([current.rows.find(item=>item.ref==='e')]).values.allApplications,null);
 assert.match(coverageNotes(current,files).at(-1),/応募者CSV未登録の月.*2026年3月/);
});

test('a December 1 application saved for November appears in November only, including period and Excel totals',()=>{
 const nov=ads('nov-boundary','2026-11-01','2026-11-30',[row('事務','事務','a',100,20,1,1,1000)]);
 const dec=ads('dec-boundary','2026-12-01','2026-12-10',[row('事務','事務','a',100,20,1,1,1200)]);
 const create=(id,date)=>({id,date,received:date+' 02:00:00',url:'https://example.test/a',tokens:[id],route:'Indeed',age:40});
 const record=create('shifted','2026-12-01'),decemberRecord=create('december','2026-12-04');
 const datasets=[nov,dec],files=[{month:'2026-11',name:'nov.csv',rows:[record]},{month:'2026-12',name:'dec.csv',rows:[record,decemberRecord]}];
 const {state,periods}=configure(datasets,nov,dec,files);
 const previous=F.summarizeRows(nov.rows,{datasetId:nov.id}),current=F.summarizeRows(dec.rows,{datasetId:dec.id});
 assert.equal(previous.values.allApplications,1);
 assert.equal(previous.applicants.records[0].dateOffset,1);
 assert.deepEqual(current.applicants.records.map(item=>item.id),['december']);
 const combined=buildMonthReport(datasets,{startMonth:'2026-11',endMonth:'2026-12'});
 Object.assign(periods,{current:combined,previous:null});
 assert.deepEqual(F.summarizeRows(combined.rows).applicants.records.map(item=>item.id),['shifted','december']);
 const snapshot=F.campaignReportSnapshot();
 const book=buildWorkbook({state,periods,snapshots:{campaigns:snapshot},options:{jobs:false,pivot:false},summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values});
 assert.equal(book.sheets[0].performance.values.allApplications,2);
});

test('range applicant analysis attributes a moved job once to each actual campaign and keeps selection scoped',()=>{
 const files=[{name:'two-month.csv',rows:[
  {id:'one',date:'2025-12-05',received:'2025-12-05',url:'https://example.test/b',tokens:['first'],route:'Google',age:30},
  {id:'two',date:'2026-01-10',received:'2026-01-10',url:'https://example.test/b',tokens:['second'],route:'Indeed',age:45}
 ]}];
 const datasets=[december,january],current=buildMonthReport(datasets,{startMonth:'2025-12',endMonth:'2026-01'});
 const {state,entities}=configure(datasets,current,null,files);
 let model=F.analysisModel(entities);
 const pairs=model.rows.filter(row=>row.ref==='b');
 assert.equal(new Set(pairs.map(row=>row.id)).size,2);
 assert.deepEqual(pairs.map(row=>[row.campaign,row.values.spend,row.values.allApplications]).sort(),[['作業',1000,1],['強化',1800,1]].sort());
 state.analysisSettings.selectedJobs=[pairs.find(row=>row.campaign==='強化').id];
 model=F.analysisModel(entities);
 assert.equal(model.metrics.spend,1800);
 assert.equal(model.values.allApplications,1);
 assert.equal(model.ageDistribution.known,1);
});

test('the paid-job range adds history only for jobs with spend in the selected end month',()=>{
 const datasets=[december,january,march],current=buildMonthReport(datasets,range),{state,periods,entities}=configure(datasets,current,null);
 const paid={...options,latestPaidOnly:true};
 const jobs=F.jobReportSnapshot(entities,paid,{allDetails:true});
 assert.deepEqual(jobs.rows.map(item=>item.ref).sort(),['a','e']);
 assert.equal(jobs.lines.find(line=>line.label==='c123').values.spend,8300);
 assert.equal(jobs.lines.find(line=>line.label==='c123').latestApplication,null);
 const html=F.jobs(entities,paid);
 assert.match(html,/有料求人の期間合計/);
 assert.match(html,/¥8,500/);
 assert.doesNotMatch(html,/data-job-record="ref:[bd]"/);
 const book=buildWorkbook({state,periods,snapshots:{jobs},summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values,
  options:{campaigns:false,pivot:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false}});
 assert.equal(book.sheets[0].performance.values.spend,8500);
 assert.equal(book.sheets[0].performance.values.applications,4);
 assert.equal(book.sheets[0].performance.values.cvr,4/140);
 assert.equal(F.jobReportSnapshot(entities,options).rows.length,5);

 const moved=buildMonthReport(datasets,{startMonth:'2025-12',endMonth:'2026-01'});
 const other=configure(datasets,moved,null);
 assert.deepEqual(F.jobReportSnapshot(other.entities,paid).rows.filter(item=>item.ref==='b').map(item=>item.campaign).sort(),['作業','強化']);
 F.setSharedCampaigns(['強化']);
 assert.deepEqual(F.jobReportSnapshot(other.entities,paid).rows.map(item=>[item.campaign,item.spend]),[['強化',1800]]);

 const missing=buildMonthReport(datasets,{startMonth:'2025-12',endMonth:'2026-02'});
 const gap=configure(datasets,missing,null);
 assert.equal(F.jobReportSnapshot(gap.entities,paid).rows.length,0);
 assert.match(F.jobs(gap.entities,paid),/終了月の広告実績が未登録/);
});

test('paid-job screen and Excel distinguish confirmed zero streaks and highlight the one-third age share separately',()=>{
 const titles=['２か月 c101','３か月 c102','今月のみ c103','割合 c104','新規 c105','無料 c101'];
 const monthly=(month,end,entries)=>ads(month,month+'-01',month+'-'+end,entries.map(([index,applications,spend])=>row(titles[index],'事務','job'+index,100,10,applications,applications,spend)));
 const early=monthly('2026-10','31',[[0,1,50],[1,0,10],[2,0,10],[5,0,10]]);
 const previous=monthly('2026-11','30',[[0,0,20],[1,0,20],[2,0,20],[5,0,20]]);
 const latest=monthly('2026-12','04',[[0,0,30],[1,0,30],[2,0,30],[3,1,30],[4,0,30],[5,3,0]]);
 const datasets=[early,previous,latest],current=buildMonthReport(datasets,{startMonth:'2026-11',endMonth:'2026-12'});
 const person=(id,month,ref,age,route)=>({id,date:month+'-02',received:month+'-02',url:'https://example.test/'+ref,tokens:[id],age,route});
 const files=[{month:'2026-11',name:'nov.csv',rows:[person('prior','2026-11','job2',40,'Google')]},
  {month:'2026-12',name:'dec.csv',rows:[person('inside','2026-12','job3',40,'Indeed'),person('outside1','2026-12','job3',68,'Google'),person('outside2','2026-12','job3',71,'求人ボックス')]}];
 const {state,periods,entities}=configure(datasets,current,null,files);
 state.ageReference={min:'',max:59};
 const paid={...options,latestPaidOnly:true};
 const jobs=F.jobReportSnapshot(entities,paid,{allDetails:true}),jobLines=jobs.lines.filter(line=>line.kind==='job');
 const status=Object.fromEntries(jobLines.map(line=>[line.label,line.latestApplication]));
 assert.deepEqual(status,{'２か月 c101':'noApplicationsTwoMonths','３か月 c102':'noApplicationsThreeMonths','今月のみ c103':null,'割合 c104':'applied','新規 c105':null});
 assert.equal(jobs.lines.find(line=>line.label==='c102').latestApplication,'noApplicationsThreeMonths');
 assert.equal(jobLines.find(line=>line.label==='割合 c104').values.ageShare,1/3);
 const html=F.jobs(entities,paid);
 assert.match(html,/data-job-record="ref:[^"]+:job0" class="case-job paid-quiet noApplicationsTwoMonths"/);
 assert.match(html,/data-job-record="ref:[^"]+:job1" class="case-job paid-quiet noApplicationsThreeMonths"/);
 assert.match(html,/data-job-record="ref:[^"]+:job2" class="case-job paid-quiet "/);
 assert.match(html,/class="num low-age-share"[^<]*<span[^>]*>33\.33％/);

 const book=buildWorkbook({state,periods,snapshots:{jobs},summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values,
  options:{campaigns:false,pivot:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false}});
 const sheet=book.sheets[0],xml=reportParts(book)['xl/worksheets/sheet1.xml'];
 const legend=sheet.rows.find(row=>row.cells[0]?.style==='grid_case_label');
 assert.ok(sheet.rows.indexOf(legend)>2);
 assert.deepEqual(legend.cells.slice(6,9).map(cell=>cell.style),['grid_label','grid_noApplicationsTwoMonths','grid_noApplicationsThreeMonths']);
 assert.deepEqual(legend.cells[9],{value:'割合１／３以下',style:'grid_lowAgeShare'});
 assert.match(legend.cells[10].value,/年齢判明人数.*割合のセル/);
 assert.ok(sheet.rows.some(item=>item.cells[0]?.value?.startsWith?.('有料掲載の判定月　2026年12月／2026/12/01〜2026/12/04')));
 const rows=sheet.rows.filter(item=>item.level>0&&item.cells[2]?.value);
 const rowFor=title=>rows.find(item=>String(item.cells[2].value).startsWith(title));
 for(const [title,tone] of [['２か月','noApplicationsTwoMonths'],['３か月','noApplicationsThreeMonths']]){
  const data=rowFor(title),position=sheet.rows.indexOf(data)+1;
  assert.equal(data.tone,tone);
  assert.ok(xml.includes('r="C'+position+'" s="'+template.styleIds['grid_'+tone]+'"'));
  assert.ok(xml.includes('r="D'+position+'" s="'+template.styleIds.grid_number+'"'));
 }
 assert.equal(rowFor('今月のみ').tone,undefined);
 const ratio=rowFor('割合'),column=ratio.cells.findIndex(item=>item.style==='lowAgeShare');
 assert.equal(ratio.cells[column].value,1/3);
 assert.ok(xml.includes('r="'+columnName(column)+(sheet.rows.indexOf(ratio)+1)+'" s="'+template.styleIds.grid_lowAgeShare+'"'));

 const incomplete=monthly('2026-11','20',[[0,0,20],[1,0,20],[2,0,20]]),partial=[early,incomplete,latest];
 const partialRange=buildMonthReport(partial,{startMonth:'2026-11',endMonth:'2026-12'}),other=configure(partial,partialRange,null);
 assert.equal(F.jobReportSnapshot(other.entities,paid).lines.find(line=>line.label==='３か月 c102').latestApplication,null);
});

test('reposted job IDs form one reporting history and keep distinct job and applicant totals',()=>{
 const title='入出荷スタッフ c201';
 const entry=(ref,workId,spend,applications=0,city='高知市',employment='派遣')=>
  [title,'物流',ref,'https://example.test/'+ref,'架空企業','高知県',city,employment,'"'+workId+',GROUP"',100,10,2,applications,spend].join(',');
 const monthly=(month,end,rows)=>C.makeDataset({id:month,name:month+'.csv',start:month+'-01',end:month+'-'+end,
  csv:'求人,キャンペーン,参照番号,求人URL,企業名,都道府県,市区町村,雇用形態,カテゴリー,表示回数,クリック数,応募開始数,応募数,費用\n'+rows.join('\n')});
 const early=monthly('2026-10','31',[entry('old',101,600)]);
 const previous=monthly('2026-11','30',[entry('mid',102,200),entry('mid-repost',103,300)]);
 const latest=monthly('2026-12','07',[entry('new',104,250),entry('another-city',105,70,1,'南国市'),entry('another-employment',106,100,0,'高知市','正社員')]);
 const datasets=[early,previous,latest];
 const file={month:'2026-10',name:'oct-applicants.csv',rows:[{id:'first',url:'https://example.test/old',date:'2026-10-02',received:'2026-10-02',route:'Google',age:38,tokens:['first-person']}]};
 const {state,periods,entities}=configure(datasets,latest,previous);
 const snapshotsFor=period=>{
  Object.assign(periods,{current:period,previous:null});
  return {jobs:F.jobReportSnapshot(C.entities([period]),options,{allDetails:true}),campaigns:F.campaignReportSnapshot(),pivot:UI.reportSnapshot({detached:true})};
 };
 const byMonth=[latest,previous,early].map(period=>({month:period.start.slice(0,7),current:period,snapshots:snapshotsFor(period)}));
 for(const [index,jobCount] of [3,1,1].entries()){
  const {snapshots,current}=byMonth[index];
  assert.deepEqual(Object.values(snapshots).map(snapshot=>snapshot.jobCount),[jobCount,jobCount,jobCount]);
  assert.ok(Object.values(snapshots).every(snapshot=>C.totals(snapshot.rows).spend===C.totals(current.rows).spend));
  assert.equal(snapshots.campaigns.lines[0].values.jobCount,jobCount);
 }
 const leaves=snapshot=>snapshot.lines.filter(line=>line.kind==='job');
 const currentJobs=leaves(byMonth[0].snapshots.jobs),previousJobs=leaves(byMonth[1].snapshots.jobs);
 assert.deepEqual(currentJobs.map(line=>line.values.spend).sort((a,b)=>a-b),[70,100,250]);
 assert.equal(previousJobs.length,1);
 assert.equal(previousJobs[0].values.spend,500);
 assert.equal(previousJobs[0].values.clicks,20);
 const newest=currentJobs.find(line=>line.values.spend===250);
 assert.equal(newest.jobKey,previousJobs[0].jobKey);
 assert.equal(newest.latestApplication,'noApplicationsThreeMonths');

 const jobsOnly={campaigns:false,pivot:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false};
 const reportArgs={state,summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values,options:jobsOnly};
 const monthlyBook=buildWorkbook({...reportArgs,monthlyReports:byMonth.slice(0,2),earlierReport:byMonth[2]});
 for(const sheet of monthlyBook.sheets){
  const marked=sheet.rows.filter(row=>row.cells[2]?.style==='noApplicationsThreeMonths');
  assert.ok(marked.length>0);
  assert.ok(marked.every(row=>!String(row.cells[2].value).includes('連続で応募なし')));
 }
 const fullBook=buildWorkbook({...reportArgs,monthlyReports:byMonth.slice(0,2),earlierReport:byMonth[2],options:{...jobsOnly,campaigns:true,pivot:true}});
 const campaignSheet=fullBook.sheets.find(sheet=>sheet.name==='キャンペーン別実績');
 const countColumn=campaignSheet.rows.find(row=>row.cells[0]?.style==='header').cells.findIndex(cell=>cell.value==='求人数');
 assert.ok(countColumn>0);
 for(const label of ['物流','対象全体の合計']){
  assert.deepEqual(campaignSheet.rows.filter(row=>String(row.cells[0]?.value).split('　［')[0]===label).map(row=>row.cells[countColumn].value),[3,1]);
 }
 for(const title of ['求人別実績','項目別集計']){
  const novemberSheet=fullBook.sheets.find(sheet=>sheet.name==='2026-11 '+title);
  assert.equal(novemberSheet.rows.find(row=>row.cells[2]?.value?.startsWith?.('対象全体の合計')).cells[2].value,'対象全体の合計（1求人）');
 }
 Object.assign(periods,{current:previous,previous:null});
 const pivotCsv=UI.exportRows(),pivotCount=pivotCsv[0].indexOf('求人数');
 assert.deepEqual(pivotCsv.slice(1).map(row=>row[pivotCount]),[1]);

 Object.assign(periods,{current:latest,previous});
 const comparison=F.jobReportSnapshot(entities,options);
 const matched=leaves(comparison).find(line=>line.jobKey===newest.jobKey);
 assert.equal(matched.previous.spend,500);
 assert.match(F.jobs(entities,options),/新着更新の履歴を照合/);
 assert.match(F.jobs(entities,options),/３か月以上連続で応募なし/);

 const combined=buildMonthReport(datasets,{startMonth:'2026-10',endMonth:'2026-12'});
 Object.assign(periods,{current:combined,previous:null});
 const combinedEntities=C.entities([combined]),paid={...options,latestPaidOnly:true};
 let combinedJobs=F.jobReportSnapshot(combinedEntities,paid,{allDetails:true});
 assert.equal(leaves(combinedJobs).find(line=>line.jobKey===newest.jobKey).values.spend,1350);
 assert.equal(buildWorkbook({...reportArgs,periods,snapshots:{jobs:combinedJobs}}).sheets[0].performance.values.spend,1520);
 state.applicantFiles=[file];F.invalidate();
 combinedJobs=F.jobReportSnapshot(combinedEntities,paid,{allDetails:true});
 const withApplicant=leaves(combinedJobs).find(line=>line.jobKey===newest.jobKey);
 assert.equal(withApplicant.values.allApplications,1);
 assert.equal(withApplicant.latestApplication,'noApplicationsTwoMonths');

 state.combineReposts=false;F.invalidate();
 const separate=F.jobReportSnapshot(combinedEntities,paid,{allDetails:true});
 assert.equal(separate.hasRepostMatches,false);
 assert.equal(C.totals(separate.rows).spend,420);
 assert.ok(combined.rows.some(row=>row.ref==='old'&&row.spend===600));
 assert.deepEqual(Object.values(snapshotsFor(previous)).map(snapshot=>snapshot.jobCount),[2,2,2]);
});

test('comparison-only rows can be exported with their own metrics without changing current totals',()=>{
 const {state,periods,entities}=configure([december,january],january,december);
 const current=F.jobReportSnapshot(entities,options);
 assert.ok(current.lines.every(line=>!line.previousOnly));
 const historical=F.jobReportSnapshot(entities,{...options,onlyCurrent:false});
 const report=buildWorkbook({state,periods,snapshots:{jobs:historical},options:{campaigns:false,pivot:false,applicants:false,funnel:false,actions:false,sources:false},summarize:(rows,id)=>F.summarizeRows(rows,{datasetId:id}).values}).sheets[0];
 assert.equal(report.performance.values.spend,3800);
 assert.ok(report.rows.some(line=>String(line.cells[2]?.value).endsWith('\n比較期間のみ')&&line.cells.some(cell=>cell.value===300)));
});

test('compressed backups round-trip and legacy JSON above the previous 20 MiB limit can be read',async()=>{
 const value={text:'a'.repeat(21*1024*1024)};
 const legacy=new Blob([JSON.stringify(value)]);
 assert.ok(legacy.size>20*1024*1024);
 assert.deepEqual(await readBackup(legacy),value);
 const {content,extension}=await createBackup(value);
 assert.equal(extension,'.json.gz');
 assert.ok(content.size<legacy.size);
 assert.deepEqual(await readBackup(content),value);
});
