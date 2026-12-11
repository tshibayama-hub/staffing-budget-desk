import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as PU from '../dist/pivot-ui.js';
import * as W from '../dist/workspaces.js';
import {calendarMonth,isFullMonth,monthCoverage,monthPeriod,previousMonth} from '../dist/report-periods.js';
import {buildWorkbook} from '../dist/single-report.js';
import {reportParts} from '../dist/report-xlsx.js';
import template from '../dist/report-template.js';

const csvHeader='求人,キャンペーン,企業名,参照番号,求人URL,カテゴリー,表示回数,クリック数,応募開始数,応募数,費用';
const ad=(key,code,applications,spend,campaign='事務')=>['求人 '+code,campaign,'架空企業',key,'https://example.test/'+key,'"10,GRP"',200,40,5,applications,spend].join(',');
const ads=(id,month,end,rows)=>C.makeDataset({id,name:id+'.csv',start:month+'-01',end:month+'-'+end,csv:[csvHeader,...rows].join('\n')});
const october=ads('oct','2026-10','31',[ad('repeated','c100',2,300),ad('single','c200',2,100)]);
const november=ads('nov','2026-11','30',[ad('repeated','c100',0,500),ad('single','c200',0,200),ad('novonly','c400',1,180,'前月のみ')]);
const december=ads('dec','2026-12','04',[ad('repeated','c100',0,350),ad('single','c200',1,160)]);
const applicant=(id,date,ref,route='求人ボックス')=>({id,date,received:date,url:'https://example.test/'+ref,tokens:[id],route,age:38});
const options={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'spend',sortDir:-1,page:0,showDiff:true};

function fixture(datasets=[october,november,december]){
 const state=W.activeData(W.emptyRoot()),files=[{month:'2026-11',name:'nov.csv',rows:[applicant('n','2026-11-10','repeated')]},{month:'2026-12',name:'dec.csv',rows:[applicant('d','2026-12-02','single','Indeed')]}];
 Object.assign(state,{datasets,caseGrouping:{mode:'code',prefix:'c'},applicantFiles:files});
 let periods={current:december,previous:null};
 const hooks={state:()=>state,datasets:()=>datasets,reportPeriods:()=>periods,evalIds:()=>[periods.current.id],
  scope:()=> 'demo',page:()=>0,setPage:()=>{},rulesPanel:()=>'',delta:()=>'',badge:()=>''};
 F.configure(hooks);PU.configure({...hooks,unappliedReview:F.unappliedReview,summarizeRows:F.summarizeRows,sharedCampaignNames:F.jobReportCampaignNames});
 return {state,
  snapshots(current,previous=null){
   periods={current,previous};
   const jobs=F.jobReportSnapshot(C.entities([current,...(previous?[previous]:[])]),options,{includeTable:true,allDetails:true});
   return {campaigns:F.campaignReportSnapshot(),jobs,pivot:PU.reportSnapshot({detached:true})};
  },
  summarize:(rows,datasetId,fields)=>F.summarizeRows(rows,{datasetId,...fields}).values
 };
}

test('calendar month boundaries and coverage use the real days, and missing months stay missing',()=>{
 assert.equal(calendarMonth(new Date('2026-11-30T15:01:00Z')),'2026-12');
 assert.equal(previousMonth('2026-01'),'2025-12');
 assert.equal(monthPeriod([october,december],'2026-11'),null);
 assert.match(monthCoverage(november),/月全体/);
 assert.match(monthCoverage(december),/12\/04.*一部の日付/);
 assert.equal(isFullMonth(november),true);
 assert.equal(isFullMonth(december),false);
 const slot=monthPeriod([ads('nov2','2026-11','10',[ad('other','c300',1,100)]),november],'2026-11');
 assert.equal(slot.rows.length,4);
 assert.equal(C.totals(slot.rows).spend,980);
});

