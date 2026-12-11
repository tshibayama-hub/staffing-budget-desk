import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWorkbook,columnName,defaultWorkbookOptions} from '../dist/single-report.js';
import {reportParts,reportXlsx} from '../dist/report-xlsx.js';
import {unzipXlsx} from '../dist/budgets.js';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as UI from '../dist/pivot-ui.js';
import * as K from '../dist/cases.js';
import {example} from './fixtures/report-example.mjs';

function make(fixture,extra={}){
 const snapshots={campaigns:F.campaignReportSnapshot(),jobs:F.jobReportSnapshot(fixture.entities,fixture.options,{includeTable:true}),pivot:UI.reportSnapshot({includeTable:true})};
 return buildWorkbook({state:fixture.state,place:'デモ会社／デモ支店',campaigns:F.sharedCampaignNames(),snapshots,activeReport:'jobs',snapshot:snapshots.jobs,summarize:fixture.summarize,createdAt:'2026-11-18T00:00:00Z',...extra});
}
test('campaign, job and selected-dimension results have separate tabs and independent applied conditions',async()=>{
 const fixture=example();F.setSharedCampaigns(['事務']);fixture.state.jobFilters={clicks:{min:50}};fixture.state.pivotSettings.filters={clicks:{max:30}};UI.invalidate();
 const book=make(fixture);assert.deepEqual(book.sheets.map(sheet=>sheet.name),['キャンペーン別実績','求人別実績','項目別集計','期間比較','応募者分析','歩留まり','対応メモ']);
 assert.deepEqual(book.sheets.slice(0,3).map(sheet=>sheet.performance.values.spend),[20000,14000,6000]);
 const campaignRows=book.sheets[0].rows;
 for(const label of ['キャンペーン','事務','対象全体の合計'])assert.equal(campaignRows.find(row=>row.cells[0]?.value===label).grid,true);
 assert.deepEqual(campaignRows.slice(-3).map(row=>row.cells[0].style),Array(3).fill('inputText'));
 const filteredJobs=book.sheets[1],jobColumns=filteredJobs.rows.find(row=>row.cells[0]?.style==='header').cells.map(cell=>cell.value);
 const officeSubtotal=filteredJobs.rows.find(row=>row.tone==='campaign');
 assert.equal(officeSubtotal.cells[2].value,'キャンペーン　事務');
 assert.deepEqual(['表示回数','Indeed費用','Indeed応募数'].map(label=>officeSubtotal.cells[jobColumns.indexOf(label)].value),[1000,14000,2]);
 for(const sheet of book.sheets.slice(1,3)){
  assert.equal(sheet.rows[1].cells[0].value,sheet.name);
  assert.equal(sheet.rows[1].cells[3].value,'2026/11/01〜2026/11/12（一部の日付）');
  const legend=sheet.rows.find(row=>row.cells[0]?.style==='grid_case_label'),legendRow=sheet.rows.indexOf(legend)+1;
  assert.ok(legendRow>3);
  assert.deepEqual(legend.cells.slice(0,6).map(cell=>cell.style),['grid_case_label','grid_label','grid_within_label','grid_mixed_label','grid_outside_label','grid_unconfirmed_label']);
  assert.equal(legend.cells[4].value,'応募あり\n範囲外のみ');
  assert.ok(sheet.merges.includes(`I${legendRow}:${columnName(sheet.widths.length-1)}${legendRow}`));
  assert.deepEqual(legend.cells.slice(6,8).map(cell=>cell.style),['grid_noApplicationsTwoMonths','grid_noApplicationsThreeMonths']);
  assert.deepEqual(sheet.rows[2].cells.slice(0,2).map(cell=>cell.value),['案件コード','掲載状況']);
  assert.deepEqual(sheet.rows[2].cells.slice(-2).map(cell=>cell.value),['設定範囲内応募者割合\n（全経路）','求人URL']);
  assert.ok(!sheet.rows.some(row=>/^(会社・支店|実績の基準期間|実績の対象|実績のまとめ方|出力元の画面|作成日時|並び順：)/.test(row.cells[0]?.value??'')));
 }
 const files=await unzipXlsx(reportXlsx(book));assert.equal([...files.keys()].filter(key=>/^xl\/worksheets\/sheet\d+\.xml$/.test(key)).length,7);
 assert.equal((files.get('xl/workbook.xml').match(/<sheet /g)||[]).length,7);assert.match(files.get('xl/_rels/workbook.xml.rels'),/Target="worksheets\/sheet7.xml"/);
 for(const [path,xml] of files)if(/^xl\/worksheets\/sheet\d+\.xml$/.test(path)){
  if(['xl/worksheets/sheet2.xml','xl/worksheets/sheet3.xml'].includes(path))assert.match(xml,/<pane ySplit="3" topLeftCell="A4".*state="frozen"/);
  else assert.doesNotMatch(xml,/<pane\b/);
  assert.doesNotMatch(xml,/xSplit=/);
  assert.doesNotMatch(xml,/比較期間との差|差（率はポイント差）/);
 }
 assert.match(files.get('xl/worksheets/_rels/sheet2.xml.rels'),/Target="https:\/\/example\.test\/a"/);
 assert.match(files.get('xl/worksheets/_rels/sheet3.xml.rels'),/Target="https:\/\/example\.test\/b"/);
 const funnel=book.sheets.find(sheet=>sheet.name==='歩留まり');assert.equal(funnel.rows.find(row=>row.cells[0]?.value==='応募者').cells[1].value,100);
 assert.doesNotMatch(files.get('xl/worksheets/sheet1.xml'),/集計条件|実績の対象|並び順|検索なし|作成日時/);
});
test('the grouped job export shows the case total above jobs with a case code on every detail row',()=>{
 const fixture=example({singleId:true}),original=fixture.current.rows.map(row=>row.title),book=make(fixture),jobs=book.sheets.find(sheet=>sheet.name==='求人別実績');
 const header=jobs.rows.find(row=>row.cells[2]?.value==='求人名'),headings=header.cells.map(cell=>cell.value);
 assert.deepEqual(headings.slice(0,4),['案件コード','掲載状況','求人名','表示回数']);
 assert.ok(jobs.rows.every(row=>row.cells[1]?.value!=='求人'));
 const parentIndex=jobs.rows.findIndex(row=>row.tone==='case'&&row.cells[0]?.value==='c001'),[parent,...details]=jobs.rows.slice(parentIndex,parentIndex+3);
 assert.deepEqual(parent.cells.slice(0,4).map(cell=>cell.value),['c001',null,null,1200]);
 assert.equal(parent.tone,'case');assert.equal(details[0].tone,'within');
 assert.ok([parent,...details].every(row=>row.height<=24&&row.caseId===parent.caseId));
 assert.deepEqual(details.map(row=>[row.cells[0].value,row.cells[2].value]),[['c001','事務'],['c001','入力']]);
 assert.ok(details.every(row=>row.cells[0].style==='text'&&row.accent===2));
 assert.ok(!jobs.rows.some(row=>row.cells[2]?.value==='案件合計'));assert.ok(!jobs.merges.some(range=>/^B\d+:B\d+$/.test(range)));
 const total=jobs.rows.find(row=>row.cells[2]?.value?.startsWith?.('対象全体の合計'));assert.equal(total.cells[headings.indexOf('Indeed費用')].value,21000);assert.deepEqual(fixture.current.rows.map(row=>row.title),original);
 const xml=reportParts(book)['xl/worksheets/sheet2.xml'];assert.match(xml,/r="A\d+"[^>]*t="inlineStr"><is><t xml:space="preserve">c001/);assert.ok(xml.includes('ref="A1:'+columnName(headings.length-1)));
});
test('job ID followed by job title follows the listing status column in item summaries',()=>{
 const fixture=example();
 fixture.state.pivotSettings.axes=['jobId','title'];UI.invalidate();
 const book=make(fixture,{tableReport:'pivot'}),sheet=book.sheets.find(item=>item.name==='項目別集計');
 const header=sheet.rows.find(row=>row.cells[2]?.value==='求人ID');
 assert.deepEqual(header.cells.slice(0,5).map(cell=>cell.value),['案件コード','掲載状況','求人ID','集計項目／求人名','表示回数']);
 const parent=sheet.rows.findIndex(row=>row.cells[3]?.value==='J1');
 assert.ok(parent>=0);
 assert.deepEqual(sheet.rows[parent].cells.slice(0,5).map(cell=>cell.value),[null,null,null,'J1',1000]);
 assert.deepEqual(sheet.rows[parent+1].cells.slice(0,5).map(cell=>cell.value),['c001',null,'J1','事務',1000]);
 assert.ok(!sheet.merges.some(range=>/^B\d+:B\d+$/.test(range)));
 assert.ok(sheet.rows.every(row=>row.cells[1]?.value!=='求人'));
 const table=book.sheets.find(item=>item.name==='期間比較');
 const headings=table.rows.find(row=>row.cells[0]?.value==='求人ID');
 assert.deepEqual(headings.cells.slice(0,3).map(cell=>cell.value),['求人ID','求人','キャンペーン']);
 assert.ok(table.rows.some(row=>row.cells[0]?.value==='J1'&&row.cells[1]?.value==='事務 c001'));
});
test('Excel job and item reports leave space between campaigns and label each block once',()=>{
 const fixture=example(),book=make(fixture);
 for(const name of ['求人別実績','項目別集計']){
  const sheet=book.sheets.find(item=>item.name===name),blocks=sheet.rows.flatMap((row,index)=>row.tone==='campaign'?[{row,index}]:[]);
  assert.deepEqual(blocks.map(({row})=>row.cells[2].value).sort(),['キャンペーン　事務','キャンペーン　受付']);
  assert.ok(blocks.every(({row})=>row.tone==='campaign'&&row.cells.length===sheet.widths.length));
  assert.equal(sheet.rows[blocks[1].index-1].cells.length,0);
  assert.equal(blocks.filter(({row})=>row.cells[2].value==='キャンペーン　事務').length,1);
  const head=sheet.rows.find(row=>row.cells[0]?.style==='header').cells.map(cell=>cell.value);
  const office=blocks.find(({row})=>row.cells[2].value==='キャンペーン　事務').row;
  assert.equal(office.cells[head.indexOf('Indeed費用')].value,20000);
  assert.equal(office.cells[head.indexOf('クリック率')].value,120/1200);
  assert.equal(office.cells.at(-1).value,null);
  assert.equal(sheet.performance.values.spend,21000);
 }
 fixture.state.pivotSettings.byCampaign=false;UI.invalidate();
 const combined=make(fixture).sheets.find(item=>item.name==='項目別集計');
 assert.equal(combined.rows.filter(row=>row.tone==='campaign').length,0);
});
test('a single job label column leaves every campaign subtotal in its metric column',()=>{
 const fixture=example();fixture.state.caseGrouping={mode:'off'};F.invalidate();
 const jobs=make(fixture).sheets.find(sheet=>sheet.name==='求人別実績');
 const headings=jobs.rows.find(row=>row.cells[0]?.style==='header').cells.map(cell=>cell.value);
 assert.deepEqual(headings.slice(0,4),['案件コード','掲載状況','求人名','表示回数']);
 const officeIndex=jobs.rows.findIndex(row=>row.tone==='campaign'&&row.cells[2]?.value==='キャンペーン　事務');
 assert.ok(officeIndex>=0);
 const office=jobs.rows[officeIndex];
 assert.deepEqual(['表示回数','クリック数','Indeed応募率','Indeed費用'].map(label=>office.cells[headings.indexOf(label)].value),[1200,120,2/120,20000]);
 assert.ok(!jobs.merges.some(range=>range.endsWith(String(officeIndex+1))&&range.startsWith('C'+(officeIndex+1)+':')));
});
test('the Excel applicant sheet includes age and decade tables tied to the export scope',()=>{
 const fixture=example();
 fixture.state.applicantFiles[0].rows[0].age=24;
 fixture.state.applicantFiles[0].rows[1].age=55;
 fixture.state.applicantFiles[0].rows[2].age=null;
 fixture.state.applicantFiles[0].rows[3].age=72;
 F.setSharedCampaigns(['事務']);
 const sheet=make(fixture).sheets.find(item=>item.name==='応募者分析');
 const rowFor=label=>sheet.rows.find(row=>row.cells[0]?.value===label);
 const value=label=>rowFor(label)?.cells.slice(1).map(cell=>cell.value);
 assert.deepEqual(rowFor('指標').cells.map(cell=>cell.value),['指標','数値']);
 assert.equal(value('設定した年齢範囲')[0],'59歳以下');
 assert.equal(value('全経路応募者数（重複除外）')[0],3);
 assert.equal(value('年齢が判明した人数')[0],2);
 assert.deepEqual(value('20代'),[1,1/3]);
 assert.deepEqual(value('55歳'),[1,1/3]);
 assert.deepEqual(value('年齢不明'),[1,1/3]);
 assert.deepEqual(value('合計'),[3,1]);
 for(const label of ['指標','全経路応募者数（重複除外）','年代別','年齢別','55歳','合計'])assert.equal(rowFor(label).grid,true);
 assert.equal(value('72歳'),undefined);
 const campaignSection=sheet.rows.findIndex(row=>row.cells[0]?.value==='キャンペーン別の応募者分析');
 assert.ok(campaignSection>sheet.rows.findIndex(row=>row.cells[0]?.value==='55歳'));
 assert.ok(sheet.rows.slice(campaignSection).some(row=>row.cells[0]?.value==='事務'));
 assert.ok(!sheet.rows.slice(campaignSection).some(row=>row.cells[0]?.value==='受付'));
});
test('performance tabs and applicant analysis use a consistent unique-person count and denominator across campaigns',()=>{
 const fixture=example(),apps=fixture.state.applicantFiles[0].rows;
 apps[2].tokens=apps[0].tokens;
 apps[3].tokens=apps[0].tokens;
 const book=make(fixture);
 const metrics=['全経路応募者数（重複除外）','全経路応募率（重複除外）','全経路応募単価（重複除外）'];
 for(const sheet of book.sheets.slice(0,3)){
  const header=sheet.rows.find(row=>row.cells[0]?.style==='header');
  const columns=header.cells.map(cell=>String(cell.value??'').replaceAll('\n',''));
  const total=sheet.rows.find(row=>row.cells.some(cell=>String(cell.value??'').startsWith('対象全体の合計')));
  assert.deepEqual(metrics.map(label=>total.cells[columns.indexOf(label)].value),[2,2/130,10500]);
 }
 const campaign=book.sheets[0],header=campaign.rows.find(row=>row.cells[0]?.style==='header');
 const people=header.cells.findIndex(cell=>String(cell.value).startsWith('全経路応募者数'));
 assert.equal(campaign.rows.find(row=>row.cells[0]?.value==='受付').cells[people].value,0);
 const analysis=book.sheets.find(sheet=>sheet.name==='応募者分析');
 const order=['全経路応募数',...metrics];
 assert.deepEqual(order.map(label=>analysis.rows.find(row=>row.cells[0]?.value===label).cells[1].value),[4,2,2/130,10500]);
});

