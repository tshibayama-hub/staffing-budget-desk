import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../dist/features.js';
import * as UI from '../dist/pivot-ui.js';
import * as C from '../dist/core.js';
import {buildReport,columnName} from '../dist/single-report.js';
import {reportParts,reportXlsx} from '../dist/report-xlsx.js';
import {unzipXlsx} from '../dist/budgets.js';
import {example} from './fixtures/report-example.mjs';

const make=(fixture,extra={})=>buildReport({state:fixture.state,place:'デモ会社／デモ支店',campaigns:F.sharedCampaignNames(),summarize:fixture.summarize,createdAt:'2026-11-17T03:00:00Z',...extra});
const named=(report,name)=>report.rows.find(row=>row.cells[0]?.value===name);
test('one worksheet contains performance, applicants, branch funnel, formulas and notes',async()=>{
 const fixture=example(),report=make(fixture),parts=reportParts(report);
 assert.equal((parts['xl/workbook.xml'].match(/<sheet /g)||[]).length,1);assert.equal(Object.keys(parts).filter(name=>/^xl\/worksheets\/sheet\d+\.xml$/.test(name)).length,1);
 assert.equal(report.sections.length,5);assert.equal(report.performance.values.spend,21000);assert.equal(report.performance.values.allApplications,4);
 assert.ok(!report.rows.some(row=>row.cells.some(cell=>String(cell.value||'').includes('有効応募'))));assert.equal(named(report,'設定範囲内の応募者数').cells[1].value,4);
 assert.ok(!JSON.stringify(report.rows).includes('内部限定メモ'));assert.ok(report.rows.some(row=>row.cells.some(cell=>cell.formula?.includes('ISNUMBER'))));
 const files=await unzipXlsx(reportXlsx(report));assert.match(files.get('xl/worksheets/sheet1.xml'),/人数（入力）/);assert.match(files.get('xl/worksheets/_rels/sheet1.xml.rels'),/Target="https:\/\/example\.test\/a" TargetMode="External"/);
});
test('current job filters, sorting, grouping and all pages are carried into the report without recalculating a broader scope',()=>{
 const fixture=example({singleId:true});fixture.state.jobFilters={clicks:{min:20}};const snapshot=F.jobReportSnapshot(fixture.entities,{...fixture.options,sort:'clicks',sortDir:1}),report=make(fixture,{snapshot,options:{mode:snapshot.mode}});
 assert.equal(report.performance.rows.length,2);assert.equal(report.performance.values.spend,20000);assert.deepEqual(snapshot.lines.filter(row=>row.kind==='job').map(row=>row.label),['入力 c001','事務 c001']);
 assert.ok(snapshot.conditions.some(value=>value.includes('クリック数：20以上')));assert.equal(snapshot.lines.find(row=>row.kind==='case').values.spend,20000);
 assert.equal(named(report,'全経路応募数').cells[1].value,3);
 // The branch funnel stays at 100 people, even after selecting only one campaign.
 const section=report.sections.find(item=>item.label==='支店全体の歩留まり');const funnel=report.rows.slice(section.row).find(row=>row.cells[0]?.value==='応募者');assert.equal(funnel.cells[1].value,100);
});
test('the active pivot axes, column conditions, order and unpaginated hierarchy are retained',()=>{
 const fixture=example();fixture.state.pivotSettings.filters={clicks:{min:20}};fixture.state.pivotSettings.sort='clicks';fixture.state.pivotSettings.direction=1;UI.invalidate();
 const snapshot=UI.reportSnapshot(),report=make(fixture,{snapshot,options:{mode:'pivot'}});
 assert.equal(snapshot.label,'お仕事ID → 求人');assert.equal(report.performance.rows.length,2);assert.equal(report.performance.values.spend,20000);assert.deepEqual(snapshot.lines.map(row=>row.label),['001','入力 c001','事務 c001']);
 fixture.current.rows=Array.from({length:135},(_,index)=>({...fixture.current.rows[0],title:'デモ原稿'+index,key:'demo'+index,clicks:100,spend:100}));F.invalidate();UI.invalidate();const large=UI.reportSnapshot();assert.equal(large.rows.length,135);assert.equal(large.lines.length,136);
});
test('the common selection and pivot-specific conditions both limit the default export',()=>{
 const fixture=example();F.setSharedCampaigns(['受付']);const report=make(fixture,{options:{mode:'pivot'}});assert.equal(report.performance.values.spend,1000);assert.equal(report.performance.rows.length,1);
 F.setSharedCampaigns([]);const none=make(fixture);assert.equal(none.performance.rows.length,0);assert.equal(named(none,'全経路応募数').cells[1].value,null);
});
test('retired qualification metrics never appear and do not change the range-based applicant metrics',()=>{
 const fixture=example();
 for(const qualification of ['unknown','valid','invalid']){
  fixture.state.applicantFiles[0].rows.forEach(row=>{row.qualification=qualification;});F.invalidate();const report=make(fixture,{options:{qualified:true}});
  assert.ok(!JSON.stringify(report.rows).includes('有効応募'));assert.ok(!JSON.stringify(report.rows).includes('判定・定義の未確認人数'));
  assert.equal(named(report,'設定範囲内の応募者数').cells[1].value,4);assert.equal(named(report,'設定範囲内の応募者単価').cells[1].value,5250);
 }
});
test('literal spreadsheet-looking names stay text and the archive escapes XML control characters',()=>{
 const fixture=example();fixture.current.rows[0].title='=HYPERLINK("https://example.test")<&\u0001';const report=make(fixture),xml=reportParts(report)['xl/worksheets/sheet1.xml'];
 assert.ok(/t="inlineStr"><is><t xml:space="preserve">\s*=HYPERLINK/.test(xml));assert.ok(xml.includes('&lt;&amp;'));assert.ok(!xml.includes('\u0001'));assert.equal(columnName(19),'T');
});
test('section selection leaves one tab and does not include unchecked contents',()=>{
 const fixture=example(),report=make(fixture,{options:{performance:false,applicants:false,funnel:true,actions:false,sources:false}});
 assert.deepEqual(report.sections.map(item=>item.label),['支店全体の歩留まり']);assert.equal(reportParts(report)['xl/workbook.xml'].match(/<sheet /g).length,1);
 assert.throws(()=>make(fixture,{options:{performance:false,applicants:false,funnel:false,simulation:false,actions:false,sources:false}}),/１つ以上/);
});
test('turning comparison off in the current report also omits comparison sections and annotations',()=>{
 const fixture=example(),snapshot=F.jobReportSnapshot(fixture.entities,{...fixture.options,showDiff:false}),report=make(fixture,{snapshot});
 assert.ok(!report.sections.some(section=>section.label.startsWith('期間比較')));assert.ok(!report.rows.some(row=>row.cells[0]?.value==='比較期間との差'));
});