test('the same case receives the two-month marker only when both preceding months have an observed application',()=>{
 const complete=fixture(),snapshot=complete.snapshots(december);
 assert.ok(snapshot.jobs.lines.find(line=>line.kind==='case'&&line.label==='c100').repeatApplications);
 assert.equal(snapshot.jobs.lines.find(line=>line.kind==='case'&&line.label==='c200').repeatApplications,false);
 assert.equal(complete.snapshots(november).jobs.lines.some(line=>line.repeatApplications),false);
 const gap=fixture([october,december]);
 assert.equal(gap.snapshots(december).jobs.lines.some(line=>line.repeatApplications),false);
});

test('monthly exports stack campaigns, keep case subtotals with each month’s jobs, and align applicant counts in one tab',()=>{
 const f=fixture();
 f.state.applicantFiles[1].rows[0].age=26;
 f.state.applicantFiles[1].rows.push({...applicant('u','2026-12-03','single'),age:null});
 const now=f.snapshots(december),old=f.snapshots(november),comparison=f.snapshots(december,november);
 const book=buildWorkbook({state:f.state,activeReport:'jobs',tableReport:'jobs',place:'デモ会社／デモ支店',summarize:f.summarize,
  monthlyReports:[{month:'2026-12',current:december,snapshots:now},{month:'2026-11',current:november,snapshots:old}],
  monthComparison:{periods:{current:december,previous:november},snapshot:comparison.jobs},
  options:{cases:true,actions:false}});
 const parts=reportParts(book);
 assert.deepEqual([...parts['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(match=>match[1]),[
  'キャンペーン別実績','応募者分析',
  '2026-12 求人別実績','2026-11 求人別実績',
  '2026-12 項目別集計','2026-11 項目別集計',
  '2026-12 歩留まり','2026-11 歩留まり','期間比較'
 ]);
 const sheet=name=>book.sheets.find(tab=>tab.name===name),a=(tab,label)=>tab.rows.find(row=>row.cells[0]?.value===label);
 const campaigns=sheet('キャンペーン別実績');
 assert.deepEqual(book.sheets.filter(tab=>tab.name.includes('キャンペーン別実績')).map(tab=>tab.name),['キャンペーン別実績']);
 const campaignTitles=campaigns.rows.filter(row=>row.cells[0]?.style==='title').map(row=>row.cells[0].value);
 assert.deepEqual(campaignTitles,['2026年12月／キャンペーン別実績','2026年11月／キャンペーン別実績']);
 const secondMonth=campaigns.rows.findIndex(row=>row.cells[0]?.value===campaignTitles[1]);
 assert.equal(campaigns.rows[0].cells[0].value,campaignTitles[0]);
 assert.match(campaigns.rows[0].cells[2].value,/12\/04.*一部の日付/);
 assert.match(campaigns.rows[secondMonth].cells[2].value,/11\/30.*月全体/);
 assert.equal(campaigns.rows[1].cells[0].value,'応募なし');
 assert.equal(campaigns.rows[2].cells[0].value,'キャンペーン');
 assert.equal(campaigns.rows[secondMonth-1].cells[0].value,'対象全体の合計');
 assert.equal(campaigns.rows[secondMonth+1].cells[0].value,'キャンペーン');
 const memo=campaigns.rows.findIndex(row=>row.cells[0]?.value==='メモ');
 assert.ok(memo>secondMonth);
 assert.equal(campaigns.rows.filter(row=>row.cells[0]?.value==='メモ').length,1);
 assert.deepEqual(campaigns.rows.slice(memo+1).map(row=>row.cells[0].style),Array(3).fill('inputText'));
 assert.doesNotMatch(parts['xl/worksheets/sheet1.xml'],/集計条件|会社・支店|実績の対象|並び順|検索なし|作成日時/);
 const jobs=sheet('2026-12 求人別実績'),oldJobs=sheet('2026-11 求人別実績');
 assert.equal(jobs.performance.values.spend,510);
 assert.equal(oldJobs.performance.values.spend,880);
 assert.ok(!jobs.rows.some(r=>r.cells[2]?.value==='キャンペーン　前月のみ'));
 assert.ok(oldJobs.rows.some(r=>r.cells[2]?.value==='キャンペーン　前月のみ'));
 assert.ok(!book.sheets.some(tab=>tab.name.endsWith('案件別実績')));
 const subtotal=jobs.rows.findIndex(row=>row.tone==='case'&&row.cells[0]?.value==='c100');
 assert.equal(jobs.rows[subtotal].tone,'case');
 assert.equal(jobs.rows[subtotal+1].cells[0].value,'c100');
 assert.deepEqual(book.sheets.filter(tab=>tab.name.includes('応募者分析')).map(tab=>tab.name),['応募者分析']);
 const applicants=sheet('応募者分析'),months=row=>[row.cells[1].value,row.cells[3].value];
 assert.deepEqual(months(a(applicants,'指標')),['2026年11月','2026年12月']);
 assert.deepEqual(months(a(applicants,'集計期間')),['2026-11-01〜2026-11-30','2026-12-01〜2026-12-04']);
 assert.deepEqual(months(a(applicants,'全経路応募数')),[1,2]);
 assert.deepEqual(months(a(applicants,'30代')),[1,0]);
 assert.deepEqual(months(a(applicants,'26歳')),[0,1]);
 assert.deepEqual(months(a(applicants,'38歳')),[1,0]);
 assert.deepEqual(applicants.rows.filter(row=>row.cells[0]?.value==='合計').map(row=>row.cells.slice(1).map(cell=>cell.value)),[[1,1,2,1],[1,1,2,1]]);
 const applicantXml=parts['xl/worksheets/sheet2.xml'],applicantRow=applicants.rows.indexOf(a(applicants,'全経路応募数'))+1;
 for(const [column,style] of [['A','label'],['B','number'],['C','number'],['D','number'],['E','number']]){
  assert.ok(applicantXml.includes(`r="${column}${applicantRow}" s="${template.styleIds['grid_'+style]}"`));
 }
 assert.equal(applicants.widths.length,5);
 assert.doesNotMatch(applicantXml,/数え方|実績の対象|出力元・絞り込み/);
 for(const label of ['年代別','年齢別','38歳','合計'])assert.equal(a(applicants,label).grid,true);
 const campaignSummary=applicants.rows.findIndex(row=>row.cells[0]?.value==='キャンペーン別の応募者分析');
 const office=applicants.rows.findIndex((row,index)=>index>campaignSummary&&row.cells[0]?.value==='事務');
 assert.ok(campaignSummary>0&&office>campaignSummary);
 assert.deepEqual(months(a({rows:applicants.rows.slice(office)},'指標')),['2026年11月','2026年12月']);
 assert.deepEqual(months(a({rows:applicants.rows.slice(office)},'全経路応募数')),[1,2]);
 for(const tab of book.sheets.filter(tab=>/求人別実績|項目別集計/.test(tab.name)))assert.equal(tab.freezeRows,tab.rows.findIndex(row=>row.cells[0]?.style==='header')+1);
 assert.ok(sheet('2026-12 歩留まり')&&sheet('2026-11 歩留まり'));
 assert.ok(sheet('期間比較')?.autoFilter);
 assert.match(parts['xl/styles.xml'],/FFE58F/i);
 const missing=buildWorkbook({state:f.state,summarize:f.summarize,activeReport:'jobs',
  monthlyReports:[{month:'2027-01',current:null,snapshots:{}},{month:'2026-12',current:december,snapshots:now}],
  options:{campaigns:true,jobs:true,pivot:false,applicants:true,comparison:false,funnel:false,actions:false,sources:false}});
 const missingCampaigns=missing.sheets.find(tab=>tab.name==='キャンペーン別実績');
 assert.equal(missingCampaigns.rows[0].cells[0].value,'2027年1月／キャンペーン別実績');
 assert.equal(a(missingCampaigns,'2027年1月／キャンペーン別実績').cells[2].value,'広告実績CSV未登録');
 const missingApplicants=missing.sheets.find(tab=>tab.name==='応募者分析');
 assert.deepEqual(months(a(missingApplicants,'集計期間')),['2026-12-01〜2026-12-04','広告実績CSV未登録']);
 assert.deepEqual(months(a(missingApplicants,'合計')),[2,null]);
 assert.ok(missing.sheets.find(tab=>tab.name==='2027-01 求人別実績').rows.some(row=>String(row.cells[0]?.value).includes('未登録')));
 assert.equal(missing.sheets.find(tab=>tab.name==='2026-12 求人別実績').performance.values.spend,510);
});

test('the older displayed month can use three months of stored history without adding history tabs',()=>{
 const periods=[
  ads('sepQuiet','2026-09','30',[ad('quiet','c801',0,100)]),
  ads('octQuiet','2026-10','31',[ad('quiet','c801',0,100)]),
  ads('novQuiet','2026-11','30',[ad('quiet','c801',0,100)]),
  ads('decApplied','2026-12','06',[ad('quiet','c801',1,100)])
 ];
 const f=fixture(periods);
 f.state.applicantFiles=[];F.invalidate();
 const [oldestReport,earlierReport,older,newer]=periods.map(current=>({month:current.start.slice(0,7),current,snapshots:f.snapshots(current)}));
 const args={state:f.state,summarize:f.summarize,monthlyReports:[newer,older],earlierReport,options:{applicants:false,comparison:false,funnel:false,actions:false,sources:false}};
 const row=(book,month,title)=>book.sheets.find(sheet=>sheet.name===month+' '+title).rows.find(row=>row.cells[0]?.value==='c801'&&row.cells[2]?.value?.startsWith?.('求人'));
 const book=buildWorkbook({...args,oldestReport});
 assert.ok(!book.sheets.some(sheet=>/^2026-(09|10)/.test(sheet.name)));
 for(const title of ['求人別実績','項目別集計']){
  const olderJob=row(book,'2026-11',title),currentJob=row(book,'2026-12',title);
  assert.equal(olderJob.tone,'noApplicationsThreeMonths');
  assert.equal(currentJob.tone,'unconfirmed');
  assert.equal(row(buildWorkbook(args),'2026-11',title).tone,'noApplicationsTwoMonths');
 }
 assert.equal(older.snapshots.jobs.lines.find(line=>line.kind==='job').latestApplication,'noApplicationsThreeMonths');
});

test('monthly exports distinguish application histories in the same campaign and never count missing delivery as zero',()=>{
 const shown=(ref,code,count,campaign)=>ad(ref,code,count,100,campaign);
 const campaigns={keep:'継続',short:'短期確認',long:'長期確認'};
 const early=ads('early','2026-10','31',[
  shown('same','c101',1,campaigns.keep),shown('quiet','c102',0,campaigns.keep),
  shown('short','c103',1,campaigns.short),shown('last','c104',2,'先月のみ応募'),
  shown('long','c109',0,campaigns.long),shown('unassigned','c110',0,'')
 ]);
 const previous=ads('previous','2026-11','30',[
  shown('same','c101',0,campaigns.keep),shown('quiet','c102',0,campaigns.keep),
  shown('short','c103',0,campaigns.short),shown('last','c104',1,'先月のみ応募'),shown('new','c105',0,'今月のみ応募'),
  shown('paused','c107',0,'停止あり'),shown('moved','c108',0,'移動元'),shown('long','c109',0,campaigns.long),shown('unassigned','c110',0,'')
 ]);
 const current=ads('current','2026-12','04',[
  shown('same','c101',1,campaigns.keep),shown('quiet','c102',0,campaigns.keep),
  shown('short','c103',0,campaigns.short),shown('last','c104',0,'先月のみ応募'),shown('new','c105',1,'今月のみ応募'),
  shown('missing','c106',0,'前月の行なし'),shown('paused','c107',0,'停止あり'),shown('moved','c108',0,'移動先'),
  shown('long','c109',0,campaigns.long),shown('unassigned','c110',0,'')
 ]);
 Object.assign(previous.rows.find(row=>row.ref==='paused'),{impressions:0,clicks:0,starts:0,spend:0});
 const f=fixture([early,previous,current]);
 f.state.applicantFiles=[{month:'2026-11',name:'matched.csv',rows:[applicant('cross-route','2026-11-15','same')]}];
 const newer={month:'2026-12',current,snapshots:f.snapshots(current)};
 const older={month:'2026-11',current:previous,snapshots:f.snapshots(previous)};
 const earlier={month:'2026-10',current:early,snapshots:f.snapshots(early)};
 const workbook=(earlierReport=earlier,olderReport=older)=>buildWorkbook({state:f.state,summarize:f.summarize,
  monthlyReports:[newer,olderReport],earlierReport,
  options:{comparison:false,applicants:false,funnel:false,actions:false,sources:false}});
 const result=workbook(),sheet=(book,name)=>book.sheets.find(tab=>tab.name===name);
 assert.ok(current.rows.some(row=>row.campaign==='キャンペーン未設定'&&row.spend===100));
 for(const {snapshots} of [newer,older,earlier])for(const snapshot of Object.values(snapshots)){
  assert.ok(snapshot.rows.every(row=>row.ref!=='unassigned'));
 }
 assert.ok(result.sheets.every(tab=>tab.rows.every(record=>record.cells.every(cell=>!String(cell.value).includes('キャンペーン未設定')))));
 const job=(table,code)=>table.rows.find(row=>row.cells[0]?.value===code&&row.cells[2]?.value?.startsWith('求人'));
 const both='applicationsBothMonths',two='noApplicationsTwoMonths',three='noApplicationsThreeMonths';
 const campaignSheet=sheet(result,'キャンペーン別実績');
 const campaignLegend=campaignSheet.rows[1];
 for(const month of ['2026-12','2026-11']){
  for(const title of ['求人別実績','項目別集計']){
   const table=sheet(result,month+' '+title);
   const headings=table.rows.findIndex(row=>row.cells[0]?.style==='header');
   assert.equal(headings,3);
   assert.equal(table.freezeRows,4);
   const legends=table.rows.filter(row=>row.cells.some(cell=>cell.style==='grid_'+both));
   assert.deepEqual(legends,[table.rows[2]]);
   assert.deepEqual(table.rows[2].cells,campaignLegend.cells);
   assert.match(table.rows[1].cells[0].value,/^2026年(11|12)月／/);
   assert.deepEqual(job(table,'c101').cells[2],{value:'求人',style:both});
   assert.equal(job(table,'c102').cells[2].style,three);
   assert.equal(job(table,'c103').cells[2].style,two);
   for(const code of ['c101','c102','c103'])assert.equal(job(table,code).cells[2].value,'求人');
  }
  const subtotal=sheet(result,month+' 求人別実績').rows.find(row=>row.tone==='case'&&row.cells[0]?.value==='c102');
  assert.equal(subtotal.cells[0].style,three);
 }
 const currentJobs=sheet(result,'2026-12 求人別実績');
 for(const code of ['c104','c105','c106','c107','c108'])assert.equal(job(currentJobs,code).cells[2].style,'text');
 assert.equal(job(currentJobs,'c104').tone,undefined);
 assert.equal(job(currentJobs,'c105').tone,'unconfirmed');
 assert.equal(job(currentJobs,'c101').tone,'unconfirmed');
 assert.ok(!result.sheets.some(tab=>tab.name.startsWith('2026-10')));
 assert.deepEqual(campaignSheet.rows.filter(row=>row.cells.some(cell=>cell.style==='grid_'+both)),[campaignLegend]);
 assert.equal(campaignLegend.cells[0].value,'応募なし');
 assert.equal(campaignLegend.cells[2].style,'grid_mixed_label');
 assert.deepEqual(campaignLegend.cells.slice(5,8).map(cell=>cell.style),[both,two,three].map(style=>'grid_'+style));
 assert.match(campaignLegend.cells[8].value,/応募の推移（2026年12月・2026年11月）.*Indeed/);
 const costIndex=campaignSheet.rows.find(row=>row.cells[0]?.style==='header').cells.findIndex(cell=>cell.value==='Indeed費用');
 assert.deepEqual(campaignSheet.rows.filter(row=>row.cells[0]?.value==='対象全体の合計').map(row=>row.cells[costIndex].value),[C.totals(current.rows).spend-100,C.totals(previous.rows).spend-100]);
 const continuingCampaigns=campaignSheet.rows.filter(row=>row.cells[0]?.style===both);
 assert.deepEqual(continuingCampaigns.map(row=>row.cells[0].value),[campaigns.keep,campaigns.keep]);
 for(const [name,style] of [[campaigns.short,two],[campaigns.long,three]]){
  const rows=campaignSheet.rows.filter(row=>row.cells[0]?.value===name);
  assert.equal(rows.length,2);
  assert.ok(rows.every(row=>row.cells[0].style===style));
 }
 const noEarlier=workbook(null),olderPartial=workbook(earlier,{...older,current:{...previous,end:'2026-11-12'}});
 assert.equal(job(sheet(noEarlier,'2026-12 求人別実績'),'c102').cells[2].style,two);
 assert.equal(job(sheet(olderPartial,'2026-12 求人別実績'),'c103').cells[2].style,'text');
 assert.equal(job(sheet(olderPartial,'2026-12 求人別実績'),'c101').cells[2].style,both);
 const parts=reportParts(result),styles=parts['xl/styles.xml'];
 assert.match(styles,/F9E2C8/i);assert.match(styles,/F3D6DD/i);
 assert.match(styles,/CBE5FF/i);assert.match(styles,/FFE58F/i);assert.match(styles,/F6E8B8/i);
 assert.notEqual(template.styleIds[two],template.styleIds[three]);
 const campaignXml=parts['xl/worksheets/sheet1.xml'];
 for(const record of continuingCampaigns){
  const row=campaignSheet.rows.indexOf(record)+1;
  assert.ok(campaignXml.includes(`r="A${row}" s="${template.styleIds['grid_'+both]}"`));
  assert.ok(campaignXml.includes(`r="B${row}" s="${template.styleIds.grid_number}"`));
 }
 for(const record of campaignSheet.rows.filter(row=>row.cells[0]?.value==='対象全体の合計')){
  const row=campaignSheet.rows.indexOf(record)+1;
  assert.ok(campaignXml.includes(`r="A${row}" s="${template.styleIds.grid_totalLabel}"`));
  assert.ok(campaignXml.includes(`r="B${row}" s="${template.styleIds.grid_totalNumber}"`));
 }
 const xml=parts[`xl/worksheets/sheet${result.sheets.indexOf(currentJobs)+1}.xml`];
 for(const [code,style] of [['c101',both],['c102',three],['c103',two]]){
  const row=currentJobs.rows.indexOf(job(currentJobs,code))+1;
  assert.ok(xml.includes(`r="C${row}" s="${template.styleIds['grid_'+style]}"`));
 }
});


test('the cumulative no-application report separates lifetime and streak spend, and summarizes by campaign',()=>{
 const early=ads('history-oct','2026-10','31',[
  ad('ongoing','c901',0,120),ad('free','c902',2,80,'受付'),ad('matched','c903',0,20),
  ad('another-posting','c901',1,777,'別キャンペーン')
 ]);
 const previous=ads('history-nov','2026-11','30',[
  ad('ongoing','c901',0,30),ad('free','c902',0,0,'受付'),ad('matched','c903',0,25),
  ad('stopped','c905',0,75),ad('undelivered','c906',0,0)
 ]);
 const current=ads('history-dec','2026-12','09',[
  ad('ongoing','c901',0,50),ad('free','c902',0,0,'受付'),ad('matched','c903',0,25),
  ad('recent','c904',0,40),ad('stopped','c905',0,80),ad('undelivered','c906',0,0)
 ]);
 const september=ads('history-sep','2026-09','30',[ad('ongoing','c901',1,300)]);
 const future=ads('history-jan','2027-01','03',[ad('ongoing','c901',1,700)]);
 const setStatus=(dataset,ref,status)=>{dataset.rows.find(row=>row.ref===ref).status=status;};
 setStatus(previous,'stopped','募集中');
 setStatus(current,'stopped','募集終了');
 setStatus(current,'free','募集中');
 for(const dataset of [previous,current])Object.assign(dataset.rows.find(row=>row.ref==='undelivered'),{impressions:0,clicks:0,starts:0});
 const f=fixture([september,early,previous,current,future]);
 f.state.applicantFiles=[{month:'2026-11',name:'matched.csv',rows:[applicant('outside-channel','2026-11-15','matched')]}];
 f.state.pivotSettings={axes:['caseCode','title'],byCampaign:false};
 const snapshots=f.snapshots(current);
 const report=PU.unappliedReport(current);
 assert.equal(report.snapshot.byCampaign,true);
 assert.deepEqual(report.snapshot.rows.map(({ref,spend,quietSpend,quietMonths})=>[ref,spend,quietSpend,quietMonths]).sort(),[
  ['free',80,0,2],['ongoing',500,200,3],['stopped',155,155,2]
 ]);
 const disabled={campaigns:false,pivot:false,jobs:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false};
 const base={state:f.state,periods:{current,previous:null},snapshots,summarize:f.summarize};
 const book=buildWorkbook({...base,options:{...disabled,unapplied:true},unappliedReport:report});
 const [sheet]=book.sheets,header=sheet.rows.find(row=>row.cells[0]?.style==='header').cells.map(cell=>cell.value);
 const money=['応募なし期間の費用','累計Indeed費用'].map(name=>header.indexOf(name));
 assert.deepEqual(book.sheets.map(item=>item.name),['２か月以上応募なし']);
 assert.deepEqual(header.slice(0,2),['案件コード','掲載状況']);
 assert.deepEqual(money,[3,4]);
 assert.equal(sheet.performance.values.applications,3);
 const rowFor=value=>sheet.rows.find(row=>row.cells[0]?.value===value&&row.cells[2]?.value==='求人');
 assert.equal(rowFor('c901').tone,'noApplicationsThreeMonths');
 assert.equal(rowFor('c902').tone,'noApplicationsTwoMonths');
 assert.equal(rowFor('c902').cells[1].value,'有料掲載中');
 assert.equal(rowFor('c905').cells[1].value,'有料掲載終了');
 for(const [name,expected] of [['事務',[355,655]],['受付',[0,80]]]){
  const block=sheet.rows.find(row=>row.tone==='campaign'&&row.cells[2].value==='キャンペーン　'+name);
  assert.deepEqual(money.map(col=>block.cells[col].value),expected);
 }
 assert.ok(sheet.rows.every(row=>row.cells.every(cell=>!String(cell.value).includes('［'))));
 assert.match(sheet.rows[1].cells[3].value,/2026\/09\/01〜2026\/12\/09/);
 const part=reportParts(book)['xl/worksheets/sheet1.xml'];
 for(const [code,style] of [['c901','noApplicationsThreeMonths'],['c902','noApplicationsTwoMonths']]){
  const row=sheet.rows.indexOf(rowFor(code))+1;
  assert.ok(part.includes(`r="C${row}" s="${template.styleIds['grid_'+style]}"`));
 }
 const monthlyReports=[current,previous].map(period=>({month:period.end.slice(0,7),current:period,snapshots:f.snapshots(period)}));
 const monthly=buildWorkbook({...base,monthlyReports,options:{...disabled,campaigns:true,jobs:true,pivot:true,unapplied:true},unappliedReport:report});
 assert.equal(monthly.sheets.filter(item=>item.name===sheet.name).length,1);
 const campaign=monthly.sheets.find(item=>item.name==='キャンペーン別実績');
 assert.equal(campaign.rows.find(row=>row.cells[0]?.style==='header').cells[0].value,'キャンペーン');
 for(const title of ['求人別実績','項目別集計']){
  for(const month of ['2026-12','2026-11']){
   const tab=monthly.sheets.find(item=>item.name===month+' '+title),rows=tab.rows.filter(row=>row.cells[0]?.value==='c905');
   assert.ok(rows.some(row=>row.cells[1]?.value==='有料掲載終了'));
  }
 }
 const incomplete=fixture([september,early,current]);
 incomplete.state.applicantFiles=[];
 assert.equal(PU.unappliedReport(current).snapshot.rows.length,0);
});

test('in-range response examples use job-report totals and a single sortable table across months',()=>{
 const previous=ads('response-nov','2026-11','30',[
  ad('repeated','c100',0,500),ad('reposted','c100',0,150),
  ad('outside','c300',3,2200),ad('unknown','c400',3,1500),ad('other-campaign','c500',0,0,'受付')
 ]);
 const f=fixture([october,previous,december]);
 f.state.ageReference={min:'',max:59};
 f.state.applicantFiles=[
  {month:'2026-10',name:'oct.csv',rows:[applicant('october','2026-10-15','single')]},
  {month:'2026-11',name:'nov.csv',rows:[
   applicant('in-range','2026-11-01','repeated'),
   {...applicant('duplicate','2026-11-02','reposted'),tokens:['in-range']},
   {...applicant('out-of-range','2026-11-03','outside'),age:62},
   {...applicant('missing-age','2026-11-04','unknown'),age:null},
   applicant('other-campaign','2026-11-05','other-campaign')
  ]}
 ];
 const monthlyReports=[],months=[];
 for(const [month,current] of [['2026-10',october],['2026-11',previous]]){
  const snapshots=f.snapshots(current),lines=F.inRangeJobLines();
  monthlyReports.unshift({month,current,snapshots});
  months.push({month,lines});
  assert.ok(lines.every(line=>line.values.ageCount>=1));
  for(const line of lines){
   const original=snapshots.jobs.tableLines.find(job=>job.jobKey===line.jobKey);
   assert.equal(line.values.spend,original.values.spend);
   assert.equal(line.values.allApplications,original.values.allApplications);
   assert.equal(line.values.ageCount,original.values.ageCount);
   assert.deepEqual(line.urls,original.urls);
  }
 }
 assert.deepEqual(months.map(item=>item.lines.length),[1,2]);
 assert.equal(months[1].lines.find(line=>line.caseCode==='c100').values.spend,650);
 assert.equal(months[1].lines.find(line=>line.caseCode==='c100').values.ageCount,1);
 assert.ok(!months[1].lines.some(line=>['c300','c400'].includes(line.caseCode)));
 const disabled={campaigns:false,jobs:false,pivot:false,unapplied:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false};
 const book=buildWorkbook({state:f.state,monthlyReports,inRangeJobHistory:{throughMonth:'2026-11',months},summarize:f.summarize,options:{...disabled,inRangeJobs:true}});
 assert.deepEqual(book.sheets.map(item=>item.name),['反応がよかった求人']);
 const [sheet]=book.sheets,head=sheet.rows[3].cells.map(cell=>cell.value),data=sheet.rows.slice(4);
 assert.deepEqual(head.slice(0,4),['年月','キャンペーン','案件コード','求人名']);
 assert.deepEqual(data.map(row=>row.cells[0].value),['2026-11','2026-11','2026-10']);
 assert.equal(head.at(-1),'求人URL');
 assert.equal(sheet.autoFilter,'A4:W7');
 assert.equal(sheet.freezeRows,4);
 assert.ok(sheet.merges.every(range=>/^[A-Z][123]:[A-Z][123]$/.test(range)));
 assert.ok(data.every(row=>row.cells.at(-1).url?.startsWith('https://example.test/')));
 const xml=reportParts(book);
 assert.match(xml['xl/worksheets/sheet1.xml'],/<autoFilter ref="A4:W7"\/>/);
 assert.match(xml['xl/worksheets/_rels/sheet1.xml.rels'],/Target="https:\/\/example\.test\/single"/);

 F.setSharedCampaigns(['事務']);
 assert.deepEqual(F.inRangeJobLines().map(line=>line.campaign),['事務']);
 f.state.ageReference={min:'',max:''};
 F.invalidate();
 assert.deepEqual(F.inRangeJobLines(),[]);
 f.snapshots(december);
 assert.deepEqual(F.inRangeJobLines(),[]);
});