test('the optional named meeting sheets keep separate months, management numbers and editable status and memo cells',()=>{
 const fixture=example();
 const sample={campaign:'事務',name:'架空氏名',age:42,date:'2026-11-06',managementLabels:['架空支店／0001','0002'],urls:['https://example.test/a'],status:'面接予定'};
 const applicantMeetings=[{current:fixture.current,rows:[sample]}];
 const standard=make(fixture,{applicantMeetings});
 assert.ok(!standard.sheets.some(sheet=>sheet.name==='応募者確認メモ'));
 assert.ok(!Object.values(reportParts(standard)).some(xml=>xml.includes(sample.name)));
 const options={applicantMeeting:true};
 const periodBook=make(fixture,{applicantMeetings,options});
 const monthlyReports=[{month:'2026-11',current:fixture.current,snapshots:{}},{month:'2026-10',current:fixture.previous,snapshots:{}}];
 const older={...sample,date:'2026-10-25',managementLabels:[],urls:['https://example.test/b']};
 const monthlyBook=make(fixture,{applicantMeetings:monthlyReports.map((report,index)=>({...report,rows:[index===0?sample:older]})),options,monthlyReports});
 const tabs=monthlyBook.sheets.filter(sheet=>sheet.name.endsWith('応募者確認メモ'));
 assert.deepEqual(tabs.map(sheet=>sheet.name),['2026-11 応募者確認メモ','2026-10 応募者確認メモ']);
 assert.equal(tabs[1].rows[tabs[1].freezeRows].cells[4].value,null);
 assert.equal(tabs[1].rows[tabs[1].freezeRows].cells[5].value,older.urls[0]);
 for(const sheet of [periodBook.sheets.find(sheet=>sheet.name==='応募者確認メモ'),tabs[0]]){
  const header=sheet.rows[sheet.freezeRows-1],detail=sheet.rows[sheet.freezeRows];
  assert.deepEqual(header.cells.map(cell=>cell.value),['キャンペーン','氏名','年齢','最終応募日','拠点名・管理番号','応募先の求人URL','選考状況','メモ']);
  assert.deepEqual(detail.cells.map(cell=>cell.value),[sample.campaign,sample.name,42,sample.date,sample.managementLabels.join('\n'),sample.urls[0],sample.status,null]);
  assert.equal(detail.cells[5].url,sample.urls[0]);
  assert.deepEqual(detail.cells.slice(6).map(cell=>cell.style),['inputText','inputText']);
  assert.equal(detail.grid,true);
 }
});
test('configured prefixes, numeric-only codes, manual labels and ambiguous codes retain their meaning',()=>{
 const row={key:'one',campaign:'テスト',company:'デモ',title:'データ入力 AB0000123'};
 assert.equal(K.reportCaseInfo([row],{rule:{prefix:'AB'}}).caseCode,'ab0000123');
 assert.equal(K.reportCaseInfo([{...row,title:'事務 000123'}],{rule:{digitsOnly:true,digits:6}}).caseCode,'000123');
 assert.equal(K.reportCaseInfo([{...row,title:'事務 c12 c123'}],{rule:{prefix:'c'}}).caseCode,'未判別');
 assert.equal(K.reportCaseInfo([{...row,title:'事務'}],{rule:{prefix:'c'}}).caseCode,'未設定');
 assert.equal(K.reportCaseInfo([row],{overrides:{one:{caseLabel:'確認済み案件'}}}).caseCode,'確認済み案件');
});
test('moving the editable funnel to its own tab relocates all formulas to its local inputs',()=>{
 const book=make(example()),sheet=book.sheets.find(item=>item.name==='歩留まり'),numberOf=name=>sheet.rows.findIndex(row=>row.cells[0]?.value===name)+1;
 const people=numberOf('応募者'),cost=numberOf('対象費用（円）'),contact=sheet.rows[numberOf('コンタクト')-1],registered=sheet.rows[numberOf('新規登録')-1];
 assert.ok(contact.cells[2].formula.includes('$B$'+people));assert.ok(contact.cells[5].formula.includes('$B$'+cost));
 assert.equal(contact.cells[2].value,.6);assert.equal(registered.cells[2].value,.75);assert.equal(registered.cells[3].value,.3);
 for(const row of sheet.rows)for(const cell of row.cells)if(cell.formula)for(const match of cell.formula.matchAll(/\$?[A-Z]+\$?(\d+)/g))assert.ok(Number(match[1])>=1&&Number(match[1])<=sheet.rows.length);
 assert.ok(!book.sheets.some(sheet=>sheet.name==='改善シミュレーション'));
});
test('the comparison keeps a clean filter range, even when job details are collapsed',()=>{
 const fixture=example();
 fixture.state.caseDetails=false;
 fixture.previous.rows[0].applications=1;
 fixture.entities=C.entities(fixture.state.datasets,fixture.state.links);
 const book=make(fixture),jobs=book.sheets.find(sheet=>sheet.name==='求人別実績'),compare=book.sheets.find(sheet=>sheet.name==='期間比較');
 assert.ok(!jobs.sections.some(section=>section.label.startsWith('期間比較')));
 const start=Number(compare.autoFilter.match(/^A(\d+):/)[1]);
 assert.ok(compare.merges.every(range=>Number(range.match(/(\d+)$/)[1])<start));
 assert.deepEqual(compare.rows[start-1].cells.slice(0,3).map(cell=>cell.value),['案件コード','求人名','キャンペーン']);
 assert.deepEqual(compare.rows.slice(start).map(row=>row.cells[1].value),['事務','入力','受付']);
 const headings=compare.rows.find(row=>row.cells[0]?.value==='案件コード').cells.map(cell=>cell.value);
 const row=compare.rows.find(row=>row.cells[1]?.value==='事務'),cost=headings.indexOf('Indeed費用\n基準期間');
 assert.deepEqual(row.cells.slice(cost,cost+3).map(cell=>cell.value),[14000,10000,4000]);
 assert.equal(row.cells[cost+2].style,'case_currency');
 const rate=headings.indexOf('Indeed応募率\n差（pt）');
 assert.equal(row.cells[rate].value,1);
 const input=compare.rows.find(row=>row.cells[1]?.value==='入力');
 assert.equal(input.cells[headings.indexOf('Indeed応募単価\n差')].value,null);
 const parts=reportParts(book);
 assert.match(parts['xl/worksheets/sheet4.xml'],/<autoFilter ref="A\d+:[A-Z]+\d+"\/>/);
 const noPrior=make(fixture,{periods:{current:fixture.current,previous:null}});
 assert.ok(!noPrior.sheets.some(sheet=>sheet.name==='期間比較'));
});
test('unchecked tabs are omitted',()=>{
 const fixture=example(),options=Object.fromEntries(Object.keys(defaultWorkbookOptions()).map(key=>[key,false]));options.jobs=true;const book=make(fixture,{options});
 assert.deepEqual(book.sheets.map(sheet=>sheet.name),['求人別実績']);assert.equal(book.sheets[0].sections.length,1);
 assert.throws(()=>make(fixture,{options:{...options,jobs:false}}),/１つ以上/);
});

