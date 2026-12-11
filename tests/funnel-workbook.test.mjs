import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../dist/features.js';
import * as UI from '../dist/pivot-ui.js';
import * as SA from '../dist/sa-core.js';
import {buildWorkbook,defaultWorkbookOptions,workbookSections} from '../dist/single-report.js';
import {reportParts} from '../dist/report-xlsx.js';
import template from '../dist/report-template.js';
import {example} from './fixtures/report-example.mjs';

function make(fixture,extra={}){
 const snapshots={campaigns:F.campaignReportSnapshot(),jobs:F.jobReportSnapshot(fixture.entities,fixture.options),pivot:UI.reportSnapshot()};
 return buildWorkbook({state:fixture.state,snapshots,snapshot:snapshots.campaigns,summarize:fixture.summarize,...extra});
}
const row=(sheet,label)=>sheet.rows.find(row=>row.cells[0]?.value===label);

test('old options cannot reintroduce retired tabs, qualification metrics or simulation',()=>{
 const fixture=example(),book=make(fixture,{options:{cases:true,sortable:true,qualified:true,simulation:true,sources:true}}),labels=book.sheets.flatMap(sheet=>sheet.rows.flatMap(row=>row.cells.map(cell=>cell.value))).join('\n');
 assert.equal(book.sheets.length,7);assert.ok(!workbookSections.some(([key])=>['cases','sortable','qualified','simulation','sources'].includes(key)));assert.ok(!Object.hasOwn(defaultWorkbookOptions(),'qualified'));
 assert.ok(!book.sheets.some(sheet=>sheet.name==='案件別実績'));
 assert.ok(!book.sheets.some(sheet=>sheet.name==='集計条件・参照元'));
 assert.ok(!labels.includes('有効応募'));assert.ok(!labels.includes('判定・定義の未確認人数'));assert.ok(!book.sheets.some(sheet=>sheet.name==='改善シミュレーション'));
 const applicant=book.sheets.find(sheet=>sheet.name==='応募者分析');assert.equal(row(applicant,'全経路応募者数（重複除外）').cells[1].value,4);assert.equal(row(applicant,'設定範囲内の応募者数').cells[1].value,4);assert.equal(row(applicant,'設定範囲内の応募者単価').cells[1].value,5250);
});