test('a combined item report compares the combined figures in one row',()=>{
 const fixture=example();
 Object.assign(fixture.state.pivotSettings,{byCampaign:false,axes:['employment']});
 UI.invalidate();
 const book=make(fixture,{tableReport:'pivot'}),comparison=book.sheets.find(sheet=>sheet.name==='期間比較');
 const start=Number(comparison.autoFilter.match(/^A(\d+):/)[1]);
 const cost=comparison.rows[start-1].cells.findIndex(cell=>cell.value==='Indeed費用\n基準期間');
 assert.equal(comparison.rows.length-start,1);
 assert.deepEqual(comparison.rows[start].cells.slice(cost,cost+3).map(cell=>cell.value),[21000,17000,4000]);
});

test('the Excel grouping selector preserves job values and exports saved dimensions as job results',()=>{
 const fixture=example({singleId:true});
 const settings=JSON.stringify(fixture.state.caseGrouping);
 const snapshots=Object.fromEntries(['jobs','cases','jobId','jobIdCases'].map(groupBy=>[groupBy,F.jobReportSnapshot(fixture.entities,fixture.options,{groupBy,allDetails:true})]));
 const signature=snapshot=>snapshot.lines.filter(line=>line.kind==='job').map(line=>[line.label,line.values.spend,line.values.ageCount]).sort();
 for(const snapshot of Object.values(snapshots))assert.deepEqual(signature(snapshot),signature(snapshots.jobs));
 assert.ok(snapshots.jobs.lines.every(line=>line.kind==='job'));
 assert.ok(snapshots.cases.lines.some(line=>line.kind==='case')&&!snapshots.cases.lines.some(line=>line.kind==='jobId'));
 assert.ok(snapshots.jobId.lines.some(line=>line.kind==='jobId'&&line.jobId==='J1')&&!snapshots.jobId.lines.some(line=>line.kind==='case'));
 const jobId=snapshots.jobIdCases.lines.findIndex(line=>line.kind==='jobId'&&line.jobId==='J1');
 assert.deepEqual(snapshots.jobIdCases.lines.slice(jobId,jobId+3).map(line=>line.kind),['jobId','case','job']);
 assert.equal(JSON.stringify(fixture.state.caseGrouping),settings);

 fixture.state.pivotSettings.axes=['company','title'];
 const pivot=UI.reportSnapshot({detached:true}),options=Object.fromEntries(Object.keys(defaultWorkbookOptions()).map(key=>[key,false]));options.pivot=true;
 const book=make(fixture,{options,snapshots:{pivot},combinedJobDetails:true});
 assert.deepEqual(book.sheets.map(sheet=>sheet.name),['求人別実績']);
 const header=book.sheets[0].rows.find(row=>row.cells[0]?.style==='header');
 assert.deepEqual(header.cells.slice(0,3).map(cell=>cell.value),['案件コード','掲載状況','企業名']);
 assert.equal(book.sheets[0].performance.values.spend,21000);
});