test('blank funnel starts with both real branch-wide CSV counts, independent of campaign filters',()=>{
 const fixture=example();fixture.state.branchSimulation.observations={};F.setSharedCampaigns(['受付']);const book=make(fixture),funnel=book.sheets.find(sheet=>sheet.name==='歩留まり'),applicants=book.sheets.find(sheet=>sheet.name==='応募者分析');
 assert.equal(row(applicants,'全経路応募者数（重複除外）').cells[1].value,1);assert.equal(row(funnel,'応募者').cells[1].value,4);assert.equal(row(funnel,'設定範囲内応募者').cells[1].value,4);assert.equal(row(funnel,'対象費用（円）').cells[1].value,21000);
 assert.equal(row(funnel,'コンタクト').cells[1].value,null);assert.ok(row(funnel,'コンタクト').cells.slice(2,6).every(cell=>cell.formula));assert.equal(row(funnel,'設定範囲内応募者').cells[3].value,1);
 const parts=reportParts(book),funnelIndex=book.sheets.indexOf(funnel)+1;assert.match(parts['xl/workbook.xml'],/calcMode="auto"/);assert.match(parts[`xl/worksheets/sheet${funnelIndex}.xml`],/<f>IF\(AND\(ISNUMBER/);
 const funnelXml=parts[`xl/worksheets/sheet${funnelIndex}.xml`];
 const applicantCountRow=funnel.rows.indexOf(row(funnel,'応募者'))+1;
 assert.ok(funnelXml.includes(`r="B${applicantCountRow}" s="${template.styleIds.grid_inputNumber}"`));
 for(const heading of funnel.rows.filter(row=>row.cells[0]?.value==='工程'))assert.equal(heading.cells.length,6);
 assert.ok(funnel.rows.indexOf(row(funnel,'割合の分母・初期値'))>funnel.rows.indexOf(row(funnel,'選択キャンペーンの合計（自動）')));
 assert.equal(row(funnel,'新規登録率の分母').grid,true);
});

test('unknown data remains blank, true zero stays zero, and no retired qualified count is relabeled as a range count',()=>{
 const fixture=example();const observation=fixture.state.branchSimulation.observations.now;observation.tracked.push('qualified');observation.counts.qualified='70';observation.definition='';const initial=make(fixture).sheets.find(sheet=>sheet.name==='歩留まり');
 assert.equal(row(initial,'応募者').cells[1].value,100);assert.equal(row(initial,'設定範囲内応募者').cells[1].value,null);assert.ok(initial.rows.some(row=>String(row.cells[0]?.value).includes('応募者数が異なる')));
 fixture.state.branchSimulation.observations={};fixture.state.applicantFiles=[];F.invalidate();const missing=make(fixture).sheets.find(sheet=>sheet.name==='歩留まり');assert.equal(row(missing,'応募者').cells[1].value,null);assert.equal(row(missing,'設定範囲内応募者').cells[1].value,null);
 fixture.state.applicantFiles=[{id:'empty',name:'empty.csv',month:'2026-11',rows:[]}];F.invalidate();const zero=make(fixture).sheets.find(sheet=>sheet.name==='歩留まり');assert.equal(row(zero,'応募者').cells[1].value,0);assert.equal(row(zero,'設定範囲内応募者').cells[1].value,0);assert.equal(row(zero,'応募者').cells[3].value,null);
});

test('funnel formulas remain on their own sheet and direct-input rates use the correct editable denominators',()=>{
 const fixture=example(),sheet=make(fixture).sheets.find(sheet=>sheet.name==='歩留まり'),index=label=>sheet.rows.findIndex(row=>row.cells[0]?.value===label)+1;
 const registration=row(sheet,'新規登録'),interview=row(sheet,'面談');assert.ok(registration.cells[2].formula.includes('$B$'+index('新規応募者の母数')));assert.equal(registration.cells[2].value,.75);
 assert.ok(interview.cells[2].formula.includes('$B$'+index('コンタクト')));assert.equal(interview.cells[2].value,.5);
 const before=structuredClone(fixture.state);make(fixture);assert.deepEqual(fixture.state,before);
 const total=index('選択キャンペーンの合計（自動）');
 for(const [i,record] of sheet.rows.entries())for(const cell of record.cells)if(cell.formula){
  assert.ok(!cell.formula.includes('undefined'));
  for(const match of cell.formula.matchAll(/\$?([A-Z]+)\$?(\d+)/g)){
   const ref=Number(match[2]);assert.ok(ref>=1&&ref<=sheet.rows.length);
   if(i+1<total){assert.equal(match[1],'B');assert.match(sheet.rows[ref-1].cells[1].style,/^input(Number|Currency)$/);}
  }
 }
});

test('campaign funnel inputs stay separate and the selected total recomputes rates and costs from counts',()=>{
 const fixture=example(),observations=fixture.state.sa.observations;
 observations[SA.observationKey(fixture.current.id,SA.scopeId('事務'))]={people:'3',contacted:'1',decided:'0'};
 observations[SA.observationKey(fixture.current.id,SA.scopeId('受付'))]={people:'1',contacted:'1'};
 const funnel=make(fixture,{options:{campaigns:false}}).sheets.find(sheet=>sheet.name==='歩留まり');
 const blocks=funnel.rows.slice(funnel.rows.findIndex(row=>row.cells[0]?.value==='キャンペーン別の歩留まり（直接入力）'));
 const start=label=>blocks.findIndex(row=>row.cells[0]?.value===label),office=start('キャンペーン　事務'),reception=start('キャンペーン　受付'),total=start('選択キャンペーンの合計（自動）');
 assert.ok(office>=0&&office<reception&&reception<total);
 const officeRows={rows:blocks.slice(office,reception)},receptionRows={rows:blocks.slice(reception,total)},sumRows={rows:blocks.slice(total)};
 assert.equal(row(funnel,'応募者').cells[1].value,100);
 assert.equal(row(officeRows,'応募者').cells[1].value,3);
 assert.equal(row(receptionRows,'応募者').cells[1].value,1);
 assert.equal(row(officeRows,'コンタクト').cells[2].value,1/3);
 assert.equal(row(sumRows,'応募者').cells[1].value,4);
 assert.equal(row(sumRows,'設定範囲内応募者').cells[1].value,4);
 assert.equal(row(sumRows,'コンタクト').cells[2].value,.5);
 assert.equal(row(sumRows,'コンタクト').cells[5].value,10500);
 assert.equal(row(sumRows,'決定').cells[1].value,null);
 assert.match(row(sumRows,'決定').cells[1].formula,/SUMPRODUCT.*=2,SUMIF/);
 F.setSharedCampaigns(['受付']);
 const single=make(fixture,{options:{campaigns:false}}).sheets.find(sheet=>sheet.name==='歩留まり');
 assert.equal(row(single,'キャンペーン　事務'),undefined);
 assert.equal(row(single,'応募者').cells[1].value,100);
});