test('the meeting sheet explains rows whose person is counted in another campaign without moving columns',()=>{
 const fixture=example();
 const counted={campaign:'架空事務',name:'架空確認一郎',age:41,date:'2026-12-02',managementLabels:['架空支店／00003','架空支店／00002'],urls:['https://example.test/three'],status:'面接予定'};
 const elsewhere={campaign:'架空受付',name:'架空確認一郎',age:41,date:'2026-12-04',managementLabels:['別拠点／00007'],urls:['https://example.test/four'],status:'選考中',countedIn:'架空事務'};
 const book=make(fixture,{applicantMeetings:[{current:fixture.current,rows:[counted,elsewhere]}],options:{applicantMeeting:true}});
 const sheet=book.sheets.find(item=>item.name==='応募者確認メモ'),header=sheet.rows[sheet.freezeRows-1];
 assert.deepEqual(header.cells.map(cell=>cell.value),['キャンペーン','氏名','年齢','最終応募日','拠点名・管理番号','応募先の求人URL','選考状況','メモ']);
 const note=sheet.rows.slice(0,sheet.freezeRows-1).map(row=>row.cells[0]?.value).find(value=>String(value).includes('計上'));
 assert.match(note,/架空受付　架空確認一郎（2026-12-04）→ 架空事務に計上/);
 assert.doesNotMatch(note,/架空事務　架空確認一郎/);
 assert.equal(sheet.rows[sheet.freezeRows].cells[4].value,'架空支店／00003\n架空支店／00002');
});
